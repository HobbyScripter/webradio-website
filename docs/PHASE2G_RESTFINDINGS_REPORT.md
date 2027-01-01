# Phase 2G – Restbefunde, Security Review und i18n-Klassifikation (Stand 2026-12-31)

**Worktree:** `F:/Dev/webradio-website-phase1b`  
**Branch:** `feature/phase1b-rbac`  
**Tatsächlich geprüfter HEAD:** `2738fdbdb3a058083fdff575eebd7be0b2d2ef89`  
**Ergebnis:** Restbefunde bewertet/geschlossen; **Phase 2G: CONDITIONAL GO**, **Produktionsmigration: NO-GO**.

## A. Ausgangszustand

Vorprüfung: Worktree/Branch/HEAD korrekt; 106 Git-Status-Einträge (81 ` M`, 25 `??`), `Pre_Changelog.md` fehlt. Vor den fünf Phase-2G-Berichten 109 Einträge (82 ` M`, 27 `??`), mit Berichten 114 (82 ` M`, 32 `??`). Keine Produktionszugriffe, keine Produktionsmigration, kein Deployment, keine Commits/Pushes/Merges, keine Änderungen an Desktop-Repo/anderen Worktrees, keine erfundene Ersatzdatei für `Pre_Changelog.md`.

## B. Geprüfte Phase-2-Berichte

`PHASE2A_CORRECTION_REPORT.md` (F-01…F-12), `PHASE2B_AUDIT_REPORT.md`, `PHASE2C_CORRECTION_REPORT.md`, `PHASE2D_AUDIT_REPORT.md`, `PHASE2E_TECHNICAL_ACCEPTANCE.md`, `PHASE2F_SECURITY_CORRECTION_REPORT.md`, `PHASE2F_REACCEPTANCE_REPORT.md`, `PHASE3A_PRODUCTION_MIGRATION_PLAN.md`, `MEGA_PHASE_ACCEPTANCE_REPORT.md`. Frühere Aussagen wurden als Ausgangsbehauptung geprüft und nur mit eigenem Test-/Laufnachweis übernommen.

## C. Tatsächlich geänderte Dateien (Phase 2G)

`src/lib/auth-service.ts` (Z-01), `src/lib/__tests__/db.integration.test.ts` (Z-01-Test), `src/lib/__tests__/account-credential-race.integration.test.ts` (Z-01-Assertions), `src/lib/__tests__/login-audit-consistency.integration.test.ts` (neu, 7 Tests), `src/lib/__tests__/account-credential-db-failures.integration.test.ts` (neu, 12 Tests), `src/lib/legal-template.ts` (B-03), `src/lib/__tests__/legal-template.test.ts` (B-03) sowie die fünf Dokumente `docs/PHASE2G_*.md`. Keine Änderung an Migration 28; bestehende Phase-2A–2F-Änderungen erhalten.

## D. Korrigierte Befunde (Phase 2G)

- **Z-01 (Niedrig) – FIXED/PASS:** `USER_LOGIN`-Audit wird in derselben Transaktion wie die Session geschrieben (`createDatabaseSession(..., { auditLogin: true })`), Audit-Fehler rollt die Session zurück (fail closed), `authenticateUser` allein schreibt kein Audit. Tests: 7/7 (`login-audit-consistency`), Race-Assertions.
- **T-2 (Testgrenze) – FIXED/PASS:** 12/12 Tests mit echten PostgreSQL-Fehlern (Trigger-`RAISE EXCEPTION`, deferred Commit-Trigger, `pg_terminate_backend(pg_backend_pid())`, `statement_timeout`, Row-Lock + `lock_timeout`, TCP-Blackhole/Connection-Timeout); vollständiger Rollback, konsistente Credentials/Sessions/Tokens/Desktop/Audit, sicherer Retry, sanitisierte Fehlerausgaben.
- **B-03 (Mittel, heuristisch) – PASS mit Restrisiko:** Deut/Englisch, `betreibt/betrieben`/Passiv, Negation, „Website-Überwachung“, Hosting-Kontext, mehrere Verantwortliche, Platzhalterformate, Pflichtangaben; 14/14 Tests (45+21 Bestand, 29+38 neue Claim-/Hosting-Fälle, Platzhalter-/Grenzfälle). Keine Rechtsberatung; G-06 bleibt zwingend.
- **S3 (B-07) – PASS:** 6/6 gegen lokalen `s3rver` (isoliert, Testbucket/-schlüssel, keine Produktion); in voller Integration enthalten.

## E. Offene Befunde und Restrisiken (vollständige Übersicht)

