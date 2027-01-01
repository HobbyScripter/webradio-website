# Prisma Postgres – Backup, PITR und Restore-Runbook (Stand 2027-01-01)

**Zweck:** Dokumentierter Wiederherstellungs- und Notfallplan für die WebRadio-Produktionsdatenbank (Prisma Postgres). Ersetzt für den Plattformbetrieb die selbstgehosteten `pg_dump`-Verfahren in `docs/DISASTER_RECOVERY_GUIDE.md`, die nur für den eigenen Docker-/Linux-Betrieb gelten.

**Status:** Runbook erstellt und am 2027-01-01 durch einen PITR-Restore-Test belegt. **Kein Produktions-Restore ausgeführt; keine Freigabe für einen Produktions-Restore.**

## 1. Befunde zur Plattform (Projekt `proj_no8tyd7scbk2n8idru7kvruq`)

- **Plan:** Free. **Tägliche Backups:** nicht enthalten. `GET /v1/databases/{databaseId}/backups` liefert `{data:[]}`, `meta.backupRetentionDays: 0`; `prisma postgres backup list` zeigt `count: 0`, `retentionDays: 0`. `prisma postgres backup restore` benötigt eine Backup-ID und ist damit auf diesem Plan nicht nutzbar.
- **PITR (Point-in-Time Recovery):** auf jedem Plan verfügbar, auf Free mit **12 Stunden** Fenster. Das Fenster endet ca. 10 Minuten vor der aktuellen Zeit. Quelle: `GET /v1/databases/{databaseId}/backups/pitr`.
- **In-DB-Backups (pgBackRest/WAL-G, Schema `ppg`):** Eigene read-only Messung 2027-01-01T21:58Z auf der Produktionsdatenbank: **309 Backups** (6 `full`, 33 `diff`, 270 `incr`), **0 Fehler**; letztes Full `20261227-173603F` (2026-12-27T17:36:03Z), letztes inkrementelles `20261227-173603F_20270101-203603I` (2027-01-01T20:36:03–20:36:09Z); Archiver `caught_up`, `failed_count: 0`, `archived_count: 1033`; Extension `prisma_postgres 0.4.0`. Diese physischen Backups sind die Grundlage der PITR-Wiederherstellung; sie sind nicht mit den täglichen Backup-IDs der Management-API gleichzusetzen.
- **Restore-Verhalten:** Ein PITR-Restore erstellt **immer eine neue Datenbank** im selben Projekt, Branch und derselben Region; die Quelldatenbank bleibt unverändert. Ein In-Place-Restore ist nur mit täglichen Backup-IDs möglich (auf Free nicht verfügbar).

## 2. Regeln

- Die Produktionsdatenbank darf **nie Restore-Ziel** sein. PITR-Ziel ist ausschließlich eine neue, nicht als Default markierte Datenbank.
- Vor jedem Restore das PITR-Fenster frisch lesen und die Zielzeit zwischen `oldest` und `newest` wählen (nicht in den letzten 10 Minuten).
- Verbindungs-URLs erscheinen einmal und sind Secrets: nur in geschütztem Temp-/Secret-Speicher ablegen, nie in Logs, Berichten, Commits oder Chat ausgeben; Temp-Dateien nach Gebrauch löschen.
- Restore in eine neue Datenbank ist eine Plattform-Schreiboperation. Für Produktionsnotfälle ist die ausdrückliche Betreiberfreigabe erforderlich; für Tests genügt eine isolierte Test-DB, die nach Prüfung wieder gelöscht werden sollte (Kopie produktiver Daten).
- Nach einem Restore: read-only verifizieren, Ergebnis dokumentieren, erst dann über Umschaltung oder Datenübernahme entscheiden.

## 3. Vorbereitende read-only-Prüfungen

```bash
# Authentifizierter Prisma-Zugang (Free-Plan, Workspace des Projekts)
npx prisma auth whoami --json
npx prisma postgres list --project proj_no8tyd7scbk2n8idru7kvruq --json

# Backup-Liste (erwartet: leer, retentionDays 0 auf Free) und PITR-Fenster
npx prisma postgres backup list db_b9magldc7xq03rr09bpksy3y --project proj_no8tyd7scbk2n8idru7kvruq --json
# CLI >= 8.0.0-rc.45 (alte CLI 8.0.0-rc.27 kennt pitr nicht):
npx @prisma/cli@latest postgres pitr show db_b9magldc7xq03rr09bpksy3y --project proj_no8tyd7scbk2n8idru7kvruq --json

# REST (Bearer-Token aus dem Prisma-Login, nicht ausgeben):
# GET https://api.prisma.io/v1/databases/{databaseId}/backups/pitr
```

In der DB (nur `SELECT`, Sitzung mit `default_transaction_read_only=on`):

```sql
SELECT * FROM ppg.diagnostics();
SELECT ppg.backup_info('json');
```

## 4. Restore in eine neue, isolierte Datenbank (verifizierter Weg)

