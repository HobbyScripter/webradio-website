# Phase 2G – Security Reacceptance und Restbefund-Nachweis (Stand 2026-12-31)

**Worktree:** `F:/Dev/webradio-website-phase1b`  
**Branch:** `feature/phase1b-rbac`  
**Tatsächlich geprüfter HEAD:** `2738fdbdb3a058083fdff575eebd7be0b2d2ef89`  
**Ergebnis:** **CONDITIONAL GO** (Phase 2G); **Produktionsmigration NO-GO**. Keine Produktionszugriffe/-änderungen, kein Deployment.

## A. Ausgangszustand

Vorprüfung bestätigt Worktree/Branch/HEAD, 106 Status-Einträge vor Phase 2G (81 ` M`, 25 `??`), 109 vor Berichten (82 ` M`, 27 `??`), 114 mit fünf Berichten (82 ` M`, 32 `??`); `Pre_Changelog.md` fehlt. Ausgangsbasis: Phase-2A–2F-Berichte, Race-Suite 23/23, volle Integration 19 Suiten/331 Tests mit 1 übersprungener S3-Suite, offen T-2, Z-01, B-03, B-05, G-01…G-08. Eigene Prüfung statt Übernahme.

## B. Geprüfte Phase-2-Berichte

`PHASE2B_AUDIT_REPORT.md`, `PHASE2C_CORRECTION_REPORT.md`, `PHASE2D_AUDIT_REPORT.md`, `PHASE2E_TECHNICAL_ACCEPTANCE.md`, `PHASE2F_SECURITY_CORRECTION_REPORT.md`, `PHASE2F_REACCEPTANCE_REPORT.md` sowie Phase-2A-/Mega-Berichte, `PHASE3A_PRODUCTION_MIGRATION_PLAN.md`.

## C. Tatsächlich geänderte Dateien (Phase 2G)

- `src/lib/auth-service.ts` – Z-01: `createDatabaseSession(..., { auditLogin })`, `loginWithCredentials` schreibt `USER_LOGIN` in derselben Tx, `authenticateUser` ohne Audit.
- `src/lib/__tests__/login-audit-consistency.integration.test.ts` (neu, 7 Tests).
- `src/lib/__tests__/account-credential-db-failures.integration.test.ts` (neu, 12 Tests, echte PG-Fehler).
- `src/lib/__tests__/db.integration.test.ts`, `src/lib/__tests__/account-credential-race.integration.test.ts` – Z-01-Assertions.
- `src/lib/legal-template.ts`, `src/lib/__tests__/legal-template.test.ts` – B-03-Härtung.
- Fünf `docs/PHASE2G_*.md` (diese Berichte). Keine Änderung an Migration 28, Schema, Contract oder Produktionskonfiguration.

## D. Korrigierte Befunde und Sicherheitsnachweise

| Finding | Status | Nachweis (eigener Lauf) |
| --- | --- | --- |
| Z-01 USER_LOGIN vor Session | **FIXED/PASS** | Audit+Session atomar; Audit-Fehler rollt Session zurück; `authenticateUser` ohne Audit; 7/7 Tests (Erfolg, falsche Credentials, Session-, Audit-, Commit-Fehler, stale Credential, parallele Logins), Race-Assertions. |
| T-2 Rollback/Fehler | **FIXED/PASS** | 12/12 mit echten PG-Fehlern: Trigger-Exception, deferred Commit-Trigger, Backend-Terminate, Statement-Timeout, Row-Lock+Lock-Timeout, Connection-Timeout; je Passwort/E-Mail volle Rollback-/Retry-Prüfung, konsistente Sessions/Tokens/Desktop/Audit, sanitisierte Ausgaben. |
| B-03 Legal-Validator | **PASS/WARNING** | 14/14; bilinguale Heuristik, Hosting legitim, fremde Betreiber erkannt, Platzhalter blockiert; Restrisiko FN/FP; keine Rechtsfreigabe. |
| B-01c Credential-Races | **PASS/FIXED** | Race-Suite 23/23 in voller Integration; Code: User-Lock, Session-Lock, Revalidierung von Credential-Fingerprint/Session-Token in Tx, atomare Rotation/Widerruf/Token-Invalidierung/Audit. |
| M-1 Zielkonto-Locks | **PASS/FIXED** | `lockUserTarget`, Race-/Integrationslauf grün. |
| N-1 Reauth-Bindung | **PASS/FIXED** | Session-ID-Bindung im Proof; Tests grün. |
| N-2 E-Mail-Kollision | **PASS/FIXED** | 409 `EMAIL_EXISTS`; Tests grün. |
| T-1 Zwei-Session-Races | **PASS/FIXED** | Race-Suite 23/23. |
| S3/B-07 | **PASS (lokal)** | 6/6 gegen s3rver, keine Produktionsdaten. |