| ID | Schwere | Status | Ursache / betroffene Dateien | Lösung / Nachweis | Restrisiko | Blockiert Produktionsmigration? | Empfehlung |
| --- | --- | --- | --- | --- | --- | --- | --- |
| B-01c | Hoch | PASS/FIXED (Phase 2F, erneut grün) | Paralleler Credential-Race; `account/password`, `account/profile`, `auth-service.ts`, `account-security.ts` | User-Lock + Session-Lock + Revalidierung in Tx; Race-Suite 23/23, volle Integration 356/356 | Niedrig | Nein (erledigt) | Als geschlossen führen; Race-Regression im CI halten. |
| M-1 | Mittel | PASS/FIXED | Zielkonto nicht gesperrt in Rollen-/Rechte-/Sperr-/Verify-Flows; `privileged-locks.ts`, `auth-service.ts`, `permission-service.ts`, `account-suspension.ts`, `account-service.ts` | `lockUserTarget()`, Race-Test; Integration grün | Niedrig | Nein | Geschlossen; Lock-Helfer bei neuen Admin-Pfaden wiederverwenden. |
| N-1 | Niedrig | PASS/FIXED | Reauth-Proof nicht an Session-ID gebunden; `reauth.ts`, `auth-service.ts` | `proof.sessionId === session.id`; Test | Niedrig | Nein | Geschlossen; Session-Bindung bei Reauth-Erweiterungen beibehalten. |
| N-2 | Niedrig | PASS/FIXED | Unique-E-Mail-Kollision 500 statt 409; `account/profile/route.ts` | 409 `EMAIL_EXISTS`; Kollisionstest | Niedrig | Nein | Geschlossen; 409-Vertrag in API-Doku führen. |
| T-1 | Testlücke | PASS/FIXED | Zwei-Session-Races fehlten; Race-Suite | Tests 19/20, 23/23 | Niedrig | Nein | Geschlossen; Race-Suite regelmäßig ausführen. |
| T-2 | Testgrenze | PASS/FIXED (Phase 2G) | Rollback nur Service-Mock; neue DB-Failure-Suite | 12/12 echte PG-Fehler, Rollback/Retry | Niedrig | Nein | Geschlossen; DB-Failure-Suite in Integration behalten. |
| Z-01 | Niedrig | PASS/FIXED (Phase 2G) | Erfolgs-Audit vor Session; `auth-service.ts` | Audit in Session-Tx, fail closed; 7/7 Tests | Niedrig | Nein | Geschlossen; Audit-/Session-Kopplung nicht aufweichen. |
| B-04 | Niedrig | PASS | Marker/Contract/Snapshots/Alt-Zweig; `prisma/contract.*`, `migrations/**` | Emit-Hashes, Fresh/Upgrade/Verify; G-01 prüft Produktion | Niedrig | G-01 | Lokal geschlossen; Produktionsmarker über G-01 abgleichen. |
| B-06 | Niedrig | PASS | Data-Sources-Permissions; `api/admin/data-sources/route.ts`, UI | `analytics.view`/`system.settings.manage`, Tests | Niedrig | Nein | Geschlossen; Permission-Checks bei UI-Änderungen mitprüfen. |
| F-01 | Hinweis | PASS | Download-Tracking/DNT/GPC/Bot/Prefetch/Retention; `analytics/website.ts`, `download-tracking.ts`, Download-Route | Unit-/Routen-/Retention-Tests, Code | Gering | G-06/G-08 | Geschlossen; Retention/DNT-GPC bei Legal-/Tracking-Änderungen mitprüfen. |
| F-02 | Hinweis | PASS | Profil-API Rate-Limit, E-Mail-Wechsel, Token-/Session-/Desktop-Widerruf, Reauth | Integration + Race | Niedrig | Nein | Geschlossen; bei neuen Kontofunktionen Reauth/Widerruf mitdenken. |
| F-03 | Hinweis | PASS | Legal-DB-Fehler/Fehlerzustand/kein Template-Fallback; `legal-document-service.ts`, Legal-Komponenten | Unit-/UI-Tests | Gering | Nein | Geschlossen; Fehlerzustand ohne Template-Fallback beibehalten. |
| F-04 | Hinweis | PASS | Legal-Publish-Race; `legal-document-service.ts` | Advisory-Lock, Lifecycle 16/16 | Typ-Pfad-Parallelfall gering | Nein | Geschlossen; Advisory-Lock-Namespace dokumentieren/behalten. |
| F-05/B-03 | Mittel | PASS/WARNING (Heuristik) | Legal-Validator; `legal-template.ts` | 14/14 Tests + Matrix; manuelle/rechtliche Prüfung nötig | FN/FP möglich | G-06 | Geschlossen mit Restrisiko; juristische Prüfung G-06 einholen. |
| F-06 | Hinweis | PASS | Admin Data-Sources UI/API-Berechtigung | Server-/UI-Tests | Gering | Nein | Geschlossen; serverseitige Permission bleibt maßgeblich. |
| F-07 | Hinweis | PASS | Override-UI/API-Grenzen, ADMIN/SYSTEM_ADMIN | Tests + Code | Gering | Nein | Geschlossen; SYSTEM_ADMIN-Schutz nicht lockern. |
| F-08 | Hinweis | PASS | Session-Anzeige nur gültige Web-Sessions | Unit-/Integrationstests | Gering | Nein | Geschlossen; Sitzungsanzeige auf gültige Web-Sessions begrenzen. |
| F-09 | Hinweis | PASS | Home-Download-CTAs `?src=home` | Tests | Gering | Nein | Geschlossen; CTA-Parameter bei neuen Landingpages prüfen. |
| F-10 | Hinweis | PASS | Legal-Chrome/Consent/Titel i18n 7 Sprachen | 7×1077 Tests, Legal Unit | Gering | G-06 | Geschlossen; Legal-Chrome/Consent bei Textänderungen mitprüfen. |
| F-11 | Hinweis | PASS | Doku Analytics/Downloads/Retention/Legal-Marker; Docs | Doku-Prüfung, Zielmarker | Z-02/Z-03 offen | G-01 | Geschlossen; Doku-Drift Z-02 mit G-01 bereinigen. |
| F-12 | Mittel | PASS/WARNING/NOT TESTED | Testlücken, Open Handle, S3; Tests | S3 6/6; B-09 offen; S3-Negativpfade nicht explizit | Niedrig | Nein | Teilweise offen: B-09 und S3-Negativpfade nachziehen. |
| B-02 | Mittel | PASS/FIXED | Idempotentes Legal-Publishing; `legal-document-service.ts` | Lifecycle-Tests | Typ-Pfad-Parallelfall gering | Nein | Geschlossen; Publish-Idempotenz weiter testen. |
| B-05 | Hoch (Gate) | WARNING/offen | Destruktive Migration 28, 6 Drops; `migrations/app/20261229T1457_minimize_download_events/*` | Bewertung + Matrix; nicht ausgeführt | Datenverlust, kein Down-Pfad | **Ja (G-07)** | Offen: Backup/Restore und Datenverlustfreigabe G-02/G-03/G-07 vor Migration. |
| B-07/S3 | Mittel | PASS (lokal) | S3-Suite; `news-media-s3.integration.test.ts`, `news/storage.ts` | 6/6 s3rver; Produktion separat G-05 | Lokaler Emulator ≠ Prod | Nein, aber G-05 | Lokal geschlossen; Produktions-Storage über G-05 prüfen, Negativtests nachziehen. |
| B-08/I18N-01 | Niedrig | WARNING/offen | 188 Hardcodes/74 Dateien; `account-messages.ts` deutsch-only | Klassifikation Anhang; keine neuen Treffer | Lokalisierungslücke | Nein | Offen niedrig: Account-Fehlercodes in 7 Sprachen nachziehen. |
| B-09 | Niedrig | WARNING/offen | Jest-Open-Handle-Hinweis | Standardlauf beobachtet; kein Lecknachweis | Teardown-Restrisiko | Nein | Offen niedrig: Teardown/Open Handle untersuchen. |
| B-10 | Niedrig | PASS | Advisory-Lock-Namespaces 864201504/864201503 | Lifecycle-Tests | Gering | Nein | Geschlossen; Lock-Namespaces dokumentiert halten. |
| Z-02 | Mittel (Doku) | WARNING/offen | „59 Tabellen“ vs. 76 bei Ledger 25 | G-01 misst Produktion | Fehlannahme Produktionsbestand | G-01/G-08 | Offen: Produktionsbestand in G-01 messen und Doku korrigieren. |
| Z-03 | Niedrig (Doku) | WARNING/offen | `Pre_Changelog.md` fehlt | dokumentiert, nicht erfunden | Doku-Lücke | Nein | Offen: `Pre_Changelog.md` klären oder Prozess anpassen; nicht erfinden. |

