# Phase 3F – Final Technical Acceptance (PR #14)

**Datum:** 2027-01-02 (UTC)
**PR:** https://github.com/HobbyScripter/webradio-website/pull/14 (Basis `master` `0bd57bc7cea737ff7e4f33296838d24d5c67329e`)
**Geprüfter Stand:** Code-Basis `f53cbdcefbb14c8ebb9dadacb261feb2239ba943` (15 Commits), Berichte `f512a0b60cac4ae52f45ac4755e989c35c562116` (16 Commits), Audit-Fix `4c36e30d7877ee93f431a81cd84365f8d25a7384`, Test-Isolation `e416bae989f1815c6df43940a0eee638ac0fa051` (18 Commits, 351 Dateien); dieser finale Dokumentations-Commit (Doku-only, PR-Head; 19 Commits).
**Umfang:** vollständiger PR-Diff, Migrationen 27/28, Sicherheitsprüfung, alle lokal verfügbaren Tests, CI-Läufe `53227989340` (`f53cbdc`), `53229537051` (`f512a0b`), `53231769430` (`4c36e30`, Integration fehlgeschlagen) und `53232247573` (`e416bae`, 5/5 success).
**Hinweis:** Audit-Ergebnis, Fixes und finaler CI-Lauf sind in §6 und §8 eingearbeitet; es erfolgte kein zweiter Audit.

## Statusübersicht

| Prüfbereich | Status | Kurzbegründung |
| --- | --- | --- |
| 3F.1 Vollständigkeit PR-Diff | **PASS** | 344/344 Dateien bei `f53cbdc` inventarisiert (101 A, 242 M, 1 D), Kategorien geprüft, keine fremden Dateien festgestellt, keine Secrets im PR-Diff; finaler Code-Stand `e416bae`: 351 Dateien (inkl. 5 Berichte, neue Testdatei, `.env.example`) |
| 3F.2 Migration 27 | **PASS** (statisch) / **WARNING** (Runtime-Test auf Ledger-27-Schema nicht lokal ausgeführt) | 1 Tabelle, 17 Spalten, 4 Indizes, additive Operationen, Vertragssnapshots konsistent; Ausführung in CI auf Ledger 28 getestet, nicht auf Ledger 27 |
| 3F.3 Migration 28 | **PASS** (Bewertung) / **BLOCKED** (Ausführung) | 6 Drops, Datenverlust dokumentiert, Alternativen bewertet, Codekompatibilität geprüft; Ausführung nur nach G-09/G-10 |
| 3F.4 Tests | **PASS** lokal (Lint, Type-Check, Unit, i18n, Build, Contract emit) / **PASS** CI (inkl. Integration/PostgreSQL) / **NOT TESTED** lokal (Integration, `db:verify`, Release-Preflight neuer Build) | Finaler CI-Lauf `53232247573` auf `e416bae` 5/5 success (Unit 135/1.611; Integration 22 Suiten: 21 passed, 1 skipped, 351 Tests passed, 6 skipped; `db:migrate` + `db:verify`); lokale Grenzen dokumentiert |
| 3F.5 Sicherheit | **PASS** (keine kritischen Befunde im PR-Diff) / **WARNING** (höhere transitive npm-Abhängigkeiten, 0 critical) | Secret-Scan PR-Historie 0 Treffer; Vollhistorie nur Test-/Doku-Beispiele; Auth-/Rate-Limit-/Cleanup-Härtungen geprüft |
| 3F.6 Unabhängiger Audit | **PASS** (durchgeführt; Befunde behoben) | Einmaliger Read-only-Audit; Bewertung vor Fixes: Spec 7/10, Design 6/10, Correctness 6/10, Quality 7/10; funktionaler Blocker `LEGAL_MAIL_PROVIDER` und weitere Befunde behoben (Abschnitt 6) |
| Technische Abnahme | **PASS mit Auflagen** (Audit-Befunde behoben; finaler CI-Lauf 5/5 grün) | Auflagen: G-05/G-07/G-08, Auto-Deploy-Kopplung, Ledger-27-Smoke-Test; Merge/Deployment/Migration bleiben bis ausdrücklicher Freigabe gesperrt |

## 1. 3F.1 – Vollständigkeit und Zuordnung des PR-Diffs

