# Phase 3D – Production Readiness & PR Finalisierung

**Stand:** 2027-01-01 (UTC)
**Repository:** `HobbyScripter/webradio-website`
**Branch:** `feature/phase1b-rbac`
**PR:** #14 (Draft, offen) – https://github.com/HobbyScripter/webradio-website/pull/14
**Ausgangs-HEAD:** `4fc375a7d2d730ed5c65154a30f9775bba57c475`
**Phase-3D-Bericht (Commit):** `f566439495876a45d3d5a52c1c6da85f6cde9515` (Klarstellungen in einem Folge-Commit)
**Ziel-Branch:** `master` (`origin/master` = `0bd57bc7cea737ff7e4f33296838d24d5c67329e`, `behind_by` 0, `mergeable_state` clean)

**Grenzen dieser Phase:** keine Produktionsmigration, kein Produktionsdeployment, keine Löschung der Restore-Testdatenbank, keine Änderung von Produktions-Secrets oder Vercel-Variablen, kein Merge, kein Force-Push, keine Änderungen am Desktop-Repository oder an anderen Worktrees. Alle Prüfungen waren read-only; temporäre Prüfverbindungen und Temp-Dateien wurden entfernt bzw. werden nach Abschluss gelöscht.

> **Korrekturhinweis (Phase 3E, 2027-01-02):** Dieser Bericht bezeichnete die Fußzeile `Verantwortlicher: vercel.com`, `Kontakt: Nicht vorhanden`, `Stand: 31.10.2026` teilweise als „live gerendert“ und „nicht Bestandteil des DB-Dump-Texts“. Das war falsch: Die Fußzeile steht im gespeicherten `LegalDocument.content` der veröffentlichten DATENSCHUTZ-Fassung. Die betroffenen Stellen unten sind korrigiert; die Bewertung (fehlerhafter veröffentlichter Text) bleibt unverändert.

## Statusübersicht

| Bereich | Prüfung / Ergebnis | Status |
| --- | --- | --- |
| 1. Restore-Testdatenbank `phase3c-restore-test` | Status `ready`, 1 Standardverbindung, keine laufenden Prüfungen; Löschvorschlag dokumentiert | **PASS** (Prüfung) / **BLOCKED** (Löschentscheidung) |
| 2. Vercel-Produktionskonfiguration | Deployment, URL und Env-Präsenz geprüft; Abweichung nur in lokaler `.env.vercel.production`; Secret-Werte nicht lesbar | **PASS** (Runtime/Präsenz) / **NOT TESTED** (direkte Secret-Werte) |
| 3. Migration 27 | 5 additive Operationen vollständig geprüft; Kompatibilität und Reihenfolge dokumentiert; nicht ausgeführt | **PASS** (Prüfung) / **BLOCKED** (Ausführung) |
| 4. Migration 28 | 6 destruktive Drops dokumentiert, Datenverlust und Alternativen bewertet; nicht ausgeführt | **PASS** (Prüfung) / **BLOCKED** (Datenverlustfreigabe) |
| 5. Rechtliche Freigabe | Veröffentlichte DB-Texte enthalten 18 Platzhalter und falsche Verantwortlichen-Angaben; keine Freigabe vorhanden | **FAIL** (Textqualität) / **BLOCKED** (Freigabe) |
| 6. Backup und Restore | 309 WAL-G-Backups, 0 Fehler; PITR 12 h; PITR-Restore in isolierte DB verifiziert | **PASS** (mit Free-Plan-Grenzen) |
| 7. Pull Request #14 | 332 Dateien geprüft (mit Bericht 333), Secret-Scan 0 Treffer, mergebar; CI-Läufe für `4fc375a` und `f566439` 5/5 grün | **PASS** (Review/CI) / **BLOCKED** (Merge, Draft) |
| 8. Tests | Lint, Type-Check, 133 Suiten/1.594 Tests, i18n-Audit, Preflight 26/26 grün | **PASS** (lokal/CI); lokale Integration/Build **NOT TESTED** (Umgebung) |

## 1. Restore-Testdatenbank `phase3c-restore-test`

**Prüfung am:** `2027-01-01T22:50:22Z` (read-only; temporäre Prüfverbindung danach gelöscht, HTTP 204).
**Status:** Prüfung **PASS**; Löschung **BLOCKED** (Betreiberentscheidung); es wurde nichts gelöscht.

| Merkmal | Wert |
| --- | --- |
| Datenbank-ID / Name | `db_c9yn3b18g37wdc8e24t1nhw5` / `phase3c-restore-test` |
| Projekt / Branch / Region | `proj_no8tyd7scbk2n8idru7kvruq` / `main` (`br_j4o98e6zp7v3efjw0p1hurt3`) / `eu-central-1` |
| Erstellt / Status | `2027-01-01T21:47:59.315Z` / `ready` |
| Umfang | 80 Basistabellen, 2 Views, Ledger 26, Contract 26; `DownloadEvent` fehlt; Größe 18,25 MiB; 8.248 Zeilen (Phase-3C-Zählung) |
| Verbindungen | 1 Standardverbindung (`Prisma Postgres API Key`); keine Zusatzverbindungen |
| Laufende Aktivität | Keine Anwendungssitzungen; nur 3 Plattform-Hintergrundprozesse (`ppg_metrics`, `ppg_storage_guard`, `ppg_archiver_guard`); `xact_commit` 288, `xact_rollback` 0, `sessions` 8 |
| Inhalt | Vollständige Kopie der Produktionsdaten zum PITR-Zeitpunkt `2027-01-01T21:38:30.010Z`, u. a. 2 Benutzerkonten, Sitzungs-/Audit-/Desktop-Daten, 5.922 Zeilen `GitHubDownloadSnapshot`, Rechtstexte |

**Befund:** Es laufen keine Tests oder Prüfungen mehr auf der Datenbank. Die Phase-3C-Verifikation ist abgeschlossen (82 von 83 Tabellen inhaltsgleich; einzige Abweichung `GitHubAppInstallation`: zwei Zeitstempel durch Live-Schreibvorgang nach der Zielzeit). Die Datenbank enthält jedoch eine Kopie produktiver personenbezogener Daten.

### Lösch- und Aufbewahrungsvorschlag (nicht ausgeführt)

| Option | Vorgehen | Risiken / Auswirkungen | Bewertung |
| --- | --- | --- | --- |
| **A – Löschen (empfohlen)** | Nach schriftlicher Freigabe endgültig über Prisma Console oder CLI löschen (`prisma postgres delete db_c9yn3b18g37wdc8e24t1nhw5`, Projekt `proj_no8tyd7scbk2n8idru7kvruq`); vorher ID/Name im Bestätigungsschritt prüfen | Unwiderruflich; keine Auswirkung auf Produktion, Backups oder PITR-Fenster der Produktion; beseitigt die Kopie personenbezogener Daten und deren Zugriffsrisiko | **Empfohlen**, da Verifikation abgeschlossen ist und keine Prüfungen mehr laufen |
| **B – Befristet aufbewahren** | Aufbewahrung z. B. für 7 Tage mit fester Löschfrist und ohne Zusatzverbindungen; danach erneut entscheiden | Längere Speicherung einer Produktionsdaten-Kopie; Zugriffs- und Datenschutzrisiko; kein Prüfzweck mehr ersichtlich | Nur mit dokumentierter Begründung und kurzer Frist |