## F. Technische Begründung und Security Review

- **Konto/Session/Credentials:** B-01c, M-1, N-1, N-2, T-1 sind durch Phase-2F-Code und erneut grüne Race-/Integrationssuite belegt (User-/Session-Locks in Schreibtransaktion, Revalidierung von Credential-Fingerprint und Session-Token, atomare Session-Rotation/Token-Invalidierung/Desktop-Widerruf/Audit). Z-01 schließt die letzte Auditsemantik-Lücke: Erfolgs-Audit nur mit Session in einer Tx, fail closed. T-2 belegt echte DB-Fehler/Rollbacks für alle Teiloperationen.
- **RBAC/Permissions/Admin-Grenzen:** `analytics.view`/`system.settings.manage` serverseitig, Override-Filterung, SYSTEM_ADMIN-Schutz, Rollen-/Sperr-Flows durch bestehende Tests (u. a. permissions, role-protection, phase6) und volle Integration bestätigt; keine neue Hoch-/Kritisch-Lücke gefunden.
- **Legal Documents:** Publish-/Archivierungs-/Consent-/Restore-Lifecycle (16/16) unverändert; Validator B-03 gehärtet, bleibt Heuristik; keine automatische Veröffentlichung/Rechtsfreigabe. G-06 offen.
- **Download-Tracking/Datenschutz:** DNT/GPC/Bot/Prefetch-Filter, Datenminimierung, Download-Route (Redirect bleibt bei Skip), 90-Tage-Retention inkl. `DownloadEvent` und `WebsiteDownloadStat` durch Tests/Code belegt; Migration 28 nicht ausgeführt (G-07). Bestehende `DownloadEvent`-Daten enthalten die sechs entfernten Felder bis zur Migration.
- **API-Security/Origin/Rate-Limits/Audit:** Same-Origin-/Origin-Prüfungen, Rate-Limits, Reauth-Bindung, Audit ohne sensible Daten in bestehenden Tests; T-2 prüft sanitisierte 500-Antworten und keine Secrets/SQL/URLs in Logs.
- **Produktionskonfiguration/Doku-Drift:** `.env.vercel.production` enthält lokal nur die Schlüsselnamen `DATABASE_URL_POOLED`, `DIRECT_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET` (keine Werte gelesen); `CRON_SECRET` ist in `.env.example` vorhanden, in dieser lokalen Liste nicht; Vercel-Status nicht geprüft (G-05). Z-02/Z-03 offen.
- **i18n:** 7×1077 Keys vollständig; 188 deutsche Hardcodes/74 Dateien unverändert; 0 neue Phase-2G-Treffer; Account-Fehlercode-Mapping `account-messages.ts` nur deutsch (I18N-01).

## F1. Dokumentierte B-03-Validierungsmatrix (Heuristik, keine Rechtsprüfung)

Der Legal-Validator ist eine konservative, bilinguale (DE/EN) Heuristik. Er ersetzt keine juristische Prüfung und keine manuelle Freigabe; Änderungen an Legal Documents bleiben versioniert, auditiert und manuell freizugeben. Testnachweis: 14/14 in `src/lib/__tests__/legal-template.test.ts` (45+21 Bestands- und 29+38 neue Claim-/Hosting-Fälle sowie Platzhalter-/HTML-/Markdown-/Pflichtangaben-Fälle).

| Kategorie | Beispiel / Grenzfall | Erwartung | Abgedeckt |
| --- | --- | --- | --- |
| Verbotene Verantwortlichen-Muster DE | „Vercel betreibt die Website“, „Vercel ist Betreiber/Verantwortlicher“ | blockiert | ja |
| Verbotene Muster EN | „operated by Vercel“, „Vercel is the controller/operator“ | blockiert | ja |
| Passivformen | „von Vercel betrieben“, „wird von Vercel betrieben“ | blockiert | ja |
| Verschiedene Schreibweisen | `Vercel`, `vercel`, `Vercel Inc.`, `Vercel Inc` | blockiert | ja |
| Legitime Hosting-/Infrastrukturangaben | „Hosting durch Vercel“, „Vercel hostet die Website“ im Hosting-Kontext, Monitoring-/Infrastruktur-Nennung | erlaubt (kein FP) | ja |
| Negation | „Vercel betreibt die Website nicht“, „nicht von Vercel betrieben“ | erlaubt (kein FP) | ja |
| False-Positive-Schutz | „Website-Überwachung“, getrennte Sätze, Hosting-Kontext | erlaubt (kein FP) | ja |
| Mehrere Verantwortliche | zwei Betreiber ohne Vercel-Claim vs. Vercel als (Mit-)Betreiber | erste erlaubt, zweite blockiert | ja |
| Fremde/widersprüchliche Betreiber | fremder Betreibername oder widersprüchliche Angaben | blockiert | ja |
| Platzhalter | `TODO`, `[Name]`, `{{...}}`, Musterfirma, `deine-domain` | blockiert | ja |
| Unvollständige Pflichtangaben | fehlende Pflichtfelder in Impressum/Datenschutz | blockiert | ja |
| DE/EN-Dokumente | deutscher und englischer Text mit gleichem Claim | jeweils korrekt blockiert/erlaubt | ja |
| HTML/Markdown/Autolinks | legitime Links/Tags in Rechtstext | korrekt verarbeitet, kein FP | ja |
| FN-Grenze | unbekannte Umschreibung ohne Schlüsselbegriff | kann unerkannt bleiben; manuelle/juristische Prüfung G-06 | bewusst offen |
| Versionierung/Audit/Manuell | Publish nur nach Freigabe, keine automatische Veröffentlichung | Lifecycle 16/16 | ja |

## G. Testübersicht (Auszug; vollständige Tabelle in `PHASE2G_TECHNICAL_ACCEPTANCE.md`)

