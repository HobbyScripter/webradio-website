# Phase 2G – Mega-Acceptance-Bericht (Stand 2026-12-31)

**Worktree:** `F:/Dev/webradio-website-phase1b`  
**Branch:** `feature/phase1b-rbac`  
**Tatsächlich geprüfter HEAD:** `2738fdbdb3a058083fdff575eebd7be0b2d2ef89`  
**Grundlage:** Phase 2A–2F, Phase-3A-Produktionsmigrationsplan, erneuter Code-/Test-/Migrationslauf  
**Ergebnis:** **Phase 2G Technische Security Acceptance: CONDITIONAL GO. Produktionsmigration: NO-GO.**

## A. Ausgangszustand

- Worktree, Branch und HEAD waren wie erwartet; es wurde nur im Worktree `F:/Dev/webradio-website-phase1b` gearbeitet.
- Vorprüfung: **106 Git-Status-Einträge** (81 ` M`, 25 `??`). Nach Z-01/T-2 vor den Berichten: 109 (82 ` M`, 27 `??`). Mit den fünf neuen Phase-2G-Berichten: **114 Einträge** (82 ` M`, 32 `??`).
- `Pre_Changelog.md` fehlt weiterhin; es wurde keine Ersatzdatei erfunden. Bestehende Änderungen aus Phase 2A–2F wurden vollständig erhalten; keine Commits, kein Push, kein Merge, kein Deployment, keine Produktionsmigration, kein Produktionszugriff, keine Vercel-Änderung.
- Lokale isolierte Testumgebung: PostgreSQL 17.6 auf `127.0.0.1:55433` (Datenbanken `webradio_phase2g_test`, `webradio_phase2g_upgrade_test`, `webradio_phase2g_fresh_test`, `webradio_phase2g_compat_test`, später entfernt), lokaler S3-kompatibler Testserver `s3rver` auf `127.0.0.1:9123` (Testbucket `news-media-test`, Testschlüssel `S3RVER`, keine Produktionsdaten).

## B. Geprüfte Phase-2-Berichte

Gesichtet und als Ausgangsbehauptung (nicht als Nachweis) verwendet: `PHASE2A_CORRECTION_REPORT.md` (F-01…F-12), `PHASE2B_AUDIT_REPORT.md`, `PHASE2C_CORRECTION_REPORT.md`, `PHASE2D_AUDIT_REPORT.md`, `PHASE2E_TECHNICAL_ACCEPTANCE.md`, `PHASE2F_SECURITY_CORRECTION_REPORT.md`, `PHASE2F_REACCEPTANCE_REPORT.md`, `PHASE3A_PRODUCTION_MIGRATION_PLAN.md`, `MEGA_PHASE_ACCEPTANCE_REPORT.md`. Frühere PASS-Aussagen wurden nur übernommen, wo Code, Tests oder ein eigener Lauf sie stützten; nicht wiederholte Prüfungen sind als solche gekennzeichnet.

## C. Tatsächlich geänderte Dateien (Phase 2G)

- `src/lib/auth-service.ts` – Z-01: `authenticateUser` ohne Audit; `createDatabaseSession(..., options.auditLogin)` schreibt `USER_LOGIN` in derselben Transaktion wie die Session; `loginWithCredentials` aktiviert das Audit; Audit-Fehler rollt die Session zurück (fail closed).
- `src/lib/__tests__/db.integration.test.ts` – Z-01: Audit-Erwartung auf `loginWithCredentials` umgestellt.
- `src/lib/__tests__/account-credential-race.integration.test.ts` – Z-01: 0 `USER_LOGIN` bei abgelehnter Session, 1 nach frischem Login.
- `src/lib/__tests__/login-audit-consistency.integration.test.ts` – neu, 7 Z-01-Tests.
- `src/lib/__tests__/account-credential-db-failures.integration.test.ts` – neu, 12 T-2-Tests mit echten PostgreSQL-Fehlern.
- `src/lib/legal-template.ts` – B-03: bilinguale (DE/EN) Heuristik, Negationskontext, „betreibt/betrieben“- und Passivformen, mehrere Verantwortliche, Platzhalterformate, legitime Hosting-/Monitoring-Nennungen, Hinweis „Heuristik, keine Rechtsberatung“.
- `src/lib/__tests__/legal-template.test.ts` – B-03: zusätzliche Deutsch-/Englisch-, Negations-, Hosting-, Platzhalter-, Grenzfall- und Pflichtangaben-Tests.
- `docs/PHASE2G_RESTFINDINGS_REPORT.md`, `docs/PHASE2G_SECURITY_REACCEPTANCE.md`, `docs/PHASE2G_TECHNICAL_ACCEPTANCE.md`, `docs/PHASE2G_PRODUCTION_MIGRATION_PREFLIGHT.md`, `docs/PHASE2G_MEGA_ACCEPTANCE_REPORT.md` – neu.
- Keine Änderung an Migration 28, keine Löschung bestehender Änderungen, keine Änderung am Desktop-Repository oder an anderen Worktrees.

