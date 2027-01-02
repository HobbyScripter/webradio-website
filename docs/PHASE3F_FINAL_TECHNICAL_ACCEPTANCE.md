# Phase 3F – Final Technical Acceptance (PR #14)

**Datum:** 2027-01-02 (UTC)
**PR:** https://github.com/HobbyScripter/webradio-website/pull/14 (Basis `master` `0bd57bc7cea737ff7e4f33296838d24d5c67329e`)
**Geprüfter Stand:** `feature/phase1b-rbac`, Commit `f53cbdcefbb14c8ebb9dadacb261feb2239ba943` (15 Commits)
**Umfang:** vollständiger PR-Diff, Migrationen 27/28, Sicherheitsprüfung, alle lokal verfügbaren Tests, CI-Lauf `53227989340`.
**Hinweis:** Dieser Bericht wird nach dem unabhängigen Read-only-Audit um dessen Ergebnis und etwaige Korrekturen ergänzt.

## Statusübersicht

| Prüfbereich | Status | Kurzbegründung |
| --- | --- | --- |
| 3F.1 Vollständigkeit PR-Diff | **PASS** | 344/344 Dateien inventarisiert (101 A, 242 M, 1 D), Kategorien geprüft, keine fremden Dateien festgestellt, keine Secrets im PR-Diff |
| 3F.2 Migration 27 | **PASS** (statisch) / **WARNING** (Runtime-Test auf Ledger-27-Schema nicht lokal ausgeführt) | 1 Tabelle, 17 Spalten, 4 Indizes, additive Operationen, Vertragssnapshots konsistent; Ausführung in CI auf Ledger 28 getestet, nicht auf Ledger 27 |
| 3F.3 Migration 28 | **PASS** (Bewertung) / **BLOCKED** (Ausführung) | 6 Drops, Datenverlust dokumentiert, Alternativen bewertet, Codekompatibilität geprüft; Ausführung nur nach G-09/G-10 |
| 3F.4 Tests | **PASS** lokal (Lint, Type-Check, Unit, i18n, Build, Contract emit) / **PASS** CI (inkl. Integration/PostgreSQL) / **NOT TESTED** lokal (Integration, `db:verify`, Release-Preflight neuer Build) | CI-Lauf `53227989340` 5/5 success; lokale Grenzen dokumentiert |
| 3F.5 Sicherheit | **PASS** (keine kritischen Befunde im PR-Diff) / **WARNING** (höhere transitive npm-Abhängigkeiten, 0 critical) | Secret-Scan PR-Historie 0 Treffer; Vollhistorie nur Test-/Doku-Beispiele; Auth-/Rate-Limit-/Cleanup-Härtungen geprüft |
| 3F.6 Unabhängiger Audit | **AUSSTEHEND** | Wird nach diesem Bericht einmalig durchgeführt; Ergebnis/Fixes werden hier ergänzt |
| Technische Abnahme | **PASS mit Auflagen** (vorbehaltlich Audit-Ergebnis) | Merge/Deployment/Migration bleiben bis ausdrücklicher Freigabe gesperrt |

## 1. 3F.1 – Vollständigkeit und Zuordnung des PR-Diffs

Stand `f53cbdce` gegen `origin/master` (`0bd57bc`): **344 Dateien**, `+95.434 / −7.956`, 101 neu (`A`), 242 geändert (`M`), 1 gelöscht (`D`: `src/lib/auth-middleware.ts`, ersetzt durch die Phase-1B-RBAC-Middleware).

| Kategorie | Dateien |
| --- | --- |
| `src/app/api/**` (API-Routen/Tests) | 67 |
| `src/app/**` (Seiten, Layouts, Actions) | 77 |
| `src/lib/**` (Bibliotheken/Tests) | 72 |
| `src/components/**` | 37 |
| `src/i18n/**` | 10 |
| `migrations/**` (Migrationen 27/28, Refs, Snapshots) | 11 |
| `prisma/**` (Contract, Schema-Artefakte) | 3 |
| `docs/**` | 62 |
| Sonstige (`.gitignore`, `ROADMAP.md`, `scripts/system-admin-bootstrap.mts`, `src/proxy.ts`, `src/test-support/**`) | 5 |
| davon Testdateien (`__tests__`/`*.test.ts(x)`) | 61 |

