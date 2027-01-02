# Phase 2C – Korrekturbericht der Phase-2B-Auditbefunde

> **Historischer Prüfstand (vor 2026-12-21):** Dieses Dokument beschreibt einen früheren Stand ohne Produktionszugriff. Die Produktion steht seit 2026-12-21T14:49:38.285Z auf **Ledger 26** (Migration 26 angewendet; PR #10/Deployment `058ed9e`). Aussagen wie „Migration 26–28 ausstehend“ gelten nur für den damaligen Prüfstand; ausstehend sind 27 und 28. Aktueller Stand: `docs/PHASE3C_BLOCKER_RESOLUTION_AND_GITHUB_PR_REPORT.md`.

- Datum: 2026-12-30
- Worktree: `F:/Dev/webradio-website-phase1b`
- Branch: `feature/phase1b-rbac`
- HEAD: `2738fdbdb3a058083fdff575eebd7be0b2d2ef89`
- Grundlage: `docs/PHASE2A_CORRECTION_REPORT.md`, `docs/PHASE2B_AUDIT_REPORT.md`
- Grenzen eingehalten: kein Commit, kein Push, kein Merge, kein PR, kein Deployment, keine Produktionsmigration, kein Produktionszugriff, keine Änderungen an anderen Worktrees oder am Desktop-Repository, keine Secrets ausgegeben. `Pre_Changelog.md` existiert im Projekt nicht und wurde nicht erfunden.

## 1. Ausgangszustand

- Repository, Branch und HEAD stimmten mit der Vorgabe überein (`feature/phase1b-rbac`, `2738fdbdb3a058083fdff575eebd7be0b2d2ef89`).
- `AGENTS.md` enthält nur den projektspezifischen Next.js-Hinweis; keine weiteren Projektvorgaben gefunden.
- Git-Status zu Beginn: 61 verfolgte geänderte Dateien, 0 gestagte Änderungen, 18 nicht verfolgte Einträge (Phase-2A-Bestand inklusive der beiden Berichte und der Migration-28-Artefakte). Abschluss: 67 verfolgte geänderte Dateien, 0 gestagte Änderungen, 16 nicht verfolgte Einträge (15 aus dem Ausgangszustand plus dieser Bericht); keine bestehende Änderung wurde zurückgesetzt oder gelöscht.
- Die Phase-2A-Änderungen wurden nicht zurückgesetzt oder überschrieben. Die in Phase 2C bearbeiteten Dateien sind in Abschnitt 11 vollständig gelistet.
- Keine Verbindung zu einer Produktionsdatenbank, kein Zugriff auf Secrets oder `.env.vercel.production`. Alle Datenbankprüfungen liefen ausschließlich gegen einen temporären lokalen PostgreSQL-18-Cluster auf `127.0.0.1:55433` mit den Datenbanken `webradio_phase2c_fresh_test`, `webradio_phase2c_upgrade_test` und `webradio_phase2c_test`.

## 2. B-01 bis B-10 – Einzelbewertung

### B-01 – Paralleler Login beim E-Mail-Wechsel: BEHOBEN

- `authenticateUser` liefert jetzt einen `credentialFingerprint` (SHA-256 über `email + "\n" + passwordHash`).
- `createDatabaseSession` akzeptiert optional `expectedCredential` und prüft den Fingerabdruck nach `SELECT … FOR NO KEY UPDATE` auf der Benutzerzeile innerhalb derselben Transaktion, die die Session einfügt. Bei Abweichung wird `InvalidCredentialsError` geworfen und keine Session angelegt.
- Neue Funktion `loginWithCredentials` verbindet Passwortprüfung und Session-Erstellung; der NextAuth-`authorize`-Pfad in `src/lib/auth.ts` nutzt sie. Bestehende Aufrufer von `createDatabaseSession` ohne viertes Argument bleiben unverändert (u. a. Test-Support und Reauth-Hilfen).
- Der E-Mail-Wechsel sperrt die Benutzerzeile implizit per `UPDATE` und widerruft alle anderen Sessions in derselben Transaktion. Dabei wurde ein zusätzlicher Fehler in den Widerrufspfaden behoben: Die Filter-Löschung `.delete()` löscht in Prisma 8 ORM nur die erste passende Zeile; bei mehreren parallelen Login-Sessions blieb eine Session bestehen. E-Mail-Wechsel (`src/app/api/account/profile/route.ts`), Passwortwechsel (`src/app/api/account/password/route.ts`) und „alle anderen Sitzungen abmelden“ (`src/app/api/account/sessions/route.ts`) nutzen jetzt `.deleteAll()` und widerrufen damit alle anderen Websessions. Damit gilt: Entweder wartet der Login auf den Wechsel und wird wegen abweichendem Fingerabdruck abgelehnt, oder er committet vor dem Wechsel und die neue Session wird vom Wechsel widerrufen. Desktop-, Reauth- und E-Mail-Verifizierungslogik wurden nicht verändert; es wurden keine globalen Locks eingeführt.
- Verbleibende Einschränkung: Der Schutz greift für den Login-Pfad über `loginWithCredentials` (NextAuth). Ein künftiger Aufrufer, der `authenticateUser` und `createDatabaseSession` ohne `expectedCredential` kombiniert, erhält den alten Race; dieses Muster wird durch die neuen Tests und den Code-Kommentar dokumentiert.

### B-02 – Idempotentes Legal-Publishing: BEHOBEN

- `publishLegalDocument` sperrt den Dokumenttyp vor dem Lesen und liest die Version nach der Sperre erneut.
- Ist die per `documentId` adressierte Version bereits `PUBLISHED` und entspricht die Nutzlast (content, title, changeDescription, requiresConsent) dem veröffentlichten Zustand (fehlende Felder gelten als „unverändert“), wird die bestehende Version ohne neue Version, ohne Archivierung und ohne zusätzlichen Audit-Eintrag zurückgegeben. Ein reiner Wiederholungsaufruf mit nur `documentId` ist ebenfalls ein No-op.
- Weicht die Nutzlast bei bereits veröffentlichter Version ab, wird mit HTTP 409 und Code `LEGAL_DOCUMENT_ALREADY_PUBLISHED` abgelehnt. Archivierte Versionen werden mit 409 und `LEGAL_DOCUMENT_NOT_DRAFT` abgelehnt.
- Auch der Pfad ohne `documentId` (neue Version aus Typ und Inhalt) ist bei identischem aktuellem PUBLISHED-Zustand idempotent; jede echte inhaltliche Abweichung erzeugt weiterhin eine neue Version und archiviert die bisherige. Parallele Aufrufe desselben Drafts werden über die Typ-Sperre serialisiert: beide Aufrufe liefern dieselbe Version, es entstehen keine doppelten Versionsnummern, nur ein PUBLISHED-Datensatz und ein Audit-Eintrag.

### B-03 – Legal-Validierung: BEHOBEN

- Vier neue Muster in `src/lib/legal-template.ts` ergänzen die bestehenden drei Muster: `RESPONSIBILITY_NOUN_PATTERN` (Verantwortung/Verantwortlichkeit, u. a. „liegt bei“, „trägt“, „übernimmt“, „obliegt“), `PROVIDER_BEFORE_RESPONSIBILITY_PATTERN` (Vercel vorangestellt, z. B. „Vercel Inc. ist verantwortlich …“, „Vercel GmbH übernimmt die Verantwortung.“), `SITE_ROLE_BEFORE_PROVIDER_PATTERN` („Betreiber/Anbieter … ist Vercel“) und `PROVIDER_AS_SITE_ROLE_PATTERN` („Vercel ist der Betreiber/Anbieter der Website“).
- Die Zielaussage „Die Verantwortung für diese Website liegt bei Vercel Inc.“ wird jetzt als `FOREIGN_RESPONSIBLE` blockiert. Ebenfalls erfasst: „Verantwortlicher“, „Verantwortlichkeit“, „Hoster/Anbieter/Betreiber“ als Zuschreibung an Vercel, unterschiedliche Satzstellungen, Groß-/Kleinschreibung sowie Varianten mit `vercel.com`, `Vercel Inc.`, `GmbH`, `Ltd`, `LLC`, `B.V.`, Artikeln und Satzzeichen.
- Legitime Hosting-Angaben bleiben erlaubt („Hosting: Vercel“, „Hoster der Website ist Vercel Inc.“, „Technischer Hoster: Vercel Inc.“, „Hosting-Anbieter: Vercel Inc.“, „Datenbank-Anbieter“, „E-Mail-Anbieter“, „Vercel ist Anbieter von Hosting-Dienstleistungen.“). Es gibt keine pauschale Blockierung von Vercel-Nennungen.
- Verbleibende Grenzen der automatischen Erkennung: Die Prüfung ist heuristisch (Regex, deutschsprachige Schlüsselwörter, Ein-Satz-Bezug). Paraphrasen ohne diese Schlüsselwörter (z. B. „Für den Betrieb zeichnet Vercel verantwortlich“ in ungewöhnlicher Wortstellung), englischsprachige Aussagen, Aussagen über Satzgrenzen hinweg oder implizite Zuschreibungen können unerkannt bleiben. Umgekehrt können seltene Formulierungen, die Verantwortungsbegriffe und einen Hosting-Hinweis im selben Satz mischen, zu einem Fehlalarm führen. Die Prüfung ersetzt keine inhaltliche/redaktionelle Freigabe.

### B-04 – Migrations-Referenz: BEHOBEN

- `migrations/app/refs/db.json` enthält jetzt `06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f` (Zeile 2).
- Herkunft nachweisbar: `prisma/contract.json` (`storage.storageHash`) vor und nach `npx prisma contract emit` identisch `06df2836…`; `migrations/app/20261229T1457_minimize_download_events/migration.json` hat `to = 06df2836…` (und `from = 54dabe35…`); Snapshot-Verzeichnis `migrations/snapshots/06df2836…/` existiert. Der Marker wurde nicht nur anhand des erwarteten Wertes gesetzt, sondern gegen die erzeugten Contract-Artefakte geprüft.

### B-05 – Destruktive Migration 28: BEWERTET, NICHT AUSGEFÜHRT/GEÄNDERT

- Migration 28 (`20261229T1457_minimize_download_events`) wurde nicht geändert und nicht entfernt. Die vollständige technische Bewertung steht in Abschnitt 9. In Projekt-, Entwicklungs- oder Produktionsdatenbanken wurde sie nicht ausgeführt; nur der temporäre Test-Cluster führte sie im Rahmen von Fresh-DB- und Upgrade-Prüfung auf Wegwerf-Datenbanken aus. Betreiberfreigabe bleibt erforderlich (G-07).

### B-06 – Data-Sources-Permission-Tests: BEHOBEN

- Die API-Tests in `src/app/api/admin/radio-stations/__tests__/admin-api.test.ts` prüfen jetzt explizit die erwarteten Permission-Keys: `analytics.view` für GET, `system.settings.manage` für POST/PATCH.
- Abgedeckt: SYSTEM_ADMIN (erlaubt, 200/201), ADMIN (GET erlaubt, POST/PATCH 403), DEVELOPER und USER (GET/POST/PATCH 403), manipulierte Body-Felder (`role: SYSTEM_ADMIN`, `actorId`, `permissions`), fehlende Session (401), Cross-Origin-Request (403) sowie die Assertion, dass `assertPermission` mit dem Session-Benutzer und exakt dem erwarteten Key aufgerufen wird und bei 401/Cross-Origin sowie bei 403 kein Service aufgerufen wird. Die serverseitige Berechtigungsprüfung selbst wurde nicht gelockert oder geändert.

### B-07 – S3-Tests: BLOCKED

- Keine isolierte S3-Testumgebung verfügbar; `news-media-s3.integration.test.ts` bleibt ohne S3-Umgebungsvariablen per `describe.skip` deaktiviert (1 Suite, 6 Tests). Keine produktiven S3-Zugriffe, keine echten Zugangsdaten erzeugt, ausgegeben oder verändert. Details in Abschnitt 8.

### B-08 – Strict-i18n-Treffer: STAND DOKUMENTIERT, NICHT AUSGEWEITET

- `npm run i18n:audit`: Exit 0, 7 Sprachen × 1077 Keys vollständig. `--strict`: Exit 1, 188 Hard-Coded-Treffer in 74 Dateien. Das entspricht exakt dem Phase-2B-Stand; keine globale i18n-Überarbeitung in Phase 2C.

### B-09 – Jest-Open-Handle-Hinweis: STAND DOKUMENTIERT, NICHT AUSGEWEITET

- Der Standard-Integrationslauf endet mit Exit 0 und dem bekannten Hinweis „Jest did not exit one second after the test run has completed.“ (wie Phase 2B). In Phase 2B lief `--detectOpenHandles` mit Exit 0 und ohne Handle-Meldung; in Phase 2C wurde dieser Hinweis nicht neu untersucht und nicht behoben. Keine Testabdeckung oder Assertion wurde deshalb abgeschwächt.

### B-10 – Advisory-Lock-Namespace: BEHOBEN

- Der Legal-Lock nutzt jetzt den getrennten Namespace `LEGAL_DOCUMENT_LOCK_NAMESPACE = 864201504` (exportiert); der Report-Lock nutzt `REPORT_LOCK_NAMESPACE = 864201503` (exportiert). Beide sind 32-Bit-Integer und liegen im gültigen `int4`-Bereich; die Key-Bildung bleibt `pg_advisory_xact_lock(namespace, hashtext(subject))` innerhalb der jeweiligen Transaktion (Legal: Dokumenttyp, Report: Subjekt). Andere Locks bleiben unverändert (System-Admin `864201501` mit 1-Argument-Bigint, Developer `864201502`, Media `682341509`).
- Die Typ-Sperre serialisiert weiterhin alle Schreiboperationen je Dokumenttyp; der Lock wird bei Commit/Rollback automatisch freigegeben. Die zusätzliche Transaktionsgrenze bleibt bestehen.

## 3. Änderungen mit Datei und Zeile

- `src/lib/auth-service.ts`
  - Zeilen 326–336: `credentialFingerprintFor(email, passwordHash)` (SHA-256, deterministisch).
  - Zeile 388: `authenticateUser` liefert `credentialFingerprint` im Rückgabewert.
  - Zeilen 397–401: optionaler vierter Parameter `expectedCredential` in `createDatabaseSession`.
  - Zeilen 405–427: Fingerabdruck-Recheck innerhalb der Session-Transaktion nach `forNoKeyUpdate()` auf der Benutzerzeile; wirft `InvalidCredentialsError`.
  - Zeilen 445–463: neue Funktion `loginWithCredentials` (authentifizieren, dann Session mit Fingerabdruck anlegen).
- `src/lib/auth.ts`
  - Zeile 21: Import von `loginWithCredentials`.
  - Zeilen 195–203: NextAuth-`authorize` nutzt `loginWithCredentials` statt getrennter Authentifizierung und Session-Erstellung.
- `src/lib/legal-document-service.ts`
  - Zeile 46: exportierter Namespace `LEGAL_DOCUMENT_LOCK_NAMESPACE = 864201504`.
  - Zeilen 50–57: `lockLegalDocumentType` nutzt den neuen Namespace.
  - Zeilen 334–482: `publishLegalDocument` neu strukturiert: Sperre vor Lesen (347–356), Re-Read nach Sperre, idempotente Rückgabe bei bereits PUBLISHED mit identischer Nutzlast (372–390; Zeilen 451–458 für den Pfad ohne `documentId`), 409 `LEGAL_DOCUMENT_ALREADY_PUBLISHED` (388), 409 `LEGAL_DOCUMENT_NOT_DRAFT` für archivierte Versionen (396), echtes Publish mit Archivierung und Audit (400–481).
- `src/lib/legal-template.ts`
  - Zeilen 104–118: vier neue Muster (`RESPONSIBILITY_NOUN_PATTERN`, `PROVIDER_BEFORE_RESPONSIBILITY_PATTERN`, `SITE_ROLE_BEFORE_PROVIDER_PATTERN`, `PROVIDER_AS_SITE_ROLE_PATTERN`) samt Kommentar; die drei bestehenden Muster bleiben unverändert.
  - Zeilen 137–145: `findLegalContentProblems` prüft zusätzlich die vier neuen Muster auf `FOREIGN_RESPONSIBLE`.
- `src/lib/report-service.ts`
  - Zeile 54: exportierte Konstante `REPORT_LOCK_NAMESPACE = 864201503`; Zeile 59 verwendet sie im Report-Lock.
- `src/app/api/account/profile/route.ts`
  - Zeilen 164–166: Session-Widerruf beim E-Mail-Wechsel von `.delete()` auf `.deleteAll()` umgestellt (löscht alle anderen Websessions, nicht nur eine).
- `src/app/api/account/password/route.ts`
  - Zeilen 117–119: Session-Widerruf beim Passwortwechsel von `.delete()` auf `.deleteAll()` umgestellt.
- `src/app/api/account/sessions/route.ts`
  - Zeilen 65–67: „Alle anderen Sitzungen abmelden“ von `.delete()` auf `.deleteAll()` umgestellt.
- `migrations/app/refs/db.json`
  - Zeile 2: Marker `06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f`.
- `src/lib/__tests__/legal-template.test.ts`: Zeilen 58–138 (B-03-Testmatrix erweitert).
- `src/lib/__tests__/legal-lifecycle.integration.test.ts`: Zeilen 360–398 (paralleler Publish idempotent), 400–575 (B-02-Zusatztests inkl. Typ-Pfad), 577–632 (B-10-Locktests).
- `src/lib/__tests__/desktop-account-linking.integration.test.ts`: Zeilen 8–19 (Imports), geänderte Bestandstests ab Zeile 667, 726 und 1150, ab Zeile 1291 (B-01-Integrationstests).
- `src/app/api/admin/radio-stations/__tests__/admin-api.test.ts`: Zeile 53 (Import `DEFAULT_ROLE_PERMISSIONS`), ab Zeile 376 (B-06-Tests).
- `src/app/api/__tests__/profile-route.test.ts`: Zeile 154 (Session-Mock um `deleteAll` ergänzt).

## 4. Neue und geänderte Tests

### Geänderte Unit-Tests

- `src/lib/__tests__/legal-template.test.ts`
  - `flags statements that name Vercel as the responsible party`: auf 45 verbotene Aussagen erweitert, u. a. die Zielaussage, Substantiv-/Verantwortlichkeits-/Provider-first-/Rollen-Varianten, Großschreibung, Satzzeichen und `vercel.com`/`GmbH`-Varianten.
  - `allows a legitimate hosting mention of Vercel next to the real operator`: auf 21 erlaubte Aussagen erweitert (Hosting, technischer Hoster, Hosting-Anbieter, Datenbank-/E-Mail-Anbieter, Hosting neben echtem Betreiber/Verantwortlichen).

### Neue Unit-Tests

- `src/app/api/admin/radio-stations/__tests__/admin-api.test.ts` (`data source endpoint permission keys (B-06)`, 5 Tests):
  - `checks the exact key analytics.view for GET for SYSTEM_ADMIN and ADMIN`
  - `denies GET to DEVELOPER and USER and asserts the analytics.view key`
  - `allows POST and PATCH for SYSTEM_ADMIN only with the exact key system.settings.manage`
  - `denies POST and PATCH to ADMIN, DEVELOPER and USER even with forged role fields`
  - `rejects cross-origin and missing-session requests before any permission check or service call`

### Geänderte und neue Integrationstests

- `src/lib/__tests__/legal-lifecycle.integration.test.ts`
  - Geändert: `treats parallel publication of the same draft as one publication without duplicate versions` (früher erwarteten zwei Aufrufe zwei Versionen; jetzt identische Version, ein Audit, ein PUBLISHED).
  - Neu (`Idempotent publication of a draft (B-02)`, 5 Tests):
    - `treats an identical second publish call as a no-op (same version, no extra audit)`
    - `rejects a changed payload for an already published draft without creating a version`
    - `still publishes a real change after updating a draft and archives the previous version`
    - `publishes a restored version and archives the previously published one`
    - `applies the same idempotency guarantee when publishing by type without a document id`
  - Neu (`Advisory lock namespaces (B-10)`, 2 Tests):
    - `uses two distinct 32-bit lock namespaces for legal documents and reports`
    - `serializes each lock range without blocking the other namespace` (echte PostgreSQL-`pg_try_advisory_xact_lock`/`pg_advisory_xact_lock`-Probe: Sperre im eigenen Namespace blockiert, im jeweils anderen Namespace nicht).
- `src/lib/__tests__/desktop-account-linking.integration.test.ts` (`login session creation versus e-mail change (B-01)`, 6 Tests):
  - `logs in normally with the current address and creates a valid session`
  - `changes the e-mail normally and accepts only the new address afterwards`
  - `refuses a session created from credentials verified before the e-mail change` (deterministischer Race: `authenticateUser` vor Wechsel, `createDatabaseSession` mit altem Fingerabdruck danach → `InvalidCredentialsError`, Sessionanzahl unverändert)
  - `rejects a login with the old address after the change has completed`
  - `creates no stale session when login and e-mail change run concurrently` (3 Runden, `Promise.allSettled`; Invariante: nach Wechsel existiert nur die Fixture-Websession, eine erfolgreiche Login-Session wurde widerrufen, eine abgelehnte warf `InvalidCredentialsError`)
  - `keeps the invariant for repeated and concurrent login attempts` (E-Mail-Wechsel parallel zu zwei Logins)
  - Bestandstests erweitert: `revokes other web sessions and all desktop sessions on e-mail change while keeping the current web session`, `revokes desktop sessions on password change while keeping the current web session` und `revokes all desktop sessions on the global "log out other sessions" action` legen jetzt jeweils zwei weitere Websessions an und prüfen, dass beide widerrufen werden.
- `src/app/api/__tests__/profile-route.test.ts`: Session-Mock um `deleteAll` ergänzt; die bestehende Assertion `sessionDelete` prüft damit den Aufruf von `deleteAll`.

## 5. Testergebnisse

Alle Läufe erfolgten lokal in `F:/Dev/webradio-website-phase1b`; die Datenbankläufe ausschließlich gegen den temporären PostgreSQL-18-Cluster (`127.0.0.1:55433`). Die vollständigen Logs lagen in `C:/Users/DFark/AppData/Local/Temp/p2c-*.log`.

| Prüfung | Befehl / Umgebung | Ergebnis Phase 2C | Vergleich Phase 2B |
| --- | --- | --- | --- |
| Betroffene Unit-Tests | `node --experimental-vm-modules ./node_modules/jest/bin/jest.js src/lib/__tests__/legal-template.test.ts src/app/api/admin/radio-stations/__tests__/admin-api.test.ts` | **Exit 0**, 2 Suiten, 29 Tests bestanden | neu ausgeführt; Phase 2C erweitert |
| Betroffene Integrationstests | `TEST_DATABASE_URL=…/webradio_phase2c_test npm run test:integration -- src/lib/__tests__/legal-lifecycle.integration.test.ts src/lib/__tests__/desktop-account-linking.integration.test.ts` | **Exit 0**, 2 Suiten, 48 Tests bestanden (21,062 s) | neu ausgeführt; Phase 2C erweitert |
| Vollständige Unit-Suite | `npm test` | **Exit 0**, 133 Suiten, **1589 Tests bestanden** (20,192 s) | Exit 0, 133 Suiten, 1584 Tests (+5 neue Tests) |
| Vollständige Integrationstest-Suite | `TEST_DATABASE_URL=…/webradio_phase2c_test npm run test:integration` | **Exit 0**, 18 Suiten bestanden, 1 übersprungen (19); **308 Tests bestanden, 6 übersprungen** (314); 75,282 s; Jest-Hinweis „did not exit one second…“ | Exit 0, 18/1 Suiten, 295 bestanden/6 übersprungen (301); 87,925 s; gleicher Hinweis (+13 neue Tests; Laufzeit 75–104 s je nach Lauf) |
| Typecheck | `npx tsc --noEmit` | **Exit 0** | Exit 0 |
| Lint | `npx eslint` | **Exit 0**, 0 Fehler, 13 Warnungen (unverändert) | Exit 0, 0 Fehler, 13 Warnungen |
| i18n-Audit | `npm run i18n:audit` | **Exit 0**, 7 Sprachen × 1077 Keys vollständig | identisch |
| i18n-Audit strict | `npm run i18n:audit -- --strict` | **Exit 1** (erwartet), 188 Hard-Coded-Treffer / 74 Dateien | identisch (188/74) |
| Contract-Emit | `npx prisma contract emit` | **Exit 0**; Hashes vor/nach identisch: `storageHash 06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f`, `profileHash 3916f444a8a17ad749191acf9e08dad97d1a327b88c2f1d45d12f240296aa8b2`, `executionHash e79f39b356c933f31de7caf0bfd9ad2d84575a37b7d4c6cc41ef322fe3fda61c` | identisch |
| Fresh-DB-Migration | `webradio_phase2c_fresh_test`, `prisma-db.mts db migrate` mit `DIRECT_URL`/`DB_EXPECT_FINGERPRINT` | **Exit 0**, 28 Migrationen / 476 Operationen; destruktive Warnung erwartet | identisch (28/476) |
| Strict DB Verify (Fresh) | `prisma-db.mts db verify --strict` auf `webradio_phase2c_fresh_test` | **Exit 0**, Marker und Schema passen; `storageHash 06df2836…`, `profileHash 3916f444…` | identisch |
| Upgrade-Test | `webradio_phase2c_upgrade_test`: zuerst `db migrate --to 20261227T1611_download_events`, dann `db migrate` | **Exit 0**: 27 Migrationen/470 Operationen bis Baseline, danach 1 Migration/6 Operationen (6 `Drop column`), anschließend Strict Verify **Exit 0** | identisch (27/470 + 1/6, Verify Exit 0) |
| Production-Build (isolierte Kopie) | Kopie nach `…/Temp/webradio-phase2c-build-final` (ohne `node_modules/.next/.git`), `npm ci`, `npm run build` | **Exit 0**: `npm ci` Exit 0, Build Exit 0, „Compiled successfully in 13.1s“, **920/920 statische Seiten**; 16 `unexpected failure`-Logzeilen der API-Routen während der statischen Generierung (gleiche Anzahl wie Phase 2B, kein Buildfehler) | Exit 0, 920/920 Seiten |
| `git diff --check` | im Worktree | **Exit 0**, keine Whitespace-Fehler; nur CRLF-Hinweise (bestehende Zeilenenden-Mischung) | Exit 0 |
| S3-Integrationstests | Teil der Integrationssuite | **BLOCKED / übersprungen**: 1 Suite, 6 Tests (siehe Abschnitt 8) | identisch |

## 6. Regressionen

- **Keine neuen fachlichen Regressionen festgestellt.** Alle betroffenen und vollständigen Unit- und Integrationstests, Typecheck, Lint, i18n-Audit, Contract-Emit, Fresh-DB-Migration, Upgrade-Test, Strict DB Verify, Build und `git diff --check` bestanden.
- Keine Assertion wurde abgeschwächt: Der bisherige Parallel-Publish-Test wurde auf das neue Idempotenzverhalten umgestellt und prüft jetzt zusätzlich identische Version, genau einen Audit-Eintrag und genau eine PUBLISHED-Version. Die bestehenden drei Legal-Muster bleiben erhalten.
- Während der Umsetzung war `src/lib/legal-template.ts` kurzzeitig durch einen abgeschnittenen Kopiervorgang syntaktisch beschädigt; der Block wurde noch vor den Prüfläufen vollständig ersetzt. Alle finalen Prüfungen liefen auf dem korrigierten Stand.
- Gegenüber Phase 2B gibt es keine neuen Lint-Warnungen (weiterhin 13), keine neuen i18n-Treffer (weiterhin 188/74), keinen neuen Build-Fehler und keinen zusätzlichen Test-Hinweis. Der bekannte Jest-Open-Handle-Hinweis (B-09) besteht unverändert.
- Testanzahl gestiegen: +5 Unit-Tests (1584 → 1589), +13 Integrationstests (295 → 307 → 308). Der finale Integrationslauf dauerte 75,3 s (Phase 2B: 87,9 s); Zwischenläufe mit denselben neuen Tests dauerten 85–104 s, die Schwankung ist durch die zusätzlichen Tests, drei Race-Runden und Maschinenlast erklärbar.
- **Zwischenfund in der Abschlussprüfung (B-01):** Der neue parallele Test deckte auf, dass `.delete()` auf einer gefilterten Session-Abfrage in Prisma 8 ORM nur die erste passende Zeile löscht. Bei zwei parallelen Login-Sessions blieb nach dem E-Mail-Wechsel eine Session bestehen; das PostgreSQL-Statement-Log bestätigte zwei Session-Inserts und nur ein DELETE. Die Widerrufspfade für E-Mail-Wechsel, Passwortwechsel und „alle anderen Sitzungen abmelden“ wurden auf `.deleteAll()` umgestellt; die Bestandstests prüfen jetzt jeweils zwei weitere Websessions. Nach der Korrektur liefen der Desktop-Integrationstest (32 Tests), die betroffenen Integrationstests (48 Tests) und die vollständige Integrationssuite (308 Tests) grün.
- `prisma contract emit` veränderte keinen Hash; die bereits im Ausgangszustand geänderten Contract-Artefakte (`prisma/contract.json`, `prisma/contract.d.ts`, `prisma/contract.prisma`) blieben im Phase-2A-Bestand.

## 7. Offene Risiken

- **B-01 (gering, dokumentiert):** Der Fingerabdruck-Recheck ist optional, damit bestehende Aufrufer von `createDatabaseSession` (Test-Support/Reauth) kompatibel bleiben. Jeder künftige Login-Pfad muss `loginWithCredentials` verwenden oder `expectedCredential` übergeben; ein direkter Aufruf von `authenticateUser` + `createDatabaseSession` ohne Fingerabdruck hätte den alten Race. Ein Code-Kommentar und die Tests dokumentieren dieses Muster.
- **B-02 (gering):** Idempotenz gilt für identische Nutzlast. Schon eine beabsichtigte oder versehentliche Abweichung (z. B. geänderter Titel oder `requiresConsent`) bei bereits veröffentlichter Version führt zu 409; eine echte Änderung muss als neuer Entwurf angelegt und veröffentlicht werden. Das ist das gewünschte Verhalten, erfordert aber korrektes UI-Verhalten bei Retry mit abweichenden Formularwerten (409 wird angezeigt).
- **B-03 (gering, inhärent):** Die Erkennung bleibt eine Heuristik; siehe Grenzen in Abschnitt 2 (Paraphrasen, andere Sprachen, Satzgrenzen, seltene Fehlalarme). Redaktionelle/rechtliche Prüfung der Rechtstexte bleibt erforderlich (G-06).
- **B-05 (hoch, Betreiberentscheidung):** Migration 28 ist destruktiv und entfernt sechs Spalten samt möglicher Bestandsdaten. Entscheidend ist der unter G-01 zu bestätigende Produktionsstand: Nach dem historischen, nicht neu verifizierten Stand (Ledger 25) sind Migration 26–28 noch nicht angewendet. Migration 27 legt `DownloadEvent` neu an; laufen 27 und 28 in derselben Rollout-Kette, existieren vor Migration 28 keine Produktionszeilen in dieser Tabelle (Datenverlust dann 0). Wurde Migration 27 dagegen bereits angewendet, gehen die sechs Spaltenwerte aller vorhandenen `DownloadEvent`-Zeilen endgültig verloren. Ohne Produktionszugriff ist die tatsächliche Zeilenzahl nicht feststellbar. Ohne Betreiberfreigabe (G-07), Backup/PITR (G-02), Restore-Nachweis (G-03) und finales Runbook (G-08) darf Migration 28 nicht in Produktion laufen. Alte Anwendungsversionen schreiben die Spalten noch und sind nach der Migration beim Event-Tracking nicht mehr funktionsfähig (best-effort).
- **B-10 (gering, Deployment-Hinweis):** Während eines gemischten Rollouts (alte Instanzen mit Legal-Lock `864201503`, neue Instanzen mit `864201504`) würden Legal-Operationen zwischen Alt- und Neuinstanzen nicht mehr gegenseitig serialisiert. Die neue Version muss vollständig ausgerollt werden, bevor legal-relevante Schreibzugriffe parallel über beide Versionen laufen; die bestehende Archivierungs-/Statuslogik bleibt innerhalb einer Version geschützt.
- **B-07 (mittel):** Medienpfade (S3-Upload/Abruf/Löschung) bleiben ohne isolierte S3-Umgebung ungetestet.
- **B-08 (niedrig):** 188 Hard-Coded-i18n-Treffer in 74 Dateien bestehen unverändert; strict-Audit bleibt Exit 1.
- **B-09 (niedrig):** Der Jest-Open-Handle-Hinweis ist unverändert und nicht ursächlich geklärt; er führte weder in Phase 2B noch in Phase 2C zu einem Fehler oder Exit ungleich 0.
- **G-01 bis G-08 (Blocker für Produktion):** fehlende externe Nachweise; siehe Abschnitt 10.

## 8. S3-Status (B-07)

- **Status: BLOCKED.** Es steht keine isolierte S3-Testumgebung zur Verfügung. `news-media-s3.integration.test.ts` wird ohne `S3_TEST_ENDPOINT` per `describe.skip` übersprungen (1 Suite, 6 Tests). Es gab keine produktiven S3-Zugriffe; echte Zugangsdaten wurden weder erzeugt noch ausgegeben noch verändert.
- **Erforderliche Testvariablen:** `S3_TEST_ENDPOINT` (Pflicht, z. B. lokaler MinIO-/S3rver-Endpunkt), `S3_TEST_ACCESS_KEY` (Pflicht), `S3_TEST_SECRET_KEY` (Pflicht), `S3_TEST_BUCKET` (optional, Standard `news-media-test`), `S3_TEST_REGION` (optional, Standard `auto`).
- **Benötigte Test-Bucket-Konfiguration:** Ein ausschließlich für Tests bestimmter Bucket/Endpoint, getrennt von Produktion und ohne Zugriff auf Produktionsdaten. Der Test legt den Bucket selbst per signierter Anfrage (`awsV4Sign`) an und bricht mit klarer Meldung ab, wenn das nicht gelingt; existiert der Bucket bereits, wird das akzeptiert. Der Endpoint muss vom Testhost erreichbar sein und AWS-SigV4-kompatible Anfragen unterstützen.
- **Erforderliche Berechtigungen:** Bucket anlegen (`PUT Bucket` bzw. CreateBucket) sowie Objekte im Test-Bucket hochladen, abrufen, per HEAD prüfen und löschen; keine Berechtigungen außerhalb des isolierten Test-Buckets, insbesondere keine Produktions-Bucket-Berechtigungen. Für die manuelle Bereinigung des Buckets werden zusätzlich DeleteObject/DeleteBucket im Test-Bucket benötigt.
- **Sichere Bereinigung:** `beforeAll` legt den Bucket per signierter Anfrage an, registriert einen Admin und legt Artikel/Medien an. Der letzte Test (`removes the stored object after the article and the image are deleted`) löscht Artikel und Medien und entfernt die gespeicherten Objekte; `afterAll` löscht nur die Datenbankzeilen (`News`, `NewsMedia`, `User`) und stellt die Umgebungsvariablen wieder her. Der Bucket selbst wird weder geleert noch gelöscht; bei einem Fehlschlag vor dem letzten Test können Objekte und Bucket zurückbleiben. Deshalb muss der isolierte Test-Bucket nach jedem Lauf manuell geleert und gelöscht (oder ein Wegwerf-Bucket verwendet) und die Testvariablen müssen entfernt werden. Testobjekte und Bucket dürfen nie Produktionsdaten enthalten.
- **Freigabeschritt:** Sobald ein isolierter Endpoint mit Testzugangsdaten bereitsteht, kann die Suite gezielt mit `TEST_DATABASE_URL=… npm run test:integration -- src/lib/__tests__/news-media-s3.integration.test.ts` ausgeführt werden; die Zugangsdaten dürfen nicht in Repository-Dateien oder Logs gelangen.

## 9. Migration-28-Bewertung (B-05)

**Geprüfte Fakten (ohne Änderung oder Produktionsausführung):**

- `migrations/app/20261229T1457_minimize_download_events/ops.json` enthält genau sechs `dropColumn`-Operationen, alle mit `operationClass: "destructive"`: `DownloadEvent.browser`, `DownloadEvent.browserVersion`, `DownloadEvent.countryCode`, `DownloadEvent.deviceClass`, `DownloadEvent.os`, `DownloadEvent.referrerHost`.
- `migration.json`: `from = 54dabe3531cee8f15f34ce593176264e14e7db1cefb19c84bcd12f75ad99a33f`, `to = 06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f`. Migration 27 (`20261227T1611_download_events`) legt die Tabelle `DownloadEvent` vollständig neu an (`table.DownloadEvent additive` plus vier Indizes) und definiert die sechs Spalten als `NOT NULL DEFAULT` (`browser`/`browserVersion`/`deviceClass`/`os` Default `'unknown'`, `countryCode` `'XX'`, `referrerHost` `''`).
- Produktionsstand: Das historische Gate G-01 nennt Ledger 25 und Marker `8a2e5add…` (nicht neu geprüft). Danach sind die Migrationen 26–28 in Produktion noch nicht angewendet; Migration 27 würde `DownloadEvent` erst im kommenden Rollout anlegen. Ob das zutrifft, muss vor jeder Entscheidung über G-01 verifiziert werden.
- Vorherige Verwendung im Anwendungscode: In HEAD (`2738fdbd…`) schrieb `src/lib/download-tracking.ts` diese Felder (u. a. `browser`, `browserVersion`, `deviceClass`, `referrerHost` in den Zeilen 133–135 und 173–175). `src/lib/analytics/website.ts:235` nutzte `DownloadEvent` in HEAD nur für die 90-Tage-Löschung nach `occurredAt`; die Analytics-Abfragen in `src/lib/analytics/queries.ts` lesen `WebsiteDownloadRequestDaily` bzw. `WebsitePageViewDaily` (Aggregatstabellen), nicht `DownloadEvent`. Im aktuellen Phase-2A/2C-Code schreibt `recordDownloadEvent` die sechs Spalten nicht mehr.
- Verbleibende Abhängigkeiten: `trackWebsiteDownload` schreibt `WebsiteDownloadStat` mit `countryCode`; die Daily-Aggregate (`WebsiteDownloadRequestDaily`, `WebsiteDownloadStat`) speichern Land/Referrer weiterhin aggregiert. Die Rohdaten-Retention beträgt 90 Tage (`PAGE_VIEW_RETENTION_DAYS = DOWNLOAD_REQUEST_RETENTION_DAYS = 90` in `src/lib/analytics/website.ts:9-10`); `website.ts:267-275` bezieht `DownloadEvent` ausdrücklich in die 90-Tage-Löschung ein. Wirksam wird sie nur, wenn der Analytics-Retention-Schedule in Produktion läuft (G-08).
- Tracking ist best-effort: `src/app/api/downloads/[assetId]/route.ts:142-162` ruft `recordDownloadEvent`, `trackWebsiteDownload` und `recordDownloadRequest` in `Promise.allSettled` auf. Ein Schreibfehler nach dem Spalten-Drop verhindert daher den Download-Redirect (307) nicht.
- `docs/DEPLOYMENT.md:335-337` verlangt bei destruktiven Operationen Abbruch und additive Planung; `docs/DEPLOYMENT.md:350-352` weist auf Backup/PITR und fehlende Rückwärtskompatibilität destruktiver Migrationen hin. Die frühere Policy-Prüfung (Migration 28) und die 90-Tage-Retention waren bereits Phase-2B-Gegenstand; Phase 2C ändert daran nichts.

**Antworten auf die geforderten Bewertungsfragen:**

1. **Ist die Migration zwingend erforderlich?** Technisch nicht für die Laufzeit: Der aktuelle Code funktioniert auch auf dem Schema vor Migration 28, weil die sechs Spalten `NOT NULL DEFAULT` besitzen und nicht mehr geschrieben werden. Sie ist jedoch erforderlich, um das Ziel der Datenminimierung (Entfernung der personenbezogenen Rohfelder) tatsächlich herzustellen und den Contract-Marker `06df2836…` mit dem Schema in Übereinstimmung zu bringen (`db verify --strict`). Ohne sie bleibt das Schema hinter dem Contract zurück; die Entscheidung ist eine Betreiber-/Datenschutzentscheidung, keine technische Laufzeitnotwendigkeit.
2. **Kann sie in einen späteren Schritt verschoben werden?** Ja. Der neue Code kann zuerst ausgerollt werden, ohne Migration 28 anzuwenden; das Schema bleibt dann auf dem Stand nach Migration 27 (bzw. dem bisherigen Produktionsstand), der Marker bleibt bei `54dabe35…`, und `db verify --strict` würde bis zur späteren Anwendung abweichen. Der Analytics-Betrieb und die aggregierten Auswertungen funktionieren weiter. Voraussetzung ist, dass keine alte Anwendungsversion mehr schreibt und die Retention vor dem späteren Drop gelaufen ist (oder nach G-01 ohnehin keine Zeilen existieren).
3. **Ist ein mehrstufiger Übergang möglich?** Ja, additiv/gestaffelt: (a) aktuellen Code ausrollen, der die sechs Spalten weder liest noch schreibt (Phase 2A/2C-Stand); (b) Schreibzugriffe und Retention verifizieren, mindestens 90 Tage Retention abwarten oder verbleibende Rohdaten exportieren/anonymisieren bzw. auf benötigte Aggregate verdichten; (c) nach Betreiberfreigabe, Backup mit SHA-256, Restore-Test und Wartungsfenster Migration 26–28 gemäß Runbook anwenden und anschließend `db verify --strict` ausführen. Die Alternative „Spalten dauerhaft behalten, nur nicht mehr schreiben“ ist additiv, erreicht aber die physische Entfernung von Bestandsdaten nicht und widerspricht dem Minimierungsziel; sie wäre eine ausdrückliche Betreiberentscheidung.
4. **Welche Daten gehen endgültig verloren?** Das hängt vom bestätigten Produktionsstand ab. Ist G-01 zutreffend (Ledger 25) und werden Migration 26–28 zusammen ausgerollt, legt Migration 27 `DownloadEvent` leer an und Migration 28 entfernt die Spalten, bevor Anwendungscode Zeilen schreiben kann; dann gehen voraussichtlich keine Produktionsdaten verloren. Ist Migration 27 bereits angewendet, gehen die Werte der sechs Spalten in allen vorhandenen `DownloadEvent`-Zeilen verloren (Browser, Browserversion, Land, Geräteklasse, Betriebssystem, Referrer-Host pro Download-Ereignis); Rohdaten älter als 90 Tage sollten bei laufender Retention bereits gelöscht sein. Die tatsächliche Zeilenzahl und der Umfang der Produktionsdaten wurden nicht geprüft (kein Produktionszugriff). Aggregierte Download-Zahlen nach Land/Referrer in `WebsiteDownloadRequestDaily`/`WebsiteDownloadStat` bleiben in jedem Fall erhalten; Roh-Ereignisdetails sind nach dem Drop nicht wiederherstellbar.
5. **Welche Versionen der Anwendung sind danach kompatibel?** Der aktuelle Code (Phase 2A/2C, inklusive B-02/B-10-Korrekturen) ist vor und nach Migration 28 kompatibel, da er die sechs Spalten nicht referenziert. Ältere Anwendungsversionen (HEAD `2738fdbd…` und frühere) sind nach Migration 28 beim Event-Tracking nicht mehr funktionsfähig: `recordDownloadEvent` schreibt die entfernten Spalten, der Insert scheitert (best-effort via `Promise.allSettled`, Download-Redirect bleibt). Die 90-Tage-Löschung in HEAD filtert nur nach `occurredAt` und funktioniert weiter; Analytics-Dashboards nutzen Aggregattabellen und bleiben funktionsfähig. Ein Rollback der Anwendung auf eine alte Version ist daher nur mit eingeschränktem Event-Tracking möglich; eine Rückkehr zum alten Schema mit historischen Werten erfordert eine Wiederherstellung aus Backup/PITR oder eine additive Neu-Anlage der Spalten ohne historische Werte.
6. **Welche Wiederherstellungsmaßnahmen sind erforderlich?** Vor der Migration: geprüftes Backup mit dokumentiertem SHA-256 (G-02), nachgewiesener Restore-Test (G-03), geklärte Schlüsselverwahrung (G-04), dokumentierte Betreiberfreigabe inklusive Ausnahme für die destruktive Migration und Wartungsfenster (G-07) sowie finales Runbook mit Abbruchkriterien (G-08). Für eine Wiederherstellung nach Datenverlust steht nur die Rücksicherung aus Backup bzw. Point-in-Time-Recovery zur Verfügung; ein bloßes Zurücknehmen der Migration stellt gelöschte Spaltenwerte nicht wieder her. Nach der Migration ist `db verify --strict` gegen den Contract-Marker auszuführen. Die Betreiberfreigabe bleibt ausdrücklich erforderlich.

## 10. Verbleibende Produktions-Gates

Alle Produktions-Gates bleiben **BLOCKED / offen**; Phase 2C hatte keinen Produktionszugriff und keine Produktionsfreigabe.

| Gate | Inhalt | Status | Begründung / Nachweis |
| --- | --- | --- | --- |
| G-01 | Aktueller Produktionsstand: Marker, Ledger-Anzahl, Schema-/Ledger-Abgleich (`db:status`, `db verify --strict`), Bekanntheit der Alt-Branch-Migration | **BLOCKED / NOT TESTED** | Kein Produktionszugriff; historische Angaben (Ledger 25, Marker `8a2e5add…`) nicht neu geprüft |
| G-02 | Aktuelles, geprüftes Backup vor der Migration, inklusive dokumentierter SHA-256 | **BLOCKED / NOT TESTED** | Kein Produktionszugriff; lokale Phase-2C-Läufe sind kein Produktionsbackup |
| G-03 | Nachgewiesener Restore-Test (Drill/Probe) mit Ergebnis | **BLOCKED / NOT TESTED** | Kein Produktionszugriff |
| G-04 | Schlüsselverwahrung: Backup-Schlüssel getrennt/offline, zwei Kopien, Zugriff geklärt | **BLOCKED / NOT TESTED** | Kein Produktionszugriff; Vorgabe in `DISASTER_RECOVERY_GUIDE.md:28-38,110-112` |
| G-05 | Vercel-Env-Prüfung: `DATABASE_URL_POOLED`, `DIRECT_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `CRON_SECRET` (Template enthält `CRON_SECRET` nicht) | **BLOCKED / NOT TESTED** | Keine Vercel-/Production-Env-Einsicht; Doku `PHASE_PLATFORM6_FINALIZATION_REPORT.md:141,219-221` |
| G-06 | Rechtlich geprüfte und freigegebene Dokumente (DB-Fassung mindestens Datenschutz/Impressum/Nutzungsbedingungen passend zu Migration 28) | **BLOCKED / NOT TESTED** | Keine Rechtsfreigabe; rechtliche Bewertung ist Betreiberaufgabe; `LEGAL_LAUNCH_CHECKLIST.md` |
| G-07 | Dokumentierte Betreiberfreigabe inklusive Ausnahme für die destruktive Migration 28 (B-05) und Wartungsfenster | **BLOCKED / NOT TESTED** | Keine Freigabe vorhanden; `DEPLOYMENT.md:335-337` |
| G-08 | Finales Migrations-/Recovery-Runbook: Reihenfolge 26–28, `--to 06df2836…`, Verify, Deploy-Kopplung, Monitoring, Abbruchkriterien, Rollback/PITR, Retention-Schedule-Prüfung, Ref-Advance | **BLOCKED / NOT TESTED** (lokal analysiert) | Runbook noch nicht als freigegebenes Betriebsdokument nachgewiesen |

Zusätzlich gilt: **NO-GO für die Ausführung der Produktionsmigration (einschließlich Migration 28)**, solange G-01 bis G-08 nicht dokumentiert erfüllt sind. Der Ref-Advance auf `06df2836…` bleibt Teil des Runbooks (G-08); Phase 2C hat nur `migrations/app/refs/db.json` lokal konsistent gesetzt und den Contract-Emit nachgewiesen.

## 11. Vollständige Liste aller geänderten Dateien

Von Phase 2C geändert oder neu erstellt (alle im Worktree `F:/Dev/webradio-website-phase1b`, Branch `feature/phase1b-rbac`, ohne Commit):

1. `src/lib/auth-service.ts` (geändert)
2. `src/lib/auth.ts` (geändert)
3. `src/lib/legal-document-service.ts` (geändert)
4. `src/lib/legal-template.ts` (geändert)
5. `src/lib/report-service.ts` (geändert)
6. `src/app/api/account/profile/route.ts` (geändert)
7. `src/app/api/account/password/route.ts` (geändert)
8. `src/app/api/account/sessions/route.ts` (geändert)
9. `migrations/app/refs/db.json` (geändert)
10. `src/lib/__tests__/legal-template.test.ts` (geändert)
11. `src/lib/__tests__/legal-lifecycle.integration.test.ts` (geändert)
12. `src/lib/__tests__/desktop-account-linking.integration.test.ts` (geändert)
13. `src/app/api/admin/radio-stations/__tests__/admin-api.test.ts` (geändert)
14. `src/app/api/__tests__/profile-route.test.ts` (geändert; Datei war bereits als Phase-2A-Neuanlage untracked)
15. `docs/PHASE2C_CORRECTION_REPORT.md` (neu, dieser Bericht)

Nicht geändert wurden insbesondere Migration 27/28 samt Snapshot, `.env`-Dateien, andere Worktrees, das Desktop-WebRadio-Repository, Contract-Artefakte (Emit-Hashes identisch) sowie die bestehenden Phase-2A-Änderungen (sie bleiben unverändert erhalten). Die bereits im Ausgangszustand geänderten Dateien außerhalb dieser Liste stammen aus Phase 2A/2B und wurden in Phase 2C nicht bearbeitet.

## 12. Empfehlung für den nächsten Schritt

1. **Keine Produktionsmigration jetzt.** Die Korrekturen B-01 (inklusive aller drei Session-Widerrufspfade), B-02, B-03, B-04, B-06 und B-10 sind umgesetzt und lokal geprüft; B-05 ist technisch bewertet, aber eine Betreiberentscheidung.
2. **Betreiber- und Rechtsgates schließen:** G-01 bis G-08 dokumentiert erfüllen, insbesondere G-07 (ausdrückliche Freigabe der destruktiven Migration 28 samt Wartungsfenster) und G-06 (rechtliche Freigabe der Rechtstexte). Erst danach das finale Runbook (G-08) freigeben und die Migration im genehmigten Fenster ausführen; vorher Backup (G-02), Restore-Test (G-03) und Schlüsselverwahrung (G-04) nachweisen.
3. **Deployment-Reihenfolge beachten:** Den geprüften Stand vollständig ausrollen (kein gemischter Betrieb mit alten Instanzen wegen B-10 und wegen der Spaltenkompatibilität). Migration 28 erst nach Code-Deployment und Verifikation der Retention/Schreibzugriffe anwenden; danach `db verify --strict` und Monitoring gemäß Runbook.
4. **B-07 nachholen:** Isolierte S3-Testumgebung (z. B. lokaler MinIO-/S3rver-Endpunkt) mit separaten Testzugangsdaten bereitstellen und `news-media-s3.integration.test.ts` ausführen; danach Testzugangsdaten und Test-Bucket entfernen.
5. **B-08/B-09 separat einplanen:** Die 188 i18n-Altlasten und der Jest-Open-Handle-Hinweis sind unverändert und wurden in Phase 2C bewusst nicht ausgeweitet. Eine globale i18n-Überarbeitung oder Phase 2D/3 wurde nicht begonnen.
6. **Übergabe:** Änderungen nicht committen, bevor ein reviewer den Bericht und den Diff geprüft hat; danach die Freigabe für Commit/PR separat einholen.
