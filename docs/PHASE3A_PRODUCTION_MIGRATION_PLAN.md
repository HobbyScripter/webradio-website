# Phase 3A – Vorbereitung der Produktionsmigration (Stand 2026-12-30)

**Repository:** `F:/Dev/webradio-website-phase1b`  
**Branch:** `feature/phase1b-rbac`  
**HEAD:** `2738fdbdb3a058083fdff575eebd7be0b2d2ef89`  
**Gegenstand:** Reine Vorbereitung und Dokumentation des späteren Produktionsmigrationsablaufs.  
**Ergebnis:** Plan vollständig; **Ausführung der Produktionsmigration: NO-GO** – alle Gates G-01 bis G-08 sind offen.

> **Korrekturhinweis Phase 3C (2027-01-01):** Der reale Produktionsstand ist **Ledger 26**, nicht 25. Migration 26 (`20261218T2005_desktop_account_linking`) wurde am **2026-12-21T14:49:38.285Z** angewendet, nach dem Merge von PR #10 (2026-12-21T14:42:09Z, Merge-Commit `058ed9e…`) und dem Vercel-Production-Deployment `dpl_GD3ipd1QwcYXM8yU6yrffh8TpJho` von `058ed9e…` (2026-12-21T14:42:12Z). Dieses Dokument wurde ohne Produktionszugriff erstellt und beschreibt den historischen Prüfstand vor dem 2026-12-21 (Ledger 25, Marker `8a2e5add…`, Migration 26 pending). Die ausstehende Kette beginnt bei **Migration 27**. Belege: `docs/PHASE3C_BLOCKER_RESOLUTION_AND_GITHUB_PR_REPORT.md`, `docs/PRISMA_POSTGRES_RESTORE_RUNBOOK.md`.

## 0. Grenzen, Status und Quellen

Diese Phase hat **keine** Produktionsdatenbank verbunden, **keine** Migration ausgeführt, **kein** Backup in Produktionssystemen erstellt, **keine** Vercel-Plattform oder S3-Systeme gelesen/geändert und **keine** externen Systeme verändert; lokale Env-Dateien wurden nur auf Existenz/Schlüsselnamen geprüft (keine Werte gelesen oder ausgegeben). Secrets und Zugangsdaten werden nicht ausgegeben. Die tatsächliche Produktionsmigration ist ausdrücklich nicht Bestandteil dieses Auftrags und benötigt eine eigene Phase mit expliziter Betreiberfreigabe.

| Gate | Inhalt | Status |
| --- | --- | --- |
| G-01 | Produktionsstand read-only prüfen | **BLOCKED / NOT TESTED** (kein Produktionszugriff) |
| G-02 | Vollständiges, verifiziertes Backup | **BLOCKED / NOT TESTED** (nicht erstellt) |
| G-03 | Isolierter Restore-Test | **BLOCKED / NOT TESTED** (kein aktueller Nachweis) |
| G-04 | Schlüsselverwahrung und Notfallzugriff | **BLOCKED / NOT TESTED** (nur dokumentarisch bewertet) |
| G-05 | Vercel-Environment-Prüfliste | **BLOCKED / NOT TESTED** (keine Einsicht) |
| G-06 | Legal-Freigabe | **BLOCKED / NOT TESTED** (keine Rechtsfreigabe) |
| G-07 | Betreiberfreigabe je Migration 26/27/28 | **BLOCKED / NOT TESTED** (keine Freigabe) |
| G-08 | Migrations- und Recovery-Runbook | **Plan erstellt; Ausführung BLOCKED** bis G-01–G-07 erfüllt |

**Historische Quellen (nur Dokumentation, kein aktueller Produktionsstand):** `docs/PHASE_PLATFORM6_FINALIZATION_REPORT.md:176–253`, `docs/PRODUCTION_BACKUP_REPORT.md`, `docs/PRODUCTION_BACKUP_ENCRYPTION_REPORT.md`, `docs/PRODUCTION_MIGRATION_PREFLIGHT_REPORT_20261127.md`, `docs/DEPLOYMENT.md`, `docs/DISASTER_RECOVERY_GUIDE.md`, `docs/LEGAL_LAUNCH_CHECKLIST.md`, `docs/LEGAL_DESKTOP_ACCOUNT_LINKING_REVIEW.md`, `docs/PRIVACY.md`.

**Historisch dokumentierter, unbestätigter Produktionsstand:** PostgreSQL 17.2, Anbieter-Host `db.prisma.io` mit Datenbank `postgres`, Ledger 25, Marker `8a2e5add…`, 2 Benutzer, 8 Sessions, 1 Plugin, 3 `LegalDocument`-Datensätze (davon `DATENSCHUTZ` v1 mit Status `PUBLISHED`), keine Desktop-Tabellen, Live-Domain `https://webradio-weld.vercel.app`. Die ebenfalls historisch genannte Zahl „59 öffentliche Tabellen“ ist widersprüchlich: Der lokale Nachbau der Ledger-25-Kette ergibt **76 öffentliche Tabellen** plus 3 Tabellen im Schema `prisma_contract`; 59 Tabellen entsprechen dem älteren Preflight-Ziel nach Ledger 18 (Befund Z-02). Maßgeblich ist ausschließlich die Messung nach G-01.

**Lokale Ketten-Referenz (PostgreSQL 18.4, nur lokale Tests):**

| Ledgerstand | Migrationen / Operationen (ab leer) | Marker (Core) | Öffentliche Tabellen | Besonderheit |
| --- | --- | --- | --- | --- |
| 25 (`20261218T1901_news_category_management`) | 25 / 435 | `8a2e5add292b2fd8351606c01308cddc7cb596b8b060986390929ee6e8aaab92` | 76 | keine Desktop-Tabellen, keine `DownloadEvent` |
| 26 (`20261218T2005_desktop_account_linking`) | 26 / 465 | `cc5b2ad5e684fd04da445a39fa94079e55458e5739caf1ec25ad570dc29bb523` | 80 | +4 Desktop-Tabellen, additiv |
| 27 (`20261227T1611_download_events`) | 27 / 470 | `54dabe3531cee8f15f34ce593176264e14e7db1cefb19c84bcd12f75ad99a33f` | 81 | `DownloadEvent` mit 17 Spalten (11 + 6 spätere Drops) |
| 28 (`20261229T1457_minimize_download_events`) | 28 / 476 | `06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f` | 81 | 6 destruktive `dropColumn`; `DownloadEvent` mit 11 Spalten |

Die Marker in der Tabelle sind Vertrags-/Core-Hashes aus `prisma_contract.marker` bzw. `migration.json`; sie sind **nicht** der Verbindungs-Fingerabdruck (`DB_EXPECT_FINGERPRINT`, SHA-256 aus Hostname, Datenbankname und Benutzername der Ziel-URL). Ab Ledger 25 sind bis 28 drei Migrationen mit 41 Operationen auszuführen (30 + 5 + 6). Der Alt-Zweig `migrations/app/20261031T1732_legal_documents` gehört nicht zur Kette und darf nicht im Ledger erscheinen. Frische DB und Upgrade 27→28 sowie Strict DB Verify wurden in Phase 2D/2E auf PostgreSQL 18.4 erfolgreich geprüft; ein 25→28-Lauf in einem Durchgang, ein Restore mit PostgreSQL 17.2 und alle Produktionsbedingungen sind **nicht** geprüft.

## 1. G-01 – Produktionsstand: sicherer Read-only-Prüfplan

**Status:** BLOCKED / NOT TESTED (nicht ausgeführt; kein Produktionszugriff in Phase 3A).  
**Verantwortung:** Berechtigter Betreiber/DB-Operator führt aus; Auditor/Protokollführer zeichnet Ausgaben und Zeitstempel auf. Keine Weitergabe von Zugangsdaten oder personenbezogenen Inhalten.

**Schutzregeln:** Nur lesende Verbindung mit dediziertem Read-only-Rollenkonto oder Sitzung in `default_transaction_read_only=on`; keine `migrate`-, `db push`-, `DROP`-, `ALTER`-, `DELETE`- oder `UPDATE`-Befehle; keine produktiven Datenexporte außer aggregierten Zählwerten und Schema-Metadaten; Ausgaben in geschütztem Ordner außerhalb des Repositories speichern; Zugangsdaten nur über Umgebung/.pgpass, nie in Kommandozeile, Log oder Bericht. Der Prüfplan ist auch mit dem späteren App-Deployment abzugleichen, aber ohne Änderungen an Vercel oder Datenbank.

| Nr. | Prüfpunkt | Vorgehen (read-only) | Erwartung / Abbruchbedingung |
| --- | --- | --- | --- |
| 1 | Verbindung, Version, Zeit | `SELECT current_database(), current_user, inet_server_addr(), now(); SHOW server_version; SHOW server_version_num;` | Historisch PG 17.2 erwartet; Abweichung dokumentieren und Version für Backup/Restore-Test festlegen. Keine Verbindung zu Prod aus Phase 3A. |
| 2 | Vertrags-Schema vorhanden | `SELECT table_name FROM information_schema.tables WHERE table_schema='prisma_contract' ORDER BY 1;` | `contract`, `ledger`, `marker` müssen existieren; fehlt eines → Abbruch, kein Migrationsstart. |
| 3 | Ledger-Bestand und Reihenfolge | `SELECT count(*) FROM prisma_contract.ledger; SELECT id, migration_name, migration_hash, origin_core_hash, destination_core_hash, created_at FROM prisma_contract.ledger ORDER BY id;` | Erwartet vollständige, lückenlose Kette 1..N; historisch N=25. Unbekannte Namen, Lücken, Alt-Zweig `20261031T1732_legal_documents`, Duplikate oder N außerhalb {25, 26, 27, 28} → Abbruch. |
| 4a | Vertragsmarker (Contract-Marker) | `SELECT * FROM prisma_contract.marker;` (nur lesend; Werte nicht in öffentliche Logs) | Marker/Core-Hash muss zum Ledger passen: bei 25 `8a2e5add292b…`, bei 26 `cc5b2ad5e684…`, bei 27 `54dabe35…`, bei 28 `06df2836…`. Abweichung → Abbruch. |
| 4b | Verbindungs-Fingerabdruck (Zielabsicherung) | `DIRECT_URL=<readonly-url> node scripts/check-db-target.mts --export` (nur lesend; berechnet SHA-256 aus Hostname, Datenbankname, Benutzername; keine Secrets ausgeben) | Dies ist **nicht** der Vertragsmarker. Den Wert separat als `DB_EXPECT_FINGERPRINT` für CLI-Zielprüfungen dokumentieren (Schutz vor falscher Datenbank); optional `DB_EXPECT_HOST`/`DB_EXPECT_DATABASE`. Abweichung oder fehlender Wert → Abbruch. |
| 5 | Öffentliche Tabellen | `SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE';` sowie Namensliste und Vergleich mit lokalem Nachbau desselben Ledgerstands (nur Schema, keine Daten) | Lokaler Sollwert: 76 (Ledger 25), 80 (26), 81 (27/28); 3 weitere Tabellen in `prisma_contract`. Historische „59“ ist kein Sollwert. Abweichung → Schema-Diff und Abbruch. |
| 6 | Schema-Differenzen | Schema-only-Dump (`pg_dump --schema-only --no-owner --no-privileges`) in geschützten Temp-Ordner; normalisierten Diff gegen lokalen Nachbau desselben Ledgerstands (PG-kompatible Version) bilden. Keine Datenbankänderung. | Keine unerklärten Unterschiede bei Tabellen, Spalten, Typen, Enums, Indizes, Constraints. Jede Differenz vor Migration bewerten; kritische/unbekannte Objekte → Abbruch. |
| 7 | `DownloadEvent`-Struktur | `SELECT to_regclass('public."DownloadEvent"');`; falls vorhanden Spalten aus `information_schema.columns` (Name, Typ, Nullable, Default), Constraints/Indizes, `SELECT count(*), min("occurredAt"), max("occurredAt") FROM "DownloadEvent";` | Bei Ledger 25: Tabelle existiert nicht. Bei Ledger 26: ebenfalls nicht. Bei Ledger 27: Tabelle mit 17 Spalten (11 + `browser`, `browserVersion`, `countryCode`, `deviceClass`, `os`, `referrerHost`), Zeilenzahl und Datumsbereich protokollieren. Bei Ledger 28: 11 Spalten. Abweichung → Abbruch bzw. Datenverlust-Ausweis für G-07 aktualisieren. |
| 8 | `LegalDocument`-Bestand | Nur aggregiert: Aggregierte Abfrage über Typ, Status, Version, Locale und Veröffentlichungszeitpunkt (Spalten vorher per `information_schema.columns` bestätigen; keine Inhaltsausgabe) sowie Anzahl aller Zeilen | Historisch 3 Datensätze, `DATENSCHUTZ` v1 PUBLISHED. Aktive Version je Typ/Locale feststellen; DB-Fassung hat Vorrang vor Code-Texten. Fehlende/uneindeutige aktive Dokumente oder Widerspruch zu G-06 → Abbruch der Aktivierung, nicht der reinen Bestandsaufnahme. |
| 9 | Extensions und Datenbank | `SELECT extname, extversion FROM pg_extension ORDER BY 1; SELECT pg_size_pretty(pg_database_size(current_database()));` sowie Schemas, Rollen ohne Passwortwerte, `SELECT version();` | Benötigte Extensions (historisch u. a. `prisma_postgres`) für Restore-Test verfügbar? Unbekannte Extensions oder fehlende Rechte dokumentieren; keine Installation in Produktion. |
| 10 | Weitere Datenbestände | Aggregierte Zählungen: Benutzer, Sessions, Audit-Logs (Anzahl, ältester/neuester Zeitstempel), Desktop-Tabellen falls vorhanden, Legal-Dokumente, Download-Events falls vorhanden. Keine personenbezogenen Inhalte/Tokens ausgeben. | Plausibilität mit historischen Werten (2 Benutzer, 8 Sessions, 1 Plugin, 3 Legal-Dokumente) prüfen; Abweichungen sind kein automatischer Abbruch, müssen aber erklärt und im Backup-/Restore-Test berücksichtigt werden. |
| 11 | Alt-Zweig und Kette | `SELECT migration_name FROM prisma_contract.ledger WHERE migration_name LIKE '%legal_documents%';` sowie Vergleich der Ledger-Namen mit `migrations/app/*/migration.json`. | Kein Eintrag `20261031T1732_legal_documents` und keine namensgleiche Dopplung mit der Kette. Unerwartete Namen → Abbruch. |
| 12 | Deployment-/Betriebsvoraussetzungen | Durch berechtigten Betreiber: aktuell deployte App-Version/Commit, Cron-Jobs, Backups/PITR, Wartungsfenster, verfügbare Kontakte, Monitoring; keine Werteänderung. | Kompatibilität mit geplantem Migrationsziel und Rollback-Artefakt bekannt; unklare App-Version oder fehlende Betriebsmittel → Abbruch von Schritt 12. |
| 13 | Prüfprotokoll | Datum/Zeit (UTC), Ausführender, Zielhost/-datenbank (ohne Secrets), Version, Ledgeranzahl, Marker, Tabellenzahl, Diff-Ergebnis, DownloadEvent-Zeilen, LegalDocument-Aggregate, Extensions, Backup/PITR-Status, Entscheidung „weiter/abbruch“ | Von Ausführendem und Auditor unterschrieben; Ablage außerhalb des Repositories. Fehlende oder unklare Messwerte → Gate G-01 nicht erfüllt. |