Abgedeckte Funktionsbereiche: RBAC und Berechtigungsgrenzen, Authentifizierung/Sessions/Reauthentifizierung, Desktop Account Linking, Administration, News Assistant, Legal Documents (Verwaltung, öffentliche Seiten, Vorlage, Metadaten), Download-System und Migrationen 27/28, API-Sicherheit (Origin, CSRF, Rate-Limits, Cron, Webhooks, Uploads), Internationalisierung (7 Sprachen), Dokumentation, Tests, Deployment-Konfiguration.

- Keine nicht zugehörigen Dateien festgestellt; die einzige Löschung (`auth-middleware.ts`) gehört zur Phase-1B-Ablösung.
- Keine `.env`-Datei, kein Schlüssel/Zertifikat im Diff; nur `.env.example` ist versioniert (Platzhalter).
- Frühere Phasenberichte (2G, 3A–3D) decken die Feature-Implementierung und frühere Audits ab; Phase 3E/3F ergänzt Rechtsvorlage, Retention-Cleanup, Rate-Limit-HMAC, Robots-Guard und Entwürfe.
- **Grenze:** Die Vollständigkeitsprüfung inventarisiert alle 344 Dateien und prüft die kritischen Pfade automatisiert; eine vollständige zeilenweise Zweitprüfung aller 344 Dateien erfolgt durch den unabhängigen Read-only-Audit (Abschnitt 8).

## 2. 3F.2 – Migration 27 `20261227T1611_download_events`

- **Dateien:** `migrations/app/20261227T1611_download_events/{migration.ts,migration.json,ops.json}`; Start-Snapshot `cc5b2ad5…` (Ledger 26), Ziel-Snapshot `54dabe35…` (Ledger 27).
- **Operationen:** 1 `createTable` + 4 `createIndex` (additiv). SHA-256:
  - `migration.ts`: `f3c7171e7b367b3377233175d39c22269d31bb97709416e0817386d6f42cb3d8`
  - `ops.json`: `392db6f5d1858fd8b9bf0bf06fa955463be51570ec78687337cbd21d1078e580`
- **Struktur `public."DownloadEvent"`:** 17 Spalten (`assetId`, `browser`, `browserVersion`, `countryCode`, `deviceClass`, `entryPoint`, `entrySource`, `fileName`, `format`, `githubAssetId`, `id`, `occurredAt`, `os`, `platform`, `referrerHost`, `releaseChannel`, `releaseTag`), Primärschlüssel `id`; 4 Indizes auf `entrySource`, `githubAssetId`, `occurredAt`, `releaseTag`. Alle Nicht-PK-Spalten sind `NOT NULL`; die sechs später zu entfernenden Spalten haben Defaults (`'unknown'`, `'XX'`, `''`), ebenso `entryPoint`, `entrySource`, `format`, `platform`, `releaseChannel`, `assetId` mit Defaults.
- **Vertrag/Schema:** `prisma/contract.prisma` (HEAD) bildet Ledger 28 mit 11 Spalten ab; Snapshot 27 (`54dabe35…`) enthält die 17-Spalten-Fassung. `npm run prisma:contract:emit` erzeugt keine Änderung (`git status --short -- prisma` leer) → Contract-Artefakte konsistent.
- **Anwendungscode:** `recordDownloadEvent` schreibt ausschließlich 11 Spalten (`occurredAt`, `releaseTag`, `releaseChannel`, `githubAssetId`, `assetId`, `fileName`, `platform`, `format`, `entrySource`, `entryPoint`); die sechs Zusatzspalten werden nicht befüllt und erhalten DB-Defaults. Der Aufruf in `/api/downloads/[assetId]` ist Best-Effort (Download-Weiterleitung wird nicht blockiert).
- **Retention:** `cleanupAnalyticsRetention` löscht `DownloadEvent` mit `occurredAt < now − 90 Tage` (zusammen mit `WebsitePageViewDaily`, `WebsiteDownloadRequestDaily`, `WebsiteDownloadStat`), ausgeführt über den Analytics-Retention-Schedule. Auf Ledger 26 existiert die Tabelle noch nicht; der Code ist gegen Vertrag 28 typisiert.
- **Abhängigkeiten:** Download-Route, Analytics-/Download-Auswertungen, Admin-Dashboards, Retention-Cleanup, Download-Tests. Keine Fremdschlüssel auf `DownloadEvent`.
- **Rollback:** Migration 27 ist additiv; ein Rückbau der App auf `master` bleibt mit Ledger 27 schema-kompatibel (alte App kennt die Tabelle nicht). Ein manuelles `DROP TABLE` ist nicht vorgesehen; bei Fehlern gilt Stop + PITR-Restore gemäß Runbook. Kein automatischer Down-Pfad im Migrationsframework.
- **Deployment-Reihenfolge:** Migration 27 **vor** dem neuen Anwendungscode ausführen (`db migrate --to 20261227T1611_download_events`); ohne `--to` würde `db migrate` laut `db migrate --show` beide Migrationen (27 **und** 28) ausführen (siehe Phase-3H-Bericht).
- **WARNING:** Ein Lauf der App gegen ein Ledger-27-Schema (17 Spalten, App schreibt 11) wurde lokal nicht ausgeführt (kein PostgreSQL/Docker); CI wendet beide Migrationen bis Ledger 28 an und testet die App dort. Die Kompatibilität mit Ledger 27 stützt sich auf die `NOT NULL`-Defaults der sechs Zusatzspalten und die expliziten Spaltenlisten des ORM; nach Migration 27 ist ein Smoke-Test der Download-Route einzuplanen.