| Prüfung | Ergebnis | Ausgeführt | Details |
| --- | --- | --- | --- |
| Unit | PASS | ja | 133 Suiten / 1594 Tests, Exit 0 |
| Integration | PASS | ja | 22 Suiten / 356 Tests, 0 übersprungen, Exit 0; Open-Handle-Hinweis (B-09) |
| Race | PASS | ja | 23 Tests in Integration |
| Z-01 / T-2 | PASS | ja | 7/7 bzw. 12/12; T-2 mit echten PostgreSQL-Fehlern |
| S3 | PASS | ja | 6/6 gegen lokalen s3rver |
| Legal | PASS | ja | 14/14 Validator, 26 Unit, 16 Lifecycle |
| Typecheck / Lint | PASS / WARNUNG | ja | Exit 0; 0 Fehler, 13 Baseline-Warnungen |
| i18n normal / strict | PASS / WARNUNG | ja | 7×1077 Exit 0; strict Exit 1 mit 188/74 |
| Contract / Migrationen / Verify | PASS | ja | Hashes unverändert; Fresh 28/476, Upgrade 27/470→1/6, Strict Verify Exit 0 |
| Build / diff check | PASS | ja | 920/920 Seiten, 16 Baseline-Logzeilen, Exit 0; `git diff --check` Exit 0 |

## H. Migrationsergebnisse

Fresh 28 Migrationen/476 Operationen, 81 Tabellen; Upgrade 27/470 → 1/6 (Migration 28 destruktiv); Strict Verify jeweils Exit 0; Marker/Hashes `06df2836…`, `3916f444…`, `e79f39b3…`. B-05-Fixture: 1200 Zeilen, 17→11 Spalten, 6 Drops, 36.345 Bytes Nutzlastverlust, 300 Zeilen mit Individualwerten, Retained-Checksum `3fd3587be209df10424827af57685860` identisch. Keine Produktionsmigration ausgeführt.

## I. Contract-Hashes

`storageHash 06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f`; `profileHash 3916f444a8a17ad749191acf9e08dad97d1a327b88c2f1d45d12f240296aa8b2`; `executionHash e79f39b356c933f31de7caf0bfd9ad2d84575a37b7d4c6cc41ef322fe3fda61c`; Emit Exit 0, unverändert.

## J. i18n-Ergebnisse und Klassifikation

- **Deckung:** de/en/nl/fr/es/it/pl je 1077 Keys, keine fehlenden/überzähligen Keys; Normal-Audit Exit 0.
- **Strict:** Exit 1; **188 Treffer in 74 Dateien** (unveränderte Baseline gegenüber Phase 2F; Phase-2G-Änderungen an `auth-service.ts`, `legal-template.ts` und Tests erzeugen keine UI-Treffer).
- **Klassifikation:** 188 tatsächliche deutsche Hardcodes = **185 fest codierte deutsche UI-Texte + 3 deutsche Beispiel-/Platzhalter-URLs** (`https://<deine-domain>/api/webhooks/github`, zweimal `https://deine-website.de`); **0 bewusst locale-unabhängige Treffer/False Positives** in der Heuristik. Keine bloße Zahlenreduktion; die vollständige Liste mit Datei:Zeile steht im Anhang.
- **Verteilung nach Bereichen:** Admin 63, Public/Other 35, News 29, Developer 23, Account 17, SystemAdmin 11, Auth 5, Legal 5 (Summe 188). Schwerpunkte: `(public)/docs/page.tsx` 9; Admin downloads/News-Edit/Admin-Start je 7; Account/Profile/Audit/News/Diagnostics/System-Roles/NewsForm je 5; Legal-Admin 4.
- **Übersetzungen/Security-Meldungen:** Bestehende Legal-Translation-Notices (nur bei `translated === true`, sonst deutscher Originalhinweis) und Legal-Chrome sind in 7 Sprachen vorhanden. Neue Race-/Security-Fehlercodes werden über `account-messages.ts` jedoch **nur deutsch** gerendert (`ACCOUNT_STATE_CHANGED`, `SESSION_INVALIDATED`, `EMAIL_EXISTS`, `SESSION_INVALIDATED`, `ACCOUNT_STATE_CHANGED`, `NOT_FOUND`, `INVALID_PASSWORD`, `RATE_LIMITED`, `INTERNAL_ERROR` usw.); die englische API-`message` wird nicht angezeigt. Das ist die offene niedrige Lokalisierungslücke **I18N-01/B-08**, kein neuer Phase-2G-Treffer und kein Sicherheitsbruch; Empfehlung: Account-Fehlercodes als i18n-Keys in 7 Sprachen nachziehen.
- **Berechtigungs-/Fehlerzustände:** Admin-/Legal-Fehlermeldungen sind überwiegend hardcodiert deutsch (siehe Liste); API liefert maschinenlesbare Codes.

## K. S3-Status

6/6 Tests PASS gegen lokalen `s3rver` auf `127.0.0.1:9123` (Testbucket `news-media-test`, Testschlüssel `S3RVER`, keine echten S3-/Produktionsdaten); die Suite war Teil des vollen Integrationslaufs (22 Suiten/356 Tests) und lief nicht mehr übersprungen. Geprüft: Upload/WebP/Abruf, Dateityp-Ablehnung, Mindestgröße, Draft-Privatsphäre/Archivierung, Löschschutz bei verwendeten Bildern, Cleanup nach Löschen. Code-Inspection: fehlende Storage-Konfiguration → `NOT_CONFIGURED`/503 (Unit-/Routentest), Nicht-2xx → `UNAVAILABLE`; falsche Credentials, Timeout und Verbindungsfehler wurden nicht separat in der S3-Suite ausgeführt (**NOT TESTED**, niedriges Restrisiko). Cleanup von Server/Testdaten erfolgt nach Abschluss.

## L. Rollback-Nachweise

Z-01- und T-2-Rollbacks siehe `PHASE2G_SECURITY_REACCEPTANCE.md`; Migration 28 besitzt keinen Down-Pfad, Datenwiederherstellung nur per Backup/PITR; App-Rollback nach 28 bricht altes 17-Spalten-Tracking (best effort), kein Produktionsrollback ausgeführt. Details in `PHASE2G_TECHNICAL_ACCEPTANCE.md` und `PHASE2G_PRODUCTION_MIGRATION_PREFLIGHT.md`.

## M. Produktions-Gates

G-01…G-08 alle **BLOCKED**: kein Produktionszugriff/-berechtigung, kein Produktionsbackup/-restore, keine Schlüsselverwahrungsentscheidung (DPAPI CurrentUser allein unzureichend), keine Vercel-Umgebungsprüfung, keine juristische/operative Freigabe, keine Datenverlust-/Policy-Ausnahmefreigabe, kein freigegebenes Runbook. Details und benötigte Nachweise in `PHASE2G_MEGA_ACCEPTANCE_REPORT.md` Abschnitt M und `PHASE2G_PRODUCTION_MIGRATION_PREFLIGHT.md`.

## N. Legal-Status

