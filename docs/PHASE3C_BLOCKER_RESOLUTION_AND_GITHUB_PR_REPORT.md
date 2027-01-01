# Phase 3C – Aktive Blocker-Beseitigung und GitHub-Vorbereitung (Stand 2027-01-01)

**Repository:** `F:/Dev/webradio-website-phase1b`  
**Branch:** `feature/phase1b-rbac`  
**Ausgangs-HEAD:** `2738fdbdb3a058083fdff575eebd7be0b2d2ef89`  
**Entwicklungs-Commit (Code, Migrationen, Doku):** `2366da6bddb404e758aa69ed973e61b141384bfe`  
**PR:** #14 (Draft) gegen `master` – https://github.com/HobbyScripter/webradio-website/pull/14  
**Gesamtstatus:** Blocker weitgehend geklärt; **Produktionsmigration weiterhin BLOCKED** (keine Migration 27/28, kein Datenverlust, kein Deployment, kein Merge). GitHub-PR erstellt.

| Bereich | Status | Kurzbegründung |
| --- | --- | --- |
| Ledger 26 / Dokumentationsabweichung | **PASS (geklärt)** | Migration 26 am 2026-12-21T14:49:38.285Z nach PR #10 und Production-Deployment `058ed9e`; Ursache: veralteter Prüfstand ohne Produktionszugriff |
| Backup / Recovery | **PASS (mit Einschränkung)** | Free-Plan: keine täglichen Backups/IDs; 309 WAL-G-Backups (0 Fehler); PITR 12 h verfügbar und getestet |
| Restore in isolierte DB | **PASS** | PITR-Restore in neue DB `phase3c-restore-test`; 80 Tabellen, 820 Spalten, Ledger 26, 8.248 Zeilen identisch; Produktion unverändert |
| Migration 26 | **PASS (Bestand)** | Bereits angewendet; nicht durch Phase 3C |
| Migration 27 | **READY / NOT TESTED** | Additiv (5 Ops); nicht ausgeführt; Freigabe G-08 fehlt |
| Migration 28 | **BLOCKED** | Destruktiv (6 `dropColumn`); G-09/G-10 fehlen |
| Produktionsmigration | **BLOCKED** | G-07 und G-08 offen; für 28 zusätzlich G-09/G-10 |
| Lint / Typecheck / Unit / i18n / Preflight | **PASS** | Siehe §7 |
| Integrationstests / Build | **PASS (CI) / lokal NOT TESTED (Umgebung)** | GitHub-CI-Lauf 53206894675: alle 5 Jobs (Lint, Type Check, Unit, Integration PostgreSQL, Build) success; lokal kein PostgreSQL/Docker, Build an Turbopack-Root-Symlink gescheitert |
| GitHub-Commit / Draft-PR | **PASS** | Commit `2366da6…` gepusht (ohne Force); Draft-PR #14 gegen `master` |

## 1. Ausgangslage, Grenzen und Nachweismethode

- Keine Produktionsmigration, kein Schemawechsel, kein Datenverlust, kein Deployment, kein Merge, kein Force-Push, keine Änderungen an anderen Worktrees oder am Desktop-Repository.
- Produktionsdatenbank nur lesend geprüft: eigene SQL-Sitzungen mit `default_transaction_read_only=on`, `statement_timeout`, `lock_timeout=3000`, `application_name=phase3c_readonly_probe`. Die Plattform-Restore-Operation war die einzige schreibende Aktion und zielte auf eine **neue** Datenbank, nicht auf die Produktion.
- Keine Secrets, Passwörter, Verbindungs-URLs, Tokens oder E-Mail-Adressen in Bericht, Logs, Commits oder Chat. Temporäre Hilfsdateien außerhalb des Repositories werden nach Abschluss gelöscht; die einmalige Verbindungs-URL der Test-DB wurde nur in einer temporären Datei (Rechte 600) gespeichert.
- Die Produktionsanwendung schreibt weiter (Live-Betrieb): `DownloadSyncLog` stieg zwischen Phase 3B (20:30Z, 41) und dieser Messung (21:51Z, 42) durch Anwendungsverkehr; die Phase-3C-Sitzungen waren read-only. Kein Schema- oder Ledger-Effekt.

## 2. Blocker 1 – Ledger 26 geklärt

### 2.1 Nachweis der Anwendung von Migration 26