## D. Korrigierte Befunde

- **Z-01 (Niedrig): PASS/FIXED** – `USER_LOGIN` entsteht atomar mit der Session in einer Transaktion; fehlgeschlagene Session-/Audit-/Commit-Schreibvorgänge hinterlassen weder Session noch Erfolgs-Audit; falsche Credentials/stale Credentials schreiben kein Audit. Nachweis: 7/7 Z-01-Tests und Race-Suite-Assertions.
- **T-2 (Testgrenze): PASS/FIXED** – echte PostgreSQL-Fehler statt Service-Mock: Trigger-`RAISE EXCEPTION`, deferred Constraint-Trigger beim Commit, `pg_terminate_backend(pg_backend_pid())`, `statement_timeout`, Row-Lock + `lock_timeout`, TCP-Blackhole + `connectionTimeoutMillis=300`. Alle 12 Szenarien rollen vollständig zurück und erlauben einen sicheren Retry; Fehlerantworten und Logs enthalten keine Passwörter, Hashes, E-Mails, SQL- oder Verbindungsdaten.
- **B-03 (Mittel, heuristisch): PASS mit Restrisiko** – frühere FN („Vercel betreibt die Website“, „von Vercel betrieben“) und FP (Negation, „Website-Überwachung“, Hosting-Kontext) sind testbasiert geschlossen; Platzhalter und mehrere Verantwortliche werden erkannt. 14/14 Legal-Template-Tests, davon 45+21 Bestandsfälle und 29+38 neue Claim-/Hosting-Fälle. Der Validator bleibt ausdrücklich Heuristik und ersetzt keine Rechtsprüfung (G-06).
- **B-01c, M-1, N-1, N-2, T-1** – Phase-2F-Korrekturen bestehen unverändert; die vollständige Integration (inkl. Race-Suite mit 23 Tests und Desktop-Account-Linking) lief erneut grün. Keine neue Hoch-/Kritisch-Lücke in den geprüften Pfaden festgestellt.

## E. Offene Befunde

| ID | Schwere | Status | Kern |
| --- | --- | --- | --- |
| B-05 | Hoch (Gate) | **WARNING / offen** | Migration 28 ist destruktiv (6 Spalten-Drops); Datenverlust und Kompatibilität bewertet, aber nicht freigegeben/ausgeführt; ausdrückliche Datenverlustfreigabe (G-07) und Backup/Restore (G-02/G-03) fehlen. |
| G-01…G-08 | Prozess | **BLOCKED** | Kein Produktionszugriff, keine Produktionsfreigabe; alle acht Gates offen (Details Abschnitt M). |
| B-08 / I18N-01 | Niedrig | **WARNING** | i18n strict 188 Treffer/74 Dateien unverändert; alle 188 sind deutsche Hardcodes (185 UI-Texte, 3 deutsche Beispiel-URLs), kein neuer Phase-2G-Treffer. Account-Fehlercodes werden über `account-messages.ts` nur deutsch gerendert, nicht in 7 Sprachen. |
| B-09 | Niedrig | **WARNING** | Jest-Open-Handle-Hinweis im Standard-Integrationstestlauf weiterhin vorhanden; kein Nachweis eines Ressourcenlecks in diesem Lauf (kein `--detectOpenHandles` erneut ausgeführt). |
| Z-02 | Mittel (Doku) | **WARNING** | Historische Tabellenzahl „59 bei Ledger 25“ widerspricht lokalem Nachbau (76 Tabellen); G-01 muss den echten Produktionsbestand messen. |
| Z-03 | Niedrig (Doku) | **WARNING** | `Pre_Changelog.md` fehlt weiterhin. |
| S3-Grenzen | Niedrig | **NOT TESTED** (Teilpfade) | Fehlende Credentials sind als 503/Unit-Pfad abgedeckt; falsche Credentials, Timeout und Verbindungsfehler der S3-Implementierung wurden nicht separat in der S3-Suite ausgeführt (Code: Nicht-2xx → `UNAVAILABLE`; Netzwerkfehler nicht separat getestet). |