## E. Offene Befunde und Security-Review-Matrix (Abschnitt 8)

| Bereich / Finding | Bewertung | Technische Feststellung / Nachweis | Restrisiko / Prod-Blocker |
| --- | --- | --- | --- |
| Datenschutz/Download-Tracking, DNT/GPC, Bot/Prefetch, Datenminimierung, 90-Tage-Retention, Download-Route | PASS (Code/Tests) | `download-tracking.ts`, `analytics/website.ts`, Download-Route: DNT/GPC/Bot/Prefetch werden übersprungen, Redirect bleibt; Retention 90 Tage für Events/Stat/RequestDaily; F-01/F-09/F-12-Tests grün | B-05/G-06/G-08 vor Produktion |
| Profil-/Account-Änderungen, Passwort/E-Mail, Session-Invalidierung, Reauth, Token, Desktop-Linking/-Widerruf | PASS/FIXED | B-01c/M-1/N-1/N-2/T-1 + Race-Suite 23/23, Integration 356/356; Credential-Fingerprint/Session-Hash in Tx geprüft; alte Sessions/Tokens/Desktop-Sessions widerrufen; Audit konsistent | Niedrig; T-2 deckt Fehlerpfade ab |
| RBAC, Permission Overrides, ADMIN/SYSTEM_ADMIN-Grenzen | PASS | Serverseitige Permission-Checks (`analytics.view`, `system.settings.manage`), Override-Begrenzung, letzter SYSTEM_ADMIN geschützt; bestehende Tests grün | Niedrig |
| Data Sources UI/API | PASS | F-06/B-06: Admin-API und UI nur mit Permission; Tests | Niedrig |
| Legal Document Publishing, Versionierung, Publish idempotent, Consent, Restore, Legal-Chrome | PASS (lokal) | Lifecycle 16/16, Legal Unit 26/26; Advisory-Locks; keine automatische Veröffentlichung; DB-Fehler ohne Template-Fallback | G-06 Rechts-/Betreiberfreigabe |
| News Assistant / Download-System | PASS | Bestehende Phase-2-Tests/Ui-in-Integration grün; Downloads best effort, Redirect bei Fehler; Migration 28 nicht ausgeführt | G-07/G-08 für Produktion |
| Audit-Log | PASS | Audit-Einträge in derselben Tx wie Änderung; Z-01 schließt falsche Erfolgs-Audits; T-2 prüft Audit-Fehler-Rollback; keine Secrets in Fehlern/Logs | Niedrig |
| API-Security, Origin-Validierung, Rate-Limits | PASS | Same-Origin/Origin/CORS-Prüfungen und Rate-Limits in Routes; Account-/Auth-Tests grün | Kein Pen-Test in Phase 2G |
| i18n/B-08/I18N-01 | WARNING/offen | 188 Hardcodes/74 Dateien unverändert; Account-Fehlercodes nur deutsch; keine Sicherheitslücke | Niedrig; Nachzug empfohlen |
| S3/B-07 | PASS (lokal)/NOT TESTED (Negativpfade) | 6/6 s3rver; Produktion-S3 nicht geprüft; falsche Credentials/Timeout/Netzwerk nicht separat getestet | G-05 Produktionskonfiguration |
| Produktionskonfiguration/Env-Doku-Drift | WARNING/offen | `.env.vercel.production` nur Schlüsselnamen (keine Werte gelesen); `CRON_SECRET` in `.env.example`, nicht in lokaler Liste; Vercel nicht geprüft | G-05 |
| B-05 Migration 28 | WARNING/offen | 6 Drops, kein Down-Pfad, Datenverlust unvermeidbar; nur Fixture-Simulation | **G-07 blockiert Produktion** |
| B-09 / Z-02 / Z-03 | WARNING/offen | Jest-Open-Handle-Hinweis; „59 Tabellen“ unsicher vs. 76 bei Ledger 25; `Pre_Changelog.md` fehlt | Doku-/Test-Hygiene, kein akuter Sicherheitsbruch |