1. **Zielzeit und Name festlegen:** `targetTime` im PITR-Fenster, neuer Datenbankname (z. B. `phase3c-restore-test`), Region und Branch der Quelle (`eu-central-1`, `br_j4o98e6zp7v3efjw0p1hurt3`).
2. **Restore starten:** Console (Datenbank → „Point in time“ → Zeit und Name → „Restore to new database“), CLI `npx @prisma/cli@latest postgres pitr restore <source-db-id> --to <ISO-Zeit-mit-Zeitzone> --name <neue-db> --project proj_no8tyd7scbk2n8idru7kvruq` oder REST `POST https://api.prisma.io/v1/databases` mit:
   `{"projectId":"proj_no8tyd7scbk2n8idru7kvruq","name":"<neue-db>","source":{"type":"pitr","databaseId":"<source-db-id>","targetTime":"<ISO>"},"branchId":"br_j4o98e6zp7v3efjw0p1hurt3","region":"eu-central-1"}`
3. **Verbindung sichern:** Die Antwort enthält die neue DB und eine einmalige Verbindungs-URL. In eine Datei mit Rechten 600 (außerhalb des Repositories) schreiben, sonst eine neue Verbindung mit `prisma postgres connection create` anlegen. Zusatzverbindungen nur temporär nutzen und nach der Prüfung per API löschen (`DELETE https://api.prisma.io/v1/connections/{id}`); die Standardverbindung der DB bleibt bestehen.
4. **Status abwarten:** `prisma postgres show <neue-db-id> --project ... --json` bis `status: ready` (Zwischenzustand `recovering`).
5. **Verifizieren (read-only):** Ledger-Anzahl und Kette, Marker, Contract-Anzahl, Tabellen-/Spaltenlisten, Zeilenzahlen aller Tabellen, Inhalts-Hash (SHA-256 über kanonisch sortierte Zeilen) je Tabelle, Stichproben, `DownloadEvent`-Abwesenheit, Extensions. Mit der Produktion vergleichen (Hashes/Counts); Abweichungen durch Live-Schreibvorgänge nach der Zielzeit einordnen (nur Spaltennamen vergleichen, keine Werte ausgeben).

**Durchgeführter Nachweis 2027-01-01:** Quelle `db_b9magldc7xq03rr09bpksy3y` (Produktion, `prisma-postgres-red-helmet`), Ziel `db_c9yn3b18g37wdc8e24t1nhw5` (`phase3c-restore-test`), `targetTime` `2027-01-01T21:38:30.010Z`, erstellt `2027-01-01T21:47:59.315Z`, Region `eu-central-1`, Branch `main`, Status `ready`. Vergleich um `2027-01-01T21:51:18Z` (read-only): 80 Basistabellen, 2 Views, 820 Spalten, Ledger 26 (Ketten-Hash `46eadcbba6155f2c2fef0da452042e37`), Marker `cc5b2ad5…`/`3916f444…`, Contract 26, **8.248 Zeilen in allen 80 Tabellen identisch**, `DownloadEvent` fehlt, PostgreSQL 17.2. Inhaltsabgleich um `2027-01-01T22:14:10Z`: 82 von 83 Tabellen inhaltsgleich; einzige Abweichung `GitHubAppInstallation` (1 Zeile) in `lastApiCallAt`/`updatedAt` (Live-Schreibvorgang nach der Zielzeit), Zeilenzahl identisch. Einzige Schema-Abweichung: Plattform-Extension `prisma_postgres` 0.5.0 statt 0.4.0 (Plattformstand der neuen DB). Temporäre Zusatzverbindungen wurden nach der Prüfung entfernt.

## 5. Notfallplan Produktion (nur mit Freigabe)

- **Datenverlust/Fehlmigration:** PITR-Zielzeit unmittelbar vor dem Schaden wählen (innerhalb 12 h Free; neueste Zeit ca. 10 min vor jetzt). Restore in neue DB, verifizieren, dann Daten gezielt übernehmen oder Anwendung kontrolliert auf die neue DB umstellen (Vercel-Env nur mit Freigabe und Deploy-Verfahren). Produktionsdatenbank nicht überschreiben.
- **Grenzen:** Free hat keine täglichen Backups und nur 12 h PITR; RPO bis ca. 10 Minuten (neueste wählbare Zeit), ältere Stände als 12 h sind nicht wiederherstellbar. Ein Upgrade auf Starter/Pro (7 Tage tägliche Backups, längeres PITR) ist eine Betreiberentscheidung.
- **Nach dem Restore:** Ledger/Marker/Schema/Daten prüfen, App-Smoke-Tests, Ursache beheben, Incident dokumentieren. Test-/Restore-DBs nach Prüfung löschen, wenn sie nicht mehr benötigt werden (Kopie produktiver Daten); temporäre Zusatzverbindungen vorher entfernen.
- **Offen:** Formale Betreiberfreigabe dieses Runbooks und der Notfallkontakte; Entscheidung über Plan-Upgrade; regelmäßige Wiederholung des Restore-Tests.