Bekannte, nicht neu verursachte Baseline: 13 ESLint-Warnungen; 16 erwartete „unexpected failure“-Build-Logzeilen durch Platzhalter-DB; 188 Strict-i18n-Treffer.

## F. Technische Begründung

- **Z-01:** Eine Session ohne Audit ist revisionsschutzrelevant; ein Audit ohne Session ist ein falsch-positives Erfolgsereignis. Die Transaktion koppelt beides und erzwingt fail-closed. Die NextAuth-Anbindung nutzt weiterhin `loginWithCredentials`; direkte Aufrufer von `authenticateUser` (z. B. Reauth-Prüfungen) schreiben kein Login-Audit.
- **T-2:** Die Tests injizieren Fehler in PostgreSQL selbst (Trigger, Commit-Constraint, Backend-Terminierung, Timeout, Row-Lock, TCP-Blackhole) und prüfen danach nicht nur HTTP 500, sondern den vollständigen DB-Zustand (Credential-Hash, Sessions, Tokens, Desktop-Geräte/-Sessions, Audit) sowie einen erfolgreichen Retry. Symmetrie: sowohl Passwort- als auch E-Mail-Pfad.
- **B-03:** Die Heuristik blockiert nur Aussagen, die Vercel als Verantwortlichen/Betreiber nennen, und respektiert Negation, Hosting-Kontext, „Website-Überwachung“, getrennte Sätze und mehrere Verantwortliche. Sie ist bewusst konservativ, dokumentiert ihre Grenzen und bleibt durch die manuelle redaktionelle/juristische Prüfung (G-06) kompensiert.
- **B-05:** Migration 28 entfernt sechs Spalten ohne Datenkopie. Der kompatible Pfad ist: neuer Code zuerst (schreibt nur 11 Spalten, alte Spalten haben Defaults), dann Migration 28 nach Backup und ausdrücklicher Datenverlustfreigabe. Ein Rollback der App nach 28 verliert Tracking (best effort), ein Daten-Rollback ist nur per Backup/PITR möglich.

## G. Testübersicht