## F. Technische Begründung (Z-01, T-2, B-03, B-05)

- **Z-01 (Option A gewählt):** Vorher protokollierte `loginWithCredentials` `USER_LOGIN` vor der Session-Erstellung; ein Session-/Commit-Fehler hinterließ ein Erfolgs-Audit ohne Session. Jetzt erstellt `createDatabaseSession` Session und Audit in einer Transaktion; jeder Audit-/Session-/Commit-Fehler rollt beides zurück (fail closed). `authenticateUser` (z. B. NextAuth-Callback) schreibt kein Erfolgs-Audit mehr, sodass keine Doppel-/Widerspruchs-Einträge entstehen. Fehlgeschlagene Credentials werden weiterhin als `USER_LOGIN_FAILED` (außerhalb der Erfolgs-Tx) protokolliert. Kompatibel mit NextAuth-JWT/Session-Vertrag; keine Schemaänderung. Bewertung: **PASS/FIXED**.
- **T-2:** Deterministische, echte PostgreSQL-Fehler statt Service-Mocks: BEFORE-Trigger mit `RAISE EXCEPTION` für Audit-/Token-/Session-/Desktop-/Credential-Writes, deferred Constraint-Trigger für Commit-Fehler, `pg_terminate_backend(pg_backend_pid())` für Verbindungsabbruch, `statement_timeout` + `pg_sleep(1)`-Trigger für Statement-Timeout, konkurrierende Row-Lock + `lock_timeout`, TCP-Blackhole + `connectionTimeoutMillis=300` für Connection-Timeout. Keine Zufalls-Sleeps. Jeder Fall prüft vollständigen Rollback,alten gültigen Zustand, keinen Teil-Write, sicheren Retry und sanitisierte Antwort/Logs. Bewertung: **PASS/FIXED**.
- **B-03:** Bilinguale Claim-/Hosting-Heuristik (DE/EN) mit Negationskontext, Passivformen (`betreibt`/`betrieben`), Hosting-/Monitoring-False-Positive-Schutz, Platzhalter- und Pflichtangabenprüfung. Sie ersetzt keine Rechtsprüfung und kann FN/FP haben; Änderungen bleiben versioniert, auditiert und manuell freizugeben. Bewertung: **PASS mit Restrisiko/G-06**.
- **B-05:** Migration 28 bleibt unverändert destruktiv; sicherer Pfad ist neuer Code (11 Spalten, nutzt Defaults) → Backup/Freigabe → Migration 28 → Verify. Altes 17-Spalten-Tracking bricht nach 28 (best effort). Keine Produktionsmigration. Bewertung: **WARNING/offen, Produktionsblocker**.

## G. Testübersicht (Security-relevant)