**Abbruchkriterien G-01:** Unbekannter Ledgerstand oder Marker, Lücken/Duplikate in der Kette, Alt-Zweig-Eintrag, fehlendes `prisma_contract`-Schema, nicht erklärbare Schema-Differenzen, fehlende Extensions für den Restore-Test, unklare App-Version oder fehlende Rechte. In all diesen Fällen keine Migration und keine Vorbereitungsschritte, die Produktionsdaten verändern.

**Ergebnis G-01:** Erst nach dokumentierter, read-only durchgeführter Bestandsaufnahme können die tatsächliche Ausgangsstufe (25, 26, 27 oder 28), die Operationenzahl, das Datenverlust-Ausmaß von Migration 28 und die Restore-Anforderungen festgelegt werden. Historische Angaben ersetzen diese Messung nicht; „59 Tabellen“ ist zu verwerfen (Z-02).

## 2. G-02 – Vollständiges Datenbankbackup

**Status:** BLOCKED / NOT TESTED (nicht erstellt; kein Produktionszugriff).  
**Verantwortung:** DB-Operator/Betreiber führt aus, Auditor/Protokollführer prüft und zeichnet auf. Backup-Erstellung ist erst nach G-01 und in einem freigegebenen Wartungsfenster (oder bei providergestütztem konsistentem Snapshot) zulässig.

**Historischer Ausgangspunkt (veraltet, nicht gültig):** Dokumentiertes Backup vom 2026-11-26, Ledger 15, Marker `e54862c5…`, 379.888 Bytes, SHA-256 `dd6b7ad0…`. Es fehlen die späteren Migrationen und Datenänderungen (u. a. Session-Anstieg 7→8); es ist **nicht** als aktuelles Migrationsbackup verwendbar. Die verschlüsselte Kopie lag DPAPI-`CurrentUser`-gebunden vor; kein Offsite-/Notfallkonzept nachgewiesen.

| Feld | Festlegung / Nachweis |
| --- | --- |
| Vollständiges Datenbankbackup | Logischer vollständiger Dump der Produktionsdatenbank (`pg_dump -Fc --no-owner --no-privileges` mit passendem PG17-Client, Datenbankname laut G-01) **und** zusätzlich providergestützter Snapshot/PITR-Punkt, falls verfügbar. Kein Schema-only-Dump. Keine Tabellenausnahmen. |
| Format | Custom-Format (`-Fc`) für `pg_restore` mit Objektauswahl und `--list`-Prüfung; alternativ/providerspezifisch verschlüsselter Snapshot, dessen Restore-Verfahren in G-03 nachgewiesen wird. Kompressions- und Verschlüsselungsverfahren dokumentieren. |
| Speicherort | Zwei unabhängige, zugriffsbeschränkte Speicherorte außerhalb des Produktionsservers und außerhalb des Repositories/Arbeitsrechners (z. B. getrennte verschlüsselte Speicher/Provider-Bucket mit Versionierung), davon mindestens eine Offsite-Kopie. Keine Ablage in Projektordnern, Chats, Tickets oder unverschlüsselten Wechselmedien. Schlüsselverwahrung nach G-04. |
| Dateigröße | Tatsächliche Byte-Größe(n) aller erzeugten Backup-Dateien und Metadaten (Beginn/Ende, Dauer) protokollieren; Größe mit `pg_database_size` plausibilisieren. |
| SHA-256 | Nach Erstellung und nach jedem Transfer/Kopiervorgang aus der Datei berechnen und im Prüfprotokoll (außerhalb des Backups) getrennt speichern; beim Restore-Test erneut vergleichen. Abweichender Hash → Backup ungültig. |
| Erstellungszeitpunkt | Start und Ende in UTC und lokaler Zeit, Fenster/Transaktionszeitpunkt des Snapshots, Name des Ausführenden, deployed App-Version/Commit. Bei laufendem Betrieb Snapshot-Konsistenz dokumentieren; Schreibpause im Wartungsfenster empfohlen. |
| Datenbankversion | `SHOW server_version;` (historisch 17.2), Client-Version von `pg_dump`/`pg_restore` (muss zur Zielmajorität passen; ein neuerer Client ist nur zulässig, wenn Kompatibilität belegt ist), Host/Anbieter, Extensions und Schemas laut G-01. |
| Schema-/Ledger-Marker | Vor und nach dem Dump read-only erfassen: Ledgeranzahl, letzte Migration, Marker (`8a2e5add…` bzw. aktueller Stand), Tabellenzahl, `DownloadEvent`-Zeilen und `LegalDocument`-Aggregate. Backup-Metadaten müssen genau diesen Stand beschreiben. Während des Backups keine Migration ausführen. |
| Prüfsumme | Zusätzlich zur Datei-Hashprüfung: `pg_restore --list` ohne Fehler, konsistente Objektanzahl, keine abgeschnittenen/leeren Dateien, Metadaten-JSON/Prüfprotokoll mit SHA-256, Größe, Zeit, Ledger/Marker; bei Verschlüsselung zusätzlich Integritätsprüfung der verschlüsselten Datei. |
| Aufbewahrung | Mindestens bis zur Migration, zum erfolgreichen Smoke/Monitoring und bis zum Ablauf einer festgelegten Stabilisierungsfrist (Empfehlung: ≥ 30 Tage nach Migration, konservativ bis zum nächsten geprüften Backup-Zyklus) aufbewahren; alte Backups nicht vorher löschen. Aufbewahrungsort, Löschdatum und Verantwortliche schriftlich festlegen; PITR-Aufbewahrungsfenster (RPO/RTO) dokumentieren. |

**Verfahrensschritte:** (1) Wartungsfenster/Schreibpause mit Betreiber abstimmen; (2) Backup mit protokolliertem Befehl und ohne Secrets in der Kommandozeile erstellen; (3) `pg_restore --list` und Datei-Hash prüfen; (4) verschlüsselte Kopie an getrennten Speicherort übertragen und dort erneut hashen; (5) Metadaten/Prüfprotokoll unterschreiben; (6) **Gültigkeit erst durch erfolgreichen Restore-Test G-03 nachweisen** – die bloße Existenz der Datei genügt nicht.

**Abbruchkriterien:** Dump-Fehler/Warnungen, unvollständige Datei, fehlender/abweichender SHA-256, unklarer Ledger-/Marker-Stand, fehlende Verschlüsselung oder Zugriffsschutz, kein zweiter Speicherort, kein freigegebenes Fenster. In diesen Fällen kein Migrationsstart; Backup wiederholen.

## 3. G-03 – Isolierter Restore-Test

**Status:** BLOCKED / NOT TESTED. Ein nicht erfolgreich getesteter Restore ist ein BLOCKER.  
**Verantwortung:** DB-Operator führt aus; Auditor prüft und protokolliert; Betreiber gibt isolierte Umgebung und Zugangsdaten frei. Keine Verbindung zwischen Testumgebung und Produktion; keine Produktionszugriffe aus dem Test.

**Historischer Befund:** Ein früherer Restore-Test gegen PostgreSQL 18 schlug mit 2 Fehlern wegen `prisma_postgres` fehl; ein aktueller erfolgreicher Restore-Nachweis existiert nicht. Historische Produktionsversion ist PostgreSQL 17.2; lokale Phase-2D/2E-Tests liefen auf PostgreSQL 18.4 und ersetzen keinen Restore-Test der Produktion.

**Umgebung und Voraussetzungen:**
- Isolierte PostgreSQL-Instanz in derselben Majorität wie die Produktion (laut G-01 historisch 17.2; PG17-Binaries verwenden) oder eine isolierte Provider-Restore-Instanz; eigener Port/Host, getrenntes Netz, keine Produktions-Credentials, keine Verbindung zur Produktionsdatenbank, kein Schreiben in Produktionssysteme.
- Erforderliche Extensions (laut G-01, historisch u. a. `prisma_postgres`) müssen in der Zielinstanz verfügbar und in passender Version installierbar sein; Verfügbarkeit vorab prüfen und dokumentieren. Fehlende Extension → Abbruch, keine Produktionsmigration.
- `pg_restore` in der zur Dump-Erstellung passenden Version; Backup-Datei und SHA-256 aus G-02.
- Getrennte Kopie der Backup-Datei für den Restore; die verschlüsselte Offsite-Kopie bleibt unangetastet.

**Ablauf:**