| Prüfung | Ergebnis | Ausgeführt | Details | Blocker | Beleg |
| --- | --- | --- | --- | --- | --- |
| Unit-Tests `npm test` | PASS | ja | 133 Suiten, 1594 Tests, Exit 0, 23,0 s | – | vollständiger Lauf / p2g-unit.log |
| Integration `npm run test:integration` | PASS | ja | 22 Suiten, 356 Tests, 0 übersprungen, Exit 0, 157,5 s | – | p2g-integration.log |
| Race-Suite | PASS | ja (in Integration) | 23 deterministische Tests | – | `account-credential-race.integration.test.ts` |
| Z-01 Login-Audit | PASS | ja | 7/7; Session+Audit atomar, fail closed | – | `login-audit-consistency.integration.test.ts` |
| T-2 echte DB-Fehler | PASS | ja | 12/12; Rollback + sicherer Retry | – | `account-credential-db-failures.integration.test.ts` |
| S3 | PASS | ja | 6/6 gegen lokalen s3rver, 0 übersprungen | – | `news-media-s3.integration.test.ts` |
| S3-Negativpfade | NOT TESTED | nein | falsche Credentials/Timeout/Netzwerk nicht separat; Konfigfehler als 503 abgedeckt | keine Negativ-Suite | Code-Review |
| Legal-Validator B-03 | PASS | ja | 14/14; 45+21 Bestand, 29+38 neue Fälle, Matrix im Restfindings-Report | G-06 Rechtsprüfung | `legal-template.test.ts` |
| Legal Unit / Lifecycle | PASS | ja | 26 Unit, 16 Lifecycle | G-06 | Jest-Ausgabe |
| RBAC / Permission Overrides | PASS | ja | RBAC-, Override- und Admin-Grenztests grün | – | Jest-Ausgabe |
| Reauth N-1 | PASS | ja | Session-ID-Bindung, Tests grün | – | Integration |
| Desktop-Account-Linking | PASS | ja | Linking/Widerruf/Token-Invalidierung grün | – | Jest-Ausgabe |
| Audit-Log | PASS | ja | Z-01/T-2 + Bestandstests; keine Secrets in Fehlern/Logs | – | Jest-Ausgabe |
| Typecheck | PASS | ja | Exit 0 | – | `npm run type-check` |
| ESLint | PASS | ja | 0 Fehler, 13 Baseline-Warnungen, Exit 0 | – | p2g-lint.log |
| ESLint-Baseline-Warnungen | BASELINE | ja | 13 unveränderte Warnungen | – | p2g-lint.log |
| i18n normal | PASS | ja | 7 Sprachen × 1077 Keys vollständig, Exit 0 | – | p2g-i18n-normal.log |
| i18n strict | WARNING | ja | Exit 1, 188 Treffer/74 Dateien, unveränderte Baseline | B-08/I18N-01 | p2g-i18n-strict.log |
| Contract-Emit | PASS | ja | Exit 0; Hashes unverändert | – | p2g-contract-emit.log |
| Fresh Migration | PASS | ja | 28 Migrationen/476 Operationen/81 Tabellen, Strict Verify Exit 0 | – | Migrationslog |
| Upgrade Migration | PASS | ja | 27/470 → 1/6 (Migration 28), Strict Verify Exit 0 | – | Migrationslog |
| Strict Verify | PASS | ja | Fresh + Upgrade Exit 0, Marker/Schema = Contract | – | `npm run db:verify -- --strict` |
| B-05 Datenverlustsimulation | PASS | ja | 1200 Zeilen, 6 Drops, 300 mit Individualwerten, 36.345 Bytes, Retained-Checksum stabil | Ausführung: G-07 | p2g-b05-*.txt |
| Isolierter Production-Build | PASS | ja | Temp-Kopie ohne `.env*`, `npm ci` Exit 0, Build Exit 0, 920/920 Seiten, 16 Baseline-Logzeilen | – | p2g-build.log |
| `git diff --check` | PASS | ja | Exit 0 | – | Worktree |
| Produktions-Gates G-01…G-08 | BLOCKED | nein (Statusprüfung) | kein Produktionszugriff/-freigabe | G-01…G-08 | Preflight-Report |
| Produktionsmigration 28 | BLOCKED | nein | nicht ausgeführt; NO-GO | G-01…G-08 | Preflight-Report |
| Jest-Open-Handle-Hinweis | WARNING | ja (beobachtet) | Hinweis nach Integration, Exit 0, kein Lecknachweis | B-09 | p2g-integration.log |
| `Pre_Changelog.md` fehlt | WARNING | ja (Prüfung) | nicht erfunden | Z-03 | Git-Status |

Hinweis: Jede Prüfung hat genau einen Status. Baseline-Warnungen und offene Punkte sind separat ausgewiesen. Der unabhängige Prüfer wiederholte 48 Integrationstests (Z-01, T-2, Race, S3) und Typecheck; die Voll-Suiten sind über eigene Logs belegt (Abschnitt P).

## H. Migrationsergebnisse