## 3. 3F.3 – Migration 28 `20261229T1457_minimize_download_events`

- **Dateien:** `migrations/app/20261229T1457_minimize_download_events/{migration.ts,migration.json,ops.json}`; Start `54dabe35…` (27), Ziel `06df2836…` (28). SHA-256:
  - `migration.ts`: `3d0d40441dcf72b4e373302b178a46e8acec8918738476da3e912d19c4c34c88`
  - `ops.json`: `950a400d7e5e9e7e1693fd42e9ad9084d36f88455bcf6e66498c2effecc64bfd`
- **Operationen:** 6 `dropColumn`: `browser`, `browserVersion`, `countryCode`, `deviceClass`, `os`, `referrerHost`.
- **Datenverlust:** Entfernt die sechs Spalten samt Inhalt. Aktueller Produktionsstand: Ledger 26, `DownloadEvent` existiert nicht (0 Zeilen). Nach Migration 27 schreibt der aktuelle Anwendungscode diese sechs Spalten nicht; sie enthalten dann nur Defaults (`XX`, `unknown`, leer). Ein Datenverlust personenbezogener Nutzungsmerkmale entsteht durch die aktuelle App nicht; ein Verlust der Spaltenstruktur ist dennoch destruktiv und nicht rückgängig zu machen (Restore nur über PITR).
- **Alternativen:** (a) Spalten belassen – keine Funktion benötigt sie, aber Schema enthält ungenutzte Felder und `db:verify` gegen Vertrag 28 schlägt fehl; (b) Archivierung/Export vor Drop – verlängert Aufbewahrung potenziell personenbeziehbaremer Metadaten, widerspricht Datenminimierung, nicht empfohlen; (c) separate spätere Migration 28 nach Beobachtung – empfohlen und vorgesehen.
- **Codekompatibilität:** HEAD-Vertrag und Anwendungscode erwarten 11 Spalten; auf einem 17-Spalten-Schema funktionieren Queries/Inserts wegen der Defaults, `db:verify` erwartet jedoch Ledger 28. Nach Migration 28 ist die App vollständig passend.
- **Sichere spätere Ausführung:** Erst nach 90-Tage-Beobachtung ab Deployment von Migration 27 (oder ausdrücklich genehmigter Alternative), erneuter Prüfung des Bestands, Nullprüfung/Default-Prüfung, dokumentiertem Datenverlust, G-09 und separater Freigabe G-10. **Nicht automatisch ausführen**; `db migrate` ohne `--to` ist zu vermeiden (würde 27 und 28 ausführen).
- **Status:** **BLOCKED** (G-09/G-10); nichts ausgeführt oder gelöscht.

## 4. 3F.4 – Tests und Prüfungen