| Prüfung | Ergebnis | Ausgeführt | Details |
| --- | --- | --- | --- |
| Unit gesamt | PASS | ja | 133 Suiten / 1594 Tests, Exit 0 |
| Integration gesamt | PASS | ja | 22 Suiten / 356 Tests, 0 übersprungen, Exit 0; Open-Handle-Hinweis (B-09) |
| Race-Suite | PASS | ja | 23/23, in Integration enthalten |
| Z-01 Login-Audit-Konsistenz | PASS | ja | 7/7 (Erfolg, falsche Credentials, Session-, Audit-, Commit-Fehler, stale Credential, parallele Logins) |
| T-2 echte DB-Fehler | PASS | ja | 12/12 Rollback/Retry; Szenarien: Passwort-/E-Mail-Pfad je Audit-, Token-, Session-, Desktop-, Credential-Fehler, Commit-Fehler, Verbindungsabbruch, Statement-Timeout, Lock-Timeout, Connection-Timeout |
| S3 | PASS | ja | 6/6 lokal; Negativpfade NOT TESTED |
| Legal-Validator/Lifecycle | PASS | ja | 14/14, 26/26 Unit, 16/16 Lifecycle |
| Typecheck/ESLint | PASS/WARNUNG | ja | Exit 0; 0 Fehler / 13 Baseline-Warnungen |
| i18n normal/strict | PASS/WARNUNG | ja | 7×1077 Exit 0; strict Exit 1 188/74 |
| Contract/Migration/Verify | PASS | ja | Emit Exit 0; Fresh 28/476, Upgrade 27/470→1/6, Verify Exit 0 |
| Build/git diff --check | PASS | ja | 920/920 Seiten (isolierte Kopie), Exit 0; diff check Exit 0 |

## H. Migrationsergebnisse

Fresh 28/476/81 Tabellen; Upgrade 27/470→1/6; Strict Verify Exit 0. B-05-Simulation: 1200 Zeilen, 17→11 Spalten, 6 Drops, 300 Zeilen mit Individualwerten, 36.345 Bytes Verlust, Retained-Checksum `3fd3587be209df10424827af57685860` stabil; alter 17-Spalten-Insert auf Schema 28 scheitert (`column "os" ... does not exist`), neuer 11-Spalten-Insert auf Schema 27 funktioniert mit Defaults. Keine Produktionsmigration.

## I. Contract-Hashes

`storageHash 06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f`; `profileHash 3916f444a8a17ad749191acf9e08dad97d1a327b88c2f1d45d12f240296aa8b2`; `executionHash e79f39b356c933f31de7caf0bfd9ad2d84575a37b7d4c6cc41ef322fe3fda61c`; Emit Exit 0; `refs/db.json` unverändert.

## J. i18n-Ergebnisse (Sicherheitsbezug)

7 Sprachen × 1077 Keys vollständig; strict 188 Treffer/74 Dateien, alle 188 klassifiziert (185 UI-Hardcodes + 3 Beispiel-URLs, 0 False Positives), Verteilung Admin 63/Public 35/News 29/Developer 23/Account 17/SystemAdmin 11/Auth 5/Legal 5. Keine Phase-2G-Treffer. Account-Fehlercodes nur deutsch (I18N-01/B-08); englische API-Meldungen werden nicht angezeigt, Fehlercodes bleiben maschinenlesbar. Vollständige Liste im Anhang von `PHASE2G_RESTFINDINGS_REPORT.md`.

## K. S3-Status

Siehe D/E: 6/6 PASS lokal, keine Produktionsobjekte/-secrets; falsche Credentials/Timeout/Verbindungsfehler nicht separat ausgeführt (NOT TESTED), fehlende Konfiguration als 503 abgedeckt; Cleanup nach Abschluss.

## L. Rollback-Nachweise

- **Z-01:** Session-Rollback bei Audit-/Session-/Commit-Fehler testseitig belegt; Retry erzeugt genau eine Session und ein Audit; falsche Credentials hinterlassen kein Erfolgs-Audit.
- **T-2:** Für Passwort- und E-Mail-Änderung bleiben bei jedem injizierten Fehler Credential, Sessions, Auth-Tokens, Desktop-Sessions und Audit vollständig auf dem alten Zustand; kein Teil-Write; Retry aktiviert die Änderung atomar; Verbindungs-/Timeout-Fälle schlagen vor oder in der Tx sauber fehl.
- **B-05:** Kein Down-Skript; Daten-Rollback nur per Backup/PITR; App-Rollback nach 28 bricht altes Tracking (best effort); kein Produktionsrollback ausgeführt.

## M. Produktions-Gates