| Nr. | Schritt | Erwartetes Ergebnis | Abbruchbedingung |
| --- | --- | --- | --- |
| 1 | Leere, isolierte Datenbank anlegen; Extension-Verfügbarkeit prüfen | Leere DB, benötigte Extensions installierbar, keine Verbindung zur Produktion | Fehlende Extension, unklare Version oder versehentliche Produktionsverbindung → Abbruch |
| 2 | SHA-256 und `pg_restore --list` des Backups prüfen | Hash stimmt mit G-02 überein; Objektliste vollständig und lesbar | Hash-Abweichung, unlesbare/leere Datei → Abbruch |
| 3 | Restore ausführen (`pg_restore --no-owner --no-privileges` in leere DB; keine Produktionsziele) | Exit 0, keine unerwarteten Fehler; Dauer, Log und Version protokollieren | Fehler (z. B. Extension/Objekt), Warnungen mit Datenverlust oder unklarer Restore → Abbruch |
| 4 | Vertrags-Schema, Ledger und Marker prüfen | `prisma_contract.ledger` enthält exakt die erwartete Anzahl/Namen (laut G-01, historisch 25), Marker passt zum Ledger (`8a2e5add…` bei 25), Alt-Zweig fehlt | Abweichende Ledgeranzahl, Lücken, unbekannte Namen, Marker-Mismatch → Abbruch |
| 5 | Schemavergleich mit lokalem Nachbau desselben Ledgerstands | Keine unerklärten Unterschiede bei Tabellen, Spalten, Enums, Indizes, Constraints; View-/Extensions-Status dokumentiert | Unerklärte Schema-Differenzen → Abbruch und Backup/Quelle prüfen |
| 6 | Datenintegrität kritischer Tabellen prüfen | Zählungen und Stichproben (aggregiert/ohne sensible Ausgabe): Benutzer, Sessions, Audit-Logs, Legal-Dokumente (Typ/Status/Version/Locale), Plugins, Download-Events (falls vorhanden), Desktop-Tabellen (falls vorhanden); FK-/Sequenzstatus per `pg_dump`/Restore-Log und gezielten Read-only-Checks | Fehlende Tabellen, gebrochene Referenzen, unplausible Zählungen oder Unterschiede zur G-01-Aufnahme → Abbruch |
| 7 | Prisma-/Anwendungskompatibilität prüfen | Lesende Prisma-Abfragen und App-Smoke in isolierter Umgebung gegen die restaurierte DB funktionieren (Login mit Testkonto nur in isolierter DB, Legal-Seiten, Admin-Rechtecheck, Download-Redirect); `db status`/read-only-Verify gegen den erwarteten Ledgerstand statt gegen das Endziel; keine Schreibproben auf der einzigen Restore-Kopie | Verbindungs-, Prisma-, Rechte- oder Anwendungsfehler; `prisma_postgres`-Fehler → Abbruch und Ursache beheben |
| 8 | Optionaler Upgrade-Nachweis auf einer zweiten isolierten Kopie | Kopie der restaurierten DB vom G-01-bestätigten Ausgangsstand auf Ledger 28 migrieren, Strict Verify gegen `06df…`, 81 öffentliche Tabellen, `DownloadEvent` 11 Spalten, App-Smoke; Ergebnis getrennt protokollieren | Upgrade-Fehler → Migrationsfreigabe verweigern; Original-Restore-Kopie unverändert für Recovery behalten |
| 9 | Restore-Protokoll und Entscheidung | Dokumentiert: Backup-SHA, Umgebung/Version/Extensions, Restore-Dauer, Fehler/Warnungen, Zählungen, Ledger/Marker, Schema-Diff, Smoke-Ergebnis, benannte Verantwortliche, Entscheidung „Restore-Test bestanden“ | Jeder offene Fehler oder nicht geprüfter Punkt → **Restore-Test nicht bestanden = BLOCKER** |

**Weitere Prüfpunkte:** Passende PostgreSQL-Version und Extension-Verfügbarkeit; Prisma-Kompatibilität (inkl. `prisma_contract`-Schema); Migration-Ledger; Datenintegrität; kritische Tabellen: Benutzer, Sessions, `LegalDocument`, Audit-Logs, Download-Daten (soweit vorhanden), Desktop-Verknüpfungen (soweit vorhanden); Reihenfolge/Sequenzstände; zeitliche Einordnung (Backup-Zeitpunkt); Nachweis, dass das Restore-Ziel keine Produktionsverbindung hat.

**Abbruchkriterien:** Restore-Fehler jeglicher Art, Hash-/Objektlistenfehler, fehlende Extension, Ledger-/Marker-Abweichung, unerklärte Schema-Differenzen, fehlende Tabellen/Daten, gebrochene Referenzen, Fehler im App-/Prisma-Smoke. Ein nicht erfolgreich getesteter Restore verhindert die Produktionsmigration; erst nach erfolgreicher Wiederholung (gegebenenfalls mit geeigneter PG17-/Extension-Umgebung) ist G-03 erfüllt.

## 4. G-04 – Schlüsselverwahrung und Notfallzugriff

**Status:** BLOCKED / NOT TESTED (dokumentarische Bewertung; keine Schlüssel ausgegeben, kopiert oder verändert).  
**Verantwortung:** Betreiber/Sicherheitsverantwortlicher legt Konzept und Zugriffsberechtigte fest; unabhängige Prüfinstanz bestätigt Wiederherstellbarkeit.

**Bewertung des dokumentierten Ist-Stands:** Die verschlüsselte Backup-Kopie ist mit Windows-DPAPI im `CurrentUser`-Scope geschützt. Damit ist die Entschlüsselung an das Windows-Benutzerprofil (und dessen Schlüsselmaterial) des Erstellungsrechners gebunden. Ein Verlust oder Neuaufbau dieses Profils, ein Rechnerwechsel oder ein Ausfall des Erstellers kann die Kopie unentschlüsselbar machen. Dokumentiert ist „KEY STORAGE OPEN“; ein Offsite-/Notfallkonzept, eine Zweitverwahrung oder ein nachweislich unabhängiger Wiederherstellungsweg fehlen. Ein ausschließlich lokal gespeicherter Schlüssel (auch DPAPI-gebunden) ist **keine** ausreichende unabhängige Backup-Strategie. Die Backup-Datei allein ist ohne Schlüssel wertlos; Verschlüsselung ohne Verfügbarkeitskonzept erhöht das Datenverlustrisiko.

**Anforderungen an eine akzeptable Schlüsselverwahrung:**
- **Verschlüsselung:** Starke, authentifizierte Verschlüsselung (z. B. AES-256-GCM) für alle Backup-Kopien und Transfers; separate Schlüssel (Key Encryption Key / Data Encryption Key oder vergleichbar), keine Hardcodierung in Repositories, Skripten, ENV-Dateien oder Tickets.
- **Unabhängige Wiederherstellbarkeit:** Entschlüsselung und Restore müssen auf einem anderen, sauberen System durch eine zweite berechtigte Person ohne den ursprünglichen Windows-Benutzerprofil-Kontext möglich sein; nachweislich getestet (G-03-kompatibler Test).
- **Schlüsselverwahrung:** Schlüsselmaterial getrennt von den Backup-Dateien an mindestens zwei unabhängigen Orten verwahren (z. B. Passwortmanager/Secret-Manager mit Mehraugenzugriff und Break-Glass-Umschlag oder HSM/KMS); Zugriff auf kleinste Personengruppe beschränkt; mindestens zwei Schlüsselverwalter, damit kein Single Point of Failure entsteht.
- **Zugriffsschutz und Nachvollziehbarkeit:** Zugriffe auf Backup und Schlüssel nur für benannte Rollen, mit MFA und Protokollierung; keine gemeinsamen Konten; regelmäßige Überprüfung der Berechtigungen.
- **Notfallzugriff:** Schriftlich dokumentierter Break-Glass-Ablauf mit benannten Ansprechpartnern, Erreichbarkeiten, Fristen, Identitätsprüfung und Protokoll; durchspielen (Tabletop oder echter Test), ohne echte Produktionsdaten zu gefährden.
- **Schlüsselrotation und Verlustfall:** Verfahren für Rotation und für den Verlust eines Schlüssels/Rechners; bei DPAPI-Altbeständen Neuverschlüsselung mit unabhängig verwahrtem Schlüssel oder nachweislich exportierter, sicher verwahrter Schlüsselsicherung.
- **Keine Ausgabe/Änderung in Phase 3A:** In diesem Auftrag wurden keine Schlüssel gelesen, ausgegeben, verändert oder kopiert.

**Gate-Kriterien G-04:** Dokumentiertes Schlüsselverwaltungskonzept mit zwei unabhängigen Verwahrorten, zwei Schlüsselverwaltern, Break-Glass-Verfahren und nachweislich erfolgreichem Entschlüsselungs-/Restore-Test auf einem unabhängigen System. Solange dies fehlt, ist G-04 BLOCKER; die DPAPI-`CurrentUser`-Lösung allein erfüllt das Gate nicht.

## 5. G-05 – Vercel Environment: Prüfliste (ohne Werte)

**Status:** BLOCKED / NOT TESTED (keine Vercel-Einsicht, keine Änderung).  
**Verantwortung:** Berechtigter Betreiber/App-Operator prüft im Vercel-Dashboard (Production-Umgebung; getrennt Preview/Development) und dokumentiert nur Existenz, Gültigkeit, Übereinstimmung und Sichtbarkeitsbereich – **keine Werte, keine Teilstrings von Secrets, keine Screenshots mit Klartext**. Änderungen sind nur über einen separaten Änderungsauftrag zulässig.