| Prüfung | Status | Ergebnis / Nachweis |
| --- | --- | --- |
| `npm run lint` | **PASS** | 0 Fehler, 13 bestehende Warnungen (u. a. `@typescript-eslint/no-unused-vars`, `@next/next/no-img-element`); keine neuen Fehler |
| `npm run type-check` | **PASS** | `tsc --noEmit` exit 0 |
| `npm test` | **PASS** | 134 Suiten, 1.602 Tests, 0 Fehler (30,4 s lokal, 2027-01-02) |
| `npm run i18n:audit` | **PASS** | Exit 0; 4 bestehende Dateien noch nicht auf Message-Keys migriert (vorbestehend, dokumentiert) |
| Integrationstests / PostgreSQL | **NOT TESTED** lokal / **PASS** CI | Kein lokales Docker/PostgreSQL; CI-Job „Integration (PostgreSQL)“ (Postgres 18.4) success in Run `53227989340`; `npm run db:migrate` + `npm run db:verify` + `npm run test:integration` (22 `*.integration.test.ts`-Dateien) |
| Race-Condition-Tests | **NOT TESTED** lokal / **PASS** CI | `account-credential-race.integration.test.ts` im CI-Integrationslauf |
| S3-Tests | **NOT TESTED** lokal / **PASS** CI | `news-media-s3.integration.test.ts` im CI-Integrationslauf |
| Legal Validator (Produktionsdaten) | **FAIL** (erwarteter Befund) | DATENSCHUTZ v1: 6 Meldungen (Platzhalter + `FOREIGN_RESPONSIBLE`); IMPRESSUM/NUTZUNGSBEDINGUNGEN 0; Phase-3E-Bericht |
| Legal Validator (Entwürfe) | **PASS** | Entwürfe werden wegen Platzhaltern blockiert; Tests für Vorlage/Seiten/Validator grün |
| Prisma Contract emit/verify | **PASS** | `npm run prisma:contract:emit` exit 0, keine Diff-Änderung in `prisma/` |
| Migration Verify (`db:verify`) | **NOT TESTED** lokal / **PASS** CI | Lokal keine DB; CI `db:verify` nach Migrationen bis Ledger 28 success |
| Release Preflight | **PASS** (Produktion, altes Deployment) / **NOT TESTED** (neuer Build) | 26/26 Checks gegen `https://webradio-weld.vercel.app` (Deployment `0bd57bc`); lokaler Preflight gegen neuen Build ohne lokale DB nicht ausgeführt |
| Produktions-Build | **PASS** | lokal `npx next build --webpack` (920 Seiten, Compiled 21,8 s); CI-Job „Build“ success (`npm run build`) |
| `npm audit --audit-level=critical` | **PASS** mit **WARNING** | Exit 0 (keine kritischen Lücken); 44 bekannte Lücken (22 high, 22 moderate, 0 critical), überwiegend transitive Dev-Abhängigkeiten (Prisma-8-RC); CI-Policy prüft nur `critical` |

**CI-Lauf `53227989340`** (Event `pull_request`, Head `f53cbdc`, 2027-01-02T01:13:53Z–01:17:23Z):

| Job | Ergebnis | Abschluss |
| --- | --- | --- |
| Lint | success | 01:15:20Z |
| Type Check | success | 01:15:16Z |
| Unit Tests | success | 01:15:10Z |
| Integration (PostgreSQL) | success | 01:17:22Z |
| Build | success | 01:16:05Z |

## 5. 3F.5 – Sicherheitsprüfung

