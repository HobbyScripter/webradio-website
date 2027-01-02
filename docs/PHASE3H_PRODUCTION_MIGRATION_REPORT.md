# Phase 3H – Production Migration & Deployment Report

**Datum:** 2027-01-02 (UTC)
**Geltung:** Read-only-Vorprüfung und Vorbereitung. **Keine** Produktionsmigration, **kein** Produktionsdeployment, **keine** Änderung von Vercel-Variablen, **keine** Löschung der Restore-Datenbank, **keine** Ausführung von Migration 28.
**Geprüfter PR-Stand:** `feature/phase1b-rbac`, finaler Code-Commit `e416bae989f1815c6df43940a0eee638ac0fa051` (PR #14, 18 Commits; CI-Lauf `53232247573` 5/5 success) plus finaler Dokumentations-Commit; Code-Basis `f53cbdcefbb14c8ebb9dadacb261feb2239ba943`.
**Status:** **BLOCKED** – wartet auf ausdrückliche Freigaben (insbesondere G-07, G-08; für 28 zusätzlich G-09, G-10).

## Statusübersicht

| Bereich | Status |
| --- | --- |
| 3H.1 Produktions-Preflight | **PASS** (read-only, keine Abweichung vom erwarteten Stand Ledger 26) |
| 3H.2 Backup / PITR / Restore-Nachweis | **PASS** (PITR verfügbar, 310 WAL-G-Backups, 0 Fehler, Restore verifiziert) / **WARNING** (Free-Plan-Grenzen, formale Notfallfreigabe G-05 offen) |
| 3H.3 Migration 27 | **BLOCKED** – nicht ausgeführt; Plan, Befehl und Abbruchkriterien vorbereitet |
| 3H.4 Deployment | **BLOCKED** – nicht ausgeführt; Voraussetzungen und Nachprüfungen vorbereitet |
| 3H.5 Migration 28 | **BLOCKED** – destruktiv, nicht ausgeführt; 90-Tage-Beobachtung/Nullprüfung und G-09/G-10 erforderlich |
| Gate G-01 Produktionsdatenbank bestätigt | **PASS** |
| Gate G-02 Ledger bestätigt | **PASS** (Ledger 26) |
| Gate G-03 Backup bestätigt | **PASS** (PITR + WAL-G, 0 Fehler) |
| Gate G-04 Restore-Nachweis bestätigt | **PASS** (Phase 3C, `phase3c-restore-test`) |
| Gate G-05 Notfallplan bestätigt | **PASS** (Runbook vorhanden) / **BLOCKED** (formale Betreiberfreigabe und Notfallkontakte nicht dokumentiert) |
| Gate G-06 Produktionskonfiguration geprüft | **PASS** (read-only) |
| Gate G-07 rechtliche Betreiberfreigabe geklärt | **BLOCKED** |
| Gate G-08 Migration und Wartungsfenster freigegeben | **BLOCKED** |
| Gate G-09 Nullprüfung/90-Tage-Voraussetzung für Migration 28 | **BLOCKED** (Beobachtung nicht begonnen) |
| Gate G-10 separate Freigabe Migration 28 | **BLOCKED** |

> Hinweis zur Nummerierung: Die Gate-Bezeichnungen G-01 bis G-10 folgen der Phase-3H-Vorgabe. Der ältere Phase-3A-Plan verwendet eine abweichende Nummerierung G-01 bis G-08; maßgeblich für diese Phase ist die Tabelle oben.

## 1. 3H.1 – Produktions-Preflight (read-only)

**Prüfzeitraum:** 2027-01-02T01:04Z–01:19Z. Alle Abfragen waren read-only (`BEGIN READ ONLY` bzw. reine SELECTs/CLI-`--show`); keine Schreibzugriffe.

| Prüfpunkt | Befund |
| --- | --- |
| Produktionsdatenbank | `prisma-postgres-red-helmet`, ID `db_b9magldc7xq03rr09bpksy3y`, Projekt `proj_no8tyd7scbk2n8idru7kvruq`, Branch `main` (`br_j4o98e6zp7v3efjw0p1hurt3`), Region eu-central-1, Status `ready`, 1 Verbindung (`con_sk89u3u8seanet6oklnwaa5w`) |
| PostgreSQL | 17.2 (x86_64-pc-linux-musl) |
| Datenbankgröße | 18 MB |
| Öffentliche Tabellen | 80 |
| Ledger | maximal `id=26`, letzte Migration `20261218T2005_desktop_account_linking` (applied 2026-12-21T14:49:38.285Z) |
| `DownloadEvent` | nicht vorhanden (`to_regclass(...) IS NULL`) |
| Aktive Client-Sitzungen | 1 (Prüfverbindung; keine fremden Lastspitzen) |

**Aggregierte Zeilenzahlen (read-only, 2027-01-02T01:04:31Z):** `LegalDocument` 3 (alle `PUBLISHED`), `LegalConsent` 0, `User` 2, `Session` 8 (davon 7 abgelaufen), `AuthToken` 3 (3 abgelaufen), `RateLimitBucket` 133 (133 abgelaufen), `AuditLog` 62, `WebsitePageViewDaily` 21, `WebsiteDownloadRequestDaily` 0, `WebsiteDownloadStat` 0, `DownloadSyncLog` 42, `ContentTranslation` 66 (News 42, Plugin 12, Theme 12; alle `MACHINE_TRANSLATED`/`deepl`), `TranslationJob` 108, `TranslationEvent` 396, `TranslationUsage` 66, `DeveloperApplication` 1, `RadioStationSubmission` 0, `Notification` 3.

**Produktionskonfiguration (read-only):**

- Aktuelles Produktionsdeployment: `dpl_66dLSbzLJgERsjpL4AJ9jDXRgj5V`, Status `READY`, Ref `master`, Commit `0bd57bc7cea737ff7e4f33296838d24d5c67329e`, erstellt 2026-12-26T20:30:05.323Z; Produktionsdomain `https://webradio-weld.vercel.app`.
- Live-Prüfung 2027-01-02T01:05:58Z: `/api/health` 200 (`ok`), `/api/ready` 200, `/api/auth/providers` 200 mit Callback `https://webradio-weld.vercel.app/api/auth/callback/credentials`; vier Cron-POSTs ohne Secret 401; Schedule-Routen 404 (im alten Deployment noch nicht vorhanden).
- 21 Rechtsseiten (3 × 7 Locales): HTTP 200, 21/21 `noindex`; `DATENSCHUTZ` mit Platzhaltern (14 Vorkommen auf 7 Seiten); keine maschinell übersetzten Rechtstexte; alte Seiten zeigen deutschen Originaltext ohne Sprachhinweis.
- Vercel Production: 17 Variablen vorhanden (Namen/Typ/Zuordnung geprüft, keine Werte gelesen): `CRON_SECRET`, `DEEPL_API_KEY`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_APP_ID`, `GITHUB_CLIENT_ID`, `GITHUB_INSTALLATION_ID`, `GITHUB_WEBHOOK_SECRET`, `DATABASE_URL_POOLED`, `DIRECT_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `BLOB_STORE_ID`, `BLOB_READ_WRITE_TOKEN`, `BLOB_WEBHOOK_PUBLIC_KEY`, `DATABASE_URL`, `PRISMA_DATABASE_URL`, `POSTGRES_URL`. Nicht gesetzt: alle 21 `LEGAL_*`, E-Mail-Versandvariablen (`EMAIL_DELIVERY_ENABLED`, `EMAIL_FROM`, `RESEND_API_KEY`/SMTP), `NEXT_PUBLIC_SITE_URL`, `CONTACT_FORM_ENABLED`, `REGISTRATION_ENABLED`, `TRUST_PROXY`, `GITHUB_CLIENT_SECRET`, `STORAGE_*`. Details Phase-3E-Bericht §7.
- Wartungsfenster: **nicht freigegeben/nicht terminiert**; Vorschlag: ausdrücklich benanntes, trafikarmes Zeitfenster mit Betreiber anwesend, Start-/Endzeit, Abbruchkriterien und Kommunikationsweg. Keine Produktionsvariablen geändert.

**Abweichungsprüfung:** Der Stand entspricht der Erwartung (Ledger 26, 80 Tabellen, kein `DownloadEvent`, 3 veröffentlichte Rechtsdokumente, dieselben Kernzeilenzahlen wie Phase 3C/3D). Keine unerwartete Abweichung → kein STOP aus G-01/G-02.

## 2. 3H.2 – Backup, PITR und Restore-Nachweis

| Prüfpunkt | Befund (2027-01-02) |
| --- | --- |
| PITR-Verfügbarkeit | `availableOnPlan: true`; Fenster am 01:18:52Z: **ältester Punkt 2027-01-01T13:18:53.475Z**, **neuester Punkt 2027-01-02T01:08:53.475Z** (12-h-Fenster; der neueste Punkt lag ca. 10 Minuten vor dem Abfragezeitpunkt – beobachtete Verzögerung, kein Fehler) |
| WAL-G-Backups (`ppg.backup_info('json')`) | 6 Full (neuester 2026-12-27T17:36:07Z), 271 Incremental (neuester 2027-01-01T23:36:11Z), 33 Differential (neuester 2027-01-01T17:36:13Z); **0 Fehler** |
| WAL-Archivierung | `archive_mode=on`, `archived_count=1036`, `failed_count=0`, Status `caught_up`, `segments_behind=1`, letzte Archivierung 2027-01-01T23:36:11Z |
| Worker | `ppg_metrics`, `ppg_storage_guard`, `ppg_archiver_guard` laufen (`running`); letzter Backup-Zustand `succeeded` (Typ `incr`) |
| Anbieter-Backup-Jobs | `backup list` leer, `retentionDays=0` (Free-Plan: keine geplanten Anbieter-Backups; keine Kaufentscheidung getroffen) |
| Restore-Nachweis | Phase 3C: PITR-Restore in `phase3c-restore-test` (`db_c9yn3b18g37wdc8e24t1nhw5`) auf Zielzeit 2027-01-01T21:38:30.010Z; 80 Tabellen, 2 Views, 820 Spalten, Ledger 26, Marker `cc5b2ad5…`/`3916f444…`, 8.248 Zeilen in 80 Tabellen identisch, 82/83 Tabellen inhaltsgleich (1 erwartete Live-Abweichung `GitHubAppInstallation`), PG 17.2; einzige Schemaabweichung Extension `prisma_postgres` 0.5.0 statt 0.4.0. Restore-DB am 01:07Z erneut: `ready`, 1 Standardverbindung `con_ylorietqm4suzz555op5n6zr`, keine Prüfverbindungen |
| Runbook | `docs/PRISMA_POSTGRES_RESTORE_RUNBOOK.md` vorhanden; formale Betreiberfreigabe, Notfallkontakte und Alarmierung nicht dokumentiert (G-05) |

**Bewertung:** PITR und WAL-G-Backups sind vorhanden und fehlerfrei; eine Wiederherstellung wurde in einer isolierten Datenbank nachgewiesen. Die Free-Plan-Grenzen (12-h-PITR, kein geplanter Anbieter-Backup-Job, `backup list` leer) bleiben ein Risiko und sind vor Migration 27 im Notfallplan zu berücksichtigen. Keine Backup-Erfolge werden behauptet, die nicht gemessen wurden.

## 3. 3H.3 – Migration 27 `20261227T1611_download_events`

**Migrationsplan (read-only am 2027-01-02):**

- `db migrate --show --to 20261227T1611_download_events`: „The following 1 migration will run: `20261227T1611_download_events` (`cc5b2ad` → `54dabe3`)“.
- `db migrate --show` (ohne `--to`): „The following 2 migrations will run: `20261227T1611_download_events`, `20261229T1457_minimize_download_events`“ → **WARNUNG:** Ein `db migrate` ohne `--to` würde auch die destruktive Migration 28 ausführen. Für Migration 27 ist zwingend `--to 20261227T1611_download_events` zu verwenden.
- Inhalt: 1 `createTable` (`DownloadEvent`, 17 Spalten, PK `id`) + 4 `createIndex` (`entrySource`, `githubAssetId`, `occurredAt`, `releaseTag`); additiv, keine Änderung bestehender Tabellen; Vertragssnapshots `cc5b2ad5…` → `54dabe35…`.

**Vorbereiteter Befehl (NICHT ausgeführt; nur nach G-07/G-08-Freigabe):**

```bash
# In freigegebener Produktionsumgebung (nicht die lokale .env.vercel.production als Produktionsquelle):
node scripts/prisma-db.mts db migrate --show --to 20261227T1611_download_events
node scripts/prisma-db.mts db migrate --to 20261227T1611_download_events
```

Der Wrapper `scripts/prisma-db.mts` prüft `DIRECT_URL`, verlangt für schemaändernde Befehle `DB_EXPECT_FINGERPRINT` (Passwort/URL werden nie ausgegeben) und setzt `lock_timeout`; bei Fehler oder Lock-Timeout bricht die Migration ab. `DB_EXPECT_FINGERPRINT` muss aus der unmittelbar zuvor geprüften Produktionsverbindung stammen.

**Ablauf nach ausdrücklicher Freigabe (3H.3):**

1. Ledger, Marker, `DownloadEvent`-Abwesenheit, PITR-Fenster und WAL-Status unmittelbar vor Start erneut read-only prüfen; Abweichung → STOP.
2. Migration 27 mit `--to 20261227T1611_download_events` ausführen; Ausgabe/Zeitstempel/Exit-Code protokollieren (keine Secrets loggen).
3. Ledger auf 27 prüfen (`20261227T1611_download_events`, Marker gemäß CLI-/Vertragsausgabe – vorab nicht geraten), Schema prüfen: 17 Spalten, 4 Indizes, PK `id`.
4. `DownloadEvent`-Bestand prüfen (erwartet 0 Zeilen unmittelbar nach Migration), Integrität der übrigen Tabellen/Zeilen stichprobenartig read-only vergleichen.
5. Ergebnis protokollieren; bei jedem Fehler sofort STOP, keine eigenständigen Reparaturen an Produktionsdaten; Recovery nur nach Runbook/PITR mit Freigabe.

**Status:** Nicht ausgeführt. Produktions-Ledger bleibt 26; **BLOCKED** (G-07, G-08).

## 4. 3H.4 – Deployment (Vorbereitung)

**Nicht ausgeführt.** Voraussetzungen für ein Produktionsdeployment (nach ausdrücklicher Freigabe):

1. Merge-SHA auf `master` kontrollieren (derzeit kein Merge; siehe Phase 3G). **Achtung:** Vercel deployt `master` automatisch (Commit `0bd57bc` → Deployment 4 s später). Merge und Deployment sind daher gekoppelt; entweder zuerst Migration 27 und dann Merge (Auto-Deploy) oder Auto-Deploy pausieren und separat deployen.
2. Build-Nachweis: CI-Build auf dem freigegebenen Commit grün (finaler Code-Stand `e416bae`, Run `53232247573`, 5/5 success; zuvor Run `53227989340` auf `f53cbdc`, 5/5); lokaler Build `--webpack` grün.
3. Vercel-Projekt `webradio`, Environment `Production`, Variablenzuordnung geprüft (17 vorhanden; fehlende `LEGAL_*`/E-Mail-Variablen vor einem neuen Rechtstext/Newsletter nicht durch Deployment „behoben“; keine Variablenänderung ohne Freigabe).
4. Migration 27 erfolgreich bestätigt (Ledger 27, `DownloadEvent` vorhanden); Migration 28 nicht ausgeführt.
5. Rollback-/Notfallplan geklärt: Vercel-Rollback auf `dpl_66dLSbzLJgERsjpL4AJ9jDXRgj5V` (alter Code `0bd57bc`, schema-kompatibel mit Ledger 27, da Migration 27 additiv); Datenbank-Rollback nur über PITR-Restore in eine neue DB nach Runbook, keine In-Place-Löschung. Formale Freigabe des Runbooks/Notfallkontakte (G-05) offen.

**Nach Freigabe geplante Prüfungen (keine Ergebnisse vorweggenommen):**

- Deployment-ID und Ziel-URL erfassen; `/api/health`, `/api/ready` (Status/DB), `/api/auth/providers` (Callback-Domain, Cookie-Flags) prüfen.
- 21 Rechtsseiten: HTTP-Status, `noindex`-Logik (bei unvollständigen/fehlerhaften Inhalten weiterhin `noindex`), Sprachhinweis auf Nicht-de-Seiten; **keine** Veröffentlichung neuer Rechtstexte durch das Deployment (DB-Fassung bleibt bis Admin-Freigabe).
- News-Funktionen read-only (Listen/Detail), Download-Weiterleitung mit `DNT: 1` (kein Tracking) und anschließend kontrollierter Tracking-Smoke-Test im Fenster; Admin-Berechtigungen (unauthentifizierter Zugriff wird abgewiesen, Rollenprüfung), Logs/Fehler beobachten.
- Keine Produktionsdaten durch Tests anlegen (z. B. keine Registrierungs-/Bestelltestdaten ohne Freigabe).

**Status:** **BLOCKED** – keine Freigabe, kein Merge-SHA (PR #14 ist bereit für das Review, aber nicht gemergt), Migration 27 nicht durchgeführt, kein neues Produktionsdeployment.

## 5. 3H.5 – Migration 28 `20261229T1457_minimize_download_events`

- Entfernt sechs Spalten aus `DownloadEvent`: `browser`, `browserVersion`, `countryCode`, `deviceClass`, `os`, `referrerHost` (6 `dropColumn`-Operationen, Zielvertrag `06df2836…`). Destruktiv, nicht automatisch auszuführen.
- **Aktueller Bestand:** Produktion Ledger 26, Tabelle existiert nicht (0 Zeilen). Nach Migration 27 schreibt der aktuelle Anwendungscode die sechs Spalten nicht (nur Defaults `XX`/`unknown`/leer); ein Datenverlust entsteht dadurch nicht, die Spaltenstruktur wird aber entfernt.
- **Voraussetzungen:** 90-Tage-Beobachtung ab Deployment von Migration 27 (oder ausdrücklich genehmigte Alternative), erneute Bestandsprüfung, Nullprüfung, dokumentierter Datenverlust, G-09 erfüllt, G-10 separat und ausdrücklich freigegeben. Derzeit ist keine dieser Voraussetzungen erfüllt (Beobachtung nicht begonnen).
- **Vorbereitete Nullprüfung (read-only, vor einer späteren Freigabe):**

```sql
SELECT count(*) AS total,
       count(*) FILTER (
         WHERE browser <> 'unknown' OR "browserVersion" <> 'unknown' OR "countryCode" <> 'XX'
            OR "deviceClass" <> 'unknown' OR os <> 'unknown' OR "referrerHost" <> ''
       ) AS non_default_rows,
       min("occurredAt") AS oldest, max("occurredAt") AS newest
FROM "DownloadEvent";
```

Erwartung bei aktueller App: `non_default_rows = 0`; alle Zeilen älter als 90 Tage sollten durch die Retention bereits gelöscht sein. Jede Zeile mit Nicht-Default-Werten → STOP und erneute Bewertung (Datenverlust). Migration 28 darf **nicht** zusammen mit Migration 27 oder einem Deployment automatisch laufen; ein `db migrate` ohne `--to` ist verboten, solange 28 nicht freigegeben ist.

**Status:** **BLOCKED** (G-09/G-10); keine Spalten entfernt, keine Daten gelöscht.

## 6. Offene Betreiberentscheidungen und erforderliche Freigaben

1. **G-05:** Restore-Runbook formell freigeben, Notfallkontakte/Alarmierung und Verantwortlichkeiten bestätigen.
2. **G-07:** Betreiberangaben/`LEGAL_*` bestätigen (15 Pflichtfelder + 5 optionale; `LEGAL_MAIL_PROVIDER` zusätzlich bei aktivem E-Mail-Versand), Rechtstexte rechtlich prüfen und Veröffentlichung ausdrücklich freigeben (Phase 3E).
3. **G-08 – Migration 27:** Ausdrückliche Freigabe der Migration `20261227T1611_download_events` auf `prisma-postgres-red-helmet` (`db_b9magldc7xq03rr09bpksy3y`) im benannten Wartungsfenster. Vorschlag: „Ich genehmige die Ausführung der Migration 27 (`20261227T1611_download_events`) auf der Produktionsdatenbank … im Wartungsfenster …; mir ist bewusst, dass Migration 28 nicht ausgeführt wird und bei Fehlern STOP/PITR-Restore gilt.“
4. **Deployment-Freigabe:** Ausdrückliche Freigabe des Produktionsdeployments des freigegebenen Commits nach bestätigter Migration 27; dabei Vercel-Auto-Deploy-Kopplung beachten (Phase 3G).
5. **G-09/G-10 – Migration 28:** Erst nach 90-Tage-Beobachtung/Nullprüfung und separater ausdrücklicher Freigabe; keine automatische Ausführung.
6. **Restore-DB:** Option A (Löschung) oder B (befristete Aufbewahrung) nach Freigabe (Phase 3E §8).
7. **Optionale Entscheidungen:** Vercel-Plan/Backup-Jobs, Setzen von `LEGAL_*`/E-Mail-/Kontakt-/Registrierungsvariablen (nur mit Freigabe), Klärung `GITHUB_CLIENT_SECRET`/`TRUST_PROXY`.

## 7. Risiken und Rückfallplan

| Risiko | Bewertung / Gegenmaßnahme |
| --- | --- |
| Merge löst Vercel-Produktionsdeployment aus, bevor Migration 27 läuft | **Hoch**; Reihenfolge Migration 27 → Merge/Deploy oder Auto-Deploy pausieren; keine Freigabe ohne Klärung |
| Free-Plan: 12-h-PITR, keine geplanten Anbieter-Backups, `backup list` leer | Mittel; WAL-G-Backups vorhanden (310, 0 Fehler), Restore getestet; Wartungsfenster kurz halten, PITR-Zeitpunkt vor Start dokumentieren |
| PITR-Fenster endet ca. 10 min vor „jetzt“ | Mittel; vor Start neues Fenster prüfen, genügend Abstand einplanen |
| Formale Notfallfreigabe/Notfallkontakte fehlen (G-05) | Mittel; vor Produktionsmigration nachholen |
| Rechtstexte weiterhin fehlerhaft (G-07) | Hoch für Compliance; `noindex` mildert, ersetzt aber keine Korrektur; Veröffentlichung nur geprüft |
| App-Code auf Ledger-27-Schema nicht lokal ausgeführt getestet | Mittel; additive Migration mit Defaults, Smoke-Test nach Migration/Deployment einplanen; bei Fehler Vercel-Rollback auf altes Deployment |
| Migration 28 versehentlich mit `db migrate` | Mittel; `--to 20261227T1611_download_events` erzwingen; 28 nur nach G-10 |
| Restore-DB enthält produktive Daten | Mittel; Löschung/Aufbewahrung nach Freigabe; keine Zusatzverbindungen |
| Ungenutzte Spalten/Defaults in `DownloadEvent` bis 28 | Niedrig; Datenschutztext beschreibt Schema/Defaults korrekt; 28 später separat |

**Rückfallplan App:** Vercel-Deployment auf `dpl_66dLSbzLJgERsjpL4AJ9jDXRgj5V` (Commit `0bd57bc`, `READY`) zurückstufen; Schema 27 bleibt kompatibel. **Rückfallplan DB:** Keine In-Place-Reparatur; STOP, Schreibzugriffe stoppen, PITR-Restore in eine neue Datenbank gemäß `docs/PRISMA_POSTGRES_RESTORE_RUNBOOK.md`, Verifikation (Ledger, Zeilen, Integrität), Umschaltung nur nach Freigabe. **Rückfallplan Rechtstexte:** Keine automatische Veröffentlichung; alte DB-Fassung bleibt bis zur geprüften neuen Version.

## 8. Fazit

Produktionsdatenbank, Ledger, Backups, PITR und Restore-Nachweis sind geprüft und entsprechen dem erwarteten Stand (Ledger 26). Migration 27 und das Deployment sind vollständig vorbereitet, aber **nicht ausgeführt**; Migration 28 ist separat gesperrt. Vor jeder Ausführung sind die ausdrücklichen Freigaben G-05/G-07/G-08 (und für 28 G-09/G-10) sowie die Klärung der Vercel-Auto-Deploy-Kopplung erforderlich. Der Produktionsstand wurde nicht verändert.