| Variable / Bereich | Zweck / Prüfung | Erwartung / offener Punkt (keine Werte) |
| --- | --- | --- |
| `DATABASE_URL_POOLED` (bzw. von der App verwendete Pool-URL) | Runtime-Datenbankverbindung der Anwendung; Existenz, Gültigkeit, Production-only, SSL/Parameter, Ziel-DB laut G-01; keine Secrets anzeigen | In lokaler Prod-Env-Kopie vorhanden (Name bestätigt); Vercel-Status unbekannt. Gültigkeit und Ziel müssen vom Betreiber bestätigt werden. |
| `DIRECT_URL` (oder direkte Migrations-URL) | Direkte DB-Verbindung für CLI/Migrationen; nur für kontrollierte Ops/Produktion, nicht in Preview/Client-Code; Ziel und Rolle eingeschränkt | In lokaler Prod-Env-Kopie vorhanden; Vercel-Verteilung/Scope unbekannt, muss geprüft werden. Keine Ausgabe der URL. |
| `DATABASE_URL` | Falls die App/Plattform diese statt `DATABASE_URL_POOLED` nutzt: Existenz und konsistente Abbildung prüfen; nicht doppelt widersprüchlich konfigurieren | In lokaler Prod-Env-Kopie nicht vorhanden; klären, welche Variable die Plattform tatsächlich nutzt. |
| `NEXTAUTH_URL` | Kanonische Auth-URL; muss `https://webradio-weld.vercel.app` entsprechen; keine alte/Preview-Domain | Lokale Prod-Env-Kopie enthält eine alte Domain – Abweichung in Vercel zwingend prüfen und vor Produktionsmigration klären. |
| `NEXTAUTH_SECRET` | Signierung/Encryption der Auth-Sessions; stark, zufällig, nur Production; Rotation dokumentieren | In lokaler Prod-Env-Kopie vorhanden; Vercel-Status/Gültigkeit/Scope sind zu bestätigen; kein Wert ausgeben. |
| `CRON_SECRET` | Schutz der Cron-Endpunkte (Retention/Sync); muss in Vercel Production gesetzt und mit den aufrufenden Jobs übereinstimmen | In lokaler Prod-Env-Kopie **nicht** vorhanden – Existenz in Vercel zwingend prüfen; fehlt sie, ist Cron-Schutz ungeklärt. |
| `NEXT_PUBLIC_SITE_URL` | Kanonische öffentliche URL für Links/Metadaten; Konsistenz mit `NEXTAUTH_URL` und Live-Domain | In lokaler Prod-Env-Kopie nicht vorhanden; in Vercel prüfen. |
| S3-/Storage-Konfiguration (`STORAGE_*` bzw. die tatsächlich im Code verwendeten `BLOB_*`-Variablen) | Existenz, Bucket/Endpoint/Region, getrennte Production-/Preview-/Test-Credentials, minimal nötige Rechte; keine Werte ausgeben; S3-Tests nur isoliert (B-07) | In lokaler Prod-Env-Kopie nicht vorhanden; Vercel-Status unbekannt. Keine produktiven S3-Zugriffe in dieser Phase. |
| Auth-/Session-Konfiguration (weitere tatsächlich verwendete Variablen, z. B. Cookie-/Trust-Proxy-/OAuth-Parameter) | Vollständigkeit gegen `src/lib/auth.ts`, `src/lib/env`-Validierung und Vercel-Framework; `TRUST_PROXY` darf auf Vercel nicht gesetzt sein; keine öffentlichen Secrets | Durch Code-/ENV-Abgleich und Betreiberprüfung zu bestätigen; unbekannte Pflichtvariablen vor Migration klären. |
| E-Mail (`EMAIL_DELIVERY_ENABLED`, `RESEND_API_KEY`, `EMAIL_FROM` u. ä.) | Existenz und Schalterstatus; E-Mail-Versand ist laut Dokumentation pausiert – Status muss zur rechtlichen Freigabe (G-06) passen; kein Versandtest in Produktion | In lokaler Prod-Env-Kopie nicht vorhanden; Status in Vercel prüfen und mit G-06 abgleichen. |
| `LEGAL_*` (Betreiber-/Impressumsdaten, soweit Code-Fallback genutzt) | Existenz und Übereinstimmung mit den veröffentlichten DB-Dokumenten; DB-Fassung hat Vorrang; keine Platzhalter | In lokaler Prod-Env-Kopie nicht vorhanden; Vercel-Status prüfen; endgültige Texte nur nach G-06. |
| GitHub-/Integrationsvariablen (`GITHUB_*`, falls genutzt) | Existenz, Scope, getrennte Test-/Prod-Credentials; nicht migrationskritisch, aber Smoke-relevant | Nicht abschließend geprüft; Betreiber bestätigt Existenz und Rechte. |
| Unzulässige Variablen in Production | `TEST_DATABASE_URL`, `ADMIN_BOOTSTRAP_*`, `SYSTEM_ADMIN_*`, `S3_TEST_*`, `TRUST_PROXY` dürfen in Production nicht aktiv sein | Fehlen in Production bestätigen; falls vorhanden, separat bereinigen (nicht in Phase 3A). |
| Plattform-Konfiguration | Production/Preview/Development getrennt; Cron-Jobs vorhanden und durch `CRON_SECRET` geschützt; Node-/Build-Version passt zum Build; Domain `https://webradio-weld.vercel.app` korrekt zugeordnet; kein öffentliches Secret in `NEXT_PUBLIC_*` | Durch Betreiber prüfen und schriftlich bestätigen (Datum, Prüfer, Status je Variable, keine Werte). |

**Prüfprotokoll G-05:** Für jede Variable nur „vorhanden/fehlt“, „Scope korrekt ja/nein“, „gültig/ungültig“, „Abweichung beschrieben“, Prüfdatum und Prüfer festhalten. Keine Werte dokumentieren. **Gate-Kriterien:** Alle migrations- und laufzeitkritischen Variablen in Production vorhanden und gültig, unzulässige Variablen fehlen, Preview/Production getrennt, Domain-/Auth-URL konsistent, Cron-Schutz geklärt, Betreiberbestätigung liegt vor. Abweichungen (insbesondere alte `NEXTAUTH_URL`, fehlender `CRON_SECRET`) sind vor der Migration separat zu beheben und erneut zu prüfen.

## 6. G-06 – Legal-Freigabe: technischer Stand der Dokumente

**Status:** BLOCKED / NOT TESTED – **keine Rechtsfreigabe**; keine rechtliche Beratung, nur technische Bestandsaufnahme.  
**Verantwortung:** Betreiber beauftragt qualifizierte Rechtsprüfung; technische Zulieferung durch Entwicklung; Freigabe schriftlich durch Betreiber/Rechtsprüfung.

**Technischer Aufbau:** Code-Texte in `src/lib/legal.ts` (`BUILTIN_LEGAL_DOCUMENT_IDS` `:213`, Impressum `:223–276`, Datenschutz `:278–499`, Nutzungsbedingungen `:500 ff.`), Validierung in `src/lib/legal-template.ts:82–147`, öffentliche Auslieferung mit Vorrang der Datenbank-Fassung (u. a. `src/app/[locale]/(public)/datenschutz/page.tsx`). Die Datenbank enthält historisch 3 `LegalDocument`-Datensätze, darunter `DATENSCHUTZ` v1 mit Status `PUBLISHED`; die aktuelle Version und ihr Inhalt sind ohne G-01 nicht bestätigt. **Die DB-Fassung hat Vorrang vor Code-Texten.**

| Dokument / Thema | Technischer Stand | Fehlende Angaben / Platzhalter / Widersprüche | Übersetzungen | Erforderliche Rechtsprüfung |
| --- | --- | --- | --- | --- |
| **Impressum** | Code-Text vorhanden (`legal.ts:223–276`): Anbieterkennzeichnung, Kontakt, Vertretung, Register-/USt-Angaben soweit in Betreiberdaten vorhanden, Hosting-/Dienstleisterhinweis; Klarstellung „Hosting- und Datenbankanbieter sind Dienstleister und nicht Anbieter dieser Website“ (`:267`). | Betreiberdaten müssen vollständig und wahr sein; historisch fehlten `LEGAL_*` in lokaler Prod-Env-Kopie, DB-Bestand unklar. Platzhalter werden durch Validator blockiert (`[...]`-Muster, `legal-template.ts:82`), aber Betreiberdaten-Ersatzwerte sind zu prüfen. Keine belegte aktuelle Veröffentlichung aus der DB (G-01). | Nur deutscher Code-Text; keine freigegebenen Übersetzungen. | Ja: Pflichtangaben nach DDG/TMG-Umfeld, Vollständigkeit, Aktualität, Ladungsfähigkeit, Register-/Steuerdaten, Hosting-Klarstellung. |
| **Datenschutzerklärung** | Code-Fassung „v2“ vorhanden (`legal.ts:278–499`) mit Abschnitten zu Verantwortlichem (`:379`), Desktop-App-Verknüpfung (`:320`), Werbung/Sponsoring (`:348`, `:465`), anonymer Reichweitenmessung (`:439`) sowie Lösch-/Aufbewahrungsthemen; technischer Umfang umfasst Konten, Sessions, Desktop-Verknüpfung, Downloads, Analytics, Werbung. | **Widerspruch DB v1 vs. Code v2:** Historisch ist in DB `DATENSCHUTZ` v1 `PUBLISHED`; DB-Fassung hat Vorrang und ist älter als der Code (u. a. ohne/mit unvollständigen Angaben zu Desktop-Linking, Download-Tracking, Analytics, Werbung). Fehlende **Löschfristen für Werbedaten** (AdPlacement/AdImpression/AdClick) sind offen; **AdPlacement ist nicht eingebunden**, während die Werbeseite existiert (Widerspruch Funktions-/Datenumfang); **E-Mail-Versand ist pausiert**, Text muss Status und Rechtsgrundlagen korrekt abbilden; konkrete Aufbewahrungsfristen für Downloads/Audit/Sessions müssen mit Technik abgeglichen werden. | Nur deutscher Code-Text; keine freigegebenen anderssprachigen Fassungen in Code/DB nachgewiesen. | Ja: Rechtsgrundlagen (Art. 6 DSGVO), Verantwortlicher/Dienstleister, Drittlandtransfer (u. a. Vercel/US, Prisma Postgres/Anbieter, ggf. S3, GitHub, Resend), Cookies/Einwilligung, Betroffenenrechte, Aufbewahrungs- und Löschfristen, Auftragsverarbeitung, Datenschutz-Folgenabschätzung soweit einschlägig. |
| **Nutzungsbedingungen** | Code-Text vorhanden (`legal.ts:500 ff.`): `termsSections` mit Nutzungsrahmen, Pflichten, Haftung/Verfügbarkeit soweit aus Code ersichtlich. | DB-Bestand/Version historisch nicht belegt (3 `LegalDocument`-Datensätze, nur `DATENSCHUTZ` v1 explizit als PUBLISHED dokumentiert); Code-Fassung muss mit tatsächlich veröffentlichter DB-Fassung abgeglichen werden; keine belegte Rechtsprüfung. | Nur deutscher Code-Text; keine freigegebenen Übersetzungen. | Ja: Wirksamkeit der Einbeziehung, Haftungs-/Sperrregeln, Community-/Inhaltsregeln, Kündigung, anwendbares Recht/Gerichtsstand. |
| **Desktop Account Linking** | Technisch umgesetzt: Verknüpfungscodes, Geräte-/Desktop-Sessions, Widerruf (`revocation-core.ts`), in der Datenschutz-Code-Fassung als Abschnitt beschrieben (`legal.ts:320`). | In veröffentlichter DB-Fassung historisch nicht abgebildet (v1); Beschreibung von Zweck, Datenkategorien (Geräte-/Session-Metadaten, Codes, Token-Hashes), Speicherdauer, Widerruf und Sicherheitsmaßnahmen muss mit tatsächlicher Implementierung übereinstimmen; keine belegte Rechtsprüfung/Einwilligungs-/Vertragsgrundlage. | Keine freigegebenen Übersetzungen nachgewiesen. | Ja: Datenschutzinformation, Rechtsgrundlage, Widerruf/Löschung, Sicherheitsanforderungen, Verantwortlichkeiten. |
| **Download-Tracking** | Neue Struktur ab Migration 27/28: `DownloadEvent` mit 11 verbleibenden Spalten (`assetId`, `entryPoint`, `entrySource`, `fileName`, `format`, `githubAssetId`, `occurredAt`, `platform`, `releaseChannel`, `releaseTag`, `id`); 6 personenbezugsnahe/technische Spalten (Browser, Version, Land, Gerätekategorie, OS, Referrer-Host) wurden durch Migration 28 entfernt. Aktueller Code schreibt nur die 11 Spalten; Retention löscht nach `occurredAt`. | **Rechtsstand vs. Technik:** Öffentliche DB-Fassung v1 ist älter als das Tracking; Code-v2-Text muss Datenkategorien, Zweck, Rechtsgrundlage, Empfänger und konkrete Speicherfrist abbilden. IP-/Personenbezug, Aggregationsgrenzen und Zugriff müssen beschrieben sein. Bei einem Lauf mit Ledger 25 sind die 6 Spalten nie befüllt; bei bereits befüllter Tabelle vor 28 ist deren Löschung datenschutzrechtlich zu bewerten (Datenminimierung vs. Löschpflichten). | Keine freigegebenen Übersetzungen nachgewiesen. | Ja: Rechtsgrundlage (berechtigtes Interesse/Statistik), Datenminimierung, Speicherfrist, Transparenz, ggf. Einwilligung, Auftragsverarbeitung. |
| **Analytics** | Aggregate in `src/lib/analytics/queries.ts` ohne die entfernten DownloadEvent-Spalten; Reichweitenmessung im Datenschutz-Code als „anonym“ beschrieben (`legal.ts:439`); Retention über `website.ts`. | Technische Anonymität muss rechtlich bewertet werden (IP-Kürzung, keine Re-Identifikation, Cookies/localStorage, Server-Logs, Auftragsverarbeiter); DB-Fassung v1 weicht vom Code v2 ab; Werbe-/Analyse-Consent (falls einschlägig) ist zu klären. | Keine freigegebenen Übersetzungen nachgewiesen. | Ja: Einordnung als anonyme Reichweitenmessung oder personenbezogene Verarbeitung, Rechtsgrundlage, Transparenz, Opt-out/Cookie-Einwilligung, Empfänger/Drittland. |
| **Aufbewahrungsfristen** | Download-Retention löscht nach `occurredAt`; Audit-Logs, Sessions, Auth-Tokens, Desktop-Daten und Werbedaten haben eigene Lebenszyklen im Code (Details je Tabelle in G-01/Schema zu prüfen). | **Konkrete Fristen fehlen bzw. sind widersprüchlich:** Für **Werbedaten** (AdPlacement/AdImpression/AdClick/AdCampaign) sind keine Löschfristen dokumentiert; für Downloads muss die tatsächliche Retention konfiguriert und im Text genannt werden; Audit/Sessions/Desktop-Codes brauchen nachvollziehbare Fristen; E-Mail-Versand pausiert, aber Datenbestände bleiben. | Keine freigegebenen Übersetzungen nachgewiesen. | Ja: Löschkonzept mit Fristen je Datenkategorie, Sperr-/Beweisfristen, Löschroutine, Datenschutz-Folgenabschätzung + Verzeichnis von Verarbeitungstätigkeiten. |
| **Verantwortlichkeiten** | Code-Texte nennen Betreiber als Verantwortlichen (`legal.ts:379`, Impressum `:267`) und grenzen Hosting-/Datenbankanbieter als Dienstleister ab; B-03-Validator blockiert unzulässige Zuschreibungen an Vercel (mit Heuristik-Restrisiko). | Verantwortlicher und Auftragsverarbeiter müssen für alle Verarbeitungen (Hosting, DB, Auth, S3, E-Mail, Analytics, Werbung, GitHub) aktuell und wahr benannt sein; Betreiberdaten/LEGAL_* in Produktion ungeprüft; Validator-FN/FP (B-03) erfordern manuelle Prüfung. | Keine freigegebenen Übersetzungen nachgewiesen. | Ja: Verantwortlichenrolle, AV-Verträge, gemeinsame Verantwortlichkeit (falls einschlägig), Dienstleisterliste, Subunternehmer/Drittland. |
| **Hosting** | Code nennt Hosting-/Datenbankanbieter als Dienstleister, nicht als Website-Anbieter (`legal.ts:267`); tatsächliche Anbieter: Vercel (Website-Hosting), Prisma Postgres/`db.prisma.io` (Datenbank, historisch), ggf. S3/GitHub/Resend. | Keine aktuelle Liste der Empfänger/Subunternehmer und Drittlandgarantien in der DB-Fassung belegt; keine bestätigten AV-Verträge; tatsächliche Vercel-Region/Logs/Traces und Datenbankregion sind zu klären; CNAME-/Domain-Konfiguration ist zu prüfen (G-05). | Keine freigegebenen Übersetzungen nachgewiesen. | Ja: Auftragsverarbeitungsverträge, Transfergrundlagen (SCC/DPF soweit anwendbar), Hosting-/Log-Daten, TOMs, Subunternehmerliste. |