- **Secrets im PR-Diff/PR-Historie:** Scanner über alle hinzugefügten Zeilen des PR-Diffs und der 15 PR-Commits (`origin/master..HEAD`): 0 Treffer für Private Keys, AWS-Keys, GitHub-Tokens (klassisch/fein), OpenAI-artige Keys, DeepL-Keys, PostgreSQL-URLs mit Zugangsdaten. Keine `.env`-Datei im Diff; `.env.vercel.production` ist lokal und gitignoriert.
- **Vollhistorie (`git log -p --all`):** Einzige jemals versionierte `.env`-Datei ist `.env.example`. Musterfunde ausschließlich in Test-Fixtures/Doku-Beispielen: Platzhalter-Private-Key in `docs/GITHUB_APP_SETUP.md`, AWS-Test-Keys in `src/lib/news/__tests__/storage.test.ts`, GitHub-Token-Fixture in `src/lib/translation/__tests__/providers.test.ts`, PostgreSQL-Beispiel-URLs (`user:pass@`) in Tests/Doku/Restore-Skripten. Keine echten Zugangsdaten festgestellt. Inhalte werden nicht in Berichte/Logs übernommen.
- **Authentifizierung/Rollen:** RBAC- und Session-Härtung aus Phase 1B/2G unverändert; neue Funktionen nutzen bestehende Guards (`requireAdminSession('system.legal.manage')` für Vorlagenerzeugung, `verifyCronRequest` für Wartungsläufe, Admin-Checks). Keine neuen öffentlichen Schreibendpunkte in Phase 3E.
- **Origin/CSRF:** Bestehende strikte Origin-Prüfungen und CSRF-Schutz-Tests unverändert; keine neuen Formendpunkte ohne Guard.
- **Session-Revoke:** Unverändert; der neue Cleanup löscht ausschließlich abgelaufene `Session`-/`AuthToken`-Zeilen (`expiresAt < now`), keine aktiven Sitzungen.
- **Credential-Races:** Atomare Rate-Limit-SQL (`INSERT ... ON CONFLICT DO UPDATE`) unverändert; HMAC-Schlüsselbildung deterministisch; Race-Test in CI success.
- **Rate-Limits:** Neuer HMAC-SHA-256-Schlüssel mit `NEXTAUTH_SECRET` (Production wirft bei fehlendem Secret; Dev-Fallback nur außerhalb Production); abgelaufene Buckets werden bereinigt. Reduziert Offline-Rückführbarkeit von IP-/E-Mail-Kennungen aus DB-Dumps.
- **API-Zugriffe/Cron:** Live-Prüfung des alten Deployments: `/api/cron/{analytics,notifications,news/publish,translations}` ohne Secret → 401; `/api/schedules/*` → 404 (im alten Deployment nicht vorhanden); neue Schedule-Routen sind durch Tests/Cron-Auth abgedeckt.
- **Uploads/Downloads:** S3-/Medienpfade unverändert (CI-S3-Test success); Download-Weiterleitung nur über validierte GitHub-Asset-URLs (Phase 2G/3C), Tracking Best-Effort, DNT/GPC/Bots/Prefetch werden respektiert, keine IP-Speicherung in Analytics.
- **Audit-Logging:** Bestehende Protokollierung ohne Tokens/Passwörter; neue Logs/Antworten enthalten nur Zählerstände und Fehlernamen, keine Kennungen.
- **Datenbankzugriffe:** Keine neuen Roh-SQL-Injektionspfade; Legal-Metadaten lesen nur gecachte/veröffentlichte Inhalte; Cleanup nutzt ORM-Filter. Kein `dangerouslySetInnerHTML`/`eval`/`new Function` in `src` (nur Kommentare, die dessen Nichtverwendung erklären).
- **Bekannte Risiken:** 44 npm-Lücken (22 high/22 moderate, 0 critical, transitive Prisma-8-RC-/Dev-Abhängigkeiten; CI bricht erst bei critical ab); Vercel-Auto-Deploy bei Merge auf `master` (siehe 3G/3H); fehlende formale Notfallkontakte (G-05) und fehlende Rechtsfreigabe (G-07).

## 6. 3F.6 – Unabhängiger Read-only-Audit

**Status:** ausstehend. Der Audit wird nach Abschluss dieses Berichts genau einmal beauftragt (Phase 2G, 3A–3D, aktuelle Implementierung, PR-Diff, Migrationen, CI, offene Risiken). Seine Befunde, Bewertung und die daraus folgenden Korrekturen/Prüfungen werden in diesem Abschnitt nachgetragen; es erfolgt kein zweiter Audit.

## 7. Offene Punkte und Auflagen

1. Unabhängiges Audit durchführen, Befunde bewerten/beheben, Tests wiederholen und Ergebnis hier dokumentieren.
2. G-05: Formale Betreiberfreigabe des Restore-Runbooks und Notfallkontakte bestätigen.
3. G-07: Betreiberangaben/Rechtsprüfung/Veröffentlichungsfreigabe der Rechtstexte.
4. G-08: Freigabe Migration 27 + Wartungsfenster; vorher `db migrate --show --to 20261227T1611_download_events` erneut prüfen.
5. G-09/G-10: Migration 28 separat nach 90-Tage-Beobachtung/Nullprüfung und ausdrücklicher Freigabe.
6. Merge-/Deployment-Kopplung durch Vercel-Auto-Deploy klären und ausdrücklich freigeben (3G/3H).
7. Nach Deployment: Smoke-Test Download-Route auf Ledger-27-Schema sowie Live-Prüfung der neuen Sprachhinweise/`noindex`-Logik.

## 8. Fazit

Der PR-Stand `f53cbdce` ist technisch vollständig, lokal und in CI grün (5/5 Jobs) und weist im PR-Diff keine Secrets oder kritischen Sicherheitslücken aus. Die technische Abnahme erfolgt **mit Auflagen** und unter dem Vorbehalt des noch ausstehenden unabhängigen Audits; Produktionsmigration 27/28, Merge und Deployment bleiben ohne ausdrückliche Freigabe gesperrt.