Stand `f53cbdce` gegen `origin/master` (`0bd57bc`): **344 Dateien**, `+95.434 / −7.956`, 101 neu (`A`), 242 geändert (`M`), 1 gelöscht (`D`: `src/lib/auth-middleware.ts`, ersetzt durch die Phase-1B-RBAC-Middleware). Finaler Code-Stand `e416bae` (2027-01-02): **351 Dateien**, **18 Commits**, `+96.417 / −7.958` (344 + 5 Phase-3E–3H-Berichte + neue Testdatei `src/lib/__tests__/legal-metadata.test.ts` + im PR geänderte `.env.example`). Der finale Dokumentations-Commit ändert nur `docs/` (19 Commits).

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

**Schwerpunktprüfung je Funktionsbereich:**

| Bereich | Geprüfte Pfade / Nachweise | Ergebnis |
| --- | --- | --- |
| RBAC und Berechtigungsgrenzen | Phase-1B-Commits (`4986825`, `1d851d8`, `7f14c17`, `8b55432`, `93c95ba`, `afe2f39`), `permissions.integration.test.ts`, `phase1b-denied-audit.integration.test.ts`, RBAC-Unit-Tests | **PASS**; Audit ohne kritischen Befund |
| Authentifizierung, Sessions, Reauth | `auth-service`-/`auth-tokens`-/Session-Tests, `account-credential-db-failures.integration.test.ts`, `account-credential-race.integration.test.ts`, Reauth-Tests | **PASS**; Cleanup löscht nur abgelaufene Zeilen; neuer Integrationstest |
| Desktop Account Linking | `desktop-account-linking.integration.test.ts`, `phase6.integration.test.ts`, Reauth-/PKCE-Code, `docs/LEGAL_DESKTOP_ACCOUNT_LINKING_REVIEW.md` | **PASS** |
| Administration und System-Admin | Admin-Actions/Tests, System-Admin-Bootstrap/Recovery-Tests, Legal-Admin-Workflow (`createLegalTemplateDraftAction`) | **PASS**; Vorlagen-Gate nach Audit-Fix korrekt |
| News Assistant | `news-workflow`, `news-scheduling`, `news-quota`, `news-media-s3` (Integration), News-Unit-Tests | **PASS** (CI-Integration) |
| Legal Documents | `legal`, `legal-template`, `legal-pages`, neu `legal-metadata`; `legal-lifecycle.integration.test.ts`; 7-Locale-Tests; Entwürfe/Validator | **PASS** technisch; Veröffentlichung G-07 **BLOCKED** |
| Download-System | Download-Route/-Display/-Analytics-Tests, Migrationen 27/28, DNT/GPC/Bot/Prefetch-Filter, Retention | **PASS** statisch; Ledger-27-Runtime-Smoke-Test offen (WARNING) |
| API-Sicherheit | Origin-/CSRF-/Rate-Limit-/Cron-Tests, Phase-2G-Audit, Secret-Scan, kein `dangerouslySetInnerHTML`/`eval` | **PASS** (siehe §5) |
| Internationalisierung | `i18n:audit`, 7-Locale-Rechtstests, 10 i18n-Dateien im Diff | **PASS**; 4 vorbestehende Migrationshinweise |
| Dokumentation und Deployment | 62 Doku-Dateien, `.github/workflows/ci.yml`, Vercel-Präsenzprüfung (read-only) | **PASS**; Auflagen G-05/G-07/G-08 |

Der unabhängige Read-only-Audit hat den vollständigen PR-Diff (349 Dateien bei `f512a0b`) und die kritischen Pfade geprüft; er bestätigte Migrationen 27/28, Sicherheit und Nachweise als sauber und meldete keine kritischen Sicherheits- oder Migrationsbefunde. Verbleibende Design-Hinweise sind in §6 dokumentiert. Der finale Code-Stand `e416bae` umfasst 351 Dateien (inkl. neue Testdatei und `.env.example`); der finale Dokumentations-Commit ergänzt nur Berichte.

## 2. 3F.2 – Migration 27 `20261227T1611_download_events`

- **Dateien:** `migrations/app/20261227T1611_download_events/{migration.ts,migration.json,ops.json}`; Start-Snapshot `cc5b2ad5…` (Ledger 26), Ziel-Snapshot `54dabe35…` (Ledger 27).
- **Operationen:** 1 `createTable` + 4 `createIndex` (additiv). SHA-256:
  - `migration.ts`: `f3c7171e7b367b3377233175d39c22269d31bb97709416e0817386d6f42cb3d8`
  - `ops.json`: `392db6f5d1858fd8b9bf0bf06fa955463be51570ec78687337cbd21d1078e580`