**Kategorisierung (Zusammenfassung):**
- **Technische Vollständigkeit:** Code-Fassungen für Impressum, Datenschutz (v2) und Nutzungsbedingungen vorhanden; Desktop-Linking, Download-Tracking, Analytics, Werbung und Verantwortlichkeiten sind in der Datenschutz-Code-Fassung adressiert; Maschinenvalidierung blockiert Platzhalter und unzulässige Vercel-Verantwortungsaussagen (B-03 mit Grenzen).
- **Fehlende Angaben:** Vollständige Betreiberdaten in der maßgeblichen DB-Fassung; konkrete Löschfristen für Werbedaten; bestätigte Retention für Downloads/Audit/Sessions/Desktop; vollständige Empfänger-/Drittlandliste; Status des pausierten E-Mail-Versands; aktuelle Version und Veröffentlichungsstand der DB-Dokumente.
- **Platzhalter:** Validator blockiert `[...]`-Platzhalter (`legal-template.ts:82`); Ersatz-/Fallback-Betreiberdaten und nicht befüllte `LEGAL_*`-Variablen sind zu prüfen; keine Platzhalter in veröffentlichten Texten zulassen.
- **Widersprüchliche Aussagen:** DB-Fassung `DATENSCHUTZ` v1 (PUBLISHED) hat Vorrang vor Code-v2 und ist älter; **AdPlacement nicht eingebunden** vs. existierende Werbeseite/Werbekennzeichnung; **E-Mail-Versand pausiert** vs. ggf. anderslautende Textaussagen; Download-Tracking-Datenkategorien im Text vs. tatsächliche 11 Spalten; „anonyme“ Analytics ist rechtlich zu verifizieren.
- **Ausstehende Übersetzungen:** Keine freigegebenen Übersetzungen nachgewiesen; die i18n-Strict-Baseline (188 Treffer) ist ein technisches, kein rechtliches Freigabethema; fremdsprachige Rechtstexte erfordern eigene Prüfung/Freigabe.
- **Erforderliche Rechtsprüfung:** Für **alle** Dokumente und Verarbeitungen besteht keine Rechtsfreigabe. Vor Freigabe sind die DB-Fassung als maßgebliche Quelle zu aktualisieren (oder die Code-Fassung kontrolliert zu veröffentlichen), Widersprüche zu beseitigen, Fristen/Verantwortlichkeiten/Empfänger zu ergänzen und die geprüften Texte schriftlich freizugeben.

**Gate-Kriterien G-06:** Schriftliche Rechtsfreigabe der tatsächlich veröffentlichten Fassungen (inkl. Datenschutz v2, Impressum, Nutzungsbedingungen, Desktop-Linking, Download-Tracking, Analytics, Werbung, Retention, Hosting/Empfänger, Übersetzungen oder ausdrückliche Beschränkung auf Deutsch) durch Betreiber/qualifizierte Rechtsprüfung; alle Widersprüche/Platzhalter beseitigt; DB-Fassung entspricht der Freigabe. **Keine Rechtsfreigabe wird hiermit behauptet.**

## 7. G-07 – Betreiberfreigabe: konkrete Freigabepunkte je Migration

**Status:** BLOCKED / NOT TESTED (keine Freigabe erteilt).  
**Verantwortung:** Betreiber (ggf. zusammen mit technischer Leitung und, soweit erforderlich, Rechtsprüfung) erteilt die Freigabe schriftlich und migrationsspezifisch; Auditor prüft Vollständigkeit der Erklärung vor Schritt 12.

Eine allgemeine Zustimmung zur Migration ist **keine** automatische Zustimmung zu Datenverlust. Jede Migration benötigt einen eigenen, klar abgegrenzten Freigabepunkt; Migration 28 ist zusätzlich als **destruktive Datenbankänderung** auszuweisen und gesondert zu bestätigen (Datenverlust-Freigabe). Die Freigabe darf nur auf Basis des bei G-01 gemessenen Ist-Stands und der Nachweise aus G-02 bis G-06 erteilt werden.

| Freigabepunkt | Inhalt und Umfang | Risiken / Bedingungen | Erforderliche ausdrückliche Erklärung |
| --- | --- | --- | --- |
| **Migration 26** – `20261218T2005_desktop_account_linking` | 30 Operationen, additiv: 4 Tabellen für Desktop-Kontoverknüpfung (Geräte, Sessions, Verknüpfungsanfragen/-Codes, soweit Schema), Indizes/Constraints; keine Löschung bestehender Daten. Ausführung nur, wenn G-01 Ledger 25 bestätigt. | Abhängigkeit von Anwendungscode/Desktop-Flow; Tabellen vs. bestehendes Schema prüfen (G-01); keine Datenlöschung erwartet. | „Ich genehmige die Anwendung der Migration 26 (additiv, 30 Operationen, 4 Tabellen) auf der Produktionsdatenbank im freigegebenen Wartungsfenster nach Vorliegen von G-01 bis G-06.“ |
| **Migration 27** – `20261227T1611_download_events` | 5 Operationen, additiv: neue Tabelle `DownloadEvent` (17 Spalten inkl. 6 `NOT NULL DEFAULT`-Spalten) und zugehörige Indizes/Constraints; keine Löschung bestehender Daten. Ausführung nur, wenn G-01 Ledger 25/26 bestätigt. | Alte Anwendung kann weiter schreiben; neue Anwendung schreibt die 6 Spalten nicht (Defaults). Tabellen-/Indexerstellung kann bei großen Tabellen kurz sperren (hier neue Tabelle); Kompatibilität mit älterer/neuer App vorab dokumentieren. | „Ich genehmige die Anwendung der Migration 27 (additiv, 5 Operationen, neue Tabelle DownloadEvent mit 17 Spalten) auf der Produktionsdatenbank im freigegebenen Wartungsfenster nach Vorliegen von G-01 bis G-06.“ |
| **Migration 28** – `20261229T1457_minimize_download_events` | **Destruktiv:** 6 `dropColumn`-Operationen auf `DownloadEvent` (`browser`, `browserVersion`, `countryCode`, `deviceClass`, `os`, `referrerHost`), alle `destructive: true`. Unwiderruflicher Verlust dieser Spaltenwerte für alle vorhandenen Zeilen; ohne Backup/PITR nicht wiederherstellbar. Bei Ausführung ab Ledger 25/26 (Tabelle leer) ist der erwartete Datenverlust 0 Zeilen; bei Ledger 27 ist die Zahl der betroffenen Zeilen aus G-01 zu übernehmen. Außerhalb der DEPLOYMENT-Policy (verlangt bei destruktiven Operationen Abbruch/additive Alternative); Ausnahme ausdrücklich zu beschließen. | **Datenverlust:** Bei Ledger 27 Verlust der 6 Spaltenwerte aller `DownloadEvent`-Zeilen. **Rollback:** App-Rollback auf Stand vor 28 lässt Tracking fehlschlagen (abgefangen, Redirect bleibt), alte Werte nur per Restore/PITR. **Policy-Ausnahme:** Erforderlich; Alternative (Spalten belassen) wäre die Policy-konforme Option und muss bewusst verworfen werden. **Betrieb:** Wartungsfenster, frisches Backup unmittelbar vorher, Stopp von Schreibern/Smoke. | **Separate Datenverlust-Freigabe**, z. B.: „Ich bestätige, dass Migration 28 destruktiv ist und die sechs Spalten … für alle vorhandenen N Zeilen endgültig löscht; ich nehme den Datenverlust und die eingeschränkte App-Rollback-Fähigkeit ausdrücklich in Kauf und genehmige die Ausführung als Ausnahme von der DEPLOYMENT-Policy.“ (N aus G-01 einsetzen; bei anderem Ledgerstand Neubewertung.) |

**Empfohlene Freigabestruktur:** Freigabe A für 26+27 (additive Stufe) und Freigabe B für 28 (destruktive Stufe) getrennt erteilen, jeweils mit aktuellem Backup-Nachweis; bei Freigabe in einem einzigen Wartungsfenster müssen beide Erklärungen (inklusive separater 28-Datenverlust-Freigabe) einzeln vorliegen. Ein generisches „Migration genehmigt“ genügt nicht.

**Freigabeprotokoll (Vorlage, auszufüllen außerhalb dieses Berichts):**

| Feld | Inhalt |
| --- | --- |
| Freigabe-ID / Datum / Uhrzeit (UTC) | lückenlos fortlaufend; Freigabe vor Beginn Schritt 12 |
| Freigabeumfang | exakt: 26 / 27 / 28 (jeweils angekreuzt); Ziel-Ledgerstand |
| Produktions-Ist-Stand | Ledgeranzahl, letzte Migration, Marker, Tabellenzahl, `DownloadEvent`-Zeilenzahl aus G-01 (mit Zeitstempel) |
| Nachweise | Backup-Datei/Hash (G-02), Restore-Test-Protokoll (G-03), Schlüsselverwahrung (G-04), Vercel-Protokoll (G-05), Rechtsfreigabe (G-06) |
| Wartungsfenster | Beginn/Ende UTC, Kommunikationsweg, beteiligte Rollen, Notfallkontakte |
| Bedingungen | z. B. „nur bei Ledger 25“, „nur mit Backup-Hash X“, „nur nach bestandenem Smoke-Test der Vorstufe“ |
| Erklärung 26 / 27 | Wortlaut je Migration (siehe Tabelle), Name/Rolle/Unterschrift des Betreibers |
| Erklärung 28 (separat) | Destruktivitätshinweis, Datenverlust „N Zeilen, 6 Spalten“, Policy-Ausnahme, Rollback-Folgen, Name/Rolle/Unterschrift |
| Widerruf/Abbruch | Wer darf abbrechen (Incident Commander/DB-Operator bei Abbruchkriterien); Wiederherstellungsentscheidung nach G-08 |