**Erforderliche Betreiberfreigabe (Vorschlag):** „Ich genehmige das endgültige Löschen der Prisma-Postgres-Datenbank `phase3c-restore-test` (`db_c9yn3b18g37wdc8e24t1nhw5`). Mir ist bewusst, dass die Datenbank eine Kopie produktiver Daten enthält und das Löschen unwiderruflich ist; die Produktionsdatenbank ist nicht betroffen.“ Ohne diese Freigabe bleibt die Datenbank unverändert bestehen. **Nicht getestet:** Löschberechtigung und tatsächliche Ausführbarkeit des Löschbefehls (Prüfung war read-only; keine Schreibzugriffe auf die Prisma-API). Vor einer Ausführung ID/Name prüfen und den Befehl ggf. über die Prisma Console ausführen.

## 2. Vercel-Produktionskonfiguration

**Prüfung am:** `2027-01-01T22:46–22:56Z` (read-only; keine Variable und kein Deployment geändert).
**Status:** Projekt-/Deployment-Zuordnung **PASS**; URL **PASS** (Runtime bestätigt); Secret-Präsenz **PASS**; direkte Secret-Werte **NOT TESTED** (nicht lesbar); fehlende `LEGAL_*`/E-Mail-Variablen dokumentiert (rechtlicher Blocker, siehe §5).

| Punkt | Ergebnis |
| --- | --- |
| Projekt / Scope | `webradio` unter `ramonoltmann-3017s-projects`; Produktions-URL laut `vercel project ls`: `https://webradio-weld.vercel.app` |
| Aktuelles Produktionsdeployment | `dpl_66dLSbzLJgERsjpL4AJ9jDXRgj5V`, URL `webradio-4ih6iv3q0-ramonoltmann-3017s-projects.vercel.app`, Ziel `production`, Status `READY`, erstellt `2026-12-26T20:30:05.323Z` |
| Deployment-Commit | `0bd57bc7cea737ff7e4f33296838d24d5c67329e` (Branch `master`, Repo `HobbyScripter/webradio-website`, Autor `HobbyScripter`) |
| Aliase | `webradio-weld.vercel.app`, `webradio-ramonoltmann-3017s-projects.vercel.app`, `webradio-git-master-ramonoltmann-3017s-projects.vercel.app` |
| Live-Status | `/api/health`: `status: ok`; `/api/ready`: `status: ready`, `checks.database: ok`; Release-Preflight 26/26 **PASS** (erwartete Origin `https://webradio-weld.vercel.app`) |
| Abweichung | Nur lokale, ignorierte `.env.vercel.production` hat veraltetes `NEXTAUTH_URL` (`https://webradio-website.vercel.app`); die Produktion selbst zeigt die richtige URL. Keine Änderung durchgeführt (Vorschlag unten) |

### 2.1 Geprüfte Produktionsvariablen (17 Variablen, keine Werte ausgegeben)

Quelle: `vercel env ls -e production --project webradio` und `--json` (nur Name, Ziel, Typ, Zeitstempel). Alle Variablen sind `sensitive`/`Secret` und nicht auslesbar, außer `BLOB_WEBHOOK_PUBLIC_KEY` und `BLOB_STORE_ID` (`Config`). `vercel env pull` schreibt für Secrets nur `[SENSITIVE]`-Platzhalter; eine direkte Wertprüfung ist ohne Betreiberzugriff nicht möglich.

| Variable(n) | Vorhanden | Prüfung / Ergebnis |
| --- | --- | --- |
| `NEXTAUTH_URL` | ja (Secret, production; angelegt/aktualisiert vor 68 Tagen) | **PASS (Runtime):** `/api/auth/providers` meldet `signinUrl`/`callbackUrl` mit `https://webradio-weld.vercel.app`; `/api/auth/csrf` setzt `callback-url=https%3A%2F%2Fwebradio-weld.vercel.app`; Preflight 26/26. Direkter Wert nicht lesbar. Abweichung nur in lokaler `.env.vercel.production` (siehe 2.2) |
| `NEXTAUTH_SECRET` | ja (Secret, production; vor 68 Tagen) | **PASS (Präsenz):** vorhanden; Auth-Endpunkte funktionieren (CSRF-Token, Session-Cookies). Wert nicht lesbar; Stärke/Wert **NOT TESTED** |
| `CRON_SECRET` | ja (Secret, production; vor 11 Tagen) | **PASS (Runtime):** POST ohne `Authorization` an `/api/cron/analytics`, `/notifications`, `/news/publish`, `/translations`, `/desktop-cleanup` liefert jeweils **401 UNAUTHORIZED** (bei fehlendem Secret wäre 503 laut `src/lib/cron-auth.ts`). Wert nicht lesbar |
| `DATABASE_URL_POOLED` | ja (Secret, production; vor 68 Tagen) | **PASS (indirekt):** Runtime nutzt nur diese Variable; `/api/ready` bestätigt DB-Zugriff; Live-Rechtsseiten zeigen exakt die in der Produktions-DB `db_b9mag…` gespeicherten Dokumente. Lokale Produktionsdatei hat erwarteten Host `pooled.db.prisma.io` (Pfad `/postgres`). Wert in Vercel nicht lesbar – **NOT TESTED (direkter Wert)** |
| `DIRECT_URL` | ja (Secret, production; vor 68 Tagen) | **PASS (indirekt):** CLI-Wrapper nutzt nur `DIRECT_URL`; lokale `.env.vercel.production` hat Host `db.prisma.io` (Pfad `/postgres`, `sslmode`) und wurde in Phase 3B/3C per Fingerprint als Produktionsziel `red-helmet` verifiziert. Wert in Vercel nicht lesbar – **NOT TESTED (direkter Wert)**. Hinweis: beide DB-URLs sind seit ~68 Tagen unverändert und damit älter als Preview- (09.12.2026), `Back`- (31.12.2026) und Restore-DB (01.01.2027) |
| `DATABASE_URL`, `PRISMA_DATABASE_URL`, `POSTGRES_URL` | ja (Secret, production) | Vorhanden, aber im Produktionsmodus nicht als Laufzeitquelle genutzt (App verlangt `DATABASE_URL_POOLED`, CLI `DIRECT_URL`; kein Fallback). `DATABASE_URL` steht weiter in `REQUIRED_ALWAYS` von `src/lib/env.ts` – vor einer Bereinigung prüfen. Wert und Zuordnung in Vercel sind **NOT TESTED** (Secret nicht lesbar). Keine Änderung |
| `BLOB_READ_WRITE_TOKEN` (Secret), `BLOB_STORE_ID`, `BLOB_WEBHOOK_PUBLIC_KEY` (Config) | ja (production) | Vorhanden; `STORAGE_PROVIDER` ist nicht gesetzt, die Reihenfolge in `src/lib/news/storage.ts` wählt Blob zuerst (Token vorhanden). Optional `STORAGE_PROVIDER=vercel-blob` setzen (Vorschlag, nicht geändert) |
| `DEEPL_API_KEY` | ja (Secret, production) | Vorhanden; `DEEPL_API_URL`/`DEEPL_PRICE_PER_MILLION_EUR` fehlen → Code-Defaults, optional |
| `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_CLIENT_ID`, `GITHUB_INSTALLATION_ID`, `GITHUB_WEBHOOK_SECRET` | ja (Secret, production) | Vorhanden (GitHub-App-Kernkonfiguration); `GITHUB_CLIENT_SECRET` und `GITHUB_TOKEN` fehlen (optionale Zusatzvariablen laut `.env.example`/`env.ts`; GitHub-App-Installation existiert in der DB) |
| `LEGAL_*` (21 Variablen: 16 Pflicht, 5 optional) | **nein** (keine in production) | **Blocker:** `getLegalDetails().complete=false`; alle drei Rechtsseiten senden live `noindex, nofollow`; ohne veröffentlichte DB-Fassung würde ein Hinweis auf fehlende Angaben erscheinen. Werte müssen vom Betreiber geliefert und die DB-Texte danach rechtlich geprüft/veröffentlicht werden (siehe §5) |
| `EMAIL_*` (7) inkl. `RESEND_API_KEY` | **nein** | `EMAIL_DELIVERY_ENABLED` fehlt → E-Mail-Versand ist pausiert (Code-Standard); im Datenschutz-Code-Template berücksichtigt, in der veröffentlichten DB-Fassung fehlerhaft (Platzhalter) |
| `CONTACT_FORM_ENABLED`, `REGISTRATION_ENABLED`, `NEXT_PUBLIC_SITE_URL` | **nein** | Kontaktformular aus (`true` erforderlich); Registrierung standardmäßig an (`!== "false"`); ohne `NEXT_PUBLIC_SITE_URL` werden keine kanonischen/OG-URLs und keine Sitemap-URLs erzeugt. Betreiberentscheidung, keine Änderung |
| Test-/Bootstrap-/Translations-Variablen | nein | Erwartet (nicht für Laufzeit erforderlich); keine Auffälligkeit |