- Fresh: 28 Migrationen, 476 Operationen, 81 Tabellen, Marker `06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f`; Strict Verify Exit 0.
- Upgrade: Ausgangs-DB auf Migration 27 (`20261227T1611_download_events`, 27/470); danach 1 Migration/6 destruktive Operationen (Migration 28); Strict Verify Exit 0.
- B-05-Simulation auf Upgrade-DB: 1200 Zeilen vor/nach identisch, Retained-Checksum `3fd3587be209df10424827af57685860` vor/nach identisch, 17→11 Spalten, 5 Indizes unverändert, 6 Spalten entfernt. Verlust im Fixture: 300 Zeilen mit mindestens einem Individualwert; `browser`, `browserVersion`, `countryCode`, `deviceClass`, `os` je 300 Nicht-Default-Werte, `referrerHost` 200 nicht-leer (100 `github.com`, 100 `google.com`); 36.345 Bytes entfernte Nutzlast. Produktionsbestand N ist ohne G-01 unbekannt.
- Kompatibilität: Neuer Code (11 Spalten) schreibt auf Schema 27 erfolgreich und erhält Defaults (`unknown`/`XX`/leer); alter Code (17 Spalten) scheitert auf Schema 28 mit `column "os" of relation "DownloadEvent" does not exist` (Probe in Transaktion zurückgerollt, 0 Zeilen). Reihenfolge: neuer Code → Migration 28 → Verify.

## I. Contract-Hashes

- `storageHash`: `06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f`
- `profileHash`: `3916f444a8a17ad749191acf9e08dad97d1a327b88c2f1d45d12f240296aa8b2`
- `executionHash`: `e79f39b356c933f31de7caf0bfd9ad2d84575a37b7d4c6cc41ef322fe3fda61c`
- `migrations/app/refs/db.json`: `hash` = `06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f`; Contract-Emit bestätigte alle drei Hashes unverändert.

## J. i18n-Ergebnisse

7 Sprachen (de/en/nl/fr/es/it/pl) × 1077 Keys vollständig, keine fehlenden/überzähligen Keys. Normal-Audit Exit 0. Strict-Audit Exit 1 mit 188 Treffern in 74 Dateien. Vollständige manuelle Klassifikation: 188 deutsche UI-Hardcodes (185 UI-Texte + 3 deutsche Beispiel-/Platzhalter-URLs), keine bewusst locale-unabhängigen False Positives; Verteilung u. a. Admin 63, Public/Other 35, News 29, Developer 23, Account 17, SystemAdmin 11, Auth 5, Legal 5. Gegenüber Phase 2F unverändert (kein neuer Treffer durch Z-01/T-2/B-03). Offener Punkt: `account-messages.ts` liefert deutsche Account-Fehlermeldungen (u. a. `ACCOUNT_STATE_CHANGED`, `SESSION_INVALIDATED`, `EMAIL_EXISTS`) auch in anderssprachigen Locales; Legal Translation Notices sind in den 7 Sprachen vorhanden (bestehende Tests grün). Die vollständige Trefferliste steht im Anhang von `PHASE2G_RESTFINDINGS_REPORT.md`.

## K. S3-Status

Die zuvor übersprungene S3-Suite lief in einer isolierten lokalen `s3rver`-Instanz (`127.0.0.1:9123`, Testbucket `news-media-test`) mit Testschlüsseln `S3RVER` und ohne Produktionsobjekte/-secrets. **6/6 Tests PASS** (JPEG-Upload → WebP + Abruf, Ablehnung nicht unterstützter Dateien, zu kleines Bild, privates Draft-Bild/Verstecken nach Archivierung, Schutz verwendeter Bilder vor Löschung, Objektlöschung nach Artikel-/Bildlöschung). Der Lauf ist Teil der 22 Integrationssuiten/356 Tests. Cleanup: Testobjekte und temporärer S3-Server/Ordner werden nach Abschluss entfernt. Nicht separat ausgeführt: falsche Credentials, Timeout- und Verbindungsfehler (NOT TESTED, niedriges Restrisiko); fehlende Speicherkonfiguration ist über Unit-/Routentests als 503 abgedeckt.

## L. Rollback-Nachweise

- **Z-01:** Session-Rollback bei Audit-/Session-/Commit-Fehler testseitig nachgewiesen; Retry erzeugt genau eine Session und ein Audit.
- **T-2:** Vollständiger Transaktions-Rollback für Passwort- und E-Mail-Pfad bei Audit-, Token-, Session-, Desktop-, Credential-, Commit-, Verbindungsabbruch-, Statement-Timeout- und Lock-Timeout-Fehlern; Zustand vor dem Fehler bleibt erhalten, Retry aktiviert die Änderung atomar. Connection-Timeout schlägt vor jeder Transaktion sauber fehl; danach sicherer Retry.
- **B-05/Migration 28:** Kein Down-Migration-/Rollback-Skript vorhanden (Prisma-Vorwärtsmigration). Daten-Rollback nur per Backup/PITR (G-02/G-03/G-04); App-Rollback auf alten Code nach 28 lässt Download-Tracking-Inserts fehlschlagen (best effort, Download-Redirect bleibt), bis Spalten manuell wiederhergestellt oder Code zurückgerollt ist. Kein Produktions-Rollback ausgeführt.