- **Struktur `public."DownloadEvent"`:** 17 Spalten (`assetId`, `browser`, `browserVersion`, `countryCode`, `deviceClass`, `entryPoint`, `entrySource`, `fileName`, `format`, `githubAssetId`, `id`, `occurredAt`, `os`, `platform`, `referrerHost`, `releaseChannel`, `releaseTag`), Primärschlüssel `id`; 4 Indizes auf `entrySource`, `githubAssetId`, `occurredAt`, `releaseTag`. Alle Nicht-PK-Spalten sind `NOT NULL`; die sechs später zu entfernenden Spalten haben Defaults (`'unknown'`, `'XX'`, `''`), ebenso `entryPoint`, `entrySource`, `format`, `platform`, `releaseChannel`, `assetId` mit Defaults.
- **Vertrag/Schema:** `prisma/contract.prisma` (HEAD) bildet Ledger 28 mit 11 Spalten ab; Snapshot 27 (`54dabe35…`) enthält die 17-Spalten-Fassung. `npm run prisma:contract:emit` erzeugt keine Änderung (`git status --short -- prisma` leer) → Contract-Artefakte konsistent.
- **Anwendungscode:** `recordDownloadEvent` schreibt ausschließlich 11 Spalten (`id` automatisch via `@onCreate(uuid(7))`, `occurredAt`, `releaseTag`, `releaseChannel`, `githubAssetId`, `assetId`, `fileName`, `platform`, `format`, `entrySource`, `entryPoint`); die sechs Zusatzspalten werden nicht befüllt und erhalten DB-Defaults. Der Aufruf in `/api/downloads/[assetId]` ist Best-Effort (Download-Weiterleitung wird nicht blockiert).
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
| `npm test` | **PASS** | 135 Suiten, 1.611 Tests, 0 Fehler (18,7 s lokal, 2027-01-02) |
| Audit-Fix-Tests (fokussiert) | **PASS** | 6 Suiten / 102 Tests (inkl. neuem `legal-metadata.test.ts` und beiden `LEGAL_MAIL_PROVIDER`-Fällen) |
| `npm run i18n:audit` | **PASS** | Exit 0; 4 bestehende Dateien noch nicht auf Message-Keys migriert (vorbestehend, dokumentiert) |
| Integrationstests / PostgreSQL | **NOT TESTED** lokal / **PASS** CI | Kein lokales Docker/PostgreSQL; CI-Job „Integration (PostgreSQL)“ (Postgres 18.4) success im finalen Lauf `53232247573` auf `e416bae`: `npm run db:migrate` + `npm run db:verify` + `npm run test:integration` (22 `*.integration.test.ts`-Dateien; 21 passed, 1 skipped, 0 failed; 351 Tests passed, 6 skipped), inkl. neuem Cleanup-Test `9b`; `db.integration.test.ts` PASS in 20,2 s |
| Race-Condition-Tests | **NOT TESTED** lokal / **PASS** CI | `account-credential-race.integration.test.ts` im CI-Integrationslauf |
| S3-Tests | **NOT TESTED** lokal / **PASS** CI | `news-media-s3.integration.test.ts` im CI-Integrationslauf |
| Legal Validator (Produktionsdaten) | **FAIL** (erwarteter Befund) | DATENSCHUTZ v1: 6 Meldungen (Platzhalter + `FOREIGN_RESPONSIBLE`); IMPRESSUM/NUTZUNGSBEDINGUNGEN 0; Phase-3E-Bericht |
| Legal Validator (Entwürfe) | **PASS** | Entwürfe werden wegen Platzhaltern blockiert; Tests für Vorlage/Seiten/Validator grün |
| Prisma Contract emit/verify | **PASS** | `npm run prisma:contract:emit` exit 0, keine Diff-Änderung in `prisma/` |
| Migration Verify (`db:verify`) | **NOT TESTED** lokal / **PASS** CI | Lokal keine DB; CI `db:verify` nach Migrationen bis Ledger 28 success |
| Release Preflight | **PASS** (Produktion, altes Deployment) / **NOT TESTED** (neuer Build) | 26/26 Checks gegen `https://webradio-weld.vercel.app` (Deployment `0bd57bc`); lokaler Preflight gegen neuen Build ohne lokale DB nicht ausgeführt |
| Produktions-Build | **PASS** | lokal `npx next build --webpack` (920 Seiten, Compiled 21,2 s, Generierung 15,0 s); CI-Job „Build“ success (`npm run build`) |
| `npm audit --audit-level=critical` | **PASS** mit **WARNING** | Exit 0 (keine kritischen Lücken); 44 bekannte Lücken (22 high, 22 moderate, 0 critical), überwiegend transitive Dev-Abhängigkeiten (Prisma-8-RC); CI-Policy prüft nur `critical` |