| Zeitpunkt (UTC) | Ereignis | Beleg |
| --- | --- | --- |
| 2026-12-21T13:26:12Z | Commit `c7ba41b…` fügt Desktop-Kontoverknüpfung und Migration 26 hinzu | Git-Historie |
| 2026-12-21T14:42:09Z | PR #10 gemergt (Basis `master`, Head `release/desktop-account-linking`, Merge-Commit `058ed9ec46dd570be2b5dc5883f0db3c1865b394`) | GitHub-API, Git-Historie |
| 2026-12-21T14:42:12Z | Vercel-Production-Deployment `dpl_GD3ipd1QwcYXM8yU6yrffh8TpJho` von `058ed9e…` erstellt, `READY` | `vercel ls --environment production --json` |
| **2026-12-21T14:49:38.285Z** | **Ledger-Eintrag 26** (`20261218T2005_desktop_account_linking`) angelegt | `prisma_contract.ledger` read-only |
| 2026-12-26T20:30:05Z | Aktuelles Production-Deployment `dpl_66dLSbzLJgERsjpL4AJ9jDXRgj5V` von `0bd57bc…` (`master`) | `vercel ls --json` |

- Abstand: Migration 26 wurde **7 min 26 s nach dem Deployment** und 7 min 29 s nach dem PR-Merge angewendet. Der Ledger-Eintrag hat `created_at = 2026-12-21T14:49:38.285554+00`, Hash `cb593f069709e553e4c5958249ffc3ca2f41f5ef7fe399f8e23021480cefcc5c`, Origin `8a2e5add…`, Ziel `cc5b2ad5…`, 30 Operationen – identisch zur lokalen Migration 26.
- Die Build-Kette enthält **keinen** Migrationsschritt (`prebuild`: `prisma contract emit`; `build`: `next build`; `.github/workflows/ci.yml` führt nur CI aus, kein Deployment/Migrate). Die Anwendung von 26 war damit ein separater, ausdrücklicher Vorgang nach Merge/Deployment. Der Ledger speichert keinen Ausführenden (keine Actor-Spalte); die konkrete ausführende Person ist aus der DB nicht rekonstruierbar.
- Vorheriges Production-Deployment: `dpl_6hS2Px…` (2026-12-21T12:03:48Z, Commit `0f4be21…`, PR #9). Damit ist die zeitliche Reihenfolge lückenlos belegt.

### 2.2 Ursache der Dokumentationsabweichung und Korrektur

- `docs/PHASE3A_PRODUCTION_MIGRATION_PLAN.md` (Stand 2026-12-30) und `docs/PHASE2G_PRODUCTION_MIGRATION_PREFLIGHT.md` (Stand 2026-12-31) wurden **ohne Produktionszugriff** erstellt und übernahmen den historischen Stand **Ledger 25 / Marker `8a2e5add…` / Migration 26 pending** aus Berichten vor dem 2026-12-21. Merge und Deployment von PR #10 sowie die Migration 26 am 21.12. wurden nicht nachgeführt.
- Korrigiert: Alle drei Berichte (`PHASE3A`, `PHASE2G`, `PHASE3B`) enthalten jetzt einen Korrekturhinweis zu Ledger 26 und verweisen auf diesen Bericht. Die ausstehende Kette beginnt bei Migration 27.

## 3. Blocker 2 – Prisma-Backup geklärt

### 3.1 Ursache der fehlenden Backup-IDs

- `npx prisma postgres backup list <db-id> --project proj_no8tyd7scbk2n8idru7kvruq --json` liefert für alle vier ursprünglichen Datenbanken `envelope.ok=true`, `count: 0`, `backups: []`, `retentionDays: 0`, `hasMore: false`.
- Die Management-API (`GET /v1/databases/{databaseId}/backups`, 2027-01-01) bestätigt das: `{data:[], meta:{backupRetentionDays:0}, pagination:{hasMore:false}}`. Die Prisma-Dokumentation erklärt: Eine leere Liste mit `backupRetentionDays: 0` bedeutet, dass der Workspace-Plan **keine täglichen Backups** enthält (Free-Plan). Es ist kein Berechtigungs- oder Projektzuordnungsfehler.
- `prisma postgres backup restore` benötigt eine Backup-ID aus dieser Liste und ist damit auf dem Free-Plan nicht nutzbar. Die installierte CLI `8.0.0-rc.27` kennt noch keine PITR-Unterbefehle; die Management-API und CLI `>= 8.0.0-rc.45` bieten PITR.
- Die Datenbanken des Projekts `proj_no8tyd7scbk2n8idru7kvruq` (`prisma-postgres-charcoal-horizon`, Branch `main`, `br_j4o98e6zp7v3efjw0p1hurt3`): `Back` (`db_rbx34…`, 2026-12-31), `phase3c-restore-test` (`db_c9yn…`, 2027-01-01), `prisma-postgres-charcoal-horizon` (`db_d52c…`, Default, us-east-1), `prisma-postgres-red-helmet` (`db_b9magldc7xq03rr09bpksy3y`, Produktion, eu-central-1), `webradio-preview` (`db_ksbn…`, eu-central-1). Projektzuordnung Produktion = `prisma-postgres-red-helmet` ist in `docs/PREVIEW_DATABASE_SEPARATION.md` dokumentiert, durch Nutzung belegt (2027-01-01, 21:58Z: 2.629 Ops auf Produktion, 0 auf Default/Back/Preview, 104 Ops auf der neuen Test-DB durch die Verifikation; Speicher 0,0090 GiB vs. 0/0,0089/0,0038 GiB) und durch den Restore-Abgleich bestätigt.

### 3.2 Backup-Metadaten und Zeitpunkte

- **In-DB (pgBackRest/WAL-G, Schema `ppg`), read-only am 2027-01-01T21:58:41Z:** **309 Backups** – 6 `full`, 33 `diff`, 270 `incr`; **0 Fehler**. Ältestes Full `20261108-173507F` (2026-11-08T17:35:07Z), letztes Full `20261227-173603F` (2026-12-27T17:36:03–17:36:07Z), letztes Inkrement `20261227-173603F_20270101-203603I` (2027-01-01T20:36:03–20:36:09Z). Archivbereich `000000010000000000000049`–`0000000100000001000000B3`. `ppg.diagnostics()`: letzter Backup-Lauf `succeeded`, `exit_code 0`; Archiver `caught_up`, `failed_count: 0`, `archived_count: 1033`, `segments_behind: 1`, `last_archived_time: 2027-01-01T21:48:36Z`; Extension `prisma_postgres 0.4.0`.
- **PITR-Fenster Produktion** (`GET /v1/databases/db_b9mag…/backups/pitr`, 2027-01-01T21:46:52Z): `availableOnPlan: true`, `oldest: 2027-01-01T09:56:52.650Z`, `newest: 2027-01-01T21:46:52.650Z` (12 h, Fensterende ca. 10 min vor jetzt). Default und Preview hatten ebenfalls Fenster; `Back` und die neue Test-DB hatten zum Messzeitpunkt noch kein Fenster (`window: null`).
- **Interpretation:** Die WAL-G-Backups sind die physische Grundlage der PITR-Wiederherstellung. Es gibt auf dem Free-Plan keine täglichen Snapshot-Backups und keine Backup-IDs. Es wurden keine Backup-Daten gelöscht oder überschrieben; es wurde kein Backup erstellt (die Plattform erstellt sie automatisch).

## 4. Blocker 3 – Restore vorbereitet und durchgeführt

- **Methode:** PITR über die Management-API (`POST https://api.prisma.io/v1/databases`) mit `source: {type: "pitr", databaseId, targetTime}`. Genutzter Zeitpunkt: `2027-01-01T21:38:30.010Z` (newest aus dem frisch gelesenen Fenster 09:48:30.010Z–21:38:30.010Z). Kein Restore auf die Produktionsdatenbank; das Ziel war eine **neue** Datenbank.
- **Ziel:** `db_c9yn3b18g37wdc8e24t1nhw5`, Name `phase3c-restore-test`, Projekt `proj_no8tyd…`, Branch `main` (`br_j4o98…`), Region `eu-central-1`, erstellt `2027-01-01T21:47:59.315Z`, Status `recovering` → `ready` (innerhalb weniger Minuten; keine belastbare Dauer gemessen). Für die Verifikation wurden temporäre Zusatzverbindungen angelegt; die URLs wurden nur temporär (Rechte 600) gespeichert und nicht ausgegeben. Alle Zusatzverbindungen (`phase3c-verify`, temporäre Prüfverbindungen) wurden nach der Prüfung per API entfernt (HTTP 204); es bleibt die Standardverbindung der Test-DB.
- **Verifikation read-only am 2027-01-01T21:51:18.821Z** (Produktion und Restore verglichen, beide Sitzungen `default_transaction_read_only=on`):
  - Identisch: 80 `public`-Basistabellen (Tabellen-Hash `8b21195cea9633eb58c32e7b31b020bc`), 2 Views, 820 Spalten (Spalten-Hash `a4c89ab159d833a1568a301a8566e48c`), Ledger 26 Einträge (Ketten-Hash `46eadcbba6155f2c2fef0da452042e37`), letzte Migration 26 (`2026-12-21T14:49:38.285554Z`), Marker Core `cc5b2ad5…` / Profil `3916f444…`, Contract 26, `DownloadEvent` nicht vorhanden, PostgreSQL 17.2.
  - **Alle 80 Tabellen haben identische Zeilenzahlen** (Summe 8.248 Zeilen); Stichproben: User 2, Session 8, LegalDocument 3, LegalConsent 0, AuditLog 62, DesktopClient 1, DesktopDevice 1, DesktopSession 1, DesktopAuthRequest 0, DownloadSyncLog 42, WebsiteDownloadStat 0.
  - **Inhaltsabgleich (SHA-256 über kanonisch sortierte Zeilen je Tabelle, 2027-01-01T22:14:10Z):** 82 von 83 Tabellen inhaltsgleich (79 von 80 `public`-Tabellen + alle 3 `prisma_contract`-Tabellen). Einzige Abweichung: `GitHubAppInstallation` (1 Zeile) in den Zeitstempel-Spalten `lastApiCallAt` und `updatedAt` – ein Live-Schreibvorgang der Produktion nach der PITR-Zielzeit; Zeilenzahl identisch. Keine Inhalte ausgegeben.
  - Hash-Definitionen: Tabellen-Hash = `md5(string_agg(table_name, ',' ORDER BY table_name))` über `information_schema.tables` (`public`, BASE TABLE); Spalten-Hash = `md5(string_agg(table_name||'.'||column_name||':'||data_type||':'||is_nullable, ',' ORDER BY table_name, column_name))`; Ketten-Hash = `md5(string_agg(id::text||'|'||migration_name||'|'||migration_hash||'|'||coalesce(origin_core_hash,'')||'|'||coalesce(destination_core_hash,'')||'|'||jsonb_array_length(operations)::text, E'
' ORDER BY id))`; Inhalts-Hash = SHA-256 über sortierte kanonische JSON-Zeilen (Spalten sortiert) je Tabelle.
  - Einzige beobachtete Schema-Abweichung: Extension `prisma_postgres` 0.5.0 auf der neuen DB vs. 0.4.0 auf der Produktion (Plattformstand der neu erstellten DB).
- **Ergebnis:** G-04 erfüllt; die neue DB ist eine isolierte, vollständige Kopie des Produktionsstands zum PITR-Zeitpunkt. Sie liegt im selben Projekt und enthält produktive Daten – nach Prüfung ist über Löschen oder Aufbewahren zu entscheiden. Die Produktionsdatenbank blieb unverändert.

## 5. Migrationen 27 und 28 – Prüfung und sicherer Plan

### 5.1 Migration 27 – `20261227T1611_download_events`

- 5 Operationen, alle additiv: neue Tabelle `DownloadEvent` mit 17 Spalten und 4 Indizes (`entrySource`, `githubAssetId`, `occurredAt`, `releaseTag`); keine Änderung bestehender Tabellen/Daten.
- **Codekompatibilität:** Das aktuelle Production-Deployment (`0bd57bc…`) enthält kein `src/lib/download-tracking.ts` und kein `DownloadEvent` im Contract; die Download-Route schreibt nur Aggregate (`trackWebsiteDownload`, `recordDownloadRequest`). Der Code ist mit Schema 27 weiterhin kompatibel.
- Der Arbeitsstand/dieser PR schreibt `DownloadEvent` mit den 11 Spalten aus Migration 28 (`recordDownloadEvent`); der Aufruf in der Download-Route ist Best-Effort (`.catch`), die Weiterleitung bleibt erhalten. Die Tabelle muss dafür existieren → **Reihenfolge: zuerst Migration 27, danach Deployment des neuen Codes**.
- Status: **nicht ausgeführt**; `--show --to 2026-12-27T1611_download_events` zeigt genau diese eine Migration. Freigabe G-08 fehlt.

### 5.2 Migration 28 – `20261229T1457_minimize_download_events` (gesperrt)

- 6 Operationen, alle destruktiv: `dropColumn` für `browser`, `browserVersion`, `countryCode`, `deviceClass`, `os`, `referrerHost`; kein Down-Skript. Zielmarker `06df2836…`; danach hat `DownloadEvent` 11 Spalten.
- **Datenverlust:** lokale Simulation (Phase 2G): 1.200 Zeilen → 300 Zeilen mit mindestens einem Individualwert; 36.345 Bytes Nutzdatenverlust. Aktuell existiert `DownloadEvent` in Produktion nicht (0 Zeilen); nach Migration 27 entsteht der Verlust für alle Zeilen, die vor Migration 28 mit den 6 Spalten geschrieben werden. Die konkrete Zeilenzahl zum Ausführungszeitpunkt ist nicht prognostizierbar (G-09).
- **Sperre:** Migration 28 wird ohne separate ausdrückliche Datenverlustfreigabe (G-10) und vollständige Dokumentation (G-09) nicht ausgeführt. Auch bei Freigabe: kein Down-Skript; Wiederherstellung nur über PITR/Backup.

### 5.3 Sicherer Ausführungsplan (nicht freigegeben)

| Schritt | Inhalt | Voraussetzungen |
| --- | --- | --- |
| **A – Migration 27** | Nur 27 mit Wrapper ausführen (`--to 20261227T1611_download_events`), Lock-Timeout 3000 ms, Transaktion; danach Ledger 27, Marker `54dabe35…`, 81 Tabellen, `DownloadEvent` 17 Spalten/4 Indizes prüfen; Produktionscode bleibt kompatibel | G-07 (Legal), G-08 (ausdrückliche Freigabe), frische Vorprüfung von Ledger/Marker/PITR-Fenster; Wartungsfenster |
| **B – Deployment 11-Spalten-Code** | Deployment des Codes aus diesem PR (Contract `06df2836…`) auf Schema 27; Smoke-Tests (Download-Redirect, Tracking, Health/Ready) | Nach A; Betreiberfreigabe für Deployment; kein Produktionsdeployment in Phase 3C |
| **C – Migration 28** | Separat später, nur mit G-09 + G-10, frischem Backup/PITR-Nachweis und erneuter Zeilen-/Spaltenauswertung; danach Ledger 28, Marker `06df2836…`, `DownloadEvent` 11 Spalten; Kontrolle der Tracking-Funktion | A und B abgeschlossen; G-09/G-10; PITR-Fenster bzw. verifiziertes Backup |

## 6. Gates und offene Blocker

| Gate | Status | Beleg / offener Punkt |
| --- | --- | --- |
| G-01 Produktionsdatenbank eindeutig identifiziert | **PASS** | Dokumentiert (`PREVIEW_DATABASE_SEPARATION.md`); Nutzung 21:58Z: 2.629 Ops auf Produktion, 0 auf Default/Back/Preview, 104 Ops auf der neuen Test-DB; Restore-Abgleich: alle Zeilenzahlen identisch, 82/83 Tabellen inhaltsgleich (1 erwartete Live-Abweichung) |
| G-02 Migrationsledger | **PASS** | 26 Einträge, Ketten-Hash `46eadc…`, konsistent mit lokalen Dateien |
| G-03 Backup/Recovery nachweislich vorhanden | **PASS (Free-Plan-Einschränkung)** | 309 WAL-G-Backups, 0 Fehler; PITR 12 h; keine täglichen Backup-IDs |
| G-04 Restore getestet | **PASS** | Isolierte DB `phase3c-restore-test`, identische Prüfung (§4) |
| G-05 Wiederherstellungs-/Notfallplan | **PASS (Runbook)** | `docs/PRISMA_POSTGRES_RESTORE_RUNBOOK.md` erstellt und durch Restore-Test belegt; formale Betreiberfreigabe der Notfallkontakte offen |
| G-06 Vercel-Umgebung/Commit | **PASS (read-only)** | Produktions-Commit `0bd57bc…` bestimmt; Env-Namen inkl. `CRON_SECRET`, `DIRECT_URL`, `DATABASE_URL_POOLED`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET` vorhanden; Live-Preflight 26/26 PASS; Secret-Werte nicht lesbar/nicht ausgegeben; lokale `.env.vercel.production`: `DIRECT_URL` ist als Produktionsziel per Fingerprint verifiziert und wird vom Migrate-Wrapper genutzt; nur `NEXTAUTH_URL` ist veraltet (`webradio-website.vercel.app` statt `webradio-weld.vercel.app`) und darf nicht als Deploy-/Auth-Quelle dienen |
| G-07 Rechtliche Freigabe | **BLOCKED** | Keine dokumentierte Legal-Freigabe; Betreiberentscheidung |
| G-08 Ausdrückliche Freigabe der Produktionsmigration (27) | **BLOCKED** | Keine Freigabe erteilt; Wartungsfenster offen |
| G-09 Datenverlust dokumentiert (28) | **BLOCKED** | Aktuell 0 `DownloadEvent`-Zeilen; konkrete Verlustmenge erst nach 27 und vor 28 messbar |
| G-10 Separate Datenverlustfreigabe (28) | **BLOCKED** | Keine Freigabe erteilt; Migration 28 bleibt gesperrt |

**Offene Blocker / Entscheidungen:** G-07, G-08, G-09, G-10; formale Betreiberfreigabe des Runbooks/Notfallkontakte; Entscheidung über Aufbewahrung oder Löschen der Test-DB `phase3c-restore-test` (Kopie produktiver Daten); Korrektur der lokalen `.env.vercel.production` (`NEXTAUTH_URL` veraltet); optionale Entscheidung für einen Plan mit täglichen Backups. **Produktionsmigration bleibt BLOCKED.**

## 7. Tests und Prüfungen

| Prüfung | Ergebnis | Details |
| --- | --- | --- |
| `npm run lint` | **PASS** | Exit 0, 0 Fehler, 13 Warnungen (bestehende Warnungen) |
| `npm run type-check` | **PASS** | Exit 0 |
| `npm test` | **PASS** | 133 Suiten, 1.594 Tests bestanden, 0 fehlgeschlagen (24,6 s) |
| `npm run i18n:audit` | **PASS** | Exit 0 (bestehende „to migrate“-Liste unverändert) |
| `node scripts/release-preflight.mjs https://webradio-weld.vercel.app --expect-origin https://webradio-weld.vercel.app` | **PASS** | 26/26 Checks (Auth-Origin, Health, Ready inkl. DB-Check, Security-Header), read-only GET |
| Secret-Scan aller geänderten/neuen Dateien inkl. Bericht/Runbook | **PASS** | Abgleich gegen 14 Secret-Werte aus `.env*`/Prisma-Auth/GitHub-Token: 0 Treffer; keine `.env`-Datei getrackt; Token-Muster-Scan 0 Treffer |
| Integrationstests (`npm run test:integration`) | **NOT TESTED (lokal) / PASS (CI)** | Kein lokaler PostgreSQL-Listener auf `127.0.0.1:5432`, Docker-Daemon nicht aktiv; Runner verweigert Nicht-Loopback-Ziele (Schutz). CI-Job „Integration (PostgreSQL)“ war im Lauf 53206894675 erfolgreich |
| `npm run build` | **FAIL (lokale Umgebung) / PASS (CI)** | Exit 1 lokal: Turbopack „Could not find the Next.js package“ wegen `node_modules`-Symlink außerhalb des Worktree-Roots (F:/Dev/webradio-website); kein Codefehler. CI-Job „Build“ war im Lauf 53206894675 erfolgreich (normaler Checkout) |
| GitHub-CI (Lauf `53206894675`, Commit `0eaa939…`) | **PASS** | Alle 5 Jobs `success`: Lint, Type Check, Unit Tests, Integration (PostgreSQL), Build; abgeschlossen 2027-01-01T22:11:49Z |

## 8. GitHub-Vorbereitung, Commits und PR

- **Basis:** Default-Branch `master`; `origin/master` = `0bd57bc7cea737ff7e4f33296838d24d5c67329e`. Der Branch `feature/phase1b-rbac` enthält die 9 bestehenden Commits bis `2738fdb…`, den Entwicklungs-Commit und den Berichts-Commit. Kein Force-Push, kein Merge, kein Deployment.
- **Commit-Plan (umgesetzt):**
  1. `2366da6bddb404e758aa69ed973e61b141384bfe` – `feat: complete phase 2 hardening and prepare migration 28` (119 Dateien, 55.324 Einfügungen, 932 Löschungen): Code/Härtungen, Tests, Migration 28 + Snapshot, Contract, Reports/Korrekturen, Restore-Runbook.
  2. `0eaa939d9d61c11726b12fbfd57cb85f1ab2b226` – `docs(phase3c): add blocker resolution and GitHub PR report` (diese Datei).
  3. Folge-Commit auf demselben Branch: Audit-Korrekturen (CI-Nachweis, Inhaltsabgleich, Historienbanner in älteren Phase-2-Berichten, Präzisierungen).
- **Push:** `feature/phase1b-rbac` nach `origin` gepusht (neuer Remote-Branch, kein Force); Remote-Head nach Commit 1 = `2366da6bddb404e758aa69ed973e61b141384bfe`.
- **PR:** **#14 (Draft)** gegen `master` – https://github.com/HobbyScripter/webradio-website/pull/14 – Head `feature/phase1b-rbac`, Basis `master`, Status `open`, Draft absichtlich wegen gesperrter Migration 28/ausstehender Freigaben (kein Merge). Die PR-Beschreibung wurde auf den Berichtspfad aktualisiert.
- **Remote-/Zielprüfung:** `origin` = `https://github.com/HobbyScripter/webradio-website.git` (öffentlich), Default-Branch `master`, authentifizierter GitHub-Nutzer `HobbyScripter` mit Push-/Admin-Rechten. Kein Force-Push verwendet.
- **Änderungsübersicht:** 82 geänderte + 37 neue Dateien (vor Commit 1), darunter 3 korrigierte Berichte, neues Runbook, neuer Phase-3C-Bericht, Migration 28 mit Contract-Snapshot, neue Tests und Quellcode für Account-/Legal-/Analytics-/Download-Härtungen.

## 9. Dokumentation und Korrekturen

- `docs/PHASE3A_PRODUCTION_MIGRATION_PLAN.md`: Korrekturhinweis Ledger 26 (historischer Prüfstand 25).
- `docs/PHASE2G_PRODUCTION_MIGRATION_PREFLIGHT.md`: Korrekturhinweis Ledger 26; Preflight hatte keinen Produktionszugriff.
- `docs/PHASE3B_PRODUCTION_DATABASE_MERGE_REPORT.md`: Nachtrag mit geklärten Blockern und weiterhin offenen Gates.
- `docs/PRISMA_POSTGRES_RESTORE_RUNBOOK.md` (neu): Backup-/PITR-Befunde, Regeln, verifizierter Restore-Ablauf, Verifikationsliste, Notfallplan und Grenzen (Free 12 h PITR, keine täglichen Backups, RPO ca. 10 min).
- `docs/PHASE3C_BLOCKER_RESOLUTION_AND_GITHUB_PR_REPORT.md` (neu): dieser Bericht.

## 10. Ergebnis und nächste Schritte

**Erledigte Blocker:** Ledger-26-Abweichung geklärt und dokumentiert; Backup-Ursache geklärt (Free-Plan, keine täglichen Backup-IDs, PITR 12 h); Restore in isolierte DB erfolgreich und identisch verifiziert; Produktions-Commit und Vercel-Konfiguration read-only geprüft; Runbook erstellt; GitHub-Commit und Draft-PR #14 erstellt.

**Noch offen:** G-07 (Legal-Freigabe), G-08 (ausdrückliche Freigabe Migration 27/Wartungsfenster), G-09/G-10 (Datenverlust Migration 28), formale Betreiberfreigabe des Runbooks/Notfallkontakte, Entscheidung über Löschen/Aufbewahren von `phase3c-restore-test`, Korrektur der lokalen `.env.vercel.production`, optionale Plan-Upgrade-Entscheidung.

**Nächste Schritte:** PR #14 reviewen und CI-Ergebnisse abwarten; G-07/G-08 klären; danach Plan A (Migration 27 mit Wrapper) → Plan B (Deployment 11-Spalten-Code) → Plan C (Migration 28 nur mit G-09/G-10). Keine Ausführung ohne ausdrückliche Freigabe.

## 11. Arbeitsgrenzen

- Keine Produktionsmigration, kein Datenverlust, kein Produktionsdeployment, kein Merge, kein Force-Push, keine Änderungen an anderen Worktrees oder am Desktop-Repository.
- Ledger der Produktion unverändert 26; Marker unverändert; 80 öffentliche Tabellen; `DownloadEvent` fehlt; keine Schemaänderung.
- Keine Secrets in Bericht, Logs, Commits oder Chat; temporäre Hilfsdateien werden nach Abschluss gelöscht.