## M. Produktions-Gates (alle BLOCKED)

| Gate | Status | Konkrete Ursache | Benötigter Nachweis |
| --- | --- | --- | --- |
| G-01 Produktionsstand | BLOCKED | Kein Produktionszugriff/-berechtigung; lokale `.env.vercel.production` enthält nur Schlüsselnamen ohne Werte; historische Angaben (Ledger 25, Marker `8a2e5add…`, 59 Tabellen) sind widersprüchlich/ungesichert (Z-02). | Read-only-Produktionsabfrage: `migration status`, Marker, Ledger, Tabellen-/Schema-Abgleich, DownloadEvent-Zeilen/-Spalten (17 vs. 11), LegalDocument-Bestand, Bekanntheit des Alt-Zweigs; Zeitstempel. |
| G-02 Produktionsbackup | BLOCKED | Kein Produktionsbackup ohne ausdrückliche Freigabe; keines vorhanden/geprüft. | Frisches vollständiges Backup vor Migration mit Zeitpunkt, Umfang, Speicherort. |
| G-03 Backup-Verifikation | BLOCKED | Kein Backup, daher kein SHA-256 und kein Restore-Test. | Dokumentierter SHA-256 und erfolgreicher Restore in isolierter Umgebung mit Datenstichproben. |
| G-04 Schlüsselverwahrung | BLOCKED | Keine Schlüsselverwahrungsentscheidung; DPAPI CurrentUser allein ist keine ausreichende Disaster-Recovery-Lösung (unabhängige Verwahrung/Notfallzugriff fehlt; vgl. `DISASTER_RECOVERY_GUIDE.md`). | Zwei unabhängige/offline Kopien, Zugriffsregelung, Notfallzugriff, dokumentierter Wiederherstellungstest. |
| G-05 Vercel-Umgebung | BLOCKED | Keine Vercel-/Produktionseinsicht; keine Vercel-Verlinkung; Werte nicht gelesen; lokale Schlüsselnamen `DATABASE_URL_POOLED`, `DIRECT_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET`; `CRON_SECRET` fehlt in dieser lokalen Liste (in `.env.example` vorhanden). | Read-only-Statusprüfung ohne Secret-Ausgabe: Vorhandensein/Gültigkeit von `NEXTAUTH_URL`, `CRON_SECRET`, Auth-Konfiguration, Storage/S3/Blob, DB-Verbindungen, E-Mail/GitHub/weitere benötigte Variablen. |
| G-06 Legal-Status | BLOCKED | Keine juristische Prüfung/Veröffentlichungsfreigabe; Produktionsdatenbank-Legalstand unbekannt; Download-Tracking/Retention, AdPlacement/Advertising, E-Mail, Übersetzungen und Verantwortlichenangaben nicht gegen Produktion geprüft; Validator ist nur Heuristik. | Veröffentlichte Datenschutzerklärung/Impressum/Nutzungsbedingungen passend zu Code und Migration 28; dokumentierte Rechtsprüfung und Betreiberfreigabe; Übersetzungs-/Consent-Status. |
| G-07 Migrations-/Datenverlustfreigabe | BLOCKED | Keine ausdrückliche Freigabe für Migrationen 26–28; keine Datenverlust-/Policy-Ausnahmefreigabe für destruktive Migration 28; kein freigegebenes Wartungsfenster. | Schriftliche Freigaben je Migration, separate Datenverlustfreigabe mit N aus G-01, Policy-Ausnahme, Wartungsfenster. |
| G-08 Runbook | BLOCKED | `PHASE3A_PRODUCTION_MIGRATION_PLAN.md` existiert als Entwurf, ist aber nicht als freigegebenes Betriebs-Runbook nachgewiesen. | Freigegebenes Runbook: Reihenfolge 26–28, `--to 06df2836…`, Verify, Deploy-Kopplung, Monitoring, Abbruchkriterien, Rollback/PITR, Retention-Schedule-Prüfung, Ref-Advance, Verantwortliche. |