Lokale Templates/Versionierung/Audit/Consent/Restore funktionsfähig und getestet; B-03-Validator bilingual gehärtet (14/14 Tests), ausdrücklich Heuristik ohne Rechtsberatung. Produktionsveröffentlichungen, Verantwortlichenangaben, Tracking-/Retention-/Advertising-/E-Mail-Angaben, Übersetzungen, juristische Prüfung und Freigaben nicht geprüft → G-06 BLOCKED. Keine automatische Veröffentlichung oder Rechtsfreigabe.

## O. Datenverlustbewertung

B-05: 6 destruktive Drops ohne Kopie; lokale Fixture-Simulation quantifiziert Verlust (1200 Zeilen, 300 mit Individualwerten, 36.345 Bytes; Retained-Daten unverändert); Produktionsumfang N unbekannt ohne G-01. Migration 28 nicht ausgeführt; separate Freigabe G-07 nötig. Details `PHASE2G_PRODUCTION_MIGRATION_PREFLIGHT.md`.

## P. Unabhängige Prüfung

Die einmalige unabhängige Nachprüfung wurde mit `freebuff-auditor` (allein, read-only, ohne Änderungen) gegen HEAD `2738fdbdb3a058083fdff575eebd7be0b2d2ef89` durchgeführt. Urteil: **GRÜN mit kleinen Doku-Auflagen**; **CONDITIONAL GO** und **Produktionsmigration NO-GO** sind haltbar, keine offenen kritischen/hohen Code-Befunde. Der Prüfer las die kritischen Pfade selbst und führte 48 Integrationstests erneut aus (7 Z-01, 12 T-2, 23 Race, 6 S3) – 48/48 PASS in 76,4 s; Typecheck Exit 0; Legal-Validator 14/14 PASS; Fresh-/Upgrade-Verify Exit 0; 28 Ledger-Einträge, 81 Tabellen, 11 Spalten/5 Indizes, Checksum `3fd3587be…` stabil; i18n strict 188/74 bestätigt; G-01…G-08 zu Recht BLOCKED; keine Secrets in Berichten. Die Voll-Suiten (133/1594 Unit, 22/356 Integration) wurden vom Prüfer nicht erneut komplett ausgeführt, sondern über die vorhandenen Logs und Zählwerte abgeglichen. Vom Prüfer benannte Doku-Mängel (P-Platzhalter, fehlende B-03-Matrix, unvollständiger Migrationsbefehl, fehlende Empfehlungsspalte, MEGA-Tabellenformat) wurden nach dem Audit umgesetzt; keine zweite Prüfung.

## Q. Restrisiken

B-05/G-07 (destruktive Migration, unbekannter Prod-Umfang), G-01…G-08 (Produktionsnachweise), B-03/G-06 (Heuristik/Rechtsprüfung), B-08/I18N-01 (i18n/Account-Meldungen), B-09 (Open Handle), S3-Negativpfade, Z-02/Z-03 (Doku). Keine neuen Hoch-/Kritisch-Befunde in Phase 2G.

## R. Empfohlene nächste Phase

Phase 2H: Produktions-Gate- und Freigabephase (read-only G-01, Backup/Restore G-02/G-03, Schlüsselverwahrung G-04, Vercel-Env-Status G-05, Legal-Freigabe G-06, Datenverlust-/Policy-Freigabe G-07, Runbook G-08); danach neuer Code → Wartungsfenster → Migration 28 → Verify/Smoke. Parallel i18n-/Account-Meldungen und S3-Negativtests nachziehen; `Pre_Changelog.md` klären.

## S. Entscheidung

**Phase 2G: CONDITIONAL GO** (kritische Sicherheitsbefunde geschlossen, Restpunkte klar abgegrenzt). **Produktionsmigration: NO-GO**, solange G-01…G-08 nicht geschlossen, nachweislich geprüft und ausdrücklich freigegeben sind. Keine Produktionsaktion ausgeführt.

## Anhang: Vollständige Strict-i18n-Trefferliste (188/74, Basis 2F, unverändert)

Klassifikation: 185 UI-Hardcodes + 3 Beispiel-/Platzhalter-URLs; 0 False Positives. Format: Datei:Zeile – Text.