**Gate-Kriterien G-07:** Für jede tatsächlich auszuführende Migration (26, 27, 28) liegt eine datierte, unterschriebene Freigabe auf Basis der gemessenen Ausgangslage vor; für 28 liegt zusätzlich die ausdrückliche destruktive Datenverlust-Freigabe und Policy-Ausnahme vor. Solange nicht: kein Schritt 12. In Phase 3A wurde keine Freigabe erteilt.

## 8. G-08 – Migrations- und Recovery-Runbook

**Status:** Plan erstellt; Ausführung **BLOCKED**, bis G-01 bis G-07 vollständig nachgewiesen und freigegeben sind. Dieses Runbook wurde in Phase 3A **nicht** ausgeführt; es beschreibt ausschließlich den späteren, separat freizugebenden Ablauf.

**Rollen:** **Betreiber / Incident Commander** (Freigaben, Wartungsfenster, Go/No-Go, Recovery-Entscheidung), **DB-Operator** (ausschließlich berechtigter Datenbankzugriff, Backup, Migration, Ledger-/Schema-Prüfung), **App-Operator** (Vercel-Deployment/Rollback, Cron/Monitoring, Smoke), **Auditor/Protokollführer** (Vier-Augen-Prüfung, Nachweise, Zeitstempel), **Rechtsprüfung** (G-06). Alle Zeiten in UTC; jede Aktion wird mit Ausführendem, Zeit, Ergebnis und Exit-Code protokolliert; Secrets nie in Logs oder Chat.

**Varianten:** **A (empfohlen, mehrstufig):** 26+27 additiv anwenden → neuen Code deployen → Beobachtungsfenster → frisches Backup → 28 destruktiv nach separater Freigabe. **B (ein Wartungsfenster):** 26–28 in einem Fenster nach frischem Backup und separater 28-Datenverlust-Freigabe; Download-Tracking älterer App-Instanzen ist bis zum Deployment des neuen Codes eingeschränkt. Der Ablauf geht vom bei G-01 bestätigten Stand aus (historisch Ledger 25: 3 Migrationen/41 Ops). Bei Ledger 26 entfallen Schritt-11-Anteile für 26 (27–28 = 11 Ops), bei Ledger 27 nur 28 (6 Ops/6 Drops); bei Ledger 28 ist keine Migration nötig.

### Schritt 1 – Produktionsstand prüfen (G-01)
- **Verantwortlichkeit:** DB-Operator führt read-only aus; Auditor protokolliert; Betreiber gibt Zugriff frei.
- **Voraussetzung:** Read-only-Zugang, G-01-Prüfplan, aktueller Zeitpunkt; keine Migration.
- **Erwartetes Ergebnis:** Dokumentierter Ist-Stand: PostgreSQL-Version, Ledgeranzahl/Reihenfolge, Marker, `prisma_contract`-Tabellen, öffentliche Tabellenzahl (Soll laut Kette: 76 bei 25, 80 bei 26, 81 bei 27/28), Schema-Diff, `DownloadEvent`-Struktur/-Zeilenzahl, `LegalDocument`-Aggregate, Extensions, Alt-Zweig fehlt, App-Version.
- **Abbruchbedingung:** Unbekannter Ledger/Marker, Lücken/Duplikate, Alt-Zweig-Eintrag, unerklärte Schema-Differenzen, fehlende Extensions, unklare App-Version oder Abweichung von der freigegebenen Ausgangslage.
- **Wiederherstellungsmaßnahme:** Keine Datenbankänderung erfolgt; Vorgang stoppen, Ursache klären, Freigabe/Plan anpassen und G-01 wiederholen.

### Schritt 2 – Backup erstellen (G-02)
- **Verantwortlichkeit:** DB-Operator erstellt; Auditor prüft; Betreiber bestätigt Fenster/Schreibpause.
- **Voraussetzung:** G-01 abgeschlossen; Wartungsfenster; passender PG17-Client; verschlüsselter, getrennter Speicherort.
- **Erwartetes Ergebnis:** Vollständiger `pg_dump -Fc` (keine Ausnahmen) plus Metadaten (Start/Ende UTC, Größe, Version, Ledgeranzahl/-marker, letzte Migration, Tabellenzahl, `DownloadEvent`-Zeilenzahl, App-Version, SHA-256); providergestützter Snapshot/PITR-Punkt dokumentiert, falls verfügbar.
- **Abbruchbedingung:** Dump-Fehler/Warnungen, unvollständige Datei, fehlender Speicherort/Zugriffsschutz, unklarer Stand während des Dumps oder kein freigegebenes Fenster.
- **Wiederherstellungsmaßnahme:** Keine Migration; bisheriges intaktes Backup/Provider-Snapshot bleibt unangetastet; Ursache beheben und Backup vollständig wiederholen.

### Schritt 3 – SHA-256 und Backup-Integrität prüfen
- **Verantwortlichkeit:** Auditor berechnet/vergleicht unabhängig; DB-Operator liefert Datei/Protokoll.
- **Voraussetzung:** Backup aus Schritt 2, Metadatensatz, `pg_restore --list` verfügbar.
- **Erwartetes Ergebnis:** SHA-256 der Datei am Ablageort und der zweiten Kopie stimmt mit dem Protokoll überein; Größe plausibel; `pg_restore --list` Exit 0 und vollständige Objektliste; Verschlüsselungsintegrität geprüft.
- **Abbruchbedingung:** Hash-Abweichung, abgeschnittene/leere Datei, Fehler/fehlende Objekte in `pg_restore --list`, nicht lesbare Verschlüsselung oder fehlende Zweitkopie.
- **Wiederherstellungsmaßnahme:** Fehlerhafte Kopie als ungültig markieren und nicht verwenden; Backup aus Schritt 2 wiederholen, bis Hash und Objektliste belegt stimmen; kein Migrationsstart.

### Schritt 4 – Restore-Test bestätigen (G-03)
- **Verantwortlichkeit:** DB-Operator führt im isolierten Ziel aus; Auditor prüft; Betreiber bestätigt Unabhängigkeit der Umgebung.
- **Voraussetzung:** Geprüftes Backup aus Schritt 3; isolierte PostgreSQL-Instanz in Produktionsmajorität (historisch PG17) mit verfügbaren Extensions (u. a. `prisma_postgres`); getrennte Kopie; keine Produktionsverbindung.
- **Erwartetes Ergebnis:** Restore Exit 0; Ledger/Marker (historisch 25/`8a2e5add…`) und Schema stimmen mit G-01/ lokalem Nachbau überein; kritische Tabellen (Benutzer, Sessions, `LegalDocument`, Audit-Logs, ggf. Download-/Desktop-Daten) plausibel und vollständig; App-/Prisma-Smoke bestanden; Protokoll mit Dauer/Fehlern/Zählungen unterschrieben; optionaler Upgrade-Nachweis auf zweiter Kopie erfolgreich.
- **Abbruchbedingung:** Jeder Restore-Fehler (insbesondere Extension-/`prisma_postgres`-Fehler), Hash-/Objektfehler, Ledger-/Marker-Abweichung, unerklärte Schema-Differenzen, Daten-/Integritätslücken oder fehlender Smoke-Erfolg.
- **Wiederherstellungsmaßnahme:** Keine Produktionsänderung; Ursache in der isolierten Umgebung beheben (passende PG-Version/Extensions, neues Backup) und Restore-Test vollständig wiederholen. Ohne bestandenen Test kein Migrationsstart.

### Schritt 5 – Schlüsselverwahrung bestätigen (G-04)
- **Verantwortlichkeit:** Betreiber/Sicherheitsverantwortlicher bestätigt; zweite berechtigte Person prüft unabhängig; Auditor protokolliert.
- **Voraussetzung:** Schlüsselverwaltungskonzept, benannte Schlüsselverwalter, Zugriffsschutz, Notfall-/Break-Glass-Ablauf.
- **Erwartetes Ergebnis:** Zwei unabhängige Verwahrorte, getrennt von Backup-Dateien; mindestens zwei Schlüsselverwalter; nachweislich erfolgreicher Entschlüsselungs-/Restore-Test auf unabhängigem System (nicht nur DPAPI-`CurrentUser`); Break-Glass-Verfahren dokumentiert/getestet; keine Schlüssel in Repo/Logs/Chat.
- **Abbruchbedingung:** Nur lokale/DPAPI-gebundene Schlüssel, Single Point of Failure, fehlender Zweitverwahrer, ungetestete Wiederherstellung oder ungeklärter Notfallzugriff.
- **Wiederherstellungsmaßnahme:** Keine Produktionsaktion; Schlüsselverwahrung unabhängig herstellen (z. B. Neuverschlüsselung mit getrennt verwahrtem Schlüssel, Export/Escrow, zweiter Verwalter), unabhängigen Entschlüsselungstest wiederholen und G-04 erneut bestätigen.

### Schritt 6 – Vercel-Konfiguration bestätigen (G-05)
- **Verantwortlichkeit:** App-Operator prüft Dashboard/Projekt; Betreiber bestätigt; Auditor dokumentiert ohne Werte.
- **Voraussetzung:** G-05-Prüfliste, Zugriff auf Vercel-Production-Einstellungen, keine Änderung in diesem Schritt.
- **Erwartetes Ergebnis:** Alle benötigten Variablen in Production vorhanden und gültig (DB-URLs, `NEXTAUTH_URL` = Live-Domain, `NEXTAUTH_SECRET`, `CRON_SECRET`, `NEXT_PUBLIC_SITE_URL`, Storage/S3, E-Mail-/Legal-/Integrationsvariablen soweit erforderlich); unzulässige Test-/Bootstrap-Variablen fehlen; Preview/Production getrennt; Cron geschützt; Domain korrekt; Prüfprotokoll ohne Secrets unterschrieben.
- **Abbruchbedingung:** Fehlende/ungültige kritische Variable, widersprüchliche `NEXTAUTH_URL`/alte Domain, fehlender `CRON_SECRET`, Test-/Bootstrap-Variablen in Production, vermischte Preview-/Production-Credentials oder ungeklärte Pflichtvariablen.
- **Wiederherstellungsmaßnahme:** Keine Migration und keine Vercel-Änderung in diesem Schritt; Abweichung über separaten Änderungsauftrag beheben, erneut prüfen und G-05 erneut bestätigen.

### Schritt 7 – Legal-Freigabe bestätigen (G-06)
- **Verantwortlichkeit:** Betreiber bestätigt auf Basis der qualifizierten Rechtsprüfung; Auditor prüft Vorhandensein/Übereinstimmung der schriftlichen Freigabe.
- **Voraussetzung:** Geprüfte, freigegebene und tatsächlich veröffentlichte Fassungen (DB-Fassung maßgeblich) inkl. Impressum, Datenschutz v2, Nutzungsbedingungen, Desktop-Linking, Download-Tracking, Analytics, Werbung, Retention, Verantwortlichkeiten, Hosting und Übersetzungen oder ausdrücklicher Sprachbeschränkung.
- **Erwartetes Ergebnis:** Datierte schriftliche Freigabe; alle Widersprüche/Platzhalter beseitigt (u. a. DB v1 vs. Code v2, AdPlacement/Werbeseite, E-Mail-Status, fehlende Werbe-Löschfristen); DB-Fassung entspricht der Freigabe; keine offenen rechtlichen Fragen zur Migration.
- **Abbruchbedingung:** Keine oder unvollständige Rechtsfreigabe, Platzhalter/Widersprüche, ältere DB-Fassung als maßgebliche Quelle ohne Klärung oder nicht freigegebene Übersetzungen.
- **Wiederherstellungsmaßnahme:** Keine Produktionsänderung; Freigabe/Widersprüche klären, Texte kontrolliert aktualisieren und rechtlich freigeben lassen; G-06 erneut bestätigen.

