# Phase 2G – Preflight für die Produktionsmigration (Stand 2026-12-31)

**Worktree:** `F:/Dev/webradio-website-phase1b`  
**Branch:** `feature/phase1b-rbac`  
**Tatsächlich geprüfter HEAD:** `2738fdbdb3a058083fdff575eebd7be0b2d2ef89`  
**Status:** Migration technisch untersucht und Pfad vorbereitet, aber **NICHT ausgeführt**. **Produktionsmigration: NO-GO**; G-01…G-08 alle **BLOCKED**. Kein Produktionszugriff, kein Backup, kein Deployment, keine Secrets gelesen.

> **Korrekturhinweis Phase 3C (2027-01-01):** Dieses Preflight hatte keinen Produktionszugriff und basiert auf dem historischen Stand **Ledger 25**. Read-only-Messungen (Phase 3B/3C) belegen **Ledger 26** seit **2026-12-21T14:49:38.285Z** (PR #10, Merge 2026-12-21T14:42:09Z, Deployment `dpl_GD3ipd1QwcYXM8yU6yrffh8TpJho` von Commit `058ed9e…`). Migration 26 ist angewendet und nicht mehr ausstehend; ausstehend sind 27 und 28. Restore-Nachweis und aktueller Gate-Stand: `docs/PHASE3C_BLOCKER_RESOLUTION_AND_GITHUB_PR_REPORT.md`; Runbook: `docs/PRISMA_POSTGRES_RESTORE_RUNBOOK.md`.

## A. Ausgangszustand

Vorprüfung: 106 Git-Status-Einträge (81 ` M`, 25 `??`), 109 vor Berichten (82 ` M`, 27 `??`), 114 mit fünf Berichten (82 ` M`, 32 `??`); `Pre_Changelog.md` fehlt. Ausgangsbasis: Phase-2A–2F-Berichte, `PHASE3A_PRODUCTION_MIGRATION_PLAN.md`, Migrationen 26–28, Contract-Marker/Hashes. Keine Produktionsverbindung, keine ausdrückliche Berechtigung für Produktionszugriffe. Lokale `.env.vercel.production` enthält nur Schlüsselnamen (`DATABASE_URL_POOLED`, `DIRECT_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET`), keine Werte gelesen.

## B. Geprüfte Phase-2-Berichte und Migrationsgrundlagen

`PHASE2D_AUDIT_REPORT.md`, `PHASE2E_TECHNICAL_ACCEPTANCE.md`, `PHASE2F_*`, `MEGA_PHASE_ACCEPTANCE_REPORT.md`, `PHASE3A_PRODUCTION_MIGRATION_PLAN.md`, `DISASTER_RECOVERY_GUIDE.md` (DPAPI-Hinweis), Migrationen `20261226T…`, `20261227T1611_download_events`, `20261229T1457_minimize_download_events`, `migrations/app/refs/db.json`.

## C. Tatsächlich geänderte Dateien (Phase 2G)

Code/Test: `src/lib/auth-service.ts`, `src/lib/__tests__/db.integration.test.ts`, `src/lib/__tests__/account-credential-race.integration.test.ts`, `src/lib/__tests__/login-audit-consistency.integration.test.ts` (neu), `src/lib/__tests__/account-credential-db-failures.integration.test.ts` (neu), `src/lib/legal-template.ts`, `src/lib/__tests__/legal-template.test.ts`; Dokumente: fünf `docs/PHASE2G_*.md`. **Keine Änderung an Migration 28, Schema, Contract, Runbook oder Produktionskonfiguration.**

## D. Korrigierte Befunde

Z-01, T-2, B-03 sowie S3-Nachweis (Details `PHASE2G_RESTFINDINGS_REPORT.md`). Für die Migration relevant: T-2 belegt Fehler-/Rollbackfestigkeit der Account-/Session-Pfade; B-03/G-06 und B-05/G-07 bleiben Freigabe-/Restpunkte.

## E. Offene Befunde

B-05/G-07 (destruktive Migration 28, Datenverlust, keine Freigabe), G-01…G-08 alle BLOCKED, B-03/G-06 (Rechtsprüfung), B-08/I18N-01, B-09, Z-02/Z-03, S3-Negativpfade NOT TESTED. Keine offenen kritischen/hohen Code-Befunde.

## F. Technische Begründung und Migrationskompatibilität

- **Migration 28** (`20261229T1457_minimize_download_events`) entfernt per 6 `dropColumn` die Spalten `browser`, `browserVersion`, `countryCode`, `deviceClass`, `os`, `referrerHost` aus `DownloadEvent`; keine Datenkopie, keine Umbenennung, kein Down-Skript. Zweck: Datenminimierung/Entfernung geräte-/herkunftsbezogener Trackingfelder.
- **Unverändert:** 11 verbleibende Spalten, 5 Indizes, `WebsiteDownloadStat`, `WebsiteDownloadRequestDaily` sowie Retention (90 Tage). Contract-Marker `06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f` bleibt gültig; Fresh 28/476/81 Tabellen und Upgrade 27/470→1/6 mit Strict Verify Exit 0 lokal belegt.
- **Codekompatibilität:** HEAD schreibt 17 Spalten; der neue Arbeitsstand schreibt 11 Spalten und funktioniert auf Schema 27 dank Defaults (`unknown`/`XX`/leer). Alter Code (17 Spalten) scheitert auf Schema 28 (`column "os" … does not exist`). Deshalb ist die Reihenfolge **neuer Code zuerst, dann Migration 28** zwingend; ein App-Rollback auf alten Code nach 28 ist nicht tracking-kompatibel (Download-Redirect bleibt best effort).
- **Datenintegrität:** lokale Fixture-Simulation: 1200 Zeilen vor/nach, Retained-Checksum `3fd3587be209df10424827af57685860` identisch, 17→11 Spalten, 5 Indizes unverändert; Verlust nur in den 6 gedroppten Feldern. Produktionsumfang N ohne G-01 unbekannt.

## G. Testübersicht (Migrations-/Vorprüfungsbezug)

| Prüfung | Ergebnis | Ausgeführt | Details | Beleg |
| --- | --- | --- | --- | --- |
| Fresh Migration | PASS | ja | 28/476/81, Strict Verify Exit 0 | Migrationslog |
| Upgrade Migration | PASS | ja | 27/470 → 1/6, Strict Verify Exit 0 | Migrationslog |
| Strict Verify | PASS | ja | Exit 0 für Fresh/Upgrade | Verify-Log |
| B-05-Datenverlustsimulation | PASS | ja | 1200 Zeilen, 6 Drops, 300 mit Individualwerten, 36.345 Bytes, Retained-Checksum stabil | `p2g-b05-*.txt` |
| Kompatibilitätsproben | PASS | ja | neuer 11-Spalten-Insert auf Schema 27 ok; alter 17-Spalten-Insert auf Schema 28 scheitert | Kompatibilitätslog |
| Contract Emit / Hashes | PASS | ja | Exit 0; `06df2836…`/`3916f444…`/`e79f39b3…` | `p2g-contract-emit.log` |
| Unit / Integration | PASS | ja | 133/1594, 22/356 (0 übersprungen), Exit 0 | `p2g-unit.log`, `p2g-integration.log` |
| Typecheck / ESLint / Build / diff check | PASS | ja | Exit 0; 13 Baseline-Warnungen; 920/920 Seiten; diff check 0 | Logs |
| Produktions-Gates G-01…G-08 | BLOCKED | nein (Statusprüfung) | Kein Produktionszugriff/-freigabe | Abschnitt M |
| Produktionsmigration 28 | BLOCKED | nein | Nicht ausgeführt | dieser Bericht |

## H. Migrationsergebnisse

Fresh: 28 Migrationen/476 Operationen/81 Tabellen, Marker `06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f`; Upgrade: 27/470 → 1/6; Strict Verify jeweils Exit 0. Fingerprints: Test `391defd0…`, Upgrade `c1c86b73fdd4db0686595598e58e9626a82b9a231d74ed8fd5e2125981c99d1a`, Fresh `4b27b8c314d0ba560fc2f5b2a8297122bff1a16a7312938c97ac671f0907f988`, Compat `14d888a2a41e8e0c8d9235dcf22c3dbeab43df3f00ba5986a4a4cf3e85921754`. Keine Produktionsmigration.

## I. Contract-Hashes

`storageHash 06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f`; `profileHash 3916f444a8a17ad749191acf9e08dad97d1a327b88c2f1d45d12f240296aa8b2`; `executionHash e79f39b356c933f31de7caf0bfd9ad2d84575a37b7d4c6cc41ef322fe3fda61c`; Emit Exit 0; `refs/db.json` unverändert.

## J. i18n-Ergebnisse

7×1077 Keys Exit 0; strict 188/74 unverändert klassifiziert; keine neuen Phase-2G-Treffer; Account-Fehlercodes nur deutsch (I18N-01/B-08). Keine Auswirkung auf Migrationsplan.

## K. S3-Status

6/6 lokal PASS, 0 übersprungen; Produktions-Storage nicht geprüft (G-05), Negativpfade NOT TESTED; keine Produktionsobjekte/-secrets; Cleanup nach Abschluss.

## L. Rollback-Nachweise

- **Migration 28:** Kein Down-Skript; Vorwärtsmigration. Datenwiederherstellung nur per vollständigem Backup/PITR (G-02/G-03/G-04). Ein manuelles Wiederanlegen der Spalten stellt die verlorenen Werte nicht wieder her.
- **App-Rollback:** Alter Code (17 Spalten) scheitert nach 28 beim Tracking-Insert; Download-Auslieferung bleibt (best effort), Tracking fällt aus, bis Code wieder kompatibel ist oder Spalten manuell wiederhergestellt werden.
- **Unterbrochene Migration:** Migration 28 ist eine einzelne Transaktion mit 6 Drops; bei Fehler Rollback. Bei Erfolg vor Deploy-Kompatibilität droht altes Tracking zu scheitern; deshalb neuer Code zuerst.
- **Z-01/T-2:** Rollback-Nachweise für Auth-/Account-Pfade in `PHASE2G_SECURITY_REACCEPTANCE.md`; kein Produktionsrollback ausgeführt.

## M. Produktions-Gates G-01 bis G-08 (alle BLOCKED)

| Gate | Status | Konkrete Ursache (geprüft) | Benötigter Nachweis / Freigabe |
| --- | --- | --- | --- |
| G-01 Produktionsstand | **BLOCKED** | Kein Produktionszugriff/-berechtigung; lokale `.env.vercel.production` enthält nur Schlüsselnamen ohne Werte (keine Werte gelesen). Historische Angaben (Ledger 25, Marker `8a2e5add…`, 59 Tabellen) sind ungesichert/widersprüchlich zu 76 Tabellen bei Ledger 25 (Z-02). | Read-only mit ausdrücklicher Berechtigung: `migration status`, Ledger/Marker, Schema-/Tabellenabgleich, `DownloadEvent`-Zeilen/Spalten (17 vs. 11), LegalDocument-Bestand, Bekanntheit des 17-Spalten-Codes, Zeitstempel; Abgleich mit `06df2836…`. |
| G-02 Produktionsbackup | **BLOCKED** | Kein Produktionsbackup ohne ausdrückliche Freigabe; keines vorhanden/geprüft. | Frisches vollständiges Backup (DB + relevanter Storage/S3 soweit betroffen) mit Zeitpunkt, Umfang, Speicherort, Verantwortlichem, vor Migration 28. |
| G-03 Backup-Verifikation | **BLOCKED** | Kein Backup, daher kein SHA-256 und kein Restore-Test. | Dokumentierter SHA-256; erfolgreicher Restore in isolierter Umgebung inkl. Datenstichproben (Zeilen, Checksum, Legal/Consent, Auth); Nachweis vor Migration. |
| G-04 Schlüsselverwahrung | **BLOCKED** | Keine Verwahrungsentscheidung; DPAPI CurrentUser allein ohne unabhängige Verwahrung und Notfallzugriff ist keine ausreichende Disaster-Recovery-Lösung (vgl. `DISASTER_RECOVERY_GUIDE.md`). | Zwei unabhängige/offline Kopien, Zugriffs-/Rollenregelung, Notfallzugriff, dokumentierter Wiederherstellungstest mit Schlüssel; Freigabe der Verwahrung. |
| G-05 Vercel-Umgebung | **BLOCKED** | Keine Vercel-/Produktionseinsicht, keine Verlinkung; keine Werte gelesen. Lokal nur Schlüsselnamen `DATABASE_URL_POOLED`, `DIRECT_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET`; `CRON_SECRET` in `.env.example` vorhanden, in lokaler Liste nicht. | Read-only-Status ohne Secret-Ausgabe: Vorhandensein/Gültigkeit von `NEXTAUTH_URL`, `CRON_SECRET`, Auth-/Storage-/S3-/Blob-/DB-/E-Mail-/GitHub-Variablen; korrekte Preview-/Production-Trennung; Cron-Konfiguration. |
| G-06 Legal-Status | **BLOCKED** | Keine juristische Prüfung/Betreiberfreigabe; Produktionslegalstand unbekannt; Download-Tracking/90-Tage-Retention, AdPlacement/Advertising, E-Mail, Übersetzungen, Verantwortlichenangaben nicht gegen Produktion geprüft; Validator ist Heuristik ohne Rechtsberatungsanspruch. | Veröffentlichte Datenschutzerklärung/Impressum/Nutzungsbedingungen konsistent zu Code/11-Spalten-Tracking/Retention; dokumentierte Rechtsprüfung, Betreiberfreigabe, Übersetzungs-/Consent-Status. |
| G-07 Migrations-/Datenverlustfreigabe | **BLOCKED** | Keine ausdrückliche Freigabe für Migrationen 26–28; keine Datenverlust-/Policy-Ausnahmefreigabe für 28; kein Wartungsfenster. | Schriftliche Freigabe je Migration (26, 27, 28), separate Datenverlustfreigabe mit quantifiziertem N aus G-01, Policy-Ausnahme für Entfernung der 6 Felder, Wartungsfenster und Verantwortliche. |
| G-08 Runbook | **BLOCKED** | `PHASE3A_PRODUCTION_MIGRATION_PLAN.md` ist Entwurf, nicht als freigegebenes Betriebs-Runbook nachgewiesen. | Freigegebenes Runbook: Reihenfolge/Deploy-Kopplung, `--to 06df2836…`, Verify, Smoke, Monitoring, Abbruchkriterien, Rollback/PITR, Retention-Schedule-Prüfung, Ref-Advance, Kommunikations-/Verantwortungsplan. |

**Keine Produktionsmaßnahme ausgeführt.** Kein read-only-Produktionszugriff ohne ausdrückliche Berechtigung; kein Backup, keine Migration, kein Deployment, keine Secret-Änderung, keine Konten-/Rechteänderung.

## N. Legal-Status

Lokale Rechtstext-Templates/Versionierung/Audit/Publish/Consent/Restore funktionieren (Legal Unit 26/26, Lifecycle 16/16); B-03-Validator 14/14, bilinguale Heuristik, Hosting legitim, fremde Betreiber/Platzhalter erkannt; keine Rechtsprüfung/Rechtsberatung, keine automatische Veröffentlichung. Produktionsveröffentlichungen, Verantwortlichen-/Betreiberangaben, Download-Tracking-/Retention-/Advertising-/E-Mail-Angaben, Übersetzungen, juristische Prüfung und Freigaben nicht geprüft → **G-06 BLOCKED**. Nach Migration 28 müssen Datenschutzerklärung und Retention-Beschreibung zu den 11 verbleibenden Spalten passen.

## O. Datenverlust- und Kompatibilitätsmatrix (B-05)

| Datenfeld / Aspekt | Vor 28 | Nach 28 | Verlust / Kompatibilität | Zweck / Bewertung |
| --- | --- | --- | --- | --- |
| `browser` | Spalte, Default `unknown` | entfernt | Individualwert verloren; Default-Werte ohne Informationsverlust | Geräte-Tracking; Datenminimierung entfernt Feld. Lokal 300 Nicht-Default-Werte. |
| `browserVersion` | Spalte, Default `unknown` | entfernt | wie oben | lokale Fixture 300 Nicht-Default |
| `countryCode` | Spalte, Default `XX` | entfernt | wie oben | lokale Fixture 300 Nicht-Default |
| `deviceClass` | Spalte, Default `unknown` | entfernt | wie oben | lokale Fixture 300 Nicht-Default |
| `os` | Spalte, Default `unknown` | entfernt | wie oben | lokale Fixture 300 Nicht-Default |
| `referrerHost` | Spalte, Default leer | entfernt | lokale Fixture 200 nicht-leer (100 github.com, 100 google.com) | Herkunfts-Tracking; Datenminimierung |
| übrige 11 Spalten | vorhanden | unverändert | erhalten; Retained-Checksum `3fd3587b…` identisch; 1200/1200 Zeilen | Kern-Tracking/Statistik |
| 5 Indizes | vorhanden | unverändert | keine Änderung | Performance/Constraints |
| `WebsiteDownloadStat`, `WebsiteDownloadRequestDaily` | vorhanden | unverändert | keine Migration | aggregierte Statistik/Retention |
| Download-Tracking-Route | schreibt 17 Spalten | schreibt 11 Spalten | Redirect bleibt; Tracking best effort | neuer Code kompatibel mit Schema 27/28 |
| alter Code (HEAD) | schreibt 17 Spalten | schlägt fehl (`column "os" … does not exist`) | bricht Tracking nach 28 | Best-Effort-Redirect bleibt |
| neuer Code auf Schema 27 | 11 Spalten | Defaults `unknown`/`XX`/leer | kompatibel | Vorwärtskompatibilität belegt |
| Summe Fixture | 1200 Zeilen, 17 Spalten | 1200 Zeilen, 11 Spalten | 300 Zeilen mit ≥1 Individualwert; 36.345 Bytes Nutzlastverlust | Produktions-N unbekannt (G-01) |

## Empfohlener Migrationsplan A bis F (vorbereitet, nicht ausgeführt)

**A. Vorbereitung / Backup:** G-01 read-only Produktionsstand erfassen; G-02 vollständiges Backup vor jeder Änderung; G-03 SHA-256 und isolierter Restore-Test; G-04 Schlüsselverwahrung/Notfallzugriff klären; G-05 Vercel-Env-Status; G-06 Legal-Freigabe; G-07 Freigaben inkl. Datenverlust-/Policy-Ausnahme; G-08 Runbook freigeben. Keine Migration ohne dokumentierte Freigaben.

**B. Neue kompatible Codeversion zuerst:** Deploy des Codes mit 11-Spalten-`DownloadEvent`-Schreibpfad und Contract/Hashes `06df2836…`/`3916f444…`/`e79f39b3…`, während DB noch Schema 27 ist. Verifikation: Deploy-Health, Login/Session, Download-Tracking-Insert (Defaults), Admin/Legal/News-Smoke, keine Fehler. Erst danach Migration.

**C. Datenmigration oder Bereinigung:** Keine Datenkopie/Umbenennung in 28; optional vorher Export der 6 Felder (z. B. CSV/Parquet in verschlüsseltem, zugriffsbeschränktem Speicher) nur falls Betreiber dies ausdrücklich verlangt und mit Policy/DSGVO-Freigabe; sonst keine Kopie (Datenminimierung). Keine Änderung an 11 Kernspalten oder Statistiktabellen.

**D. Migration 28:** Nur im freigegebenen Wartungsfenster nach B, Backup, Freigaben: `npm run db:migrate -- --to 20261229T1457_minimize_download_events` (oder `npm run db:migrate -- --to 06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f`) mit `DIRECT_URL`/`DATABASE_URL`, erwartetem Fingerprint/Datenbankname. Einzelne Transaktion mit 6 Drops; bei Fehler Rollback. Keine parallelen Deployments/Migrationen.

**E. Verifikation nach Migration:** `npm run db:verify -- --strict` Exit 0; Schema-/Ledger-Abgleich (28 Migrationen, 476 Operationen, 11 Spalten, 5 Indizes, Marker `06df2836…`); Stichproben `DownloadEvent`/Statistik; Download-Redirect + Tracking-Insert (11 Spalten) real; Login/Account/Legal/Admin/News-S3-Smoke; Cron/Retention; Monitoring/Logs; Check „alter 17-Spalten-Code nicht mehr aktiv“.

**F. Rollback- und Recovery-Entscheidung:** Kein DB-Down-Pfad. Bei Fehler vor Abschluss: Transaktions-Rollback, kein Datenverlust. Bei Fehler nach 28: Datenwiederherstellung nur per Backup/PITR (G-02/G-03/G-04), inkl. Verlust aller nach Backup geschriebenen Daten ab Backup-Zeitpunkt. App-Rollback auf alten 17-Spalten-Code ist nach 28 nicht tracking-kompatibel (best effort Download-Redirect); Spalten manuell wiederherzustellen bringt gelöschte Werte nicht zurück. Recovery-Entscheidung liegt beim Projektverantwortlichen; kein Produktionsrollback in Phase 2G ausgeführt.

## P. Unabhängige Prüfung

Die einmalige unabhängige Nachprüfung wurde mit `freebuff-auditor` (allein, read-only, ohne Änderungen) gegen HEAD `2738fdbdb3a058083fdff575eebd7be0b2d2ef89` durchgeführt. Urteil: **GRÜN mit kleinen Doku-Auflagen**; **CONDITIONAL GO** und **Produktionsmigration NO-GO** sind haltbar, keine offenen kritischen/hohen Code-Befunde. Der Prüfer las die kritischen Pfade selbst und führte 48 Integrationstests erneut aus (7 Z-01, 12 T-2, 23 Race, 6 S3) – 48/48 PASS in 76,4 s; Typecheck Exit 0; Legal-Validator 14/14 PASS; Fresh-/Upgrade-Verify Exit 0; 28 Ledger-Einträge, 81 Tabellen, 11 Spalten/5 Indizes, Checksum `3fd3587be…` stabil; i18n strict 188/74 bestätigt; G-01…G-08 zu Recht BLOCKED; keine Secrets in Berichten. Die Voll-Suiten (133/1594 Unit, 22/356 Integration) wurden vom Prüfer nicht erneut komplett ausgeführt, sondern über die vorhandenen Logs und Zählwerte abgeglichen. Vom Prüfer benannte Doku-Mängel (P-Platzhalter, fehlende B-03-Matrix, unvollständiger Migrationsbefehl, fehlende Empfehlungsspalte, MEGA-Tabellenformat) wurden nach dem Audit umgesetzt; keine zweite Prüfung. Der Prüfer bestätigte insbesondere Migration 28, Fresh-/Upgrade-Verify, die B-05-Logs und G-01…G-08 als BLOCKED; keine Produktionsaktion.

## Q. Restrisiken

- **Datenverlust:** 6 Spaltenwerte unwiederbringlich ohne Backup; Produktionsumfang N unbekannt (G-01); Datenminimierung ist beabsichtigt, bedarf aber ausdrücklicher Policy-/Betreiberfreigabe (G-07).
- **Kompatibilität:** App-Rollback nach 28 bricht Tracking; saubere Reihenfolge neuer Code → Migration ist zwingend; Deployment-Kopplung nicht automatisiert.
- **Backup/Recovery:** DPAPI CurrentUser allein keine Disaster-Recovery; G-02/G-03/G-04 offen; PITR/Backup-Zeitpunkt und Datenverlust nach Backup zu bewerten.
- **Legal:** G-06 offen, Validator nur Heuristik; Datenschutzerklärung/Retention muss zu 11 Spalten passen.
- **Produktion:** Vercel-Env/CRON_SECRET/Storage/DB/Rechte nicht geprüft (G-05); kein Produktions-Smoke/Monitoring; keine Secrets gelesen.
- **Doku/Test:** Z-02 (Tabellenzahl), Z-03 (`Pre_Changelog.md` fehlt), B-08/I18N-01, B-09, S3-Negativpfade NOT TESTED.

## R. Empfohlene nächste Phase

**Phase 2H – Produktions-Gate- und Freigabephase:** G-01 read-only Produktionsstand inkl. Z-02-Klärung; G-02/G-03 Backup+SHA-256+isolierter Restore-Drill; G-04 Schlüsselverwahrung/Notfallzugriff; G-05 Vercel-Env-Status ohne Secret-Ausgabe (inkl. `CRON_SECRET`); G-06 Legal-Prüfung/Betreiberfreigabe; G-07 explizite Freigaben inkl. Datenverlust-/Policy-Ausnahme und Wartungsfenster; G-08 Runbook freigeben. Erst danach Umsetzung von Plan A–F mit neuer Codeversion zuerst, Migration 28, Strict Verify, Smoke, Monitoring und Retention-Prüfung. Parallel i18n/Account-Meldungen, S3-Negativtests und Doku-Drift nachziehen. Keine Produktionsaktion ohne separate ausdrückliche Freigabe.

## S. Entscheidung

**Phase 2G Technische Gesamtabnahme: CONDITIONAL GO.**  
**Produktionsmigration: NO-GO.** Migration 28 ist technisch untersucht und der kompatible Pfad A–F ist vorbereitet, aber **nicht ausgeführt**; G-01 bis G-08 sind **BLOCKED** und nicht ausdrücklich freigegeben. Technische Tests allein sind keine Produktionsfreigabe.