- `src/app/[locale]/(account)/account/developer/page.tsx:180` – Antrag in Prüfung
- `src/app/[locale]/(account)/account/developer/page.tsx:223` – Was möchtest du veröffentlichen und welche Erfahrung bringst du mit?
- `src/app/[locale]/(account)/account/developer/page.tsx:258` – Deine Anträge
- `src/app/[locale]/(account)/account/page.tsx:53` – E-Mail-Adresse nicht bestätigt
- `src/app/[locale]/(account)/account/page.tsx:200` – Name, E-Mail und Anzeigename ändern
- `src/app/[locale]/(account)/account/page.tsx:213` – Passwort ändern und Sitzungen verwalten
- `src/app/[locale]/(account)/account/page.tsx:226` – Plugins und Themes verwalten
- `src/app/[locale]/(account)/account/page.tsx:239` – Kontodaten werden geladen...
- `src/app/[locale]/(account)/account/profile/page.tsx:123` – Profil wird geladen...
- `src/app/[locale]/(account)/account/profile/page.tsx:153` – E-Mail-Adresse nicht bestätigt
- `src/app/[locale]/(account)/account/profile/page.tsx:243` – Gib dein aktuelles Passwort ein
- `src/app/[locale]/(account)/account/profile/page.tsx:282` – Dein Name wird in der Navigation und auf deiner Profilseite angezeigt.
- `src/app/[locale]/(account)/account/profile/page.tsx:294` – Dein aktuelles Passwort ist erforderlich, um Änderungen zu bestätigen.
- `src/app/[locale]/(account)/account/security/page.tsx:375` – Sicherheitseinstellungen werden geladen...
- `src/app/[locale]/(account)/account/security/page.tsx:697` – Ändere dein Passwort regelmäßig und nach verdächtigen Aktivitäten.
- `src/app/[locale]/(account)/account/security/page.tsx:701` – Überprüfe regelmäßig deine aktiven Sitzungen und beende unbekannte Geräte.
- `src/app/[locale]/(account)/account/security/page.tsx:705` – Verwende ein möglichst langes, einzigartiges Passwort für dein Konto.
- `src/app/[locale]/(admin)/admin/advertising/advertisers/page.tsx:293` – Werbepartner werden geladen…
- `src/app/[locale]/(admin)/admin/advertising/applications/page.tsx:213` – Bewerbungen werden geladen…
- `src/app/[locale]/(admin)/admin/advertising/applications/page.tsx:357` – Rückfragen, Konditionen, nächste Schritte…
- `src/app/[locale]/(admin)/admin/advertising/applications/page.tsx:371` – Begründung für die Ablehnung…
- `src/app/[locale]/(admin)/admin/advertising/campaigns/page.tsx:343` – Bitte wählen…
- `src/app/[locale]/(admin)/admin/advertising/campaigns/page.tsx:453` – Kampagnen werden geladen…
- `src/app/[locale]/(admin)/admin/advertising/campaigns/page.tsx:559` – Statistik wird geladen…
- `src/app/[locale]/(admin)/admin/advertising/creatives/page.tsx:213` – Bitte wählen…
- `src/app/[locale]/(admin)/admin/advertising/creatives/page.tsx:291` – Werbemittel werden geladen…
- `src/app/[locale]/(admin)/admin/advertising/creatives/page.tsx:297` – Maße
- `src/app/[locale]/(admin)/admin/advertising/placements/page.tsx:81` – Platzierungen werden geladen…
- `src/app/[locale]/(admin)/admin/analytics/audience/page.tsx:49` – Länder
- `src/app/[locale]/(admin)/admin/analytics/audience/page.tsx:55` – Geräteklassen
- `src/app/[locale]/(admin)/admin/analytics/audience/page.tsx:66` – Länder
- `src/app/[locale]/(admin)/admin/analytics/page.tsx:30` – Einige Quellen nicht verfügbar
- `src/app/[locale]/(admin)/admin/analytics/page.tsx:135` – Sync-Status ist derzeit nicht verfügbar.
- `src/app/[locale]/(admin)/admin/analytics/releases/page.tsx:117` – Noch keine Release-Daten
- `src/app/[locale]/(admin)/admin/analytics/repository/page.tsx:38` – Noch keine Repository-Metadaten
- `src/app/[locale]/(admin)/admin/analytics/repository/page.tsx:65` – Commit-Aktivität
- `src/app/[locale]/(admin)/admin/analytics/sync/page.tsx:70` – Noch keine Quellenstatus-Einträge
- `src/app/[locale]/(admin)/admin/analytics/sync/page.tsx:77` – Letzte Läufe
- `src/app/[locale]/(admin)/admin/analytics/traffic/page.tsx:84` – Noch keine Traffic-Daten
- `src/app/[locale]/(admin)/admin/analytics/website/page.tsx:69` – Länder
- `src/app/[locale]/(admin)/admin/analytics/website/page.tsx:72` – Geräte und Betriebssysteme
- `src/app/[locale]/(admin)/admin/analytics/_ui.tsx:176` – Keine Datensätze vorhanden.
- `src/app/[locale]/(admin)/admin/audit/page.tsx:114` – Einträge gesamt
- `src/app/[locale]/(admin)/admin/audit/page.tsx:122` – Gefilterte Einträge
- `src/app/[locale]/(admin)/admin/audit/page.tsx:195` – Keine Audit-Einträge gefunden
- `src/app/[locale]/(admin)/admin/audit/page.tsx:203` – Audit-Einträge
- `src/app/[locale]/(admin)/admin/audit/page.tsx:283` – Audit-Protokoll wird geladen...
- `src/app/[locale]/(admin)/admin/developer-applications/page.tsx:47` – Entwickleranträge
- `src/app/[locale]/(admin)/admin/downloads/page.tsx:67` – Statistiken nicht verfügbar
- `src/app/[locale]/(admin)/admin/downloads/page.tsx:121` – Kumulative Zählerstände laut GitHub
- `src/app/[locale]/(admin)/admin/downloads/page.tsx:131` – Über /api/downloads weitergeleitet
- `src/app/[locale]/(admin)/admin/downloads/page.tsx:284` – GitHub-Zählerdifferenz (Neu)
- `src/app/[locale]/(admin)/admin/downloads/page.tsx:333` – Größe
- `src/app/[locale]/(admin)/admin/downloads/page.tsx:399` – Datenschutz- und Genauigkeitshinweis:
- `src/app/[locale]/(admin)/admin/downloads/page.tsx:412` – Ländercode
- `src/app/[locale]/(admin)/admin/legal/page.tsx:67` – Datenschutzrelevante Änderung markieren
- `src/app/[locale]/(admin)/admin/legal/[type]/page.tsx:115` – Betreiberangaben unvollständig
- `src/app/[locale]/(admin)/admin/legal/[type]/page.tsx:128` – Veröffentlichung blockiert
- `src/app/[locale]/(admin)/admin/legal/[type]/page.tsx:177` – Änderungsbeschreibung
- `src/app/[locale]/(admin)/admin/legal/[type]/page.tsx:267` – Noch keine Versionen.
- `src/app/[locale]/(admin)/admin/moderation/page.tsx:99` – Offene Fälle (gefiltert)
- `src/app/[locale]/(admin)/admin/moderation/page.tsx:126` – Suche nach Name oder Entwickler...
- `src/app/[locale]/(admin)/admin/moderation/page.tsx:281` – Moderation wird geladen...
- `src/app/[locale]/(admin)/admin/moderation/[type]/[id]/page.tsx:201` – Noch keine Entscheidung.
- `src/app/[locale]/(admin)/admin/news/categories/page.tsx:64` – Nur Kleinbuchstaben, Zahlen und Bindestriche
- `src/app/[locale]/(admin)/admin/news/categories/page.tsx:116` – Kurze Beschreibung für Kategorieübersicht und Kategorieseite
- `src/app/[locale]/(admin)/admin/news/media/page.tsx:91` – Noch keine Bilder
- `src/app/[locale]/(admin)/admin/news/media/page.tsx:178` – Bild löschen?
- `src/app/[locale]/(admin)/admin/news/page.tsx:152` – Entwürfe
- `src/app/[locale]/(admin)/admin/news/page.tsx:156` – In Prüfung
- `src/app/[locale]/(admin)/admin/news/page.tsx:168` – Veröffentlicht
- `src/app/[locale]/(admin)/admin/news/page.tsx:323` – Artikel endgültig löschen?
- `src/app/[locale]/(admin)/admin/news/page.tsx:370` – News werden geladen...
- `src/app/[locale]/(admin)/admin/news/[slug]/edit/page.tsx:206` – Artikel endgültig löschen?
- `src/app/[locale]/(admin)/admin/news/[slug]/edit/page.tsx:227` – Änderungen angefordert
- `src/app/[locale]/(admin)/admin/news/[slug]/edit/page.tsx:263` – Was muss geändert werden?
- `src/app/[locale]/(admin)/admin/news/[slug]/edit/page.tsx:356` – Zur Prüfung eingereicht
- `src/app/[locale]/(admin)/admin/news/[slug]/edit/page.tsx:360` – Geprüft von / am
- `src/app/[locale]/(admin)/admin/news/[slug]/edit/page.tsx:367` – Veröffentlicht am
- `src/app/[locale]/(admin)/admin/news/[slug]/edit/page.tsx:371` – Geplant für
- `src/app/[locale]/(admin)/admin/notifications/page.tsx:101` – Kurze, klare Mitteilung ohne Passwörter, Tokens oder persönliche Daten.
- `src/app/[locale]/(admin)/admin/notifications/page.tsx:147` – /news oder /account
- `src/app/[locale]/(admin)/admin/notifications/page.tsx:178` – Noch keine Zustellungen vorhanden.
- `src/app/[locale]/(admin)/admin/notifications/page.tsx:209` – Priorität
- `src/app/[locale]/(admin)/admin/page.tsx:93` – Einige Statistiken nicht verfügbar
- `src/app/[locale]/(admin)/admin/page.tsx:126` – In Prüfung
- `src/app/[locale]/(admin)/admin/page.tsx:145` – Veröffentlichte Inhalte
- `src/app/[locale]/(admin)/admin/page.tsx:164` – Nicht veröffentlichte News
- `src/app/[locale]/(admin)/admin/page.tsx:215` – E-Mail-Versand nicht konfiguriert
- `src/app/[locale]/(admin)/admin/page.tsx:233` – Audit-Einträge nicht verfügbar
- `src/app/[locale]/(admin)/admin/page.tsx:237` – Keine Audit-Einträge gefunden
- `src/app/[locale]/(admin)/admin/partners/page.tsx:273` – Partner werden geladen…
- `src/app/[locale]/(admin)/admin/partners/page.tsx:645` – Keine Historie verfügbar.
- `src/app/[locale]/(admin)/admin/reports/page.tsx:128` – Ziel nicht mehr vorhanden
- `src/app/[locale]/(admin)/admin/settings/integrations/github/page.tsx:47` – GitHub-Status nicht verfügbar
- `src/app/[locale]/(admin)/admin/settings/integrations/github/page.tsx:228` – Geprüft
- `src/app/[locale]/(admin)/admin/settings/integrations/github/page.tsx:261` – https://&lt;deine-domain&gt;/api/webhooks/github
- `src/app/[locale]/(admin)/admin/settings/integrations/github/page.tsx:262` – und
- `src/app/[locale]/(admin)/admin/users/page.tsx:128` – Suche nach E-Mail oder Name...
- `src/app/[locale]/(admin)/admin/users/page.tsx:299` – Benutzer werden geladen...
- `src/app/[locale]/(admin)/admin/users/[id]/page.tsx:382` – Keine Audit-Einträge vorhanden.
- `src/app/[locale]/(auth)/auth/forgot-password/page.tsx:56` – Passwort zurücksetzen
- `src/app/[locale]/(auth)/auth/reset-password/page.tsx:73` – Link unvollständig
- `src/app/[locale]/(auth)/auth/verify-email/page.tsx:50` – Link unvollständig
- `src/app/[locale]/(auth)/auth/verify-email/page.tsx:66` – E-Mail-Adresse bestätigen
- `src/app/[locale]/(auth)/auth/verify-email/resend/page.tsx:19` – E-Mail bestätigen
- `src/app/[locale]/(developer)/developer/api/page.tsx:87` – Verfügbare Endpunkte
- `src/app/[locale]/(developer)/developer/diagnostics/page.tsx:58` – Noch kein Entwicklerprofil angelegt.
- `src/app/[locale]/(developer)/developer/diagnostics/page.tsx:73` – In Prüfung
- `src/app/[locale]/(developer)/developer/diagnostics/page.tsx:77` – Änderungen offen
- `src/app/[locale]/(developer)/developer/diagnostics/page.tsx:96` – Keine eigenen Audit-Einträge vorhanden.
- `src/app/[locale]/(developer)/developer/diagnostics/page.tsx:112` – Einschränkung
- `src/app/[locale]/(developer)/developer/page.tsx:58` – Entwickler-Übersicht
- `src/app/[locale]/(developer)/developer/page.tsx:136` – In Prüfung
- `src/app/[locale]/(developer)/developer/page.tsx:259` – Noch keine Erweiterungen eingereicht
- `src/app/[locale]/(developer)/developer/plugins/page.tsx:183` – Deine Plugins mit Status und letzter Version
- `src/app/[locale]/(developer)/developer/plugins/page.tsx:265` – Plugins werden geladen...
- `src/app/[locale]/(developer)/developer/profile/create/page.tsx:151` – Erzähle etwas über dich...
- `src/app/[locale]/(developer)/developer/profile/create/page.tsx:187` – https://deine-website.de
- `src/app/[locale]/(developer)/developer/profile/edit/page.tsx:167` – Erzähle etwas über dich...
- `src/app/[locale]/(developer)/developer/profile/edit/page.tsx:205` – https://deine-website.de
- `src/app/[locale]/(developer)/developer/submissions/page.tsx:164` – In Prüfung
- `src/app/[locale]/(developer)/developer/submissions/page.tsx:192` – Überarbeitung nötig
- `src/app/[locale]/(developer)/developer/submissions/page.tsx:215` – Noch keine Einreichungen
- `src/app/[locale]/(developer)/developer/submissions/page.tsx:290` – Öffentliche Seite ansehen
- `src/app/[locale]/(developer)/developer/themes/page.tsx:89` – Verwalte deine Theme-Erweiterungen
- `src/app/[locale]/(developer)/developer/themes/page.tsx:157` – Noch keine Themes
- `src/app/[locale]/(developer)/developer/themes/page.tsx:173` – Deine Themes mit Status und letzter Version
- `src/app/[locale]/(developer)/developer/themes/page.tsx:257` – Themes werden geladen...
- `src/app/[locale]/(public)/advertising/AdvertisingForm.tsx:145` – Bewerbung erfolgreich eingereicht
- `src/app/[locale]/(public)/advertising/AdvertisingForm.tsx:261` – Öffentliche Informationsseiten
- `src/app/[locale]/(public)/advertising/page.tsx:64` – Unsere Werbemöglichkeiten
- `src/app/[locale]/(public)/docs/page.tsx:119` – WebRadio: Radio hören, ohne Umwege
- `src/app/[locale]/(public)/docs/page.tsx:165` – Weltweite Sendersuche mit Filtern nach Land, Sprache und Genre.
- `src/app/[locale]/(public)/docs/page.tsx:166` – Favoriten und zuletzt gehörte Sender, lokal gespeichert.
- `src/app/[locale]/(public)/docs/page.tsx:167` – Stabile Wiedergabe über eine native Audiopipeline.
- `src/app/[locale]/(public)/docs/page.tsx:168` – Plugins für zusätzliche Funktionen, Themes für das Aussehen.
- `src/app/[locale]/(public)/docs/page.tsx:169` – Automatische Updates über die Release-Seite des Projekts.
- `src/app/[locale]/(public)/docs/page.tsx:181` – Die Datei öffnen und dem Installationsprogramm folgen.
- `src/app/[locale]/(public)/docs/page.tsx:182` – WebRadio über das Startmenü starten.
- `src/app/[locale]/(public)/docs/page.tsx:264` – Häufige Fragen
- `src/app/[locale]/(public)/news/category/[slug]/page.tsx:134` – Kategorie konnte nicht geladen werden
- `src/app/[locale]/(public)/news/category/[slug]/page.tsx:158` – Beiträge konnten nicht geladen werden
- `src/app/[locale]/(public)/news/category/[slug]/page.tsx:188` – Noch keine Beiträge
- `src/app/[locale]/(public)/news/page.tsx:104` – Neuigkeiten konnten nicht geladen werden
- `src/app/[locale]/(public)/news/page.tsx:217` – Titel, Zusammenfassung oder Inhalt durchsuchen
- `src/app/[locale]/(public)/news/[slug]/page.tsx:76` – Beitrag konnte nicht geladen werden
- `src/app/[locale]/(public)/partners/page.tsx:106` – Noch keine Partner veröffentlicht
- `src/app/[locale]/(public)/plugin-einreichen/page.tsx:102` – In fünf Schritten in den Katalog
- `src/app/[locale]/(public)/plugin-einreichen/page.tsx:125` – Das braucht dein Plugin
- `src/app/[locale]/(public)/plugins/page.tsx:61` – Plugin-Katalog nicht erreichbar
- `src/app/[locale]/(public)/plugins/page.tsx:74` – Plugins nach Name oder Beschreibung durchsuchen …
- `src/app/[locale]/(public)/plugins/page.tsx:160` – Plugins für dein WebRadio
- `src/app/[locale]/(public)/plugins/[slug]/page.tsx:76` – Plugin konnte nicht geladen werden
- `src/app/[locale]/(public)/roadmap/page.tsx:46` – Roadmap konnte nicht geladen werden
- `src/app/[locale]/(public)/roadmap/page.tsx:57` – Noch keine Roadmap-Einträge
- `src/app/[locale]/(public)/themes/page.tsx:61` – Theme-Katalog nicht erreichbar
- `src/app/[locale]/(public)/themes/page.tsx:74` – Themes nach Name oder Beschreibung durchsuchen …
- `src/app/[locale]/(public)/themes/page.tsx:160` – Themes für deine Oberfläche
- `src/app/[locale]/(public)/themes/[slug]/page.tsx:77` – Theme konnte nicht geladen werden
- `src/app/[locale]/(system-admin)/system-admin/audit/page.tsx:26` – Letzte 50 Einträge
- `src/app/[locale]/(system-admin)/system-admin/audit/page.tsx:28` – Keine Audit-Einträge vorhanden.
- `src/app/[locale]/(system-admin)/system-admin/configuration/page.tsx:192` – Hinweis zu Änderungen
- `src/app/[locale]/(system-admin)/system-admin/infrastructure/page.tsx:87` – PostgreSQL ist verbunden und erreichbar.
- `src/app/[locale]/(system-admin)/system-admin/infrastructure/page.tsx:118` – Audit-Einträge
- `src/app/[locale]/(system-admin)/system-admin/permissions/page.tsx:26` – Geschützte Permissions
- `src/app/[locale]/(system-admin)/system-admin/roles/page.tsx:64` – alle Berechtigungen
- `src/app/[locale]/(system-admin)/system-admin/roles/page.tsx:71` – • SYSTEM_ADMIN kann nur über den auditierten CLI-Bootstrap/Recovery-Weg vergeben werden
- `src/app/[locale]/(system-admin)/system-admin/roles/page.tsx:72` – • Der letzte SYSTEM_ADMIN darf nicht entfernt werden
- `src/app/[locale]/(system-admin)/system-admin/roles/page.tsx:73` – • Rollenänderungen werden im Audit-Protokoll protokolliert
- `src/app/[locale]/(system-admin)/system-admin/roles/page.tsx:74` – • Normale Administratoren können ihre eigene Rolle nicht ändern
- `src/components/dashboard/CatalogEntryForm.tsx:87` – Nur Kleinbuchstaben, Zahlen und Bindestriche
- `src/components/dashboard/DashboardBreadcrumbs.tsx:75` – Brotkrümelnavigation
- `src/components/dashboard/NewsForm.tsx:201` – Nur Kleinbuchstaben, Zahlen und Bindestriche
- `src/components/dashboard/NewsForm.tsx:205` – Bestimmt die öffentliche URL /news/&lt;slug&gt;.
- `src/components/dashboard/NewsForm.tsx:220` – Wird in der Übersicht und als Vorschautext verwendet.
- `src/components/dashboard/NewsForm.tsx:396` – Beschreibt das Bild für Screenreader
- `src/components/dashboard/NewsForm.tsx:439` – Bild wird hochgeladen…
- `src/components/dashboard/NewsSchedulePanel.tsx:58` – Optionales Veröffentlichungsende
- `src/components/dashboard/RoleChangeForm.tsx:76` – Ich bestätige die Rollenänderung. Sie wird auditiert.
- `src/components/dashboard/RoleChangeForm.tsx:87` – Wähle eine andere Rolle, um zu speichern.
- `src/components/dashboard/VersionForm.tsx:272` – Release auswählen
- `src/components/dashboard/VersionForm.tsx:426` – Was ist neu in dieser Version?
- `src/components/news/NewsArticle.tsx:283` – Übersetzung fehlt – deutscher Originaltext.
- `src/components/public/CatalogDetail.tsx:131` – Paketgröße
- `src/components/public/CatalogDetail.tsx:172` – Für diese Version ist kein Prüfwert hinterlegt.
- `src/components/public/CatalogDetail.tsx:237` – Dort den Ordner für Erweiterungen öffnen.
- `src/components/public/ReportForm.tsx:128` – Was ist an diesem Eintrag problematisch? Bitte keine personenbezogenen Daten Dritter.