**Finaler CI-Lauf `53232247573`** (Event `pull_request`, Head `e416bae`, 2027-01-02T01:53:51Z–01:58:33Z): **success**, 5/5 Jobs.

| Job | Ergebnis | Abschluss |
| --- | --- | --- |
| Lint | success | 01:55:21Z |
| Type Check | success | 01:55:30Z |
| Unit Tests (135 Suiten, 1.611 Tests) | success | 01:55:48Z |
| Integration (PostgreSQL) (22 Suiten: 21 passed, 1 skipped; 351 Tests passed, 6 skipped) | success | 01:58:32Z |
| Build | success | 01:55:56Z |

**Frühere Läufe auf demselben PR:** `53227989340` auf `f53cbdc` 5/5 success (2027-01-02T01:13:53Z–01:17:23Z); `53229537051` auf `f512a0b` success, 5 CI-Jobs plus Vercel Preview Comments (01:28:13Z–01:33:27Z); `53231769430` auf `4c36e30` 4/5 success – der Integrationsjob schlug fehl, weil das neue Cleanup-Test-Fixture eine aktive Sitzung und einen aktiven `PASSWORD_RESET`-Token hinterließ und der spätere Passwort-Reset-Test „keine Tokens“ erwartete. Behoben in `e416bae` durch Entfernen der Fixture-Zeilen nach den Assertions (Testisolation, keine Produktions-/App-Änderung); der finale Lauf `53232247573` ist grün. Der finale Dokumentations-Commit ist Doku-only.

## 5. 3F.5 – Sicherheitsprüfung

- **Secrets im PR-Diff/PR-Historie:** Scanner über alle hinzugefügten Zeilen des PR-Diffs und der 18 PR-Commits bis `e416bae` (`origin/master..e416bae`): 0 Treffer für Private Keys, AWS-Keys, GitHub-Tokens (klassisch/fein), OpenAI-artige Keys, DeepL-Keys, PostgreSQL-URLs mit Zugangsdaten. Keine `.env`-Datei im Diff; nur `.env.example` (Platzhalter); `.env.vercel.production` ist lokal und gitignoriert.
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

## 6. 3F.6 – Unabhängiger Read-only-Audit (einmalig)

- **Durchführung:** einmalig nach Abschluss der Dateiänderungen, read-only (keine Änderungen, keine Schreibzugriffe auf Produktion/Vercel/GitHub, keine Secrets). Geprüft: Phase 2G, 3A–3D, aktuelle Implementierung, PR-Diff (349 Dateien bei `f512a0b`), Migrationen 27/28, CI, Sicherheit und die fünf Phase-3E–3H-Berichte.
- **Bewertung vor den Fixes:** Spec **7/10**, Design **6/10**, Correctness **6/10**, Quality **7/10**.
- **Befunde und Behebung:**
  1. **Hoch/Correctness:** `LEGAL_MAIL_PROVIDER` war unbedingt Pflicht und blockierte bei deaktiviertem E-Mail-Versand Admin-Vorlagenerzeugung, `complete=true` und Indexierung → behoben: bedingte Pflicht an `isMailDeliveryConfigured(env)` gekoppelt (15 Pflichtfelder bei E-Mail aus, 16 bei E-Mail an); Tests für beide Fälle.
  2. **Mittel/Correctness:** Cleanup von `Session`/`AuthToken` ohne echten DB-Test → Integrationstest `9b` ergänzt (löscht abgelaufene Sitzungen/Tokens/Rate-Limit-Buckets, aktive bleiben); im ersten CI-Lauf `53231769430` hinterließ das Fixture aktive Zeilen und brach einen späteren Test; in `e416bae` werden die Fixture-Zeilen nach den Assertions entfernt; Nachweis im grünen Lauf `53232247573` (§4/§8).
  3. **Mittel/Correctness:** Datenschutztext nannte „Analysedatenbank“, obwohl die Analyse-Tabellen in derselben Produktionsdatenbank wie Sitzungen/AuditLog/RateLimitBucket liegen → auf „Analyse-Tabellen“ korrigiert; Entwurf neu erzeugt.
  4. **Niedrig/Test:** Build-Phase-Zweig von `legalPageRobots` ungetestet → neue Unit-Tests `src/lib/__tests__/legal-metadata.test.ts` (7 Fälle inkl. Build-Phase, DB-Fehler, Platzhalter, Fremdverantwortlicher).
  5. **Niedrig/Berichte:** fehlende `id` in Spaltenaufzählungen und veraltete Commit-/Dateizahlen → korrigiert; finaler Abgleich in §8.
  6. **Design-Hinweise (nicht blockierend, als technische Schuld dokumentiert):** E-Mail-Konfiguration an drei Stellen (`legal.ts`, `contact.ts`, `email.ts`) und Übersetzungs-Konfiguration in `legal.ts`/Registry doppelt implementiert; `legal.ts` ist ein großer Mischblock; `legalPageRobots` löst zusätzlich zu `generateMetadata` einen zweiten DB-Lesezugriff aus. Nach dem `LEGAL_MAIL_PROVIDER`-Fix ohne funktionale Auswirkung; Refactoring nicht in Phase 3E–3H durchgeführt.