### Schritt 8 – Betreiberfreigabe bestätigen (G-07)
- **Verantwortlichkeit:** Betreiber erteilt und unterschreibt je Migration; Auditor prüft Vollständigkeit; Incident Commander bestätigt.
- **Voraussetzung:** G-01 bis G-07 einschließlich G-06; vollständiges Freigabeprotokoll mit gemessenem Ist-Stand, Backup-Hash, Restore-Nachweis, Wartungsfenster.
- **Erwartetes Ergebnis:** Getrennte, ausdrückliche Freigaben für 26, 27 und 28; für 28 zusätzlich Datenverlust-Freigabe mit „N Zeilen, 6 Spalten“, Policy-Ausnahme und Rollback-Folgen; klare Bedingungen (z. B. nur bei Ledger 25) dokumentiert.
- **Abbruchbedingung:** Fehlende Freigabe für eine der auszuführenden Migrationen, allgemeine Pauschalfreigabe ohne 28-Datenverlust-Erklärung, unklarer Umfang oder fehlende Nachweise aus G-01–G-06.
- **Wiederherstellungsmaßnahme:** Keine Produktionsänderung; Freigabe nachfordern/klären oder Migration verschieben; kein Schritt 12 ohne vollständige Freigaben.

### Schritt 9 – Wartungsfenster festlegen
- **Verantwortlichkeit:** Betreiber/Incident Commander legt fest und kommuniziert; App-Operator informiert Nutzer/Statusseite; Auditor protokolliert.
- **Voraussetzung:** Voraussichtliche Dauer aus G-03/Restore-Test und Migrationsumfang; verfügbare Rollen/Erreichbarkeiten; PITR-/Backup-Zugriff geklärt.
- **Erwartetes Ergebnis:** Schriftlich bestätigtes Fenster (Beginn/Ende UTC), Ankündigung, Rollenbesetzung, Eskalations-/Kommunikationsweg, Bereitschaft für Recovery; Schreibpause für kritische Daten/Smoke vereinbart, soweit erforderlich.
- **Abbruchbedingung:** Kein Fenster, keine Rollenbesetzung/Erreichbarkeit, keine Recovery-Möglichkeit oder ungeklärte Dauer/Ressourcen.
- **Wiederherstellungsmaßnahme:** Keine Produktionsänderung; Fenster verschieben, Besetzung/Ressourcen sicherstellen und erneut festlegen.

### Schritt 10 – Anwendungskompatibilität bestätigen
- **Verantwortlichkeit:** App-Operator/Entwicklung bestätigt; Betreiber prüft; Auditor dokumentiert.
- **Voraussetzung:** Gebautes/geprüftes Artefakt (HEAD `2738fdbd…`, Build 920/920, Tests), Kenntnis der aktuell deployten Version, Rollback-Artefakt, Kompatibilitätsmatrix (alte/neue App vs. Schema 25/26/27/28).
- **Erwartetes Ergebnis:** Klar dokumentiert: laufende App-Version; geplantes Deployment; **neue App (HEAD) ist mit Schema 27 und 28 kompatibel und schreibt die 6 entfernten Spalten nicht; alte App funktioniert mit Schema 27, aber Download-Tracking schlägt nach 28 fehl (abgefangen).** Bei Variante A ist neuer Code vor der 28-Stufe aktiv; bei Variante B keine alten App-Instanzen mehr beim Ausführen von 28 aktiv (oder Datenverlust-/Tracking-Ausfall im Fenster ausdrücklich akzeptiert). Rollback-Artefakt einsatzbereit.
- **Abbruchbedingung:** Unklare/abweichende App-Version, kein geprüftes Rollback-Artefakt, fehlende Kompatibilitätsfreigabe oder 28-Ausführung bei noch aktiven alten Schreibern ohne dokumentierte Entscheidung.
- **Wiederherstellungsmaßnahme:** Keine Produktionsänderung; Deployment-/Rollback-Plan klären, Artefakt verifizieren und Schritt wiederholen.

### Schritt 11 – Migrationen 26–28 vorbereiten
- **Verantwortlichkeit:** DB-Operator bereitet vor; Auditor prüft Vier-Augen; Betreiber bestätigt Umfang/Grenzen.
- **Voraussetzung:** G-01 bis G-07 bestätigt; Ziel-Ledgerstand aus G-01; Werkzeuge/Skripte (`scripts/prisma-db.mts`, `refs/db.json` = `06df…`, Snapshots, passende Client-Version); lokaler Trockenlauf gegen Nachbau der Ausgangsstufe.
- **Erwartetes Ergebnis:** Vorbereitete, geprüfte Befehlsfolge für die freigegebenen Migrationen: ab Ledger 25 z. B. additive Stufe bis `20261227T1611_download_events` (26+27 = 2 Migrationen/35 Ops; gesamt bis 28 = 3 Migrationen/41 Ops: 30 + 5 + 6); Ziel-Vertragsmarker `06df2836…` (bei Zwischenstufe 26 `cc5b2ad5…` bzw. 27 `54dabe35…`); Ziel-Verbindungsfingerabdruck (`DB_EXPECT_FINGERPRINT` aus G-01/`check-db-target.mts --export`, Hash aus Hostname, Datenbankname und Benutzername – **nicht** der Vertragsmarker); erwartete Operationen-/Tabellenzahl (81 öffentliche Tabellen nach 28, `DownloadEvent` 11 Spalten); lokaler Trockenlauf 25→28 erfolgreich (im Audit nicht durchgeführt, nachzuholen) bzw. bei Ledger 26/27 angepasste Folgen (11 bzw. 6 Ops); Abbruch-/Recovery-Schritte kopierbereit, keine Secrets in Skripten/Logs.
- **Abbruchbedingung:** Abweichender Ziel-Verbindungsfingerabdruck, Vertragsmarker oder Ledger, fehlende/abweichende Snapshots oder `refs/db.json`, fehlgeschlagener Trockenlauf, unklare Operationsfolge oder nicht freigegebene Zielstufe.
- **Wiederherstellungsmaßnahme:** Keine Produktionsänderung; Trockenlauf wiederholen, Referenzen/Snapshots klären, Freigabe anpassen; erst nach erneutem Nachweis weiter.

### Schritt 12 – Migration ausführen
- **Verantwortlichkeit:** DB-Operator führt ausschließlich im freigegebenen Fenster aus; Auditor prüft Kommando/Exit; Incident Commander überwacht Abbruchkriterien.
- **Voraussetzung:** G-01 bis G-07 erfüllt; Schritte 1–11 erfolgreich; Fenster aktiv; Schreibpause/App-Kompatibilität bestätigt; Backup-Hash verifiziert; genügend Zeit bis Fensterende; Ziel-Ledgerstand, Vertragsmarker und Ziel-Verbindungsfingerabdruck gemäß G-01.
- **Erwartetes Ergebnis:** Migration mit dem verifizierten CLI (`node scripts/prisma-db.mts db migrate ...` mit `DIRECT_URL` und `DB_EXPECT_FINGERPRINT` = in G-01 dokumentierter Ziel-Verbindungsfingerabdruck, Hash aus Hostname, Datenbankname und Benutzername, **nicht** der Vertragsmarker; Ziel gemäß freigegebener Stufe, z. B. `--to 06df2836…` für 28 bzw. `--to 20261227T1611_download_events` für die additive Stufe; exakte Syntax vorab an lokaler Kopie bestätigt) endet Exit 0; jede ausgeführte Migration genau einmal im Ledger; keine unerwarteten Meldungen; Protokoll mit Start/Ende/Dauer/Exit.
- **Abbruchbedingung:** Jeder Fehler/Warnung mit möglicher Teilwirkung, Lock-Timeout, Fingerabdruck-Mismatch, unerwartete Operation, Verbindungsabbruch, Zeitüberschreitung oder Abweichung von der freigegebenen Zielstufe. Kein blindes Wiederholen.
- **Wiederherstellungsmaßnahme:** Sofort stoppen, keine App-Deployments; Ledger/Schema mit Schritt 13/14 prüfen; Incident Commander entscheidet zwischen kontrollierter Fortsetzung (nur nach Ursachenklärung und Freigabe) und Recovery aus Backup/PITR nach Schritt 18 (bzw. Schritt 13/14-Abbruchpfad). Keine manuellen Schemaänderungen.

### Schritt 13 – Ledger prüfen
- **Verantwortlichkeit:** DB-Operator liest, Auditor verifiziert unabhängig; Incident Commander erhält Ergebnis vor jedem weiteren Schritt.
- **Voraussetzung:** Migration aus Schritt 12 beendet (auch bei Fehler); Read-only-Zugang; erwartete Ledger-/Marker-Werte aus G-01/Refs.
- **Erwartetes Ergebnis:** `prisma_contract.ledger` enthält exakt die erwartete Anzahl und Reihenfolge (bei Ziel 28: 28 Einträge, letzte Migration `20261229T1457_minimize_download_events`); keine Duplikate/Fehleinträge/Alt-Zweig; `prisma_contract.marker` entspricht Zielmarker (`06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f` bei Ziel 28; bei reiner 26/27-Stufe der jeweilige Zwischenmarker); `operations`-Anzahl passt (bei 25→28: 476).
- **Abbruchbedingung:** Fehlende/überzählige/duplizierte Einträge, falscher Marker, unbekannte Migration oder Hinweis auf Teilausführung.
- **Wiederherstellungsmaßnahme:** Keine App-Freigabe; Incident Commander informiert; keine manuellen Ledger-Korrekturen. Bei inkonsistentem Stand Recovery aus Backup/PITR nach Schritt 18 oder – nur mit neuer ausdrücklicher Freigabe – kontrollierte Wiederaufnahme nach Fehleranalyse.

### Schritt 14 – Schema prüfen
- **Verantwortlichkeit:** DB-Operator führt Strict Verify/Read-only-Checks aus; Auditor prüft Ergebnisse; Incident Commander erhält Go/No-Go.
- **Voraussetzung:** Schritt 13 bestanden; Ziel-Verbindungsfingerabdruck (`DB_EXPECT_FINGERPRINT`) und Ziel-Vertragsmarker (`06df…`); passende Werkzeuge.
- **Erwartetes Ergebnis:** `db verify --strict` gegen Zielmarker `06df…` Exit 0; 81 öffentliche Tabellen (ab Ledger 25; bei 26/27-Zwischenstufe entsprechende Tabellenzahl 80/81); `DownloadEvent` mit 11 Spalten, die 6 destruktiven Spalten fehlen; 3 Tabellen in `prisma_contract`; keine unerwarteten Schema-Differenzen; Extension-/Prisma-Kompatibilität bestätigt; Protokoll unterschrieben.
- **Abbruchbedingung:** Verify-Fehler, falsche Spalten-/Tabellenzahl, verbliebene entfernte Spalten, fehlende Indizes/Constraints, Extension-Fehler oder unerklärte Differenzen.
- **Wiederherstellungsmaßnahme:** Keine App-Freigabe; keine manuellen Schemaänderungen; Incident Commander entscheidet Recovery aus Backup/PITR nach Schritt 18 oder neue freigegebene Korrekturmaßnahme.