### 2.2 Abweichung und Änderungsvorschläge (nichts geändert)

1. **Lokale `.env.vercel.production`:** `NEXTAUTH_URL` zeigt auf `https://webradio-website.vercel.app` statt `https://webradio-weld.vercel.app`. Auswirkung: lokale Skripte/Tools mit dieser Datei verwenden die falsche Origin (z. B. lokale Auth-/Origin-Prüfungen); die Produktion ist nicht betroffen (Runtime bestätigt richtige Origin). Der Migrate-Wrapper nutzt aus dieser Datei nur `DIRECT_URL`. **Vorschlag:** Lokale Datei nach Betreiberfreigabe auf `NEXTAUTH_URL=https://webradio-weld.vercel.app` korrigieren; nicht als Deploy-/Produktionsquelle für Auth verwenden.
2. **`LEGAL_*` fehlen:** Nach Lieferung der Betreiberdaten in Production setzen (16 Pflichtfelder: Anbietername, Straße/Hausnummer, PLZ, Ort, Land, E-Mail, Verantwortliche/r für Inhalt, Hosting-Anbieter/-Region, Datenbank-Anbieter/-Region, E-Mail-Anbieter, Aufbewahrung Sitzungen/Audit/Rate-Limit, Aufsichtsbehörde; 5 optional: Telefon, Vertretung, Registergericht/-nummer, USt-ID). Allein das Setzen der Variablen behebt die veröffentlichten DB-Platzhalter nicht.
3. **E-Mail/Kontakt/Registrierung:** Entscheiden, ob E-Mail-Versand und Kontaktformular aktiviert werden sollen (dann `EMAIL_DELIVERY_ENABLED=true`, Absender-/Server-Variablen, `CONTACT_FORM_ENABLED=true`) und ob Registrierung offen bleiben soll; Datenschutztext danach freigeben.
4. **DB-Variablen:** `DATABASE_URL_POOLED`/`DIRECT_URL` einmal im Vercel-Dashboard oder per CLI mit Fingerprint gegen Produktion bestätigen (Werte sind Secrets); danach über Bereinigung der redundanten `DATABASE_URL`/`PRISMA_DATABASE_URL`/`POSTGRES_URL` entscheiden. Keine Änderung in Phase 3D.
5. **Optional:** `STORAGE_PROVIDER=vercel-blob` setzen; `NEXT_PUBLIC_SITE_URL=https://webradio-weld.vercel.app` setzen, damit Kanonical-/OG-/Sitemap-URLs erscheinen; keine Änderung in Phase 3D.
6. **Secrets:** `NEXTAUTH_SECRET`, `CRON_SECRET` und DB-URLs nur auf Präsenz/Runtime geprüft; Werte und Stärke nicht ausgegeben/nicht getestet. Keine Rotation und keine Änderung.

## 3. Migration 27 – `20261227T1611_download_events`

**Status:** Prüfung **PASS**; Ausführung **BLOCKED** (G-07 rechtliche Freigabe, G-08 ausdrückliche Freigabe Migration 27, Wartungsfenster). **Nicht ausgeführt**; Produktions-Ledger unverändert 26, Marker `cc5b2ad5…` / `3916f444…`, 80 Tabellen, `DownloadEvent` fehlt.

| Merkmal | Wert |
| --- | --- |
| Migration / Vertrag | `20261227T1611_download_events`; `cc5b2ad5e684fd04da445a39fa94079e55458e5739caf1ec25ad570dc29bb523` → `54dabe3531cee8f15f34ce593176264e14e7db1cefb19c84bcd12f75ad99a33f`; Hash `51168ab242ceb998a569df00c930eb731f86944bd45dce5782e11971ca18bfdf`; erstellt `2026-12-27T16:11:04.098Z` |
| Operationen | **5, alle additiv:** 1× `createTable` `public."DownloadEvent"`, 4× `createIndex`; jeweils Pre-/Postcheck vorhanden; kein Down-Skript |
| Schema | `DownloadEvent` mit **17 Spalten** (alle `NOT NULL`): `id` (PK), `occurredAt`, `releaseTag`, `releaseChannel`, `githubAssetId` (`int8`), `assetId`, `fileName`, `platform`, `format`, `entrySource`, `entryPoint` sowie die 6 später zu entfernenden Spalten `browser`, `browserVersion`, `countryCode`, `deviceClass`, `os`, `referrerHost`; 4 Indizes auf `occurredAt`, `releaseTag`, `githubAssetId`, `entrySource`; keine Änderung bestehender Tabellen |
| Zielzustand | Ledger 27, Marker `54dabe35…`, 81 öffentliche Tabellen, `DownloadEvent` mit 17 Spalten und 4 Indizes |
| Produktionsstand | Ledger 26 (26 Einträge, letzter `20261218T2005_desktop_account_linking`, `created_at 2026-12-21T14:49:38.285Z`); `DownloadEvent` existiert nicht |

### 3.1 Kompatibilität, Reihenfolge und Ausfallzeit

- **Aktueller Produktionscode (`0bd57bc…`) ist kompatibel:** Er enthält weder `src/lib/download-tracking.ts` noch `DownloadEvent`-Zugriffe (Git-Grep in `origin/master` leer); Download-Anfragen werden nur aggregiert erfasst. Die neue Tabelle bleibt für ihn ungenutzt.
- **PR #14 benötigt Migration 27 vor dem Deployment:** Die Download-Route ruft `recordDownloadEvent` in `Promise.allSettled` auf (ein Fehler blockiert die Weiterleitung nicht); ohne Tabelle würden Ereignisse still nicht gespeichert. Wichtiger: `cleanupAnalyticsRetention()` löscht auch `DownloadEvent`-Zeilen; ohne Tabelle würde die Retention-Bereinigung im Cron-Lauf fehlschlagen. Deshalb gilt: **zuerst Migration 27, danach Deployment des PR-Codes** (Deployment selbst nicht Teil dieser Phase).
- **Deployment-Reihenfolge (Plan):** (1) Frische read-only-Vorprüfung von Ledger/Marker/PITR-Fenster und Verbindungsfingerprint; (2) Migration 27 über den Wrapper mit `--to 20261227T1611_download_events` und `DB_EXPECT_FINGERPRINT` (Wrapper verweigert Zielprüfung ohne Fingerprint; `DIRECT_URL` ist Pflicht); (3) Verifikation Ledger 27/Marker `54dabe35…`/81 Tabellen/17 Spalten/4 Indizes; (4) Deployment PR #14 (separate Freigabe); (5) Smoke-Tests; (6) Migration 28 erst später nach separater Freigabe.
- **Ausfallzeit:** Keine Ausfallzeit erwartet. `CREATE TABLE` und `CREATE INDEX` betreffen ausschließlich die neue, leere Tabelle; bestehende Tabellen werden nicht gesperrt, ein Backfill findet nicht statt. Der Wrapper setzt standardmäßig `lock_timeout = 3000 ms` (`src/lib/db-cli-options.ts`), sodass eine blockierte Sperre abbricht statt zu warten; die Migration läuft in einer Transaktion (bei Fehler Rollback). Ein kurzes Wartungsfenster bleibt aus Freigabe-/Backup-Gründen empfohlen.
- **Rückfallstrategie:** Kein Down-Skript. Da die Änderung additiv ist und der alte Produktionscode `0bd57bc…` sie nicht nutzt, bleibt bei einem App-Rückfall das Schema auf Ledger 27 kompatibel. Falls die Tabelle nach 27 entfernt werden müsste, nur per neuer Vorwärtsmigration (z. B. `DROP TABLE "DownloadEvent"`), sofern keine Daten benötigt werden. PITR nur als Notfall (Datenverlust seit dem Wiederherstellungspunkt).
- **Geprüfte Evidenz:** `migration.ts`, `migration.json`, `ops.json`, Snapshot `54dabe35…`; Phase-3B-Read-only-`--show --to 20261227T1611_download_events` zeigte genau 1 Migration; Phase 2/2G-Tests decken Fresh/Upgrade und Wrapper ab.