## N. Legal-Status

Lokale Rechtstext-Templates, Versionierung, Audit, manuelles Publish und Consent-Lifecycle sind vorhanden und getestet (Legal Lifecycle 16/16; Unit 26/26; Validator 14/14). Der Validator blockiert fremde Verantwortlichen-Angaben (auch DE/EN, „betreibt/betrieben“, mehrere Verantwortliche, Negation korrekt) und generische Platzhalter, lässt legitime Hosting-/Monitoring-Nennungen zu und ist als Heuristik ohne Rechtsberatungsanspruch dokumentiert. **Offen (G-06):** veröffentlichte Produktionsdokumente, Verantwortlichen-/Betreiberangaben, Download-Tracking-/Retention-/Advertising-/E-Mail-Angaben, Übersetzungen, juristische Prüfung und Freigaben sind nicht geprüft/nicht freigegeben. Keine automatische Veröffentlichung oder Rechtsfreigabe durch Phase 2G.

## O. Datenverlustbewertung (B-05)

Migration 28 entfernt `browser`, `browserVersion`, `countryCode`, `deviceClass`, `os`, `referrerHost` aus `DownloadEvent` (6 destruktive `dropColumn`, keine Kopie, kein Down-Pfad). Zweck der Spalten war geräte-/herkunftsbezogenes Download-Tracking; die Datenminimierung entfernt sie bewusst. Lokale Fixture-Simulation (1200 Zeilen): 300 Zeilen mit mindestens einem Individualwert; 300 Nicht-Default-Werte je der ersten fünf Spalten; 200 nicht-leere Referrer (100 github.com, 100 google.com); 36.345 Bytes Nutzlast; 900 Zeilen nur Default/leer. Alle 1200 Zeilen und die übrigen 11 Spalten bleiben erhalten (Retained-Checksum identisch), 5 Indizes unverändert, `WebsiteDownloadStat`/`WebsiteDownloadRequestDaily` von der Migration nicht verändert. Produktionsumfang N und tatsächliche Verteilung sind ohne G-01 unbekannt und nicht quantifizierbar. **Datenverlust ist unvermeidbar, wenn 28 ausgeführt wird**; erforderlich ist eine separate ausdrückliche Freigabe (G-07) nach Backup/Restore-Nachweis (G-02/G-03) und Betreiberentscheidung zur Policy-Ausnahme. Empfohlener Pfad: neuer Code zuerst, dann Backup, Freigabe, 28, Verify (Details `PHASE2G_PRODUCTION_MIGRATION_PREFLIGHT.md`).

## P. Unabhängige Prüfergebnisse

Die einmalige unabhängige Nachprüfung wurde mit `freebuff-auditor` (allein, read-only, ohne Änderungen) gegen HEAD `2738fdbdb3a058083fdff575eebd7be0b2d2ef89` durchgeführt. Urteil: **GRÜN mit kleinen Doku-Auflagen**; **CONDITIONAL GO** und **Produktionsmigration NO-GO** sind haltbar, keine offenen kritischen/hohen Code-Befunde. Der Prüfer las die kritischen Pfade selbst und führte 48 Integrationstests erneut aus (7 Z-01, 12 T-2, 23 Race, 6 S3) – 48/48 PASS in 76,4 s; Typecheck Exit 0; Legal-Validator 14/14 PASS; Fresh-/Upgrade-Verify Exit 0; 28 Ledger-Einträge, 81 Tabellen, 11 Spalten/5 Indizes, Checksum `3fd3587be…` stabil; i18n strict 188/74 bestätigt; G-01…G-08 zu Recht BLOCKED; keine Secrets in Berichten. Die Voll-Suiten (133/1594 Unit, 22/356 Integration) wurden vom Prüfer nicht erneut komplett ausgeführt, sondern über die vorhandenen Logs und Zählwerte abgeglichen. Vom Prüfer benannte Doku-Mängel (P-Platzhalter, fehlende B-03-Matrix, unvollständiger Migrationsbefehl, fehlende Empfehlungsspalte, MEGA-Tabellenformat) wurden nach dem Audit umgesetzt; keine zweite Prüfung.