### Schritt 15 – Anwendung testen
- **Verantwortlichkeit:** App-Operator/Entwicklung führt aus; Auditor protokolliert; Betreiber gibt frei.
- **Voraussetzung:** Schritte 13+14 bestanden; kompatibles App-Artefakt/Rollback-Artefakt; Testkonten/Testpfade ohne Produktionsdatenmissbrauch; Fenster aktiv.
- **Erwartetes Ergebnis:** Kompatible App-Version aktiv bzw. in kontrollierter Reihenfolge deployt; Kernpfade funktionieren: Login/Logout und Session-Validierung, Rechteprüfung Admin/System-Admin, Legal-Seiten laden (DB-Fassung), Download-Redirect und Tracking-Insert ohne Fehler, Desktop-Linking-Flow soweit prüfbar, Cron/Retention ohne Fehler; keine 5xx/Auth-/Prisma-/Schemafehler in Logs; Nachweise dokumentiert.
- **Abbruchbedingung:** Kritischer Pfad fehlerhaft (Login, Legal, Download-Tracking, Admin-Rechte), 5xx-/Prisma-/Schemafehler, unerwartete Logs oder Deployment fehlgeschlagen.
- **Wiederherstellungsmaßnahme:** App-Rollback auf kompatibles Artefakt prüfen; bei Schemafehler keine weiteren Schreibvorgänge, Incident Commander entscheidet DB-Recovery nach Schritt 18 (App-Rollback ersetzt keinen DB-Restore nach 28, Tracking bleibt ggf. eingeschränkt).

### Schritt 16 – Smoke-Tests durchführen
- **Verantwortlichkeit:** App-Operator/QA testet; Auditor dokumentiert Ergebnisse/Zeitstempel; Incident Commander informiert.
- **Voraussetzung:** Schritt 15 bestanden; Live-Domain `https://webradio-weld.vercel.app`; definierte Smoke-Liste und Akzeptanzwerte (keine Lasttests).
- **Erwartetes Ergebnis:** Smoke-Liste vollständig bestanden: Startseite, öffentliche Kernseiten, Impressum/Datenschutz/Nutzungsbedingungen, Login/Logout, Admin-/System-Admin-Rechtecheck (keine unautorisierte Aktion), Download-Endpoint (Redirect), Cron-/Retention-Status, Desktop-Status; HTTP-Status und wesentliche Logs unauffällig; keine Fehler in `DownloadEvent`-Schreibpfad; Ergebnisprotokoll mit Tester/Zeit.
- **Abbruchbedingung:** Ein kritischer Smoke-Pfad schlägt fehl, unautorisierter Zugriff/Rechtefehler, anhaltende 5xx oder Download-Tracking-Fehler ohne akzeptierte Erklärung.
- **Wiederherstellungsmaßnahme:** Incident ausrufen; je Fehlerbild App-Rollback (bei kompatibler DB) oder DB-Recovery/PITR nach Schritt 18; keine Datenmanipulation; Ursache dokumentieren.

### Schritt 17 – Monitoring prüfen
- **Verantwortlichkeit:** App-Operator/On-call beobachtet; DB-Operator prüft DB-Kennzahlen; Auditor dokumentiert Beobachtungszeitraum; Incident Commander bewertet Schwellenwerte.
- **Voraussetzung:** Schritte 15+16 bestanden; Monitoring-/Log-Zugriff; definierte Schwellenwerte und Beobachtungsdauer (Empfehlung: mindestens 60 Minuten nach Abschluss, länger bei auffälligem Verkehr); keine Secrets in Logs.
- **Erwartetes Ergebnis:** Über den Beobachtungszeitraum: keine erhöhte 5xx-/Auth-/Prisma-/Schema-Fehlerrate, keine fehlgeschlagenen Download-Tracking-Inserts, stabile DB-Verbindungen/Locks, Cron/Retention erfolgreich, Legal-/ öffentliche Seiten erreichbar, keine unerwarteten Audit-/Sicherheitswarnungen; Messwerte/Zeitraum protokolliert.
- **Abbruchbedingung:** Überschreiten definierter Fehler-/Latenz-/Verbindungsschwellen, gehäufte Auth-/Tracking-/Schemafehler, Lock- oder Verbindungsprobleme, Cron-Fehler oder Sicherheitsvorfall.
- **Wiederherstellungsmaßnahme:** Incident ausrufen; je Ursache App-Rollback auf kompatibles Artefakt oder DB-Recovery/PITR nach Schritt 18; Monitoring bis zur Stabilisierung verlängern; keine vorschnellen Datenänderungen.

### Schritt 18 – Recovery-Entscheidung treffen und Abschluss dokumentieren
- **Verantwortlichkeit:** Betreiber/Incident Commander entscheidet und dokumentiert; DB-Operator/App-Operator führen die gewählte Maßnahme aus; Auditor prüft Nachweise.
- **Voraussetzung:** Ergebnisse aus Schritten 12–17 (Erfolg oder Störung), Backup-/PITR-Status, Restore-Protokoll, Kommunikationsweg, RPO/RTO-Ziele.
- **Erwartetes Ergebnis:** **Erfolgsfall:** schriftliche Abschlusserklärung mit Migrationszeitpunkt, Ledger-/Marker-Nachweis, Smoke-/Monitoring-Ergebnissen, Backup-Aufbewahrung, Aktualisierung der Dokumentation (Legal/DB-Fassung, Runbook-Erfahrungen), Freigabe des Normalbetriebs. **Störungsfall:** dokumentierte Entscheidung zwischen (a) App-Rollback auf kompatibles Artefakt (ohne DB-Restore; nach 28 bleibt Download-Tracking der alten App eingeschränkt, Spaltenwerte bleiben gelöscht), (b) DB-Recovery aus geprüftem Backup/PITR (Datenverlust seit Backup-Zeitpunkt, Verlust aller Änderungen nach dem Wiederherstellungspunkt; erfordert erneute Schema-/App-Prüfung) oder (c) kontrollierter Weiterbetrieb mit Auflagen; Nachweise, Kommunikation und Postmortem.
- **Abbruchbedingung:** Keine belastbare Entscheidungsgrundlage, ungeklärte Datenverluste, fehlende Wiederherstellungsmöglichkeit oder Instabilität ohne Eskalation.
- **Wiederherstellungsmaßnahme:** Gewählten Weg nach dokumentiertem Plan ausführen: Backup/PITR in isolierter/gezielter Umgebung prüfen, Restore durchführen, Ledger-/Schema-/Datenintegrität und App-Smoke wiederholen; bei App-Rollback Kompatibilität und Tracking-Ausfall bewerten; Ursache beheben, erneut freigeben und alle Abweichungen dokumentieren.

### 8.1 Rollout-Varianten im Vergleich

| Variante | Ablauf | Vorteile | Risiken / Bedingungen |
| --- | --- | --- | --- |
| **A – Mehrstufig (empfohlen)** | (1) Frisches Backup + Restore-Nachweis; (2) 26+27 additiv (35 Ops) im Wartungsfenster, Verify auf Zwischenstand; (3) neues App-Artefakt deployen und Smoke/Monitoring; (4) definiertes Beobachtungsfenster; (5) frisches Backup + Restore-Nachweis; (6) separate 28-Freigabe; (7) 28 (6 Drops) im zweiten Wartungsfenster, Verify 06df, Smoke/Monitoring. | Kein Verlust befüllter `DownloadEvent`-Daten durch 28, falls 27 zuvor Zeilen sammelt und diese vor 28 exportiert/bewertet werden können; geringere Angriffsfläche pro Fenster; neue App vor destruktivem Schritt aktiv; Policy-Ausnahme nur für 28. | Zwei Fenster/Deployments; Zwischenstand 27 muss überwacht werden (alte App schreibt 6 Spalten, neue nutzt Defaults); 28 bleibt destruktiv und benötigt weiterhin Backup + separate Freigabe. |
| **B – Ein Fenster** | Frisches Backup + Restore-Nachweis; 26–28 (3 Migrationen/41 Ops) in einem Wartungsfenster; Verify 06df; neues App-Artefakt deployen; Smoke/Monitoring. | Ein Wartungsfenster, weniger Koordination; bei Ledger 25/26 ist `DownloadEvent` vor 27 leer → erwarteter Datenverlust durch 28 = 0 Zeilen (keine Schreiber zwischen 27 und 28 im Fenster). | Höchstes Risiko in einem Schritt; 28 sofort destruktiv; alte App-Instanzen dürfen nach 28 nicht mehr schreiben (Tracking-Fehler); DEPLOYMENT-Policy-Ausnahme und 28-Datenverlust-Freigabe zwingend; Fensterzeit für Migration + Smoke ausreichend planen. |

**Empfehlung:** Variante A, sofern die Ausgangslage Ledger 25/26 ist und ein Zwischenfenster betrieben werden kann; bei Ledger 27 ist nur 28 auszuführen (frisches Backup, Datenverlust-Ausweis aus G-01, separate Freigabe). Variante B nur mit ausdrücklich akzeptiertem Risiko und vollständiger 28-Freigabe.

### 8.2 Recovery-Entscheidungsbaum (Kurzfassung)

1. **Fehler vor Schritt 12:** Keine Produktionsänderung; stoppen, Ursache beheben, Gate/Nachweis wiederholen.
2. **Fehler bei Schritt 12/13/14 (Ledger/Schema inkonsistent):** Keine App-Deployments; Incident Commander; Ledger/Schema read-only erfassen; keine manuellen Korrekturen; Recovery aus Backup/PITR oder – nur nach Ursachenklärung und neuer Freigabe – kontrollierte Fortsetzung.
3. **App-/Smoke-/Monitoring-Fehler nach erfolgreicher Migration, DB-Schema konsistent:** Zuerst App-Rollback auf kompatibles Artefakt prüfen; nach 28 bleibt Tracking der alten App eingeschränkt; wenn DB-Zustand ursächlich ist, DB-Recovery/PITR mit anschließender erneuter Verify-/Smoke-Prüfung.
4. **Datenverlust-/Integritätsvorfall:** Schreibzugriffe stoppen, betroffene Systeme isolieren, Backup/PITR-Zeitpunkt bestimmen, Recovery nach G-03-Plan in isolierter Umgebung validieren, dann kontrolliert einspielen; Kommunikation/Postmortem.
5. **Grundsatz:** Ein App-Rollback ist **kein** Datenbank-Rollback. Nach 28 sind die sechs Spaltenwerte nur über Backup/PITR wiederherstellbar; ein DB-Restore verliert alle Änderungen nach dem Wiederherstellungspunkt (RPO beachten).

### 8.3 Dokumentation und Nachweise (Ablage außerhalb des Repositories, geschützt)

- Freigabeprotokolle G-07 (je Migration, inkl. separater 28-Datenverlust-Freigabe), G-06-Rechtsfreigabe, G-05-Prüfprotokoll ohne Werte, G-04-Schlüsselverwahrungsnachweis.
- G-01-Bestandsprotokoll, G-02-Backup-Metadaten inkl. SHA-256/Größe/Zeit/Ledger/Marker, G-03-Restore-Protokoll inkl. Zählungen/Smoke, G-08-Ausführungsprotokoll mit Zeitstempeln/Exit-Codes/Smoke-Monitoring, Incident-/Recovery-Protokoll und Postmortem.
- Keine Secrets, Schlüssel, Verbindungs-URLs, Tokens oder vollständige personenbezogene Datensätze in Berichten, Tickets oder Logs. Der Migrationsstand wird nach Erfolg im Ledger/Marker sowie in der Projektdokumentation festgehalten.

### 8.4 Abschluss Phase 3A

- **Ergebnis:** Vorbereitungsplan vollständig erstellt (`docs/PHASE3A_PRODUCTION_MIGRATION_PLAN.md`). Alle acht Gates G-01 bis G-08 sind offen: G-01 bis G-07 **BLOCKED/NOT TESTED**, G-08 als Plan vorhanden, Ausführung **BLOCKED**. **Produktionsmigration: NO-GO.**
- **Nicht ausgeführt:** keine Produktionsdatenbank verbunden, keine Migration ausgeführt, kein Produktionsbackup erstellt, keine Schlüssel gelesen/geändert, keine Vercel-Plattform oder S3-Systeme gelesen/geändert (lokale Env-Dateien nur auf Existenz/Schlüsselnamen, keine Werte), keine Rechts-/Betreiberfreigabe erteilt, keine Commits/Pushes/Merges/Deployments. Die tatsächliche Produktionsmigration bleibt einer separaten Phase mit expliziter Betreiberfreigabe vorbehalten; Phase 3B wurde nicht begonnen.