G-01 Stand, G-02 Backup, G-03 SHA-256/Restore, G-04 Schlüsselverwahrung (DPAPI CurrentUser allein unzureichend), G-05 Vercel-Env, G-06 Legal, G-07 Migrations-/Datenverlustfreigabe, G-08 Runbook: **alle BLOCKED** ohne Produktionszugriff/-freigabe. Details `PHASE2G_PRODUCTION_MIGRATION_PREFLIGHT.md`.

## N. Legal-Status

Lokale Templates/Versionierung/Audit/Consent/Restore getestet; B-03-Heuristik gehärtet, ausdrücklich keine Rechtsprüfung; Produktionsveröffentlichungen/Verantwortlichenangaben/Tracking-/Retention-/Advertising-/E-Mail-Angaben/Übersetzungen/juristische Freigabe nicht geprüft → G-06 BLOCKED. Keine automatische Veröffentlichung.

## O. Datenverlustbewertung

B-05: unvermeidbarer Verlust der sechs Spaltenwerte; lokale Fixture-Simulation quantifiziert (1200 Zeilen, 300 mit Individualwerten, 36.345 Bytes); Produktionsumfang N unbekannt (G-01); separate Freigabe G-07 und Backup/Restore G-02/G-03 nötig; Migration nicht ausgeführt.

## P. Unabhängige Prüfung

Die einmalige unabhängige Nachprüfung wurde mit `freebuff-auditor` (allein, read-only, ohne Änderungen) gegen HEAD `2738fdbdb3a058083fdff575eebd7be0b2d2ef89` durchgeführt. Urteil: **GRÜN mit kleinen Doku-Auflagen**; **CONDITIONAL GO** und **Produktionsmigration NO-GO** sind haltbar, keine offenen kritischen/hohen Code-Befunde. Der Prüfer las die kritischen Pfade selbst und führte 48 Integrationstests erneut aus (7 Z-01, 12 T-2, 23 Race, 6 S3) – 48/48 PASS in 76,4 s; Typecheck Exit 0; Legal-Validator 14/14 PASS; Fresh-/Upgrade-Verify Exit 0; 28 Ledger-Einträge, 81 Tabellen, 11 Spalten/5 Indizes, Checksum `3fd3587be…` stabil; i18n strict 188/74 bestätigt; G-01…G-08 zu Recht BLOCKED; keine Secrets in Berichten. Die Voll-Suiten (133/1594 Unit, 22/356 Integration) wurden vom Prüfer nicht erneut komplett ausgeführt, sondern über die vorhandenen Logs und Zählwerte abgeglichen. Vom Prüfer benannte Doku-Mängel (P-Platzhalter, fehlende B-03-Matrix, unvollständiger Migrationsbefehl, fehlende Empfehlungsspalte, MEGA-Tabellenformat) wurden nach dem Audit umgesetzt; keine zweite Prüfung.

## Q. Restrisiken

B-05/G-01…G-08 (Produktionsnachweise, destruktive Migration), B-03/G-06 (Heuristik/Rechtsprüfung), B-08/I18N-01, B-09, S3-Negativpfade, Z-02/Z-03, kein Pen-Test/Produktions-Smoke. Keine offenen kritischen/hohen Sicherheitsbefunde im Code.

## R. Empfohlene nächste Phase

Phase 2H – Produktions-Gate- und Freigabephase (G-01 read-only, G-02/G-03 Backup+Restore, G-04 Schlüsselverwahrung, G-05 Vercel-Status, G-06 Legal-Freigabe, G-07 Datenverlust-/Policy-Freigabe, G-08 Runbook); danach neuer Code → Migration 28 → Verify/Smoke. Parallel i18n-/Account-Meldungen und S3-Negativtests.

## S. Entscheidung

**Phase 2G Technische Security Acceptance: CONDITIONAL GO.** Kritische/Hoch-Befunde geschlossen, Z-01/T-2/B-03/S3 nachgewiesen; Restpunkte sind abgegrenzte Produktions-/Prozessnachweise und niedrige Restrisiken. **Produktionsmigration: NO-GO**, solange G-01…G-08 nicht geschlossen, geprüft und ausdrücklich freigegeben sind. Keine Produktionsaktion ausgeführt.