## 4. Migration 28 – `20261229T1457_minimize_download_events`

**Status:** Prüfung/Dokumentation **PASS**; Ausführung **BLOCKED** (G-09 Datenverlustdokumentation, G-10 separate Datenverlustfreigabe, G-07 rechtliche Freigabe). **Nicht ausgeführt, keine Freigabe erteilt.**

| Merkmal | Wert |
| --- | --- |
| Migration / Vertrag | `20261229T1457_minimize_download_events`; `54dabe35…` → `06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f`; Hash `7fc7daab3b9f5e7207b538959f21e068b14f26109fd7dca304850793d2246049`; erstellt `2026-12-29T14:57:48.989Z` |
| Operationen | **6, alle destruktiv:** `ALTER TABLE "public"."DownloadEvent" DROP COLUMN …` für `browser`, `browserVersion`, `countryCode`, `deviceClass`, `os`, `referrerHost`; je Pre-/Postcheck; kein Down-Skript, keine Kopie |
| Zielzustand | Ledger 28, Marker `06df2836…`, `DownloadEvent` mit 11 Spalten; 4 Indizes + PK unverändert |

### 4.1 Datenverlust und Abhängigkeiten

- **Aktueller Bestand:** `DownloadEvent` existiert in Produktion nicht (0 Zeilen). Nach Migration 27 schreibt der PR-Code ausschließlich die 11 Zielspalten; die 6 Drop-Spalten bleiben bei neuen Zeilen auf ihren Defaults (`'unknown'`, `'XX'`, `''`). In der geplanten Reihenfolge 27 → Deployment 11-Spalten-Code → 28 enthalten die 6 Spalten daher voraussichtlich nur Defaultwerte. **Trotzdem bleibt 28 eine destruktive Schemaänderung mit Policy-Ausnahme:** Sobald irgendein Schreiber (älterer Code, Rollback auf 17-Spalten-Code, manueller Eingriff) individuelle Werte einträgt, werden diese bei 28 unwiderruflich gelöscht.
- **Phase-2G-Simulation (vorhandener Nachweis, nicht erneut ausgeführt):** 1.200 Fixture-Zeilen → 300 Zeilen mit mindestens einem Individualwert; je 300 Nicht-Default-Werte in `browser`, `browserVersion`, `countryCode`, `deviceClass`, `os`; 200 nicht-leere `referrerHost`; **36.345 Bytes** entfernte Nutzlast; alle 1.200 Zeilen und die 11 verbleibenden Spalten blieben erhalten (Retained-Checksum stabil).
- **Code-Abhängigkeiten:** Der PR-Code schreibt/liest nur die 11 Zielspalten (`DownloadEvent`-Modell im Contract); die übrigen Spaltennamen kommen nur in den täglichen Aggregattabellen (`WebsiteDownloadRequestDaily`/`WebsiteDownloadStat`) und Analytics-Abfragen vor, die von Migration 28 nicht verändert werden. `src/lib/__tests__/download-tracking.test.ts` prüft ausdrücklich, dass die 6 Felder nicht geschrieben werden. Kein Produktionscode (`0bd57bc…`) nutzt `DownloadEvent`.
- **Mögliche Datenarchivierung:** Vor 28 könnte eine separate Vorwärtsmigration eine Archivtabelle oder einen Export der 6 Spalten (id + Werte) anlegen. Das widerspricht jedoch dem Zweck der Datenminimierung, verlängert die Speicherung potenziell personenbeziehbarer Merkmale (Browser/Version, OS, Geräteklasse, Land, Referrer), erfordert zusätzliche Retention/Löschung und eine Anpassung von Vertrag/Verify; deshalb **nicht empfohlen**, außer der Betreiber verlangt die Aufbewahrung ausdrücklich.
- **Quantifizierung unmittelbar vor 28 (read-only, Pflicht bei Freigabe):**
  ```sql
  SELECT count(*) AS total_rows,
         count(*) FILTER (WHERE browser <> 'unknown' OR "browserVersion" <> 'unknown'
           OR "countryCode" <> 'XX' OR "deviceClass" <> 'unknown'
           OR os <> 'unknown' OR "referrerHost" <> '') AS rows_with_individual_values
  FROM public."DownloadEvent";
  ```

### 4.2 Bewertung nichtdestruktiver Alternativen

| Alternative | Bewertung |
| --- | --- |
| **A – Spalten dauerhaft belassen (28 nicht ausführen)** | Policy-konform und ohne Datenverlust; Contract/`db verify --strict` passen aber nicht zu Ledger 27 (Marker `54dabe35…`, 17 Spalten) bzw. zum 11-Spalten-Code; Datenminimierung unterbleibt. Laufzeitverhalten des 11-Spalten-Codes gegen 17 Spalten ist nicht getestet (Defaults vorhanden) |
| **B – Verzögertes Aufräumen (empfohlen):** 27 anwenden, 11-Spalten-Code deployen, Beobachtungs-/Retention-Fenster (90 Tage) abwarten, vor 28 obige Prüfung auf 0 Zeilen mit Individualwerten; dann 28 mit Freigabe | Kein Verlust individualisierter Werte zu erwarten, da neuer Code nur Defaults schreibt und die 90-Tage-Bereinigung alte Zeilen löscht; Datenminimierung erreicht; erfordert erneute Freigabe zum Ausführungszeitpunkt |
| **C – Archivieren/Exportieren vor 28** | Erhält Werte, erhöht aber Speicher- und Datenschutzrisiko, braucht eigene Retention, Vertrag/Verify-Anpassung und ist keine Datenminimierung; nur auf ausdrückliche Betreiberanforderung |
| **D – Rückkehr zu 17-Spalten-Modell** | Kein Datenverlust, aber Rücknahme der beschlossenen Datenminimierung und neuer Contract/Snapshot; nicht empfohlen |

**Empfehlung:** Plan A → B → C aus Phase 3C beibehalten und Migration 28 erst nach Beobachtungsfenster, Prüfung „0 Zeilen mit Individualwerten“ und separater Freigabe ausführen; andernfalls bewusst Alternative A wählen. **Keine automatische Freigabe; 28 bleibt gesperrt.**

## 5. Rechtliche Freigabe

**Prüfung am:** `2027-01-01T22:44:53Z` (DB, read-only) und `22:46–22:56Z` (Live-Seiten). **Keine Rechtsfreigabe erteilt oder verändert.**
**Status:** **FAIL** (Qualität der veröffentlichten Texte) / **BLOCKED** (G-07 rechtliche Freigabe und Betreiberentscheidungen). Dies ist keine Rechtsberatung.