## Q. Restrisiken

- **B-05/G-01/G-07:** Destruktive Migration 28 mit unbekanntem Produktionsumfang und unwiederbringlichem Verlust der sechs Spaltenwerte; ohne explizite Freigabe und Backup/Restore bleibt Migration NO-GO.
- **G-01…G-08:** Produktionsstand, Backup, Restore, Schlüsselverwahrung, Vercel-Env, Legal- und Migrationsfreigaben sowie Runbook sind nicht nachgewiesen; DPAPI CurrentUser allein genügt nicht.
- **B-03/G-06:** Heuristik kann weiterhin FN/FP haben; juristische Prüfung und Betreiberfreigabe der Rechtstexte bleiben zwingend.
- **B-08/I18N-01:** 188 deutsche Hardcodes (Baseline) und deutsche Account-Fehlermeldungen in allen Locales; kein Sicherheitsbruch, aber Lokalisierungslücke.
- **B-09:** Open-Handle-Hinweis im Standard-Integrationstestlauf; Teardown-Restrisiko niedrig, nicht als Leck nachgewiesen.
- **S3:** Lokaler `s3rver` belegt die sechs S3-Tests, nicht Produktionsbuckets; falsche Credentials/Timeout/Netzwerkfehler der S3-Implementierung sind nicht separat getestet; Produktion muss Storage-Konfiguration und Zugriffsschutz separat prüfen (G-05).
- **Z-02/Z-03:** Dokumentationsdrift (Tabellenzahl, fehlendes `Pre_Changelog.md`).
- **Produktion:** Kein Deployment, kein Laufzeit-Smoke, keine Last-/Penetrationstests, keine Rechtsprüfung, keine Produktionsdatenbankprüfung; technische Tests sind keine Produktionsfreigabe.

## R. Empfohlene nächste Phase

**Phase 2H – Produktions-Gate- und Freigabephase (read-only zuerst):** G-01 read-only Produktionsstand erfassen und Z-02 korrigieren; G-02/G-03 Backup + SHA-256 + isolierter Restore-Drill; G-04 Schlüsselverwahrung/Notfallzugriff mit unabhängiger Kopie klären; G-05 Vercel-Env-Status ohne Secret-Ausgabe prüfen (inkl. `CRON_SECRET`, `NEXTAUTH_URL`, Storage, DB, E-Mail); G-06 Legal-Texte juristisch prüfen und Betreiberfreigabe einholen; G-07 explizite Freigaben inkl. Datenverlust-/Policy-Ausnahme für 28; G-08 Runbook freigeben. Danach erst: neuer Code deployen (11-Spalten-Tracking), Wartungsfenster, Migration 28, Strict Verify, Smoke, Monitoring, Retention-Schedule prüfen. Parallel niedrige i18n-/Account-Meldungs- und S3-Negativtest-Lücken in einer Folgephase schließen; `Pre_Changelog.md` klären.

## S. Entscheidung

- **Phase 2G Technische Security Acceptance: CONDITIONAL GO.** Kritische/Hoch-Befunde (B-01c) sind geschlossen; Z-01, T-2, B-03-Härtung und S3-Nachweis sind erbracht; verbleibende Punkte sind klar abgegrenzte Produktions-/Prozessnachweise und niedrige Baseline-/Restrisiken.
- **Produktionsmigration: NO-GO.** Solange G-01 bis G-08 nicht vollständig geschlossen, nachweislich geprüft und ausdrücklich freigegeben sind, bleibt die Produktionsmigration unabhängig von Phase 2G NO-GO. Es wurde **keine** Produktionsmigration, kein Backup und kein Deployment ausgeführt.

## Anhang: Unabhängige Prüfung

Einmalige Prüfung durch `freebuff-auditor` am 2026-12-31 gegen HEAD `2738fdbdb3a058083fdff575eebd7be0b2d2ef89`: GRÜN mit Doku-Auflagen; 48/48 selbst ausgeführte Integrationstests PASS; Details Abschnitt P. Nach dem Audit nur Dokumentationskorrekturen, keine Codeänderung, kein zweites Audit.
