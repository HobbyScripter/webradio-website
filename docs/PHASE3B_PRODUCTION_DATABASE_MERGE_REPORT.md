# Phase 3B – Kontrollierter Produktionsdatenbank-Merge (Stand 2027-01-01)

**Repository:** `F:/Dev/webradio-website-phase1b`  
**Branch:** `feature/phase1b-rbac`  
**HEAD:** `2738fdbdb3a058083fdff575eebd7be0b2d2ef89`  
**Auftrag:** Kontrollierter Merge des vorbereiteten DB-Stands (Migrationen 26–28) in die WebRadio-Produktionsdatenbank; Phasen 1–7.  
**Gesamtstatus:** **BLOCKED** – keine Produktionsänderung ausgeführt.

> **Korrektur/Nachtrag Phase 3C (2027-01-01):** Dieser Bericht beschreibt den Prüfstand vom 2027-01-01 vor der Blockerbeseitigung. In Phase 3C geklärt: (1) Ledger 26 ist belegt (Migration 26 am 2026-12-21T14:49:38.285Z nach PR #10/Deployment `dpl_GD3ip…` von `058ed9e…`; Ursache der Doku-Abweichung: veralteter Prüfstand). (2) Die leere Backup-Liste und `retentionDays: 0` sind Free-Plan-bedingt (keine täglichen Backups); in der DB liegen 309 WAL-G-Backups (0 Fehler), PITR-Fenster 12 h. (3) PITR-Restore in die isolierte DB `phase3c-restore-test` (`db_c9yn3b18g37wdc8e24t1nhw5`) erfolgreich und identisch geprüft (80 Tabellen, 820 Spalten, Ledger 26, 8.248 Zeilen in allen 80 Tabellen). (4) Aktueller Produktions-Commit ist `0bd57bc…`; Preflight `https://webradio-weld.vercel.app` 26/26 PASS. Weiterhin offen: G-07/G-08 (Freigaben) sowie G-09/G-10 (Datenverlust); Migrationen 27/28 nicht ausgeführt. Aktueller Stand: `docs/PHASE3C_BLOCKER_RESOLUTION_AND_GITHUB_PR_REPORT.md`; Runbook: `docs/PRISMA_POSTGRES_RESTORE_RUNBOOK.md`.

| Bereich | Status | Kurzbegründung |
| --- | --- | --- |
| Phase 1 Bestandsaufnahme / Abgleich | **BLOCKED** | Tatsächlicher Ledger 26 statt dokumentiert 25 → Abweichung, STOP |
| Backup-Nachweis | **BLOCKED** | Existenz in der DB belegt; Plattform-Backup-Liste leer, Retention 0 → nicht verifiziert |
| Restore-Nachweis | **NOT TESTED** | Keine Backup-ID, keine isolierte Ziel-DB verifiziert; Restore nicht durchgeführt |
| Produktionsmigration | **NOT TESTED / BLOCKED** | G-04, G-05, G-06, G-07, G-08 offen; G-01/G-03 nicht vollständig belegt |
| Migration 26 | **PASS** (Bestand) | Bereits am 2026-12-21 in Produktion angewendet, nicht durch Phase 3B ausgeführt |
| Migration 27 | **NOT TESTED** | Nicht ausgeführt; additiv, 5 Operationen |
| Migration 28 | **NOT TESTED / BLOCKED** | Destruktiv (6 `dropColumn`); G-09/G-10 offen |
| Schemaänderungen | **keine** | Nur lesende Prüfungen |
| Produktionsledger nachher | unverändert 26 Einträge | Letzte Migration weiterhin 26 |

## 0. Grenzen, Nachweismethode und Statusregeln

- Ausschließlich lesende Prüfungen. Keine Migration, kein Backup-Erstellen, kein Restore, kein Deploy, kein Git-Merge/Push/Tag/Commit, keine Änderungen an anderen Worktrees oder am Desktop-Repository.
- Produktionszugriff nur über die vorhandene Verbindung `DIRECT_URL` aus `.env.vercel.production` (Werte werden nicht ausgegeben). Die eigenen SQL-Proben (inkl. `ppg.backup_info`, `ppg.diagnostics`) liefen ausschließlich mit `SELECT` in Sitzungen mit `default_transaction_read_only=on`, `statement_timeout=25000`, `lock_timeout=3000`, `application_name=phase3b_readonly_probe`. Die zusätzlichen CLI-Aufrufe (`migration status`, `db migrate --show`, `prisma postgres backup list`, `vercel inspect`, `vercel env ls`) sind laut Wrapper-Code bzw. CLI-Doku lesend; für sie wurde kein Sitzungsparameter `default_transaction_read_only` gesetzt oder gemessen. Ein schreibender Befehl wurde nicht ausgeführt.
- Keine Secrets, Passwörter, Verbindungs-URLs, Tokens oder E-Mail-Adressen in diesem Bericht.
- Statuswerte: **PASS**, **FAIL**, **BLOCKED**, **NOT TESTED**. Ein nicht erfülltes Gate bedeutet BLOCKED. Keine Erfolgsmeldung ohne Nachweis.
- Einzige Dateiänderung dieser Phase: dieser Bericht (neu, untracked). Git-Status vor Erstellung: 114 Einträge (82 ` M`, 32 `??`), kein Staging.

## 1. Phase 1 – Bestandsaufnahme und Abgleich

### 1.1 Git- und Repository-Zustand

| Prüfung | Ergebnis |
| --- | --- |
| Branch / HEAD | `feature/phase1b-rbac` / `2738fdbdb3a058083fdff575eebd7be0b2d2ef89` |
| Git-Status | 114 Einträge: 82 ` M`, 32 `??`; kein Staging |
| Vorherige Berichte | `docs/PHASE2G_PRODUCTION_MIGRATION_PREFLIGHT.md`, `docs/PHASE3A_PRODUCTION_MIGRATION_PLAN.md`, `docs/PRODUCTION_BACKUP_REPORT.md`, `docs/PRODUCTION_MIGRATION_EXECUTION_REPORT.md`, `docs/DISASTER_RECOVERY_GUIDE.md` gelesen |
| Migrationen | 26 `20261218T2005_desktop_account_linking` (30 Operationen), 27 `20261227T1611_download_events` (5), 28 `20261229T1457_minimize_download_events` (6) vollständig geprüft |
| Alt-Zweig | Der in Phase 3A dokumentierte Alt-Zweig `migrations/app/20261031T1732_legal_documents` gehört nicht zur Kette; alle 26 Ledger-Namen stimmen mit lokalen Dateien überein |

### 1.2 Tatsächlicher Produktionsstand (read-only, zuletzt 2027-01-01T20:30:22Z)

| Merkmal | Gemessener Wert |
| --- | --- |
| Verbindungsziel | `db.prisma.io` / Datenbank `postgres`, Rolle `prisma_migration`, Fingerprint `e0a4b9f909ea3799bdc38937a9895aec4df141298eaacfcaadb77841efac3bbb` |
| PostgreSQL | 17.2 (170002); Serverstart `2026-10-25T13:02:00.594Z` |
| Migrationsledger | 26 Einträge, IDs 1–26 lückenlos; Namen, Migration-Hashes, Origin-/Destination-Hashes und Op-Anzahlen stimmen mit lokalen Dateien überein |
| Letzte Migration | ID 26 `20261218T2005_desktop_account_linking`, angewendet `2026-12-21T14:49:38.285Z` |
| Marker (`app`) | Core `cc5b2ad5e684fd04da445a39fa94079e55458e5739caf1ec25ad570dc29bb523`; Profile `3916f444a8a17ad749191acf9e08dad97d1a327b88c2f1d45d12f240296aa8b2` |
| Contract | Zeile zu Core-Hash `cc5b2ad5…` in `prisma_contract.contract` vorhanden |
| Ausstehend | 27 (`cc5b2ad5…` → `54dabe3531cee8f15f34ce593176264e14e7db1cefb19c84bcd12f75ad99a33f`, 5 Ops) und 28 (`54dabe35…` → `06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f`, 6 Ops) |
| Schema `public` | 80 Basistabellen, 2 Views (`pg_stat_statements`, `pg_stat_statements_info`); `DownloadEvent` fehlt |
| Schema `prisma_contract` | 3 Tabellen (`contract`, `ledger`, `marker`) |
| Extensions | `plpgsql 1.0`, `pg_stat_statements 1.11`, `prisma_postgres 0.4.0` |
| Stichproben (Zeilen) | User 2, Session 8, LegalDocument 3, LegalConsent 0, AuditLog 62, DesktopClient 1, DesktopDevice 1, DesktopSession 1, DesktopAuthRequest 0, DownloadSyncLog 41, WebsiteDownloadStat 0 |
| Read-only-Preview | `db migrate --show --to 20261227T1611_download_events` → 1 Migration (`cc5b2ad5` → `54dabe35`); `--to 06df28366f9bed…` → 2 Migrationen (`54dabe35`, `06df2836`); Exit jeweils 0; Wrapper setzt `lock_timeout: 3000ms` |

### 1.3 Abgleich erwartet / tatsächlich / Repository / Migrationsdateien

| Gegenstand | Erwartet (dokumentiert) | Tatsächlich (gemessen) | Repository / Migrationsdateien |
| --- | --- | --- | --- |
| Ledgerstand | 25 (`20261218T1901_news_category_management`) | **26** (`20261218T2005_desktop_account_linking`) | Kette bis 28 vorhanden |
| Marker Core | historisch `8a2e5add…` | `cc5b2ad5…` | 26: `8a2e5add…` → `cc5b2ad5…` |
| Öffentliche Tabellen | 76 (Phase 3A, Ledger 25) | **80** | 26 additiv: +4 Desktop-Tabellen; 27: +`DownloadEvent` (81) |
| Desktop-Tabellen | nicht vorhanden | 4 Tabellen vorhanden; DesktopClient 1, DesktopDevice 1, DesktopSession 1, DesktopAuthRequest 0 | 26: 4 Tabellen, 4 Uniques, 15 Indizes, 6 FKs, 1 Seed `webradio-desktop` |
| `DownloadEvent` | nicht vorhanden (Ledger ≤26) | nicht vorhanden | 27: 17 Spalten + 4 Indizes; 28: 6 Drops → 11 Spalten |
| Ausstehend | 26, 27, 28 | 27, 28 | 27: 5 additive Ops; 28: 6 destruktive `dropColumn` |

**Abweichung:** Produktion steht auf Ledger 26; der zuletzt dokumentierte Ausgangsstand ist Ledger 25. Eine Dokumentation der Anwendung von Migration 26 am 2026-12-21 wurde in `docs/*.md` nicht gefunden (26 wird in Phase-Plattform6/2G/3A nur als ausstehend genannt). Vorhandene Desktop-Tabellen und Stichprobendaten belegen, dass 26 angewendet wurde. Nach der Auftragsregel „Bei Abweichungen: STOP“ wurde keine Produktionsänderung vorgenommen; Ursache und Anerkennung als neuer Ausgangsstand sind vom Betreiber zu bestätigen.

## 2. Phase 2 – Prisma-Backup-Nachweis

### 2.1 Prisma CLI: Projekt und Backup-Liste

- Prisma CLI 8.0.0-rc.27; `prisma auth whoami`: angemeldet (`authenticated: true`, `verified: true`, `source: stored`).
- Projekt `proj_no8tyd7scbk2n8idru7kvruq` (`prisma-postgres-charcoal-horizon`) mit 4 Datenbanken:

| Datenbank | ID | Region | Erstellt |
| --- | --- | --- | --- |
| `prisma-postgres-charcoal-horizon` | `db_d52c98cdjdfh1pgdryc4kux0` | us-east-1 | 2026-10-24T22:55:43Z |
| `prisma-postgres-red-helmet` | `db_b9magldc7xq03rr09bpksy3y` | eu-central-1 | 2026-10-25T13:01:54.994Z |
| `webradio-preview` | `db_ksbnkplhzuza1gviair4h469` | nicht erfasst | 2026-12-09 |
| `Back` | `db_rbx34jwf2hdyjr7s5l6ym16i` | eu-central-1 | 2026-12-31T12:49:42.936Z |

- `prisma postgres backup list <db-id> --project proj_no8tyd7scbk2n8idru7kvruq --json` für alle 4 DBs (2027-01-01): `envelope.ok=true`, `count: 0`, `items: []`, `backups: []`, `retentionDays: 0`, `hasMore: false`.
- `prisma postgres backup restore --help`: ersetzt den aktuellen Zustand der Ziel-DB; benötigt `--backup <backup-id>` und `--confirm <exakte Ziel-DB-ID>`; kein Dry-Run; optional `--source-database` für ein Backup einer anderen DB. Ohne Backup-ID nicht ausführbar.
- `backup --help`: nur `list` und `restore`; laut CLI-Hilfe werden Plattform-Backups automatisch erstellt, es gibt keinen Create-Befehl.
- Plattformzuordnung des Produktionsziels: Indizien (Näherungswerte, Messung 2026-12-31) für `prisma-postgres-red-helmet` (`db_b9magldc7xq03rr09bpksy3y`): Die DB-Erstellung am 2026-10-25T13:01:54Z liegt 5,6 s vor dem Postmaster-Start der Produktionsinstanz (`2026-10-25T13:02:00.594Z`); das Vercel-Projekt entstand laut Vercel-Metadaten rund 27 s vor der DB-Erstellung; die Nutzungsstatistik zeigte im Dezember 83.534 Ops gegenüber 0 Ops bei `default` und `Back`. Die CLI zeigt keine Zuordnung Credential → Datenbank-ID; die Zuordnung ist damit **nicht vollständig bewiesen**.

### 2.2 Beleg aus der verbundenen Produktionsdatenbank (`ppg.backup_info`, `ppg.diagnostics`, Stand 2027-01-01T20:30Z)

- `ppg.backup_info('json')`: Stanza `ppg`; `db`: ID 1, Repo-Key 1, PostgreSQL-Version 17; `repo`: Key 1, `cipher: none`, Statuscode 0 („ok“); Stanza-Status Code 0, Meldung `ok`, Locks Backup/Restore nicht gehalten; Archiv `17-1`, WAL-Bereich `000000010000000000000049` bis `0000000100000001000000B1`.
- Backup-Bestand: **308** Einträge (6 full, 33 diff, 269 incr), **0** Fehlerkennzeichen. Am 2026-12-31 (ca. 13:14Z) waren es 298 (6/31/261); laufende automatische Backups erhöhen den Bestand.
- Neuestes Backup: diff `20261227-173603F_20270101-173606D`, Zeitraum `2027-01-01T17:36:06Z`–`17:36:13Z`, kein Fehler. Basis: full `20261227-173603F` vom `2026-12-27T17:36:03Z`. Ältestes Full: `20261108-173507F`.
- `ppg.diagnostics()`: Backup `state=succeeded`, `exit_code=0`, `type=diff`, Start `2027-01-01T17:35:56Z`, Ende `17:36:20Z`; Archiver `status=caught_up`, `failed_count=0`, `archive_mode=on`, `archived_count=1029`, `last_archived_time=2027-01-01T17:36:14Z`, `segments_behind=1`, aktuelles WAL `…B1`.
- Enthaltener Ledgerstand: **nicht direkt belegt**. Indiz: Das letzte Full-Backup entstand am 2026-12-27, also nach Anwendung von Migration 26 (2026-12-21); die WAL-Archivierung läuft fortlaufend. Ohne Restore ist der Ledgerstand im Backup nicht nachgewiesen.
- In der DB vorhandene `ppg`-Funktionen: `backup_info(text)`, `create_backup(text)`, `start_backup(text)`, `verify()`, `diagnostics()`, `query_stats_reset()`; `EXECUTE` für die aktuelle Rolle erlaubt. `create_backup`/`start_backup`/`verify` wurden **nicht** aufgerufen (lesender Auftrag, keine Freigabe); es wurde kein neues Backup erstellt.

### 2.3 Bewertung Backup

- Backup existiert und ist erfolgreich: **in der verbundenen DB belegt** (308 Einträge, 0 Fehler, letzter Lauf `succeeded`).
- Gesicherte Datenbank/Umgebung: verbundene Produktionsinstanz (`db.prisma.io/postgres`, PG 17, Stanza `ppg`).
- Zeitpunkt: letztes Full 2026-12-27T17:36:03Z; fortlaufende diff/incr bis 2027-01-01T17:36:13Z.
- Speicherort, Aufbewahrungsdauer, Unabhängigkeit: **nicht bestätigt** – CLI liefert 0 Backup-IDs und `retentionDays: 0`; einzige Quelle ist die DB-Funktion der Instanz selbst.
- **BACKUP-STATUS = NICHT VERIFIZIERT; PRODUKTIONSMIGRATION = BLOCKIERT.**

## 3. Restore-Nachweis

**Status: NOT TESTED / BLOCKED (G-04).** Es wurde kein Restore durchgeführt.

- Produktion darf nicht überschrieben werden; ein Plattform-Restore ersetzt den Zustand der Ziel-DB. Ein isolierter Restore hätte eine verifizierte isolierte Ziel-DB mit Zugang benötigt.
- Plattform-Restore nicht ausführbar: `prisma postgres backup list` liefert für keine der 4 DBs eine Backup-ID. Der Restore-Befehl verlangt eine Backup-ID.
- Isolierte Ziel-DB: Die DB `Back` (`db_rbx34jwf2hdyjr7s5l6ym16i`) wurde am 2026-12-31T12:49:42Z erstellt, hat 0 Backups, 0 Ops und 0,008949 GiB Speicherbelegung. Eine Verbindungs-URL bzw. Zugangsdaten wurden nicht verifiziert; der Inhalt wurde nicht geprüft. `Back` ist damit weder als Backup noch als verifiziertes Restore-Ziel belegt.
- In der DB gibt es keine Restore-Funktion (nur die oben genannten `ppg`-Funktionen).
- Historischer eigener Dump (`docs/PRODUCTION_BACKUP_REPORT.md`): `pg_dump` vom 2026-11-26, Ledger 15, SHA-256 `dd6b7ad0…`, damals in eine isolierte PostgreSQL-18-Instanz wiederhergestellt. Dieser Dump ist für Ledger 26 veraltet und belegt keinen Restore des aktuellen Plattform-Backups.
- **Ergebnis Restore-Nachweis: NOT TESTED.** G-04 ist nicht erfüllt.

## 4. Phase 3 – Migrationsverträglichkeit

### 4.1 Migration 26 – `20261218T2005_desktop_account_linking` (bereits angewendet)

- 30 Operationen: 29 additiv, 1 Datenoperation. 4 neue Tabellen (`DesktopAuthRequest`, `DesktopClient`, `DesktopDevice`, `DesktopSession`), 4 Unique-Constraints, 15 Indizes, 6 Fremdschlüssel, 1 Seed-Datensatz (`webradio-desktop`).
- Bestehende Tabellen: nicht geändert. Abwärtskompatibilität: laufender Code (Schema ≤25) bleibt kompatibel, da nur neue Tabellen entstehen.
- Datenintegrität: keine Änderung bestehender Daten. In Produktion vorhanden: 4 Tabellen; DesktopClient/Device/Session je 1 Zeile, DesktopAuthRequest 0. Angewendet am 2026-12-21; **nicht durch Phase 3B**.

### 4.2 Migration 27 – `20261227T1611_download_events` (ausstehend)

- 5 Operationen, alle additiv: neue Tabelle `DownloadEvent` mit 17 Spalten sowie 4 Indizes (`entrySource`, `githubAssetId`, `occurredAt`, `releaseTag`).
- Bestehende Tabellen: nicht geändert. Abwärtskompatibilität: aktueller Produktionscode (Schema 26, ohne `DownloadEvent`-Nutzung) bleibt kompatibel. 17-Spalten-Code kann schreiben; der neue 11-Spalten-Code ist auf Schema 27 kompatibel, weil die 6 später entfernten Spalten Defaults besitzen (laut Phase-2G-Matrix `unknown`/`XX`/leer).
- Datenintegrität: keine bestehenden Daten betroffen; die Tabelle ist neu und leer.
- Risiko: gering/additiv; bestehende Anwendungstabellen bleiben unberührt; wie bei Migrationen üblich werden die Contract-/Ledger-Objekte in `prisma_contract` fortgeschrieben.

### 4.3 Migration 28 – `20261229T1457_minimize_download_events` (gesperrt)

- 6 Operationen, alle destruktiv: `dropColumn` auf `DownloadEvent` für `browser`, `browserVersion`, `countryCode`, `deviceClass`, `os`, `referrerHost`; kein Down-Skript.
- Betroffen: Tabelle `DownloadEvent` und alle Zeilen, die bis dahin geschrieben wurden. In Produktion existiert die Tabelle derzeit nicht (Ledger 26); ein Verlust entsteht erst, wenn 27 angewendet und mit 17 Spalten geschrieben wird, bevor 28 läuft.
- Konkreter Datenverlust (lokale Simulation, Phase 2G): 1.200 Testzeilen → 1.200 Zeilen mit 11 Spalten; 300 Zeilen mit mindestens einem Individualwert; **36.345 Bytes** Nutzdatenverlust. Produktive Zeilenzahl aktuell 0; künftige Zeilenzahl nicht abschätzbar.
- Abhängigkeiten: alter 17-Spalten-Code schreibt nach 28 fehl (z. B. `column "os" … does not exist`); Download-Redirect bleibt Best-Effort. 11-Spalten-Code (Contract `06df2836…`) ist mit Schema 28 kompatibel.
- Wiederherstellbarkeit: nach dem Drop nur über Backup/PITR; Backup-Restore ist nicht verifiziert (G-04).
- Einstufung: **DESTRUKTIV**; Ausführung nur mit G-09 und G-10.

### 4.4 Vergleich A/B/C

| Schritt | Inhalt | Bewertung |
| --- | --- | --- |
| A | Migration 26 und 27 (additiv) | 26 ist bereits angewendet; 27 ist technisch additiv und mit laufendem Code kompatibel. Voraussetzung: G-01…G-08. |
| B | Deployment des kompatiblen 11-Spalten-Codes (Contract `06df2836…`) auf Schema 27 | Technisch notwendig vor 28; 11-Spalten-Code ist auf Schema 27 durch Defaults kompatibel. Der Code-Stand des aktuellen Produktions-Deployments ist nicht bestimmt (keine Git-Metadaten in Vercel); vor B zu prüfen. |
| C | Migration 28 als separater späterer Schritt | Nur nach B, frisch verifiziertem Backup und separater Freigabe G-09/G-10. Kein automatischer Lauf. |

**Bewertung:** Die Reihenfolge A → B → C ist technisch sicher und rückwärtskompatibel, **wenn** 27 vor 28 liegt, vor 28 der 11-Spalten-Code läuft und vor C die Gates erfüllt sind. Aktuell ist sie **nicht ausführbar** (G-04, G-05, G-06, G-07, G-08, G-09, G-10 offen; Abweichung Ledger 25→26 ungeklärt).

## 5. Phase 4 – Produktions-Migrationsplan (vorbereitet, nicht ausgeführt)

### 5.1 Verifizierte Lesebefehle für die Vorprüfung

```bash
# Ziel und Fingerprint (read-only)
node --env-file=.env.vercel.production scripts/check-db-target.mts --fingerprint
# Migrationsstatus (read-only)
node --env-file=.env.vercel.production scripts/prisma-db.mts migration status
# Geplante Route (read-only; in Phase 3B mit Exit 0 verifiziert)
node --env-file=.env.vercel.production scripts/prisma-db.mts db migrate --show --to 20261227T1611_download_events
node --env-file=.env.vercel.production scripts/prisma-db.mts db migrate --show --to 06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f
```

- Read-only-SQL-Proben: `SELECT` auf `prisma_contract.ledger`, `prisma_contract.marker`, `prisma_contract.contract`, `pg_tables`/`pg_views`/`pg_extension`, Zeilenzählungen der Stichprobentabellen, `ppg.backup_info`, `ppg.diagnostics` – jeweils mit `default_transaction_read_only=on`.
- Ein schreibender Migrationsbefehl ist **nicht freigegeben und nicht ausgeführt**. Nach Freigabe (G-01…G-08) lautet der Wrapper-Aufruf gemäß verifiziertem Wrapper-Code:
  `DB_EXPECT_FINGERPRINT=e0a4b9f909ea3799bdc38937a9895aec4df141298eaacfcaadb77841efac3bbb DB_EXPECT_HOST=db.prisma.io DB_EXPECT_DATABASE=postgres node --env-file=.env.vercel.production scripts/prisma-db.mts db migrate --to <ziel>`
  Der Wrapper verweigert `--db`, verlangt `DB_EXPECT_FINGERPRINT` und setzt `PGOPTIONS=-c lock_timeout=3000` (überschreibbar mit `PRISMA_DB_LOCK_TIMEOUT_MS`). Zielparameter vor Ausführung erneut mit `--show` bestätigen. Keine nicht verifizierten Parameter verwenden.

### 5.2 Migrationsplan je Migration

| Merkmal | 26 `desktop_account_linking` | 27 `download_events` | 28 `minimize_download_events` |
| --- | --- | --- | --- |
| Status | bereits angewendet (2026-12-21), keine Aktion | geplant, nicht freigegeben | gesperrt, destruktiv, nicht freigegeben |
| Ausgangsmarker | `8a2e5add…` (historisch Ledger 25) | `cc5b2ad5…` (Ist) | `54dabe35…` (nach 27) |
| Zielmarker | `cc5b2ad5…` | `54dabe35…` | `06df2836…` |
| Betroffene Tabellen | 4 neue Desktop-Tabellen | `DownloadEvent` (neu) | `DownloadEvent` |
| Schemaänderungen | +4 Tabellen, +4 Uniques, +15 Indizes, +6 FKs | +1 Tabelle (17 Spalten), +4 Indizes | −6 Spalten (`browser`, `browserVersion`, `countryCode`, `deviceClass`, `os`, `referrerHost`) |
| Datenänderungen | +1 Seed `webradio-desktop` | keine | Datenverlust in 6 Spalten aller vorhandenen Zeilen |
| Risiken | gering, additiv | gering, additiv | hoch: irreversibler Datenverlust, alter Code bricht Tracking |
| Erwartete Dauer | nicht bestimmt (nicht gemessen) | nicht bestimmt (nicht gemessen) | nicht bestimmt (nicht gemessen) |
| Verifikation nach Ausführung | Ledger 26, Marker `cc5b2ad5…`, 80 Tabellen, 4 Desktop-Tabellen, Seed | Ledger 27, Marker `54dabe35…`, 81 Tabellen, `DownloadEvent` mit 17 Spalten/4 Indizes, `--show` zeigt nur 28 | Ledger 28, Marker `06df2836…`, `DownloadEvent` mit 11 Spalten, Stichproben/Statistik, Smoke-Tests |
| Fehlerbehandlung | – | Transaktion rollt zurück; Lock-Timeout bricht ab; STOP, keine automatische Reparatur | Transaktion rollt zurück; Lock-Timeout bricht ab; STOP, keine automatische Reparatur |
| Wiederherstellung | nicht nötig | Rollback durch Transaktion; danach Zustand Ledger 26 | Nur über verifiziertes Backup/PITR (G-04 nicht erfüllt); kein Down-Skript |

- Konkrete read-only-Routenprüfung je ausstehender Migration (am 2027-01-01 mit Exit 0 verifiziert):
  - vor 27: `node --env-file=.env.vercel.production scripts/prisma-db.mts db migrate --show --to 20261227T1611_download_events` → genau 1 Migration (27).
  - vor 28: `node --env-file=.env.vercel.production scripts/prisma-db.mts db migrate --show --to 06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f` → genau 2 Migrationen (27, 28); Route vor jeder Ausführung erneut prüfen.
  - Migration 26 ist bereits angewendet; dafür ist keine Route mehr offen (Nachweis über `migration status` und Ledger).
- Zusätzliche Verifikationsbefehle (read-only): `scripts/check-db-target.mts --fingerprint`, `scripts/prisma-db.mts migration status`, `scripts/prisma-db.mts db migrate --show --to <ziel>`, SQL-Proben auf Ledger/Marker/Tabellen/Zeilen. Nach einer Migration zusätzlich `node --env-file=.env.vercel.production scripts/prisma-db.mts db verify --strict` (Wrapper klassifiziert `db verify` als lesend; in Phase 2D/2E lokal geprüft, nicht gegen Produktion ausgeführt).
- Vor jeder Ausführung: Marker, Ledger, Backup-Zeitpunkt/-Status erneut prüfen; jede Migration einzeln ausführen und protokollieren.

## 6. Phase 5 – Freigabegates

**Zusätzliche Vorbedingung (kein Gate G-01…G-10):** Abweichung Ledger 25 → 26 geklärt – **BLOCKED** (Dokumentation der Anwendung von 26 fehlt; Betreiberbestätigung nötig).

**Hinweis zur Nummerierung:** Dieses Dokument folgt der Gate-Nummerierung des Phase-3B-Auftrags. Phase 2G/3A verwenden teilweise andere Nummern (dort z. B. G-01 Produktionsstand, G-02 Produktionsbackup); ein Quervergleich ist nur über den Inhalt zulässig.

| Gate | Inhalt | Status | Beleg / fehlender Nachweis |
| --- | --- | --- | --- |
| G-01 | Produktionsdatenbank eindeutig identifiziert | **BLOCKED** (teilweise belegt) | Read-only-Ziel verifiziert: `db.prisma.io`/`postgres`, Fingerprint `e0a4…`, PG 17.2; Plattform-DB-ID nicht vollständig bewiesen (nur Indizien für `db_b9magldc7xq03rr09bpksy3y`) |
| G-02 | Tatsächlicher Migrationsledger ausgelesen | **PASS** | 26 Einträge, IDs 1–26, Namen/Hashes/Ops gegen lokale Dateien abgeglichen |
| G-03 | Prisma-Backup nachweislich vorhanden | **BLOCKED** | In-DB belegt (308 Backups, 0 Fehler, Status ok, `cipher: none`); CLI-Liste leer, `retentionDays: 0`, Speicherort/Unabhängigkeit nicht bestätigt |
| G-04 | Backup-Wiederherstellung erfolgreich getestet | **BLOCKED / NOT TESTED** | Keine Backup-ID, keine verifizierte isolierte Ziel-DB; kein Restore durchgeführt |
| G-05 | Wiederherstellungs- und Notfallplan dokumentiert | **BLOCKED** | Kein freigegebenes Runbook für Prisma-Postgres-Restore/PITR; kein Restore-Test; `DISASTER_RECOVERY_GUIDE.md` beschreibt den selbstgehosteten `pg_dump`-Betrieb, nicht den Plattform-Restore |
| G-06 | Vercel-Produktionsumgebung und erforderliche Variablen geprüft, ohne Geheimnisse auszugeben | **BLOCKED** | Env-Namen (Production/Preview) geprüft, keine Werte ausgegeben; Abweichung `NEXTAUTH_URL` (lokale Datei `https://webradio-website.vercel.app` vs. Vercel-latest-Production-URL `https://webradio-weld.vercel.app`); Werte nicht verifiziert; eingesetzter Commit nicht bestimmbar |
| G-07 | Rechtliche Freigaben und Dokumentstände geprüft | **BLOCKED** | Keine dokumentierte Legal-Freigabe; Verweise auf `PRIVACY.md`, `DOWNLOAD_SYSTEM.md`, `ANALYTICS.md` (11-Spalten-Beschreibung), `LEGAL_LAUNCH_CHECKLIST.md`, `LEGAL_DESKTOP_ACCOUNT_LINKING_REVIEW.md` ersetzen keine Freigabe |
| G-08 | Konkrete Produktionsmigration ausdrücklich freigegeben | **BLOCKED** | Keine Freigabe für 27 oder 28 vorhanden; Auftrag war lesende Prüfung mit Stop bei Gate-Verletzung |
| G-09 | Datenverlust vollständig dokumentiert (nur 28) | **BLOCKED** | Teilweise dokumentiert (Simulation 1.200 Zeilen / 300 Zeilen / 36.345 Bytes); produktiv derzeit 0 `DownloadEvent`-Zeilen; künftiger Verlust nicht messbar |
| G-10 | Separate ausdrückliche Freigabe des Datenverlusts (nur 28) | **BLOCKED** | Keine Freigabe vorhanden |

**Gate-Ergebnis:** G-02 erfüllt; alle anderen Gates offen; damit ist die Produktionsmigration BLOCKED.

## 7. Phase 6 – Ausführung

**Status: NOT TESTED.** Phase 6 wurde nicht begonnen. Es wurden keine Migrationen ausgeführt, keine Produktionsdaten geändert, kein Deployment und kein Backup/Restore durchgeführt. Migration 28 bleibt gesperrt, bis G-09 und G-10 erfüllt sind.

## 8. Produktionsledger vorher / nachher

| Merkmal | Vorher (2026-12-31, read-only) | Nachher (2027-01-01T20:30:22Z) |
| --- | --- | --- |
| Einträge | 26 | 26 |
| IDs | 1–26 lückenlos | 1–26 lückenlos |
| Letzter Eintrag | ID 26 `20261218T2005_desktop_account_linking` | unverändert |
| Angewendet am | 2026-12-21T14:49:38.285Z | unverändert |
| Marker Core `app` | `cc5b2ad5e684fd04da445a39fa94079e55458e5739caf1ec25ad570dc29bb523` | unverändert |
| Marker Profile `app` | `3916f444a8a17ad749191acf9e08dad97d1a327b88c2f1d45d12f240296aa8b2` | unverändert |
| Ausstehend | 27 (5 Ops), 28 (6 Ops) | 27 (5 Ops), 28 (6 Ops) |
| Zielmarker gesamt | `06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f` | unverändert |
| Öffentliche Tabellen / Views | 80 / 2 | 80 / 2 |
| `DownloadEvent` | nicht vorhanden | nicht vorhanden |

## 9. Ausgeführte Migrationen

**Keine (0).** Migration 26 wurde bereits am 2026-12-21 in Produktion angewendet (nicht durch Phase 3B). Migrationen 27 und 28 wurden nicht ausgeführt.

## 10. Schemaänderungen

**Keine.** Der Schema-Zustand ist unverändert (Ledger 26, 80 öffentliche Basistabellen + 2 Views, 3 `prisma_contract`-Tabellen, Extensions `plpgsql`, `pg_stat_statements`, `prisma_postgres`). Nicht ausgeführt: Tabelle `DownloadEvent` (27) und die 6 `dropColumn`-Operationen (28).

## 11. Datenintegritätsprüfungen

- **Ledger-Konsistenz:** 26/26 Einträge stimmen mit den lokalen Migrationsdateien überein (Name, Migration-Hash, Origin-/Destination-Hash, Op-Anzahl). Einzige Abweichung: lokales `from: null` der ersten Migration entspricht im Ledger `origin_core_hash: "empty"` (erwartete Darstellung des leeren Ausgangszustands, kein Fehler).
- **Marker/Contract:** Letzter Ledger-Destination-Hash = Marker-Core `cc5b2ad5…`; Contract-Zeile zu `cc5b2ad5…` vorhanden.
- **Schema:** 80 Basistabellen, 2 Views, 3 Contract-Tabellen; `DownloadEvent` fehlt; keine unerwarteten Abweichungen in den geprüften Katalogen.
- **Stichproben (read-only):** User 2, Session 8, LegalDocument 3, LegalConsent 0, AuditLog 62, DesktopClient 1, DesktopDevice 1, DesktopSession 1, DesktopAuthRequest 0, DownloadSyncLog 41, WebsiteDownloadStat 0 – plausible Werte, keine Auffälligkeit.
- **Backup-Integrität:** 308 Backups, 0 Fehlerkennzeichen; letzter Lauf `succeeded`; Archiver `caught_up`, `failed_count: 0`.
- **Grenze:** Es fanden keine Schreibzugriffe statt; migrationsbedingte Schema- oder Datenänderungen gibt es daher nicht. Nachprüfungen nach Migrationen (Phase 6/7) sind **NOT TESTED**.

## 12. Fehler und Warnungen

1. **Abweichung (blockierend):** Erwarteter Ausgangsstand Ledger 25 vs. tatsächlicher Ledger 26 (Migration 26 am 2026-12-21 angewendet). Keine Dokumentation der Anwendung in `docs/*.md` gefunden. → STOP vor Produktionsänderung.
2. **Backup-Widerspruch (blockierend für G-03/G-04):** Prisma CLI `backup list` liefert für alle 4 DBs `count: 0` und `retentionDays: 0`; die DB-Funktion `ppg.backup_info` meldet 308 Backups mit Status ok. Speicherort, Aufbewahrung und Unabhängigkeit des Backups sind damit nicht bestätigt; eine Backup-ID für den Plattform-Restore liegt nicht vor.
3. **Plattformzuordnung nicht vollständig bewiesen:** Produktionsziel ist read-only als `db.prisma.io`/`postgres` mit Fingerprint `e0a4…` verifiziert; die Zuordnung zur Prisma-DB `db_b9magldc7xq03rr09bpksy3y` stützt sich auf Indizien (Zeitstempel, Nutzung), nicht auf ein Credential-Mapping.
4. **Vercel-Konfiguration (nicht vollständig geprüft):** Lokale `.env.vercel.production` nennt `NEXTAUTH_URL=https://webradio-website.vercel.app`; die aktuelle Produktions-URL laut Vercel ist `https://webradio-weld.vercel.app`. Werte/Schlüssel wurden nicht gegen die Plattform verifiziert.
5. **Deployment-Commit unbekannt:** Letztes Produktions-Deployment `dpl_66dLSbzLJgERsjpL4AJ9jDXRgj5V` (erstellt 2026-12-26T20:30:05Z, Ziel `production`, URL `webradio-4ih6iv3q0-…`). `vercel inspect --json` enthält keine Git-Metadaten (`meta` leer, keine Commit-Felder). Welcher Code in Produktion läuft, ist nicht belegt; die Codekompatibilität für 27/28 ist damit nicht verifiziert.
6. **Dokumentationslücke:** `Pre_Changelog.md` fehlt im Repository (Phase 1). Kein technischer Blocker, aber für die Nachvollziehbarkeit zu schließen.
7. **Zeitpunktabhängigkeit:** Backup-Bestand stieg von 298 (2026-12-31, ca. 13:14Z) auf 308 (2027-01-01T20:30Z), weil automatische Backups weiterlaufen. Vor einer späteren Ausführung sind Zeitpunkt und Status erneut zu prüfen.
8. **Werkzeughinweise (ohne Wirkung):** `node-postgres` meldet, dass `sslmode=require` wie `verify-full` behandelt wird (Laufzeitwarnung der Bibliothek); Prisma CLI meldet veraltete Agent-Skills. Beide Hinweise haben keine Datenbankänderung zur Folge.
9. **Kein Fehler:** Lokales `from: null` bei Migration 1 vs. `origin_core_hash: "empty"` im Ledger ist die erwartete Darstellung des leeren Ausgangszustands.

## 13. Offene Freigaben und benötigte Nachweise

| Nr. | Benötigter Nachweis / Freigabe | Bezug |
| --- | --- | --- |
| 1 | Betreiberbestätigung der Abweichung: Migration 26 am 2026-12-21 durch wen/warum; Anerkennung von Ledger 26 als neuer Ausgangsstand; Dokumentation nachziehen | Vorbedingung, Phase 1 |
| 2 | Plattformzuordnung Produktions-Credential → Prisma-DB-ID belegen | G-01 |
| 3 | Backup-Klärung: Ursache der leeren CLI-Backup-Liste/`retentionDays: 0`; Backup-ID, Speicherort, Retention und Unabhängigkeit belegen oder neues Backup nach freigegebenem Verfahren erstellen | G-03 |
| 4 | Isolierte Ziel-DB mit verifiziertem Zugang (nicht `Back` ungeprüft); Restore des aktuellen Backups; Prüfung Tabellen, Datenbestand, Ledger, kritische Tabellen; Nachweis dokumentieren | G-04 |
| 5 | Freigegebener Wiederherstellungs-/Notfallplan (Plattform-Restore/PITR, Verantwortliche, Schlüsselverwahrung, Wartungsfenster, Abbruchkriterien) | G-05 |
| 6 | Vercel-Abgleich ohne Secret-Ausgabe: Variablenwerte/Zielprüfung, Klärung `NEXTAUTH_URL`, Bestimmung des eingesetzten Commits, Nachweis der Codekompatibilität; Deployment des 11-Spalten-Codes vor 28 vorbereiten | G-06, Plan B |
| 7 | Rechtliche Freigabe und Bestätigung der erforderlichen Dokumentstände | G-07 |
| 8 | Ausdrückliche Freigabe der konkreten Produktionsmigration (zuerst 27) mit Wartungsfenster | G-08 |
| 9 | Vor Migration 28: vollständige Dokumentation des konkreten Datenverlusts (tatsächliche Zeilen/Spaltenwerte zum Ausführungszeitpunkt) und separate ausdrückliche Datenverlustfreigabe | G-09, G-10 |
| 10 | Unmittelbar vor Ausführung: erneute Prüfung von Marker, Ledger, Backup-Zeitpunkt und -Status | Phase 6 |

## 14. Tatsächliches Ergebnis

**Gesamtstatus: BLOCKED.**

- **Produktionsänderung:** keine. Ledger vorher = nachher = 26 Einträge; letzte Migration 26; Marker unverändert `cc5b2ad5…`; 80 öffentliche Tabellen; `DownloadEvent` fehlt.
- **Ausgeführte Migrationen:** keine. Migration 26 war bereits vor Phase 3B angewendet; 27 und 28 sind **NOT TESTED** (nicht ausgeführt).
- **Backup-Status:** **NICHT VERIFIZIERT** (Existenz, Zeitpunkt und Status in der DB belegt; Plattform-Backup-Liste leer, Retention 0, kein Restore-Nachweis).
- **Restore-Nachweis:** **NOT TESTED** (G-04 nicht erfüllt).
- **Produktionsmigration:** **BLOCKIERT** (Abweichung Ledger 25→26; G-01, G-03, G-04, G-05, G-06, G-07, G-08 offen; G-02 erfüllt; G-09/G-10 für 28 offen).
- **Migration 28:** **gesperrt**, destruktiv (6 `dropColumn`); nur nach Migration 27, Deployment des 11-Spalten-Codes und separater Datenverlustfreigabe.
- **Arbeitsgrenzen eingehalten:** keine Git-Merges, kein Push, kein Deployment, kein Tag/Release, keine Änderungen an anderen Worktrees oder am Desktop-Repository, keine Migration, keine Secrets in Bericht/Logs. Einzige Dateiänderung: dieser Bericht.

## Anhang – Messzeitpunkte und lesende Nachweise

| Nachweis | Zeitpunkt (UTC) | Ergebnis |
| --- | --- | --- |
| Git-Status, HEAD, Migrationsdateien, Berichte | 2026-12-31 / 2027-01-01 | HEAD `2738fdb…`, 114 Status-Einträge, Migrationen 26–28 geprüft |
| Read-only-SQL-Proben Produktion (Ledger, Schema, Marker, Stichproben) | 2026-12-31 und 2027-01-01T20:30:22Z | Ledger 26, 80 Tabellen, Marker `cc5b2ad5…` |
| `node --env-file=.env.vercel.production scripts/check-db-target.mts --fingerprint` | 2027-01-01 | `db.prisma.io` / `postgres`, Fingerprint `e0a4b9f9…` |
| `node --env-file=.env.vercel.production scripts/prisma-db.mts db migrate --show --to <ziel>` | 2027-01-01 | Exit 0; 27 → 1 Migration, 28-Ziel → 2 Migrationen |
| `ppg.backup_info('json')`, `ppg.diagnostics()` | 2027-01-01T20:30Z | 308 Backups (6/33/269), 0 Fehler; letzter Lauf `succeeded` |
| `npx prisma auth whoami --json`, `npx prisma postgres backup list <db-id> --project proj_no8tyd7scbk2n8idru7kvruq --json` (4 DBs) | 2027-01-01 | angemeldet; `count: 0`, `retentionDays: 0` |
| `vercel inspect webradio-4ih6iv3q0-ramonoltmann-3017s-projects.vercel.app --json`; `vercel env ls` | 2027-01-01 | `dpl_66dLSbz…`, 2026-12-26T20:30:05Z, keine Git-Metadaten; Env-Namen geprüft |

Alle temporären Hilfsskripte für die lesenden Proben (im System-Temp-Verzeichnis) wurden entfernt; sie lasen die Verbindungs-URL nur zur Laufzeit und gaben sie nicht aus.