### 5.1 Veröffentlichte Rechtsdokumente (Produktionsdatenbank und Live-Website)

| Dokument | Version / Status / veröffentlicht | Umfang | Befund |
| --- | --- | --- | --- |
| `DATENSCHUTZ` | v1, `PUBLISHED`, `2026-10-31T19:06:08.618Z` | 19.854 Zeichen, 401 Zeilen | **18 Platzhalter-Vorkommen (16 Muster)**, u. a. `[Vollständiger Anbietername]`, `[Straße und Hausnummer]`, `[Postleitzahl und Ort]`, `[Land]`, `[Kontakt-E-Mail]`, Hosting-/Datenbank-/E-Mail-Anbieter und Regionen, Speicherdauern (Sitzungen, Audit, Rate-Limit), Analysedienste, `[Name und Anschrift der zuständigen Datenschutzaufsichtsbehörde]`. Die Fußzeile `Verantwortlicher: vercel.com`, `Kontakt: Nicht vorhanden`, `Stand: 31.10.2026` ist Bestandteil des gespeicherten DB-Texts (nicht separat live gerendert). **Kein** Hinweis auf anonyme Reichweitenmessung, Download-Tracking, 90-Tage-Löschung, Desktop-Verknüpfung, Benachrichtigungen oder Werbung; Aufbewahrung nur allgemein |
| `IMPRESSUM` | v1, `PUBLISHED`, `2026-10-31T19:10:15.633Z` | 176 Zeichen, 13 Zeilen | Enthält nur Ramon Oltmann, Anschrift, E-Mail; keine Angaben zu Vertretung/Register/USt-ID/Telefon/Verantwortlich für den Inhalt; rechtliche Prüfung offen |
| `NUTZUNGSBEDINGUNGEN` | v1, `PUBLISHED`, `2026-10-31T18:42:00.926Z` | 12.079 Zeichen, 206 Zeilen | Keine rechtliche Prüfung/Freigabe nachgewiesen |

- Alle drei Dokumente: `requiresConsent = false`; es gibt keine Entwürfe oder archivierten Versionen; `LegalConsent` enthält **0** Zeilen; `PrivacyImpactNote` enthält **0** Zeilen.
- `ContentTranslation`: 66 Zeilen, davon 42 `News`, 12 `Theme`, 12 `Plugin` – **keine** Übersetzungen für Rechtsdokumente.
- **Live-Seiten:** `/de/datenschutz`, `/de/impressum`, `/de/nutzungsbedingungen` liefern HTTP 200 und `noindex, nofollow`; die Datenschutzseite zeigt die Platzhalter und die im DB-Text enthaltene falsche Fußzeile (`Verantwortlicher: vercel.com`, `Kontakt: Nicht vorhanden`) tatsächlich an. Alle 7 Locales (`de, en, nl, fr, es, it, pl`) liefern die Datenschutzseite mit HTTP 200; angezeigt wird jeweils der deutsche Text mit übersetztem Seitentitel, im aktuellen Produktionsdeployment `0bd57bc…` ohne Sprachhinweis. PR #14 enthält einen Sprachhinweis für nicht-deutsche Locales (`legalLanguageNotice`), der aber nicht deployt ist.

### 5.2 Datenschutztext, Download-Tracking und Aufbewahrungsfristen

