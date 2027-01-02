# Phase 2D – Unabhängiger Nach-Audit (Stand 2026-12-30)

> **Historischer Prüfstand (vor 2026-12-21):** Dieses Dokument beschreibt einen früheren Stand ohne Produktionszugriff. Die Produktion steht seit 2026-12-21T14:49:38.285Z auf **Ledger 26** (Migration 26 angewendet; PR #10/Deployment `058ed9e`). Aussagen wie „Migration 26–28 ausstehend“ gelten nur für den damaligen Prüfstand; ausstehend sind 27 und 28. Aktueller Stand: `docs/PHASE3C_BLOCKER_RESOLUTION_AND_GITHUB_PR_REPORT.md`.

**Repository:** `F:/Dev/webradio-website-phase1b`  
**Branch:** `feature/phase1b-rbac`  
**HEAD:** `2738fdbdb3a058083fdff575eebd7be0b2d2ef89`  
**Gegenstand:** Unabhängige Prüfung der Phase-2C-Korrekturen B-01 bis B-10 an Code, Tests und Datenbank.  
**Ergebnis:** **NO-GO für die technische Abnahme** wegen eines reproduzierten Hoch-Befunds (B-01c) sowie offener Blocker B-07 und G-01 bis G-08.

## 1. Auftrag, Umfang, Grenzen und Methodik

- Geprüft wurden der tatsächliche Code, die Tests, die Migrationskette, die lokale Datenbank (temporärer PostgreSQL-18.4-Cluster, `127.0.0.1:55433`) und der isolierte Production-Build. Der Phase-2C-Bericht wurde nur als Ausgangsbehauptung behandelt, nicht als Nachweis.
- Keine Produktionsdatenbank, kein produktives S3, kein Deployment, keine Vercel-Änderung, kein Commit/Push/Merge. Keine Secrets ausgegeben. Keine Quellcodeänderung während Phase 2D; einzige neue Datei ist dieser Bericht.
- B-01c wurde mit zwei deterministischen, temporären Integrationstests gegen echte PostgreSQL-Daten reproduziert. Die Testdateien wurden nach dem Lauf entfernt und sind nicht im Repository; Ablauf und Ausgaben sind in Abschnitt 5 dokumentiert.
- Datenbankläufe: frische DB (`28 Migrationen / 476 Operationen`), DB bis Ledger 27 (frisch migriert: `27/470`), danach Upgrade 27→28 (`1/6`), Ledger-25-Simulation (`25/435`, Marker `8a2e5add…`) und Test-DB für alle Integrationstests.
- `Pre_Changelog.md` ist im Repository nicht vorhanden (auch nicht in `git ls-files`). Es wurde nichts erfunden (Befund Z-03).

## 2. Ausgangszustand

| Prüfpunkt | Befund |
| --- | --- |
| Git-Status zu Beginn | 67 verfolgte geänderte Dateien (` M`), 0 gestagt, 16 nicht verfolgte Einträge; unverändert gegenüber Phase-2C-Abschluss |
| Berichte | `docs/PHASE2A_CORRECTION_REPORT.md`, `docs/PHASE2B_AUDIT_REPORT.md`, `docs/PHASE2C_CORRECTION_REPORT.md` vorhanden |
| Testbaseline Phase 2B | Unit 133 Suiten / 1584 Tests; Integration 18 Suiten bestanden, 1 übersprungen, 295 bestanden / 6 übersprungen |
| Testbaseline Phase 2C | Unit 133 / 1589; Integration 18/1 Suiten, 308 bestanden / 6 übersprungen; Lint 13 Warnungen; i18n strict 188/74; Build 920/920 |
| S3-Testumgebung | Keine `S3_TEST_*`-Variablen in Shell oder `.env*`-Dateien; Suite wird übersprungen |
| Arbeitsbaum | Vorhandene 67 Änderungen und 16 untracked Einträge blieben unangetastet |

## 3. Befunde im Einzelnen

### B-01a – Login-Session-Erstellung mit Credential-Fingerabdruck: PASS

- **ID / Schweregrad / Status:** B-01a / Niedrig (Restrisiko) / **PASS**
- **Datei und Zeile:** `src/lib/auth-service.ts:333` (`credentialFingerprintFor`, SHA-256 über `email + "\n" + passwordHash`), `:388` (Fingerabdruck im Rückgabewert), `:397` (`createDatabaseSession`), `:411` (`forNoKeyUpdate()` auf der Benutzerzeile innerhalb der Session-Transaktion), `:420–428` (Vergleich mit `expectedCredential`, sonst `InvalidCredentialsError`), `:452` (`loginWithCredentials`); `src/lib/auth.ts:21,176,195` (NextAuth-`authorize` nutzt `loginWithCredentials`).
- **Technische Begründung:** Die Passwortprüfung und die Session-Erstellung sind über den Fingerabdruck des geprüften Credential-Zustands verbunden. Ändern sich E-Mail oder Passwort-Hash zwischen Authentifizierung und Session-Insert, schlägt der Vergleich unter der Zeilensperre fehl und es wird keine Session eingefügt. `createDatabaseSession` wird im Produktionscode ausschließlich von `loginWithCredentials` aufgerufen (einziger weiterer Aufrufer ist `src/test-support/reauth.ts:21`).
- **Testnachweis:** B-01-Integrationstests `src/lib/__tests__/desktop-account-linking.integration.test.ts:1291` (6 Tests) und die erweiterten Bestandstests liefen in der gezielten Suite (`2 Suiten, 48 Tests, Exit 0`) und der vollständigen Integration (`308 bestanden, 6 übersprungen, Exit 0`). Der Test widerlegt eine Session-Erstellung mit vor dem E-Mail-Wechsel geprüftem Fingerabdruck und prüft parallele/wiederholte Logins (3 Runden).
- **Risiko:** Gering: Der Schutz gilt für den NextAuth-Loginpfad. Ein künftiger Aufrufer, der `authenticateUser` und `createDatabaseSession` ohne `expectedCredential` kombiniert, hätte wieder den alten Race; das ist kommentiert und getestet.
- **Erforderliche Maßnahme:** Keine für B-01a. Der optionale Parameter bleibt nur für Test-Support/Reauth-Helfer zulässig; neue Loginpfade müssen `loginWithCredentials` verwenden.

### B-01b – Session-Widerruf und Reichweite von `deleteAll()`: PASS

- **ID / Schweregrad / Status:** B-01b / Niedrig / **PASS**
- **Datei und Zeile:** `src/app/api/account/profile/route.ts:164–167` (`Session.where(and(userId.eq(...), not(id.eq(currentSessionId)))).deleteAll()`), `src/app/api/account/password/route.ts:117–120` (gleicher Filter), `src/app/api/account/sessions/route.ts:65–70` (gleicher Filter); ferner `src/lib/account-suspension.ts:202`, `src/lib/auth-service.ts:797`, `src/lib/auth-tokens.ts:182`, `src/lib/system-admin.ts:115` (jeweils `Session.where({ userId }).deleteAll()`); Desktop-Widerruf über `src/lib/desktop/revocation-core.ts:33–85` (`updateAll` mit `userId`, `revokedAt: null` bzw. Status `PENDING`/`APPROVED`).
- **Technische Begründung:** Alle Session-Löschungen mit Filter verwenden `.deleteAll()`. Die drei Account-Routen löschen ausschließlich Websessions desselben Benutzers außer der aktuellen Session; die aktuelle Session bleibt bestehen und ihr Token-Hash wird rotiert. Kontosperre, Rollenwechsel, Passwort-Reset, System-Admin-Bootstrap/Recovery löschen alle Sessions des betroffenen Benutzers (beabsichtigt). Einzelne Session-Löschungen nutzen `.delete()` nur mit eindeutigem Primärschlüssel (`id`). Desktop-Sessions/-Geräte werden per `updateAll` widerrufen, nicht gelöscht.
- **Testnachweis:** Die drei Bestandstests in `desktop-account-linking.integration.test.ts:667,726,1150` prüfen jetzt jeweils zwei weitere Websessions und die aktuelle Session; alle 48 gezielten Integrationstests bestanden. Ein Fall mit einem zweiten Benutzerkonto wird nicht explizit getestet; der Filter enthält aber `userId.eq(...)`, sodass fremde Konten ausgeschlossen sind.
- **Risiko:** Gering; keine ungewollte Löschung fremder oder der aktuellen Session im Code erkennbar.
- **Erforderliche Maßnahme:** Keine. Künftige Löschfilter auf Session-Tabellen nur mit `.deleteAll()` und explizitem Benutzer-/Ausnahmefilter.

### B-01c – Parallele Credential-Änderungen verwenden veralteten Authentifizierungszustand: FAIL (Hoch)

- **ID / Schweregrad / Status:** B-01c / **Hoch** / **FAIL**
- **Datei und Zeile:** `src/app/api/account/password/route.ts:66–132` (Passwortprüfung `:72` und `hashPassword` `:104` außerhalb der Transaktion; ab `:108` UPDATE `User.passwordHash` ohne erneute Prüfung von Session oder Credential-Zustand); `src/app/api/account/profile/route.ts:107–161` (Passwortprüfung `:108`, danach Transaktion `:139` mit UPDATE von E-Mail/Profil `:140` ohne erneute Session-/Passwortprüfung); gleichartig ohne Revalidierung innerhalb der Transaktion: `src/app/api/account/sessions/route.ts:52–78` und `src/app/api/account/sessions/[sessionId]/route.ts:39–54`.
- **Technische Begründung:** `getServerAuthSession()` validiert Session und Rolle nur am Anfang des Requests. Passwort- und Profil-Route prüfen das aktuelle Passwort danach gegen den außerhalb der Transaktion gelesenen Hash und schreiben anschließend in einer Transaktion, ohne die Benutzerzeile zu sperren, die Session erneut zu prüfen oder den geprüften Credential-Zustand zu vergleichen. Eine parallele Passwortänderung (oder ein Session-Widerruf) kann daher zwischen Prüfung und Commit liegen. Der bereits authentifizierte Request schreibt danach mit veraltetem Zustand weiter: Er überschreibt das neue Passwort bzw. die E-Mail, löscht die neue Session des Opfers und rotiert eine nicht mehr existierende Session (Update mit 0 betroffenen Zeilen wird nicht geprüft). Die Phase-2C-Korrektur schützt nur die Login-Session-Erstellung, nicht diese Credential-Änderungsrouten.
- **Testnachweis (reproduzierbar):** Zwei temporäre Integrationstests ( Jest, echte PostgreSQL-Testdatenbank, `getServerAuthSession` wie in den Bestandstests gemockt, eine kontrollierte Barriere in `hashPassword` bzw. `verifyPassword`; Testdateien nach dem Lauf entfernt, Status unverändert):
  1. **Passwort-Race:** Benutzer mit zwei Websessions A und B. Request A (Session A) prüft das alte Passwort und pausiert in `hashPassword`. Request B (Session B) ändert das Passwort auf `VictimNew`, rotiert Session B und löscht Session A (`sessionAExistedAfterVictim=false`). Danach wird A freigegeben. Beobachtete Ausgabe: `{"victimStatus":200,"attackerStatus":200,"sessionAExistedAfterVictim":false,"finalSessionA":false,"finalSessionB":false,"oldPasswordStillValid":false,"attackerPasswordValid":true,"victimPasswordValid":false,"loginWithAttackerPassword":true}`. Request A überschreibt also das neue Passwort und löscht Session B; ein Login mit dem von A gesetzten Passwort ist erfolgreich.
  2. **E-Mail-Race:** Request A (Session A) startet eine E-Mail-Änderung, prüft das alte Passwort und pausiert in `verifyPassword`. Request B (Session B) ändert das Passwort und löscht Session A (`sessionAExistedAfterVictim=false`). Danach wird A freigegeben. Beobachtete Ausgabe: `{"victimStatus":200,"attackerStatus":200,"sessionAExistedAfterVictim":false,"finalEmail":true,"finalSessionA":false,"finalSessionB":false,"loginWithVictimPasswordAtAttackerEmail":true}`. Die E-Mail wird trotz widerrufener Session auf die Angreiferadresse geändert; ein Login mit dem Opfer-Passwort auf die neue Adresse funktioniert.
- **Reproduktionsskizze:** Benutzer mit bekanntem alten Passwort und zwei gültigen Websessions anlegen; `getServerAuthSession` sequenziell Session A, dann Session B liefern; `hashPassword` (Fall 1) bzw. `verifyPassword` (Fall 2) für den ersten Request an einer Promise-Barriere warten lassen; währenddessen den zweiten Request vollständig ausführen; Barriere freigeben; Ergebnisse wie oben prüfen. Die Tests benötigen keine Änderung am Anwendungscode.
- **Risiko:** **Hoch:** Ein Angreifer mit Kenntnis des alten Passworts und einer zum Request-Start gültigen Session kann eine Passwortänderung oder Session-Widerrufung des Opfers durch einen bereits laufenden Request rückgängig machen und das Konto weiter übernehmen (Passwort überschreiben oder E-Mail auf eine Angreiferadresse umstellen und danach das neue Passwort nutzen). Voraussetzung ist ein paralleler, bereits angelaufener Request; die Barriere zeigt das deterministische Zeitfenster. Die Race ist mit dem vorhandenen Code reproduzierbar und wird von den bestehenden Tests nicht abgedeckt.
- **Erforderliche Maßnahme (vor technischer Abnahme, in Phase 2D nicht umgesetzt):** In Passwort-, Profil- und Session-Widerrufsrouten die Benutzerzeile innerhalb der Transaktion per `FOR NO KEY UPDATE` sperren und dort (a) die aktuelle Session erneut laden und gegen die Request-Session prüfen, (b) den geprüften Credential-Zustand (Fingerabdruck aus `auth-service` oder erneute Hash-Prüfung gegen die gesperrte Zeile) vergleichen und bei Abweichung mit 401/409 abbrechen, (c) das Update der aktuellen Session auf genau eine Zeile prüfen. Deterministische Integrationstests für beide Race-Szenarien dauerhaft ergänzen; idealerweise Reauth-Nachweis an Session-Hash binden. Danach erneuter Audit-/Abnahmelauf.

### Z-01 – `USER_LOGIN`-Audit-Eintrag vor erfolgreicher Session-Erstellung: WARNING (Niedrig)

- **ID / Schweregrad / Status:** Z-01 / Niedrig / **WARNING**
- **Datei und Zeile:** `src/lib/auth-service.ts:371–382` (`AuditLog.create` mit `action: 'USER_LOGIN'` in `authenticateUser`) vor `createDatabaseSession` in `loginWithCredentials` (`:452–460`).
- **Technische Begründung:** `authenticateUser` schreibt den Audit-Eintrag bereits nach erfolgreicher Passwortprüfung, bevor der Fingerabdruck-Recheck in `createDatabaseSession` stattfindet. Wird die Session-Erstellung wegen eines parallelen E-Mail-/Passwortwechsels abgelehnt, bleibt ein `USER_LOGIN`-Eintrag zurück, obwohl keine Session entstand.
- **Testnachweis:** Codeanalyse; der B-01a-Test prüft die Ablehnung der Session, nicht die Audit-Anzahl. Kein funktionaler Sicherheitsbruch, aber ungenaue Sicherheitsprotokollierung.
- **Risiko:** Niedrig (Forensik/Audit-Aussagekraft).
- **Erforderliche Maßnahme:** Audit-Eintrag erst nach erfolgreicher Session-Erstellung schreiben (innerhalb derselben Transaktion) oder getrennte Erfolgs-/Fehlschlag-Aktion verwenden; Test ergänzen.

### B-02 – Idempotentes Legal-Publishing: PASS

- **ID / Schweregrad / Status:** B-02 / Niedrig (Restrisiko) / **PASS**
- **Datei und Zeile:** `src/lib/legal-document-service.ts:46,53–57` (Lock), `:334–482` (`publishLegalDocument`), insbesondere `:347–356` (Sperre vor Lesen, Re-Read nach Sperre), `:365–389` (idempotente Rückgabe bzw. 409 `LEGAL_DOCUMENT_ALREADY_PUBLISHED`), `:395–400` (409 `LEGAL_DOCUMENT_NOT_DRAFT` für ARCHIVED), `:402–425` (Archivierung, Audit, Publish), `:429–466` (Typ-Pfad mit Lock vor Lesen und Idempotenzvergleich), `:484–530` (`restoreLegalDocumentVersion`).
- **Technische Begründung:** Identische Wiederholungen mit `documentId` (mit oder ohne Nutzlast) und über den Typ-Pfad liefern die bestehende PUBLISHED-Version ohne neue Version, Archivierung oder Audit. Abweichende Nutzlast bei bereits veröffentlichter Version liefert 409; archivierte Versionen liefern 409. Echte Änderungen und Restore+Publish erzeugen neue Versionen, archivieren die bisherige und schreiben genau einen Audit-Eintrag. Die Typ-Sperre wird vor dem lesenden Zustandsvergleich erworben; der `documentId`-Pfad liest nach der Sperre erneut. Parallele Publishes desselben Drafts werden serialisiert.
- **Testnachweis:** `src/lib/__tests__/legal-lifecycle.integration.test.ts:360` (paralleler Publish idempotent) und `:400` (5 B-02-Tests inkl. Typ-Pfad, Restore, 409, echte Änderung) in der gezielten Suite (`48 Tests, Exit 0`) und vollständigen Suite. Geprüft wurden Versionszahlen, genau eine PUBLISHED-Version, Audit-Zähler und Archivstatus in PostgreSQL.
- **Risiko:** Gering: Ein paralleler Typ-Pfad-Aufruf ohne `documentId` ist nicht separat getestet, nutzt aber dieselbe Typ-Sperre vor dem Lesen. Eine beabsichtigte Payload-Abweichung bei Wiederholung führt zu 409 und muss in der UI korrekt angezeigt werden.
- **Erforderliche Maßnahme:** Keine. Optional später einen parallelen Typ-Pfad-Test ergänzen.

### B-03 – Legal-Validierung: WARNING (Heuristik-Restrisiko)

- **ID / Schweregrad / Status:** B-03 / Mittel (inhärent, durch G-06 kompensiert) / **WARNING** (Zielaussage behoben)
- **Datei und Zeile:** `src/lib/legal-template.ts:82–117` (Platzhalter- und sieben Verantwortlichen-Muster), `:121–147` (`findLegalContentProblems`); Tests `src/lib/__tests__/legal-template.test.ts:58–138` (45 verbotene, 21 erlaubte Fälle).
- **Technische Begründung:** Die Zielaussage „Die Verantwortung für diese Website liegt bei Vercel Inc.“ sowie Provider-/Rollen-Varianten werden blockiert. „Vercel als Hoster“/„Vercel ist Hoster der Website“ bleibt als reine Hosting-Angabe erlaubt, solange der Betreiber getrennt genannt ist; „Hoster und Betreiber: Vercel“ wird blockiert. Eigene unabhängige Probe (46 Fälle = 39 Sollfälle + 7 Zusatzproben, transpilierte Originalfunktion): alle 18 erwarteten BLOCK-Fälle blockiert, alle 21 erwarteten ALLOW-Fälle erlaubt; die 7 Zusatzproben ergaben 2 FN und 2 FP.
- **False Negatives (Probe):** `Vercel betreibt die Website.` und `Die Website wird von Vercel betrieben.` werden **nicht** blockiert, obwohl sie eine Betreiberzuschreibung enthalten.
- **False Positives (Probe):** `Vercel ist nicht verantwortlich für die Inhalte; Verantwortlich ist Testwert name.` und `Vercel ist Anbieter der Website-Überwachung.` werden blockiert, obwohl der Betreiber korrekt zugeordnet ist bzw. ein anderes Produkt gemeint ist. `Vercel als Betreiber der Website.` wird blockiert (richtig); `Vercel ist Betreiber des Hostings.` bleibt erlaubt (Hosting).
- **Testnachweis:** Gezielte Unit-Suite `legal-template.test.ts` + `admin-api.test.ts`: 29 Tests, Exit 0; vollständige Unit-Suite 1589 Tests. Eigene 46-Fall-Probe (39 Sollfälle + 7 Zusatzproben) mit Node/TypeScript-Transpilierung, Ergebnis in Abschnitt 4.
- **Risiko:** Mittel: Paraphrasen können eine unzulässige Verantwortungsangabe passieren; einzelne legitime Formulierungen können blockiert werden. Eine technische Heuristik ersetzt keine rechtliche Prüfung.
- **Erforderliche Maßnahme:** Rechtliche Prüfung der veröffentlichten Texte bleibt Gate G-06. Optional Muster für „betreibt/betrieben“ ergänzen und Negations-/Zusammensetzungs-Fälle entschärfen; Änderungen nur in separatem Auftrag mit Tests.

### B-04 – Migrationsreferenz und Marker: PASS

- **ID / Schweregrad / Status:** B-04 / Niedrig (Alt-Zweig-Hinweis) / **PASS**
- **Datei und Zeile:** `migrations/app/refs/db.json:2` (`hash: 06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f`), `migrations/app/20261229T1457_minimize_download_events/migration.json` (`from 54dabe35…`, `to 06df2836…`), `prisma/contract.json` (`storageHash`, `profileHash`, `executionHash`), Snapshots `migrations/snapshots/06df…/contract.json` und `…/54dabe35…/contract.json`.
- **Technische Begründung:** Eigene Prüfung: `storageHash = 06df2836…`, `profileHash = 3916f444…`, `executionHash = e79f39b3…`; der Marker in `refs/db.json` entspricht `storageHash`, `migration.json.to` und dem vorhandenen Ziel-Snapshot. Contract-Emit (Exit 0) ließ die SHA-256-Werte von `contract.json`, `contract.d.ts`, `contract.prisma` unverändert. Frische DB und Upgrade-DB enden im Ledger mit `20261229T1457_minimize_download_events` und Marker `06df2836…`.
- **Alt-Zweig:** `migrations/app/20261031T1732_legal_documents` (`297315b0… → 1a8b3a12…`) liegt außerhalb der Kette; im Ledger der frischen DB und der Upgrade-DB ist er nicht enthalten (0 Treffer). Der Produktionsstatus muss diesen bekannten toten Zweig bestätigen (G-01).
- **Testnachweis:** Fresh-Migration 28/476; DB bis Ledger 27 (27/470), danach Upgrade 27→28 (1/6), jeweils Strict Verify Exit 0; `npx prisma contract emit` Exit 0; Ledger-Abfragen in PostgreSQL 18.4.
- **Risiko:** Niedrig; ohne G-01 könnte eine unbekannte Produktionskante oder der Alt-Zweig zu Fehlannahmen führen.
- **Erforderliche Maßnahme:** Keine am Marker. G-01 bestätigt Ledger, Marker, Schema und Alt-Zweig in Produktion.

### B-05 – Migration 28 (sechs entfernte DownloadEvent-Spalten): WARNING (destruktive Änderung, Betreiberentscheidung)

- **ID / Schweregrad / Status:** B-05 / **Hoch (Datenverlust-/Rollback-Risiko)** / **WARNING** (Code kompatibel, Policy-Ausnahme und Gate erforderlich)
- **Datei und Zeile:** `migrations/app/20261229T1457_minimize_download_events/ops.json:3,53,103,153,203,253` (6× `dropColumn`: `browser`, `browserVersion`, `countryCode`, `deviceClass`, `os`, `referrerHost`; alle `destructive: true`); Erzeuger-Migration `20261227T1611_download_events/ops.json` (Tabelle mit 6 `NOT NULL DEFAULT`-Spalten); `src/lib/download-tracking.ts` (`recordDownloadEvent` schreibt nur noch `assetId`, `entryPoint`, `entrySource`, `fileName`, `format`, `githubAssetId`, `occurredAt`, `platform`, `releaseChannel`, `releaseTag`; `Promise.allSettled` in `src/app/api/downloads/[assetId]/route.ts`); `src/lib/analytics/website.ts` (Retention nach `occurredAt`); `src/lib/analytics/queries.ts` (Aggregate ohne entfernte Spalten); `docs/DEPLOYMENT.md:335–353` (Policy: bei destruktiver Operation abbrechen und additive Alternative planen; Rollback nur App-Rollback bei kompatibler DB, sonst Backup/PITR).
- **Technische Begründung:** Migration 28 entfernt die sechs Spalten per `dropColumn` (alle destruktiv); der aktuelle Code (Contract `06df…`) liest/schreibt sie nicht mehr, Retention und Analytics sind unabhängig davon. Ältere Anwendungsversionen schreiben die Spalten jedoch als Pflichtfelder beim Insert (Fehler werden per `Promise.allSettled` abgefangen, Tracking fällt aus). Die Änderung ist nicht additiv, widerspricht der DEPLOYMENT-Policy und ist ohne Backup/PITR nicht umkehrbar; vorhandene Spaltenwerte gehen verloren.
- **Codeabhängigkeiten:** Aktueller HEAD liest oder schreibt die sechs Spalten nicht. Migration 28 erzeugt keine Fehler in Tests, Build oder aktuellen Analytics/Reports. Der Vertrag (`06df…`) und das Schema enthalten die Spalten nicht mehr.
- **Datenverlust:** Bei Ledger 25 werden 26–27–28 gemeinsam angewendet. Migration 27 erzeugt die Tabelle leer; ohne parallele Schreiber entsteht kein Datenverlust (0 Zeilen). Wurde 27 bereits produktiv angewendet und enthält Zeilen, sind die sechs Spaltenwerte nach 28 endgültig verloren; Wiederherstellung nur über Backup/PITR. Die aktuelle Retention löscht weiterhin nach `occurredAt`.
- **Ältere Anwendung nach 28:** Die vorherige Anwendung (Ledger 25/27) schreibt die sechs Spalten in `recordDownloadEvent`; da `Promise.allSettled` die Insert-Fehler abfängt und der Redirect bleibt, stürzt sie nicht ab, protokolliert aber keine Downloads. Kein Lesepfad der alten Anwendung bricht an fehlenden Spalten. Funktional also eingeschränkt, nicht fehlerfrei.
- **Rollback ohne DB-Restore:** App-Rollback auf den alten Stand funktioniert ohne DB-Restore technisch (Redirect/Smoke), Download-Tracking bleibt bis zur additiven Wiederherstellung wirkungslos; alte Spaltenwerte kommen nicht zurück. Ein DB-Rollback erfordert Restore/PITR oder eine neue additive Migration (Spalten ohne historische Daten).
- **Mehrstufige Migration:** Sinnvoll und empfohlen: (1) 26 und 27 additiv anwenden (Tabelle leer), (2) neuen Code deployen, der die neuen Spalten nicht schreibt, (3) definiertes Beobachtungs-/Retention-Fenster, (4) 28 erst nach ausdrücklicher, separater Betreiberfreigabe und frischem Backup ausführen. Alternative: 26–28 in einem Wartungsfenster nach frischem Backup, wenn Datenverlust akzeptiert ist.
- **Testnachweis:** Upgrade 27→28 (1 Migration/6 Ops, Strict Verify Exit 0); Fresh 28/476; Spaltenlisten in Ziel-Snapshot (11 Spalten) und Quelle (17); Ledger-25-Nachbau (76 Tabellen, keine DownloadEvent-Tabelle); Codeanalyse `recordDownloadEvent`/Queries/Retention.
- **Risiko:** Hoch bei bereits vorhandenen Daten oder Rollback-Erwartung; Policy-Ausnahme nötig. Migration 28 wurde in Phase 2D nicht verändert.
- **Erforderliche Maßnahme:** G-01 (Bestand prüfen), G-02/G-03 (frisches Backup + getesteter Restore), G-07 (separate ausdrückliche Freigabe für 28 mit Datenverlustausweis), G-08 (mehrstufiger Ablauf), keine Ausführung ohne diese Gates.

### B-06 – Permissions für Analytics/Settings-Routen: PASS

- **ID / Schweregrad / Status:** B-06 / Niedrig / **PASS**
- **Datei und Zeile:** `src/app/api/admin/data-sources/route.ts:14–17` (`GET`: `requireAdminActor('analytics.view')`), `:28–43` (`POST`: `requireAdminActor('system.settings.manage', request)`), `:45–58` (`PATCH`: dito); `src/lib/admin-guard.ts` (Origin-Prüfung vor Session, Rollen-/Rechteprüfung), `src/lib/server-auth.ts:52–65` (Session aus DB validiert, Rolle aus DB), `src/lib/permission-service.ts:84–110` (`hasPermission`/`assertPermission`, `SYSTEM_ADMIN`-Bypass, sonst Rollenrechte).
- **Technische Begründung:** Alle drei Methoden prüfen die Berechtigung serverseitig; `GET` verlangt `analytics.view`, `POST`/`PATCH` verlangen `system.settings.manage` zusätzlich zur Origin-Prüfung. `ADMIN` erhält Schreibrechte nur über die Rollenberechtigung; `USER`/`DEVELOPER`/fehlende Berechtigung werden abgelehnt; `SYSTEM_ADMIN` hat den vorgesehenen Bypass. Manipulierte Bodies ändern die geprüfte Aktion nicht; direkte Aufrufe ohne Session/Origin werden abgewiesen.
- **Testnachweis:** `src/app/api/admin/radio-stations/__tests__/admin-api.test.ts:376–414` (5 B-06-Tests) in der gezielten Unit-Suite (29 Tests, Exit 0) und vollständigen Unit-Suite; reale Rechteauflösung in den Permission-Integrationstests der vollständigen Integration (308 bestanden).
- **Risiko:** Niedrig; die Routentests mocken `assertPermission`, prüfen aber die korrekte Schlüsselbindung je Methode; die Rechteauflösung selbst ist separat real getestet.
- **Erforderliche Maßnahme:** Keine.

### B-07 – S3-Integrationstests: BLOCKED

- **ID / Schweregrad / Status:** B-07 / Mittel (nicht bewertbar) / **BLOCKED**
- **Datei und Zeile:** `src/lib/__tests__/s3.integration.test.ts` (Skip-Bedingung ohne `S3_TEST_*`; 1 Suite, 6 Tests), `docs/PHASE2C_CORRECTION_REPORT.md` (dokumentierte fehlende isolierte Umgebung).
- **Technische Begründung:** Weder in der Shell noch in den vorhandenen `.env*`-Dateien sind `S3_TEST_BUCKET`, `S3_TEST_ENDPOINT`, `S3_TEST_REGION`, `S3_TEST_ACCESS_KEY_ID`, `S3_TEST_SECRET_ACCESS_KEY` gesetzt. Es existiert keine isolierte S3-Testumgebung und keine Test-Credentials. Produktives S3 durfte nicht verwendet werden. Die S3-Suite wird daher übersprungen.
- **Testnachweis:** Vollständige Integration: 18 Suiten bestanden, 1 übersprungen; 308 Tests bestanden, 6 übersprungen. Keine S3-Ausführung.
- **Risiko:** Mittel: Upload/Download/Löschpfade gegen S3 sind nicht unabhängig verifiziert; Fehler können erst nach Bereitstellung der Testumgebung sichtbar werden.
- **Erforderliche Maßnahme:** Isolierten Test-Bucket mit separaten Test-Credentials bereitstellen, `S3_TEST_*` setzen, Suite ausführen und Ergebnis dokumentieren. Danach Testdaten/Bucket aufräumen. Bis dahin bleibt S3 NOT TESTED/BLOCKED und darf nicht als PASS bezeichnet werden.

### B-08 – i18n-Baseline: WARNING (bestehende Lücke, kein neuer Regress)

- **ID / Schweregrad / Status:** B-08 / Niedrig / **WARNING**
- **Datei und Zeile:** `scripts/i18n-audit.mjs:34,65–88,131,168`; Befunde verteilt über 74 Dateien (u. a. `src/app/[locale]/(admin)/admin/settings/integrations/github/page.tsx:261`, `src/app/[locale]/(developer)/developer/profile/create/page.tsx:187`, `src/app/[locale]/(developer)/developer/profile/edit/page.tsx:205`, `src/app/[locale]/(admin)/admin/legal/page.tsx:67`, `src/app/[locale]/(admin)/admin/legal/[type]/page.tsx:115,128,177,267`, `src/components/news/NewsArticle.tsx:283`).
- **Technische Begründung:** Normaler Audit (`npm run i18n:audit`) Exit 0, 7 Sprachen × 1077 Schlüssel vollständig. Strict-Audit (`--strict`) Exit 1 mit 188 Treffern in 74 Dateien. Eigene Auswertung der 188 Treffer: 171 unterschiedliche Texte; davon 185 Treffer echte, fest codierte deutsche UI-Texte (einschließlich Sätzen mit Produkt-/Techniknamen wie PostgreSQL, GitHub, SYSTEM_ADMIN, Permissions, Commit; keine reinen Alleinstellungen von Eigennamen) und 3 Treffer technische Beispiel-URLs (2 unterschiedliche Muster: `https://<deine-domain>/api/webhooks/github` und 2× `https://deine-website.de`). Verteilung: admin 84, public 31, developer 23, account 17, components 17, system-admin 11, auth 5. Admin-Legal-Editor: 5 Treffer; öffentliche Legal-Seiten/Chrome: 0 Treffer. Kein neuer Befund gegenüber Phase 2C (188/74 unverändert).
- **Testnachweis:** `p2d-i18n.log` (normal, Exit 0), `p2d-i18n-strict.log` (strict, Exit 1, 188 Treffer/74 Dateien), eigene JSON-Auswertung.
- **Risiko:** Niedrig: Inkonsistente Sprachfassungen in Admin-/Entwickler-/Account-Bereichen; keine Sicherheitsauswirkung.
- **Erforderliche Maßnahme:** Separate i18n-Überarbeitung mit Auftrag; keine globale Änderung in Phase 2D. Beispiel-URLs von Übersetzungsprüfung ausnehmen oder als nicht übersetzbar markieren.

### B-09 – Jest-Open-Handle-Hinweis: WARNING (Niedrig)

- **ID / Schweregrad / Status:** B-09 / Niedrig / **WARNING**
- **Datei und Zeile:** Jest-Ausgabe der vollständigen Integration (`p2d-integration.log`), identische Beobachtung in der gezielten Suite (`p2d-it-targeted.log`); kein Fund in `--detectOpenHandles` (`p2d-integration-handles.log`).
- **Technische Begründung:** Standardlauf: Exit 0, 18/1 Suiten, 308/6 Tests, 90,056 s, danach Hinweis „Jest did not exit one second after the test run has completed.“ Gezielter Lauf: 2 Suiten, 48 Tests, 20,418 s, Exit 0, gleicher Hinweis. Derselbe vollständige Lauf mit `--detectOpenHandles`: Exit 0, 18/1 Suiten, 308/6 Tests, 99,602 s, **kein** Hinweis und keine Open-Handle-Ausgabe. Ein konkreter Leak (DB-Pool, Timer, Server) ist damit nicht nachgewiesen; die Ursache des Standard-Hinweises bleibt offen.
- **Testnachweis:** Beide vollständigen Integrationsläufe und der gezielte Lauf, Logs in `Temp` (außerhalb des Repositories).
- **Risiko:** Niedrig: Mögliche langsame Teardown-Prozesse in CI; kein Hinweis auf Daten- oder Sicherheitsfehler.
- **Erforderliche Maßnahme:** Teardown beobachten; CI-Policy festlegen (z. B. `--detectOpenHandles` im Nightly oder `forceExit` nur mit Begründung). Keine Codeänderung in Phase 2D.

### B-10 – Advisory-Lock-Namespaces: PASS

- **ID / Schweregrad / Status:** B-10 / Niedrig (Rollout-Hinweis) / **PASS**
- **Datei und Zeile:** `src/lib/legal-document-service.ts:46,53–57` (`LEGAL_DOCUMENT_LOCK_NAMESPACE = 864201504`, `pg_advisory_xact_lock(namespace, hashtext(type))`), `src/lib/report-service.ts:54–59` (`REPORT_LOCK_NAMESPACE = 864201503`, `pg_advisory_xact_lock(namespace, hashtext(subject))`).
- **Technische Begründung:** Beide Konstanten sind unterschiedliche int4-Werte; die Locks werden als transaktionsgebundene Zwei-Schlüssel-Advisory-Locks (`pg_advisory_xact_lock(int4, int4)`) innerhalb der jeweiligen Transaktion erworben und enden mit Commit/Rollback. Gleiche Namespaces serialisieren gleiche Typen/Subjekte; verschiedene Namespaces und verschiedene Typen blockieren sich nicht. Die reale PostgreSQL-Prüfung erfolgte über zwei Verbindungen (Lock sichtbar in `pg_locks`, zweite Transaktion blockiert, nach Commit frei; Kreuz-Namespace-Test nicht blockierend).
- **Testnachweis:** `src/lib/__tests__/legal-lifecycle.integration.test.ts:577` (2 B-10-Tests) in der gezielten Suite (48 Tests, Exit 0) und vollständigen Integration (308 bestanden).
- **Risiko:** Niedrig; bei gemischtem Rollout (alte Anwendung ohne/mit anderem Namespace parallel) greift die Sperre zwischen Versionen nicht. Legal-Schreibvorgänge daher erst nach abgeschlossenem Rollout oder im Wartungsfenster.
- **Erforderliche Maßnahme:** Keine. Rollout-Hinweis in G-08 beachten.

### Z-02 – Historische Tabellenzahl „59“ passt nicht zur Ledger-25-Migrationskette: WARNING (Mittel, Doku/Betrieb)

- **ID / Schweregrad / Status:** Z-02 / Mittel / **WARNING**
- **Datei und Zeile:** Aufgabenstellung/ältere Dokumentation (`docs/PRODUCTION_MIGRATION_PREFLIGHT_REPORT_20261127.md`, Zielwerte nach Ledger 18: 59 Tabellen); `docs/PHASE_PLATFORM6_FINALIZATION_REPORT.md:176–253` (historischer Produktionsstand mit Ledger 25); Vergleich mit lokaler Kette bis `20261218T1901_news_category_management`.
- **Technische Begründung:** Der lokale Ledger-25-Nachbau (25 Migrationen/435 Operationen, Marker `8a2e5add…`) ergibt **76 öffentliche Tabellen** in `public`, nicht 59. Die 59 stammen aus dem älteren Preflight-Ziel nach Ledger 18. Die Kette bis 28 ergibt 81 Tabellen (76 + 4 Desktop-Tabellen aus 26 + 1 DownloadEvent aus 27). Die historische Angabe „59 Tabellen bei Ledger 25“ ist in sich widersprüchlich und darf für Backup-/Restore-Prüfungen nicht als Sollwert dienen.
- **Testnachweis:** `db migrate --to 20261218T1901_news_category_management` (Exit 0, 25/435), SQL-Zählung `information_schema.tables` (76), `prisma_contract.ledger` (25 Zeilen), Marker-Abfrage (`8a2e5add…`); frische DB mit 28 Migrationen (81 Tabellen).
- **Risiko:** Mittel: Falsche Erwartung an den Produktionsbestand könnte bei G-01/G-03 zu Fehlabbrüchen oder übersehenen Tabellen führen. Der tatsächliche Produktionsstand ist ungeprüft.
- **Erforderliche Maßnahme:** G-01 read-only gegen Produktion: tatsächliche Ledger-Anzahl, Marker und Tabellenzahl messen und historische Dokumentation korrigieren; 76/81 nur als lokalen Ketten-Sollwert verwenden, nicht als Produktionsnachweis.

### Z-03 – `Pre_Changelog.md` fehlt: WARNING (Niedrig, Doku)

- **ID / Schweregrad / Status:** Z-03 / Niedrig / **WARNING**
- **Datei und Zeile:** `Pre_Changelog.md` im Repository-Root nicht vorhanden (auch nicht in `git ls-files`).
- **Technische Begründung:** Die Datei existiert weder im Arbeitsbaum noch im getrackten Bestand. Ein historischer Inhalt ist nicht rekonstruierbar und wurde nicht erfunden.
- **Testnachweis:** Dateiprüfung und `git ls-files -- '*Pre_Changelog*'` (leer).
- **Risiko:** Niedrig: Fehlende Änderungshistorie vor Phase 2D; keine Laufzeitauswirkung.
- **Erforderliche Maßnahme:** Vom Betreiber klären, ob eine `Pre_Changelog.md` nachgeführt werden soll. Kein Anlegen mit erfundenem Inhalt.

## 4. Unabhängige Test- und Prüfnachweise

| Prüfung | Ergebnis | Exit | Vergleich 2B / 2C |
| --- | --- | --- | --- |
| Unit vollständig | 133 Suiten, 1589 Tests bestanden, 26,025 s | 0 | 2B: 133/1584; 2C: 133/1589 |
| Unit gezielt (`legal-template`, `admin-api`) | 2 Suiten, 29 Tests bestanden, 2,815 s | 0 | — |
| Integration vollständig | 18 Suiten bestanden, 1 übersprungen; 308 Tests bestanden, 6 übersprungen; 90,056 s; Open-Handle-Hinweis | 0 | 2B: 295/6; 2C: 308/6 |
| Integration mit `--detectOpenHandles` | 18/1 Suiten, 308/6 Tests; 99,602 s; kein Hinweis, keine Handle-Ausgabe | 0 | — |
| Integration gezielt (B-01, B-02, B-10) | 2 Suiten, 48 Tests bestanden; 20,418 s; Open-Handle-Hinweis | 0 | — |
| Typecheck (`tsc --noEmit`) | bestanden | 0 | 2B/2C bestanden |
| Lint | 0 Fehler, 13 Warnungen | 0 | 2B/2C 13 Warnungen |
| i18n normal | 7 Sprachen × 1077 Schlüssel vollständig | 0 | unverändert |
| i18n strict | 188 Treffer in 74 Dateien | 1 | unverändert |
| Contract-Emit | Dateihashes vor/nach identisch (`storage 06df…`, `profile 3916…`, `execution e79f…`) | 0 | bestanden |
| Fresh-DB | 28 Migrationen / 476 Operationen; Ledger 28; 81 Tabellen; DownloadEvent 11 Spalten; 2. Lauf „Already up to date“ | 0 | 2C: 28/476 |
| DB bis Ledger 27 + Upgrade 27→28 | Frisch bis 27 migriert: 27/470; danach Upgrade auf 28: 1/6 (6 Drops); Ledger 28; 81 Tabellen | 0 | 2C: 27→28 bestanden |
| Strict DB Verify | für Fresh- und Upgrade-DB bestanden | 0 | bestanden |
| Ledger-25-Simulation | 25/435, Marker `8a2e5add…`, 76 öffentliche Tabellen, 0 Desktop-Tabellen, keine DownloadEvent-Tabelle | 0 | — |
| Isolierter Production-Build | `npm ci` Exit 0; „Compiled successfully in 11.7s“; 920/920 Seiten (9,4 s); 16 „unexpected failure“-Logzeilen, Build erfolgreich | 0 | 2B/2C 920/920 |
| B-03-Probe | 39 Sollfälle (18/18 BLOCK blockiert, 21/21 ALLOW erlaubt) + 7 Zusatzproben (2 FN, 2 FP) = 46 Fälle | — | — |
| B-01c-Proben | 2 temporäre Integrationstests: beide Race-Szenarien reproduziert, jeweils Request-Status 200/200 | 0 | Neu |
| `git diff --check` | keine Whitespace-Fehler in verfolgten Änderungen (finale Prüfung am Ende) | 0 | — |

Nicht ausgeführt: S3-Integration (BLOCKED, siehe B-07), Produktionsdatenbank-Zugriffe, Vercel-Prüfung, aktueller Produktions-Restore-Test, Deployment, Last-/Penetrationstests, Browser-E2E. Der Build wurde ohne `.env*` in einer isolierten Kopie mit Platzhaltervariablen gebaut.

## 5. Reproduktion B-01c – detaillierte Evidenz

Die temporären Tests lagen außerhalb des Repositories und wurden als `src/lib/__tests__/phase2d-probe.integration.test.ts` ausgeführt, danach gelöscht. Vorgehen je Fall:

1. Testbenutzer mit bekanntem Passwort (`VictimOld`) und zwei gültigen Datenbank-Websessions A und B anlegen (Session-Token-Hashes, Ablaufzeiten, `userId`).
2. `getServerAuthSession` sequenziell für Request A (Session A) und Request B (Session B) liefern; `password`-Route (Fall 1) bzw. `profile`-Route (Fall 2) mit gültigem Body aufrufen.
3. Zeitfenster deterministisch öffnen: Im ersten Request wartet `hashPassword` (Fall 1) bzw. `verifyPassword` (Fall 2) an einer Barriere; der erste Request hat die Session- und Passwortprüfung zu diesem Zeitpunkt bereits bestanden.
4. Während der Barriere den zweiten Request vollständig ausführen (Passwortwechsel auf `VictimNew`), inklusive Session-Rotation und Löschung der anderen Websession A.
5. Barriere freigeben, ersten Request abschließen lassen, Datenbankzustand prüfen (Session A/B vorhanden, E-Mail, Login mit altem/neuem Passwort).

| Fall | Beobachtung | Bewertung |
| --- | --- | --- |
| Passwort-Race | `victimStatus=200`, `attackerStatus=200`, `sessionAExistedAfterVictim=false`, `finalSessionA=false`, `finalSessionB=false`, `oldPasswordStillValid=false`, `attackerPasswordValid=true`, `victimPasswordValid=false`, `loginWithAttackerPassword=true` | Request A überschreibt das neue Passwort mit dem Angreiferpasswort und löscht die neue Session B |
| E-Mail-Race | `victimStatus=200`, `attackerStatus=200`, `sessionAExistedAfterVictim=false`, `finalEmail=true`, `finalSessionA=false`, `finalSessionB=false`, `loginWithVictimPasswordAtAttackerEmail=true` | Request A ändert die E-Mail trotz widerrufener Session; Login mit Opferpasswort auf Angreiferadresse erfolgreich |

**Konsequenz:** Der in Phase 2C eingeführte Credential-Fingerabdruck sichert nur den Login-Pfad. Die Account-Änderungsrouten müssen denselben Zustandsbindungsansatz innerhalb ihrer Schreibtransaktion anwenden. Die Race ist kein theoretisches Restrisiko, sondern mit den vorhandenen Routen gegen echtes PostgreSQL reproduziert.

## 6. Befundübersicht und GO/NO-GO

| ID | Befund | Schweregrad | Status |
| --- | --- | --- | --- |
| B-01a | Login-Fingerabdruck, `FOR NO KEY UPDATE`, `loginWithCredentials` | Niedrig | PASS |
| B-01b | `deleteAll()`-Reichweite, Session-/Desktop-Widerruf | Niedrig | PASS |
| B-01c | Veralteter Auth-Zustand in Passwort-/Profil-/Session-Routen (Race) | **Hoch** | **FAIL** |
| Z-01 | `USER_LOGIN`-Audit vor Session-Erstellung | Niedrig | WARNING |
| B-02 | Idempotentes Legal-Publishing | Niedrig | PASS |
| B-03 | Legal-Validierung: Heuristik-FN/FP, Rechtsprüfung nötig | Mittel | WARNING |
| B-04 | Migrationsmarker `06df…`, Contract, Snapshots, Alt-Zweig | Niedrig | PASS |
| B-05 | Migration 28 destruktiv, 6 Drops, Rollback/Policy | Hoch (Gate) | WARNING |
| B-06 | Permissions `analytics.view` / `system.settings.manage` | Niedrig | PASS |
| B-07 | S3-Integrationstests ohne isolierte Umgebung | Mittel | **BLOCKED** |
| B-08 | i18n strict 188/74, Klassifikation | Niedrig | WARNING |
| B-09 | Jest-Open-Handle-Hinweis | Niedrig | WARNING |
| B-10 | Advisory-Lock-Namespaces 864201504 / 864201503 | Niedrig | PASS |
| Z-02 | Tabellenzahl 59 vs. 76 bei Ledger 25 | Mittel | WARNING |
| Z-03 | `Pre_Changelog.md` fehlt | Niedrig | WARNING |

**Phasenurteil Phase 2D: NO-GO für die technische Abnahme.**

Begründung: Mit B-01c besteht ein offener Hoch-Befund mit Status FAIL und reproduzierter Auswirkung auf Kontosicherheit. Zusätzlich ist B-07 BLOCKED, und die Produktions-Gates G-01 bis G-08 sind nicht erfüllt. Die übrigen Pflichtprüfungen B-01a/B, B-02, B-04, B-06 und B-10 sind bestanden; die Testbaseline ist gegenüber Phase 2C unverändert grün, mit denselben 13 Lint-Warnungen, 188 i18n-strict-Treffern und übersprungenen S3-Tests.

## 7. Geänderte Dateien, Git-Status und Bereinigung

- **Neu durch Phase 2D (Berichte):** `docs/PHASE2D_AUDIT_REPORT.md`; im Rahmen der Mega-Phase außerdem `docs/PHASE2E_TECHNICAL_ACCEPTANCE.md`, `docs/PHASE3A_PRODUCTION_MIGRATION_PLAN.md`, `docs/MEGA_PHASE_ACCEPTANCE_REPORT.md`.
- **Quellcode, Tests, Migrationen, Konfiguration:** keine Änderung durch Phase 2D. Die zwei temporären Race-Testdateien wurden nach den Läufen entfernt; `git status` zeigt weiterhin 67 verfolgte Änderungen und die 16 vorbestehenden untracked Einträge plus die neuen Berichte.
- **Temporäre Infrastruktur:** lokaler PostgreSQL-Cluster (`Temp/webradio-phase2d-pg`, Port 55433), isolierte Build-Kopie (`Temp/webradio-phase2d-build`), Probe-Skripte/Logs (`Temp/p2d-*`) wurden nach Abschluss gestoppt bzw. entfernt. Keine Projektdatei gelöscht.
- **HEAD/Branch:** unverändert `2738fdbdb3a058083fdff575eebd7be0b2d2ef89` auf `feature/phase1b-rbac`; keine Commits, Pushes, Merges, Deployments, Produktionszugriffe oder Secrets.