- **Ausdrücklich sauber laut Audit:** Migrationen 27/28 (Struktur, Hashes, 27-only-Befehl mit `--to`, Datenverlustbewertung, Blockade G-09/G-10), Sicherheit (keine `.env`/Schlüssel im PR-Diff, nur `.env.example` versioniert, HMAC-Rate-Limit mit Produktions-Throw, Cleanup nur abgelaufene Zeilen, Cron-Schutz, kein `dangerouslySetInnerHTML`/`eval`), Nachweise (Produktions-Preflight, PITR/Backup-Zahlen, Vercel-Auto-Deploy-Kopplung, Gate-Status; keine Produktionsänderung behauptet oder durchgeführt).
- Es erfolgte **kein zweiter Audit**.

## 7. Offene Punkte und Auflagen

1. Unabhängiges Audit abgeschlossen; Befunde behoben (Abschnitt 6); finaler CI-Lauf `53232247573` auf code-seitigem Head `e416bae` 5/5 success (Abschnitt 8).
2. G-05: Formale Betreiberfreigabe des Restore-Runbooks und Notfallkontakte bestätigen.
3. G-07: Betreiberangaben/Rechtsprüfung/Veröffentlichungsfreigabe der Rechtstexte.
4. G-08: Freigabe Migration 27 + Wartungsfenster; vorher `db migrate --show --to 20261227T1611_download_events` erneut prüfen.
5. G-09/G-10: Migration 28 separat nach 90-Tage-Beobachtung/Nullprüfung und ausdrücklicher Freigabe.
6. Merge-/Deployment-Kopplung durch Vercel-Auto-Deploy klären und ausdrücklich freigeben (3G/3H).
7. Nach Deployment: Smoke-Test Download-Route auf Ledger-27-Schema sowie Live-Prüfung der neuen Sprachhinweise/`noindex`-Logik.

## 8. Fazit und finaler CI-Lauf

**Finaler CI-Lauf auf dem code-seitigen Head `e416bae`:** Run [`53232247573`](https://github.com/HobbyScripter/webradio-website/actions/runs/53232247573), **success**, 5/5 Jobs (Lint, Type Check, Unit Tests 135/1.611, Integration/PostgreSQL 22 Suiten inkl. `db:migrate` + `db:verify`, Build), 2027-01-02T01:53:51Z–01:58:33Z. Vorherige Läufe: `53227989340` auf `f53cbdc` 5/5 success; `53229537051` auf `f512a0b` success; `53231769430` auf `4c36e30` mit Integrationsfehler (aktives Test-Fixture) → behoben in `e416bae`. Der finale Dokumentations-Commit ändert nur Berichte und wird als solcher im PR angezeigt.

**Commit-/PR-Stand:** `f53cbdc` → `f512a0b` → `4c36e30` → `e416bae` → finaler Doku-Commit; 18 Commits bis `e416bae`, mit Doku-Commit 19; 351 Dateien im PR-Diff. PR #14 ist offen, bereit für das Review (nicht mehr Draft) und **nicht gemergt**; PR-Beschreibung mit Phase-3E–3H-Ergebnissen und Berichtslinks aktualisiert.

Der geprüfte Stand ist technisch vollständig, lokal grün (135 Suiten/1.611 Tests, Lint, Type-Check, i18n, Build) und in CI auf dem code-seitigen Head grün (5/5 Jobs). Der PR-Diff weist keine Secrets oder kritischen Sicherheitslücken aus. Die Audit-Befunde sind behoben; verbleibende Design-Hinweise sind als technische Schuld dokumentiert. Die technische Abnahme erfolgt **mit Auflagen** (G-05, G-07, G-08, Klärung der Vercel-Auto-Deploy-Kopplung, Ledger-27-Smoke-Test nach Deployment/Freigabe); Produktionsmigration 27/28, Merge und Deployment bleiben ohne ausdrückliche Freigabe gesperrt.