- **Veröffentlichter Datenschutztext:** 0 Vorkommen von „Download“, „Reichweitenmessung“ oder „90 Tage“; Speicherdauern für Sitzungen, Audit und Rate-Limit sind Platzhalter. Die veröffentlichte v1 ist älter als die aktuellen Funktionen.
- **Code-Fassung (PR #14, nicht veröffentlicht):** `privacySections` in `src/lib/legal.ts` beschreibt Reichweitenmessung/Download-Anfragen (aggregierte Tagesdaten, kein IP/Cookie/Profil, DNT/GPC, Bots ausgeschlossen, 90 Tage Löschung), Desktop-Kontoverknüpfung, Benachrichtigungen, Werbung und Aufbewahrung. Der Validator in `legal-template.ts` blockiert `[...]`-Platzhalter und `vercel.com`-Verantwortlichenangaben. Diese Code-Fassung wird von der veröffentlichten DB-Fassung verdrängt und ist **nicht** veröffentlicht.
- **Tatsächliche Produktionsdaten (22:44:53Z):** `WebsitePageViewDaily` 21 Zeilen (Reichweitenmessung ist bereits aktiv), `WebsiteDownloadRequestDaily` 0, `WebsiteDownloadStat` 0, `DownloadEvent` existiert nicht, `Notification` 3 / `NotificationDelivery` 3. Damit werden bereits heute Reichweiten-Daten verarbeitet, ohne dass die veröffentlichte Datenschutzerklärung dies beschreibt.
- **Aufbewahrung im Code:** `PAGE_VIEW_RETENTION_DAYS = 90` und `DOWNLOAD_REQUEST_RETENTION_DAYS = 90` (`src/lib/analytics/website.ts`); die Bereinigung löscht `WebsitePageViewDaily`, `WebsiteDownloadRequestDaily`, `WebsiteDownloadStat` und (ab Migration 27) `DownloadEvent` nach 90 Tagen. Widerrufene/abgelaufene Desktop-Geräte werden nach 30 Tagen entfernt (`src/lib/desktop/service.ts`); Sitzungen, Audit-Protokolle und Rate-Limit-Zähler sind über `LEGAL_RETENTION_*` bzw. Code-Konfiguration zu bestätigen. Die veröffentlichte Datenschutzerklärung nennt diese Fristen nicht.

### 5.3 Abweichungen zwischen Datenbank, Code und Live-Website

| Punkt | Datenbank (live) | Code (PR #14) |
| --- | --- | --- |
| Datenschutzfassung | v1 vom 31.10.2026, Platzhalter, falscher Verantwortlicher | Aktualisierte Vorlage mit Analytics/Download/Desktop/Benachrichtigungen, 90-Tage-Fristen, Validator |
| Verantwortlichenangaben | Platzhalter, DB-Fußzeile `vercel.com`/`Nicht vorhanden` | Erwartet `LEGAL_*`-Variablen (16 Pflichtfelder); in Production **0 von 21** gesetzt |
| Aufbewahrungsfristen | Platzhalter/allgemein | 90 Tage Analytics/Downloads, 30 Tage Desktop; Sitzungen/Audit/Rate-Limit über `LEGAL_*` |
| Sprachen | Nur Deutsch; alle 7 Locales zeigen Deutsch | Sprachhinweis für nicht-deutsche Locales vorgesehen, nicht deployt |
| Veröffentlichung | DB-Fassung hat Vorrang und wird angezeigt | Kein Automatismus; neue Version muss geprüft und über Admin veröffentlicht werden |

### 5.4 Erforderliche Betreiberentscheidungen (G-07 bleibt BLOCKED)

1. **Betreiberdaten liefern:** vollständiger Anbietername, ladungsfähige Anschrift, Kontakt-E-Mail, Verantwortliche/r für den Inhalt, Hosting-/Datenbank-/E-Mail-Anbieter und Regionen, zuständige Aufsichtsbehörde, Aufbewahrungsdauern; danach `LEGAL_*` setzen und die drei Dokumente in einer neuen, geprüften Version veröffentlichen (Platzhalter und `vercel.com`-Fußzeile entfernen).
2. **Aufbewahrungsfristen bestätigen:** insbesondere 90 Tage für Analytics/Download-Ereignisse und Benachrichtigungen, 30 Tage für widerrufene Desktop-Geräte sowie Sitzungen, Audit-Protokolle und Rate-Limit-Zähler; Abweichungen zwischen Code und Text beseitigen.
3. **Reichweitenmessung/Download-Tracking rechtlich bewerten:** Rechtsgrundlage (Code nennt Art. 6 Abs. 1 lit. f DSGVO, keine Cookies/Profile, DNT/GPC), Erforderlichkeit der 90-Tage-Frist und der 11 Event-Spalten; vor Migration 27/28 abschließen.
4. **Sprachversionen:** geprüfte Übersetzungen veröffentlichen oder ausdrücklich auf Deutsch beschränken (Sprachhinweis in PR #14); fremdsprachige Rechtstexte brauchen eigene Prüfung.
5. **Funktionsschalter:** E-Mail-Versand (derzeit pausiert), Kontaktformular (derzeit aus), Registrierung (derzeit an) und Impressumspflichten (Telefon/Register/USt-ID/Inhaltsverantwortlicher) entscheiden und im Text abbilden.
6. **Schriftliche Rechtsfreigabe** der tatsächlich veröffentlichten Fassungen durch Betreiber/qualifizierte Rechtsprüfung; bis dahin bleibt G-07 BLOCKED.

## 6. Backup- und Restore-Status

**Prüfung am:** `2027-01-01T22:50–22:54Z` (read-only). **Status: PASS** (mit Free-Plan-Grenzen); in Phase 3D wurde kein neuer Restore durchgeführt.

| Punkt | Ergebnis |
| --- | --- |
| PITR-Fenster Produktion (`db_b9magldc7xq03rr09bpksy3y`, `red-helmet`) | `availableOnPlan: true`; Fenster `2027-01-01T10:53:09.670Z` – `2027-01-01T22:43:09.670Z` (12 Stunden) |
| Prisma-Backup-IDs (`backup list`) | `items: []`, `count: 0`, `retentionDays: 0`, `hasMore: false` – der Free-Plan stellt keine täglichen Backup-IDs bereit (Ursache in Phase 3C geklärt) |
| WAL-G-Backups (`ppg.backup_info('json')`) | **309** Backups: 6 `full`, 33 `diff`, 270 `incr`; **0 Fehler**; letztes Full `20261227-173603F`; letztes Inkrement `20261227-173603F_20270101-203603I` |
| Archiver (`ppg.diagnostics()`) | `archive_mode: on`, `archived_count: 1033`, `failed_count: 0`, `status: caught_up`, zuletzt archiviert `2027-01-01 21:48:36.254167+00`, `segments_behind: 1`; letzter Backup-Lauf `succeeded` (`incr`, Exit-Code 0) |
| Restore-Nachweis (Phase 3C) | PITR-Restore in neue, isolierte DB `phase3c-restore-test` (`db_c9yn…`) mit Zielzeit `2027-01-01T21:38:30.010Z`; Status `ready`; Verifikation: 80 Tabellen, 2 Views, 820 Spalten, Ledger 26, Marker `cc5b2ad5…`/`3916f444…`, Contract 26, 8.248 Zeilen in allen 80 Tabellen identisch, `DownloadEvent` fehlt, PG 17.2; einzige Schemaabweichung Extension `prisma_postgres` 0.5.0 statt 0.4.0; Inhaltsabgleich: 82 von 83 Tabellen identisch, einzige Abweichung `GitHubAppInstallation` (zwei Zeitstempel durch Live-Schreibvorgang nach Zielzeit) |
| Restore-DB aktuell | `ready`, 1 Standardverbindung, keine laufende Tests/Prüfungen, 18,25 MiB; temporäre Prüfverbindungen entfernt (siehe §1) |
| Produktionsdatenbank aktuell | PostgreSQL 17.2, 80 Tabellen, Ledger **26**, Marker `cc5b2ad5…`/`3916f444…`, `DownloadEvent` fehlt, Größe 18,25 MiB (ca. 8.250 Zeilen laut Statistikschätzung); unverändert |
| Grenzen | Free-Plan: nur 12 h PITR, keine täglichen Backups; RPO bis ca. 10 Minuten (neueste wählbare Zeit ca. 10 min vor jetzt); ältere Stände als 12 h nicht wiederherstellbar; Plan-Upgrade (7 Tage tägliche Backups, längeres PITR) ist Betreiberentscheidung; Runbook `docs/PRISMA_POSTGRES_RESTORE_RUNBOOK.md` formal noch nicht freigegeben |

## 7. Pull Request #14

**Prüfung am:** `2027-01-01T22:37–22:56Z` (GitHub API, lokaler Git-Diff, CI). **Status:** Review **PASS**, CI für `4fc375a` **PASS**, Merge **BLOCKED** (Draft; Freigaben fehlen); **kein Merge, kein Force-Push, kein Produktionsdeployment**.

| Merkmal | Wert |
| --- | --- |
| PR | #14, `state: open`, `draft: true`, Basis `master`, Head `feature/phase1b-rbac` – https://github.com/HobbyScripter/webradio-website/pull/14 |
| Stand bei Prüfung | Head `4fc375a7d2d730ed5c65154a30f9775bba57c475`; `mergeable: true`, `mergeable_state: clean`, `behind_by: 0`, `ahead_by: 12`; Basis-Merge `0bd57bc…` = aktueller `origin/master` |
| Stand nach CI-Lauf für `f566439` | Head `f566439495876a45d3d5a52c1c6da85f6cde9515`; 13 Commits, 333 Dateien; `draft: true`, `mergeable: true`, `mergeable_state: clean`; PR-Beschreibung aktualisiert; nachfolgende reine Doku-Korrekturen ändern keinen Code |
| Umfang | 332 Dateien, +94.498 / −7.921 Zeilen (GitHub und lokaler Diff identisch): 238 geändert, 93 neu, 1 gelöscht (`src/lib/auth-middleware.ts`); 56 Dokumentationsdateien |
| Kategorien | `src/app` 142, `src/lib` 68, `docs` 56, `src/components` 37, `src/i18n` 10, `migrations/app` 7, `migrations/snapshots` 4, `prisma` 3, je 1 `src/test-support`, `src/proxy.ts`, `scripts`, `ROADMAP.md`, `.gitignore` |
| Binärdateien | Nur bestehende Screenshot-Bilder unter `docs/screenshots/`; keine ausführbaren Artefakte, keine `.env`-Dateien; einzig getrackte Env-Datei ist `.env.example`; `.env*` sind über `.gitignore:75` ignoriert |
| Auffällige Pfade | Keine (`node_modules`, `.next`, Logs, temporäre Dateien, Schlüssel/Zertifikate, Testartefakte: 0 Treffer) |
| Secret-Scan | 332 Dateien gegen 13 Secret-Werte aus `.env*`, Prisma-Auth und GitHub-Token-Umgebung sowie Token-/Private-Key-Muster: **0 Treffer** |
| Commit-Historie | 12 Commits seit `0bd57bc`: 9 ältere Branch-Commits `10c7240`, `4986825`, `1d851d8`, `7f14c17`, `8b55432`, `93c95ba`, `afe2f39`, `cd6497e`, `2738fdb`; danach `2366da6` (Phase-2-Härtung, Migration 28, Docs), `0eaa939` (Phase-3C-Bericht), `4fc375a` (CI-/Inhaltsnachweis, Historienbanner), `f566439` (Phase-3D-Bericht, nur Markdown). Arbeitsbaum sauber; nachfolgende Doku-Korrekturen ändern keinen Code |
| CI | Lauf `53214093550` für `f566439` (Phase-3D-Bericht): **success**, 5/5 Jobs (Lint, Type Check, Unit Tests, Integration (PostgreSQL), Build); Vercel Preview Comments success. Zuvor: `53208073810` für `4fc375a` und `53206894675` für `0eaa939`, jeweils 5/5 success. Nachfolgende reine Doku-Korrekturen ändern keinen Code |
| Dokumentation | Phase-3D-Bericht ergänzt; PR-Beschreibung per API aktualisiert (Titel `feat: Phase-2-Härtung, Migration 27/28 und Phase-3D-Production-Readiness`, Phase-3D-Bericht, Doku-Links); PR bleibt Draft, solange G-07 bis G-10 und Betreiberentscheidungen offen sind |

**Bewertung:** Keine Merge-Konflikte, keine Secrets, keine unvollständigen oder verdächtigen Dateien festgestellt. Die PR ist technisch bereit für die abschließende Freigabe, aber bewusst Draft; ein Merge oder Deployment ist ohne die offenen Freigaben nicht zulässig.

## 8. Testresultate

**Lokal am 2027-01-01 (Code unverändert auf `4fc375a…`):**

| Prüfung | Ergebnis | Details |
| --- | --- | --- |
| `npm run lint` | **PASS** | Exit 0, 0 Fehler, 13 Warnungen (bestehend) |
| `npm run type-check` | **PASS** | Exit 0 |
| `npm test` | **PASS** | 133 Suiten, 1.594 Tests bestanden, 0 fehlgeschlagen (20,3 s) |
| `npm run i18n:audit` | **PASS** | Exit 0 (bestehende „to migrate“-Liste unverändert) |
| Release-Preflight `node scripts/release-preflight.mjs https://webradio-weld.vercel.app --expect-origin https://webradio-weld.vercel.app` | **PASS** | 26/26 Checks (Auth-Origin, Health, Ready inkl. Datenbank, Security-Header), read-only |
| Secret-Scan PR-Diff | **PASS** | 332 Dateien, 13 Secret-Werte + Token-/Private-Key-Muster, 0 Treffer |
| `npm run test:integration` (lokal) | **NOT TESTED** | Kein lokaler PostgreSQL-Listener/Docker-Daemon; Runner blockiert Nicht-Loopback-Ziele. CI-Job „Integration (PostgreSQL)“ deckt die Suite ab |
| `npm run build` (lokal) | **NOT TESTED** (bekannter Umgebungsfehler) | Lokal scheitert Turbopack am `node_modules`-Symlink außerhalb des Worktree-Roots (Phase 3C); kein Codefehler. CI-Job „Build“ deckt den Build ab |
| GitHub-CI | **PASS** | Lauf `53214093550` (Commit `f566439`, Phase-3D-Bericht): 5/5 Jobs success (Lint, Type Check, Unit Tests, Integration (PostgreSQL), Build); Vercel Preview Comments success; zuvor `53208073810` (Commit `4fc375a`) und `53206894675` (Commit `0eaa939`): jeweils 5/5 success. Nachfolgende reine Doku-Korrekturen ändern keinen Code |

## 9. Gates, offene Entscheidungen und nächste Schritte

**Gate-Nummerierung wie im Phase-3C-Bericht.** **Produktionsmigration bleibt BLOCKED; PR #14 bleibt Draft.**

| Gate | Status | Beleg / offener Punkt |
| --- | --- | --- |
| G-01 Produktionsdatenbank eindeutig identifiziert | **PASS** | `db_b9magldc7xq03rr09bpksy3y` (`red-helmet`), Ledger 26, Marker `cc5b2ad5…`, 80 Tabellen; Live-Seiten zeigen Produktionsdaten |
| G-02 Migrationsledger | **PASS** | 26 Einträge, letzter `20261218T2005_desktop_account_linking` vom `2026-12-21T14:49:38.285Z`, konsistent |
| G-03 Backup/Recovery nachweislich vorhanden | **PASS (Free-Plan-Grenzen)** | 309 WAL-G-Backups, 0 Fehler; PITR 12 h; keine täglichen Backup-IDs |
| G-04 Restore getestet | **PASS** | Isolierter PITR-Restore `phase3c-restore-test`, verifiziert (82/83 Tabellen inhaltsgleich, 1 erwartete Live-Abweichung) |
| G-05 Wiederherstellungs-/Notfallplan | **PASS (Runbook) / BLOCKED (formale Freigabe)** | `docs/PRISMA_POSTGRES_RESTORE_RUNBOOK.md` erstellt und durch Restore belegt; Betreiberfreigabe/Notfallkontakte offen |
| G-06 Vercel-Umgebung/Commit | **PASS (read-only)** | Deployment `dpl_66d…` = Commit `0bd57bc…`; Live-Origin korrekt; 17 Production-Variablen vorhanden; Abweichung nur lokale `.env.vercel.production` (`NEXTAUTH_URL`), Änderungsvorschlag dokumentiert |
| G-07 Rechtliche Freigabe | **BLOCKED** | Published `DATENSCHUTZ` v1 mit 18 Platzhaltern, falschem Verantwortlichen, fehlendem Tracking-Hinweis; `LEGAL_*` fehlen; Betreiberdaten/Rechtsprüfung nötig (§5) |
| G-08 Ausdrückliche Freigabe Migration 27 | **BLOCKED** | Keine Freigabe erteilt; Wartungsfenster und frische Vorprüfung offen; Freigabe nur nach G-07 |
| G-09 Datenverlust dokumentiert (28) | **BLOCKED** | Aktuell 0 Zeilen; konkrete Zahl mit Individualwerten erst nach 27/Deployment messbar; Prüf-SQL dokumentiert (§4.1) |
| G-10 Separate Datenverlustfreigabe (28) | **BLOCKED** | Keine Freigabe; Policy-Ausnahme erforderlich; Migration 28 bleibt gesperrt |

**Offene Betreiberentscheidungen und Änderungsvorschläge:**

1. **Restore-Testdatenbank:** Löschen (empfohlen) oder befristet aufbewahren; schriftliche Freigabe nach §1. Keine Löschung ohne Freigabe.
2. **Rechtliche Freigabe:** Betreiberdaten angeben, Retention bestätigen, Tracking/Download-Tracking rechtlich bewerten, Sprachversionen und Funktionsschalter entscheiden, neue geprüfte Rechtstexte veröffentlichen und schriftlich freigeben (§5.4).
3. **Vercel-Variablen:** `LEGAL_*` nach Datenlieferung ergänzen; E-Mail-/Kontakt-/Registrierungsschalter und optional `NEXT_PUBLIC_SITE_URL`/`STORAGE_PROVIDER` entscheiden; DB-URL-Zuordnung einmal im Dashboard bestätigen und über Bereinigung der Legacy-DB-Variablen entscheiden. Keine Änderung in Phase 3D.
4. **Lokale `.env.vercel.production`:** `NEXTAUTH_URL` auf `https://webradio-weld.vercel.app` korrigieren (nur lokale Datei; Vorschlag).
5. **Runbook/Backups:** Formale Freigabe des Runbooks/Notfallkontakte; optional Plan-Upgrade für tägliche Backups/längeres PITR.
6. **Reihenfolge nach Freigaben:** frische Vorprüfung → Migration 27 (G-08) → Verifikation → Deployment PR #14 → Smoke/Beobachtung → Prüfung auf 0 Zeilen mit Individualwerten → Migration 28 (G-09/G-10) → Smoke/Monitoring → PR-Merge (separate Entscheidung). Nichts davon wurde in Phase 3D ausgeführt.

## 10. Arbeitsgrenzen, Nachweise und Bereinigung

- **Keine Produktionsmigration:** Ledger 26, Marker `cc5b2ad5…`, 80 Tabellen, `DownloadEvent` fehlt (22:54:39Z). **Kein Produktionsdeployment:** Produktionsdeployment unverändert `dpl_66dLSbzLJgERsjpL4AJ9jDXRgj5V` (Commit `0bd57bc…`). **Keine Löschung** der Restore-DB. **Keine Änderung** von Vercel-Variablen, Secrets, Rechtstexten oder lokalen Env-Dateien. **Kein Merge, kein Force-Push.** Desktop-Repository und andere Worktrees nicht verändert; einzige Projektänderung ist dieser Bericht.
- **Read-only-Nachweise:** Produktions- und Restore-DB-Abfragen mit `default_transaction_read_only=on`, `statement_timeout`, `lock_timeout`; temporäre Prisma-Verbindungen nach der Prüfung per API entfernt (HTTP 204); keine Zugangsdaten in Ausgaben, Logs oder Bericht. Temporäre Prüf-Skripte und Dateien unter `/tmp/p3d_*` werden nach Abschluss gelöscht.
- **Messzeitpunkte (UTC):** PR/Remote 22:37Z; Vercel/Deployment 22:46–22:56Z; Live-Checks 22:46–22:56Z; Rechtsdokumente DB 22:44:53Z; Restore-DB 22:50:22Z; PITR/Backup-Liste ~22:53Z; WAL-G/Produktionsstand 22:54:39Z; lokale Tests 22:55–22:58Z.

## 11. Dokumentationsindex (Phase 2, Phase 3 und Betrieb)

Alle Berichte liegen unter `docs/`; Links sind relativ zu diesem Bericht. Die PR-Beschreibung verlinkt diesen Bericht und die Kernberichte der Produktionsvorbereitung.

**Phase 2 (Härtung, Audits, Korrekturen, Abnahme):**

- [PHASE2_REPORT.md](PHASE2_REPORT.md) – Phase-2-Gesamtbericht
- [PHASE2A_CORRECTION_REPORT.md](PHASE2A_CORRECTION_REPORT.md) – Phase 2A Korrekturen
- [PHASE2B_AUDIT_REPORT.md](PHASE2B_AUDIT_REPORT.md) – Phase 2B Audit
- [PHASE2C_CORRECTION_REPORT.md](PHASE2C_CORRECTION_REPORT.md) – Phase 2C Korrekturen
- [PHASE2D_AUDIT_REPORT.md](PHASE2D_AUDIT_REPORT.md) – Phase 2D Audit
- [PHASE2E_TECHNICAL_ACCEPTANCE.md](PHASE2E_TECHNICAL_ACCEPTANCE.md) – Phase 2E technische Abnahme
- [PHASE2F_SECURITY_CORRECTION_REPORT.md](PHASE2F_SECURITY_CORRECTION_REPORT.md) – Phase 2F Sicherheitskorrekturen
- [PHASE2F_REACCEPTANCE_REPORT.md](PHASE2F_REACCEPTANCE_REPORT.md) – Phase 2F Nachabnahme
- [PHASE2G_MEGA_ACCEPTANCE_REPORT.md](PHASE2G_MEGA_ACCEPTANCE_REPORT.md) – Phase 2G Mega-Abnahme (inkl. Migration-28-Simulation)
- [PHASE2G_PRODUCTION_MIGRATION_PREFLIGHT.md](PHASE2G_PRODUCTION_MIGRATION_PREFLIGHT.md) – Phase 2G Produktionsmigrations-Preflight
- [PHASE2G_RESTFINDINGS_REPORT.md](PHASE2G_RESTFINDINGS_REPORT.md) – Phase 2G Rest-Befunde
- [PHASE2G_SECURITY_REACCEPTANCE.md](PHASE2G_SECURITY_REACCEPTANCE.md) – Phase 2G Sicherheits-Nachabnahme
- [PHASE2G_TECHNICAL_ACCEPTANCE.md](PHASE2G_TECHNICAL_ACCEPTANCE.md) – Phase 2G technische Abnahme
- [MEGA_PHASE_ACCEPTANCE_REPORT.md](MEGA_PHASE_ACCEPTANCE_REPORT.md) – Mega-Phasen-Abnahme

**Phase 3 (Produktionsvorbereitung, Migration, Freigabe):**

- [PHASE3A_PRODUCTION_MIGRATION_PLAN.md](PHASE3A_PRODUCTION_MIGRATION_PLAN.md) – Phase 3A Produktionsmigrationsplan, Gates G-01 bis G-10, Runbook-Bezug
- [PHASE3B_PRODUCTION_DATABASE_MERGE_REPORT.md](PHASE3B_PRODUCTION_DATABASE_MERGE_REPORT.md) – Phase 3B Produktions-DB-Zusammenführung und Read-only-Preflight
- [PHASE3C_BLOCKER_RESOLUTION_AND_GITHUB_PR_REPORT.md](PHASE3C_BLOCKER_RESOLUTION_AND_GITHUB_PR_REPORT.md) – Phase 3C Blocker-Auflösung, Restore-Test, Abweichungsprüfung, PR #14
- **PHASE3D_PRODUCTION_READINESS_REPORT.md** – dieser Bericht (Phase 3D Production Readiness & PR Finalization)

**Weitere bestehende Phasenberichte (ältere Zyklen, zur Vollständigkeit):** [PHASE3_REPORT.md](PHASE3_REPORT.md), [PHASE3_5_REPORT.md](PHASE3_5_REPORT.md).

**Zugehörige Betriebs-, Rechts- und Sicherheitsdokumente:**

- [PRISMA_POSTGRES_RESTORE_RUNBOOK.md](PRISMA_POSTGRES_RESTORE_RUNBOOK.md) – PITR-/Restore-Runbook (Phase 3C, formal noch freizugeben)
- [DISASTER_RECOVERY_GUIDE.md](DISASTER_RECOVERY_GUIDE.md) – Notfall-/Wiederherstellungsleitfaden
- [LEGAL_LAUNCH_CHECKLIST.md](LEGAL_LAUNCH_CHECKLIST.md) – rechtliche Launch-Checkliste
- [LEGAL_DESKTOP_ACCOUNT_LINKING_REVIEW.md](LEGAL_DESKTOP_ACCOUNT_LINKING_REVIEW.md) – rechtliche Prüfung Desktop-Kontoverknüpfung
- [PRODUCTION_MIGRATION_PLAN.md](PRODUCTION_MIGRATION_PLAN.md) – früherer Produktionsmigrationsplan
- [PRODUCTION_MIGRATION_PREFLIGHT_REPORT.md](PRODUCTION_MIGRATION_PREFLIGHT_REPORT.md) und [PRODUCTION_MIGRATION_PREFLIGHT_REPORT_20261127.md](PRODUCTION_MIGRATION_PREFLIGHT_REPORT_20261127.md) – Preflight-Berichte
- [PRODUCTION_MIGRATION_EXECUTION_REPORT.md](PRODUCTION_MIGRATION_EXECUTION_REPORT.md) – Ausführungsbericht der früheren Migrationen
- [PREVIEW_DATABASE_SEPARATION.md](PREVIEW_DATABASE_SEPARATION.md) – Trennung Vorschau-/Produktionsdatenbank
- [DEPLOYMENT.md](DEPLOYMENT.md) – Deployment-Leitfaden
- [DOWNLOAD_SYSTEM.md](DOWNLOAD_SYSTEM.md) – Download-System
- [ANALYTICS.md](ANALYTICS.md) – Analytics und Retention
- [TESTING.md](TESTING.md) – Testleitfaden

**Kurzfassung für die Freigabe:** Technik, PR und CI sind geprüft; **PASS** für Restore-Prüfung, Vercel-Runtime, Migration-27-Review, Backup/Restore, PR-Review und Tests. **BLOCKED** bleiben Restore-DB-Löschung (Betreiberfreigabe), rechtliche Freigabe (G-07), Migration 27 (G-08) und Migration 28 (G-09/G-10). **FAIL** ist die Qualität der veröffentlichten Rechtstexte. Direkte Secret-Werte und lokale Integration/Build sind **NOT TESTED**. Der PR #14 bleibt bis zur Klärung Draft; nichts wurde migriert, deployt, gelöscht oder gemergt.
