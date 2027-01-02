# Mega Phase 3E–3H – Final Report (Legal, Acceptance, Merge, Production)

**Datum:** 2027-01-02 (UTC)
**Projekt:** WebRadio Website – `HobbyScripter/webradio-website`
**Branch:** `feature/phase1b-rbac` → `master` (PR #14)
**PR:** https://github.com/HobbyScripter/webradio-website/pull/14
**Basis:** `origin/master` `0bd57bc7cea737ff7e4f33296838d24d5c67329e`
**Technischer Stand:** `f53cbdcefbb14c8ebb9dadacb261feb2239ba943` (Code/Entwürfe/3D-Korrektur) + `f512a0b60cac4ae52f45ac4755e989c35c562116` (Phase-3E–3H-Berichte) + `4c36e30d7877ee93f431a81cd84365f8d25a7384` (Audit-Fix) + `e416bae989f1815c6df43940a0eee638ac0fa051` (Test-Isolation, finaler Code-Commit) + finaler Dokumentations-Commit (Doku-only, PR-Head); Details in §12.
**Hinweis:** Audit-Ergebnis, Fixes, Commits und CI-Läufe sind in §3, §5 und §12 eingearbeitet; es erfolgte kein zweiter Audit.

## 1. Ausgangszustand

- PR #14 (Draft, 14 Commits, 333 Dateien) auf `feature/phase1b-rbac` gegen `master`; letzter geprüfter Commit `1bc5237`. Phase-2-Härtung, RBAC, Desktop Account Linking, News Assistant, Legal-Management, Migrationen 27/28 und Phase-3C/3D-Dokumentation waren vorhanden.
- Produktionsdatenbank `prisma-postgres-red-helmet` (`db_b9magldc7xq03rr09bpksy3y`): PostgreSQL 17.2, 80 Tabellen, Ledger 26, kein `DownloadEvent`; 3 veröffentlichte Rechtstexte v1.
- Veröffentlichte Rechtstexte: `DATENSCHUTZ` v1 mit 18 Platzhalter-Vorkommen (16 Muster) und falscher Angabe `Verantwortlicher: vercel.com` / `Kontakt: Nicht vorhanden`; `IMPRESSUM`/`NUTZUNGSBEDINGUNGEN` v1 ohne Validator-Probleme; `LEGAL_*` in Production 0/21; `DATENSCHUTZ` nicht mit aktueller Implementierung deckungsgleich.
- Produktionsdeployment `dpl_66dLSbzLJgERsjpL4AJ9jDXRgj5V` (master `0bd57bc`, `READY`, 2026-12-26T20:30:05Z); 17 Production-Variablen gesetzt; E-Mail-Versand aus, DeepL konfiguriert.
- Restore-Testdatenbank `phase3c-restore-test` (`db_c9yn3b18g37wdc8e24t1nhw5`) mit Kopie produktiver Daten vorhanden; Löschung nicht freigegeben.
- Offene Gates: G-05 formale Runbook-Freigabe, G-07 Rechtsfreigabe, G-08 Migration 27/Wartungsfenster, G-09/G-10 Migration 28.

## 2. Erledigte Aufgaben und Änderungen

### Phase 3E – Legal & Production Configuration

- Read-only-Analyse aller drei veröffentlichten Rechtstexte (Version, Status, Inhalte, Platzhalter, Verantwortlichenangaben, Übersetzungsstatus) und Abgleich mit der Implementierung.
- **Codekorrekturen (Commit `f53cbdc`):**
  - `src/lib/legal.ts`: `privacySections`/`isTranslationConfigured`; Datenschutzvorlage deckt nun tatsächliche Verarbeitung ab (Desktop-Verknüpfung, Benachrichtigungen, Senderverzeichnis, Werbe-/Sponsoring-Bewerbungen und Werbeplatzmessung, Entwickleranträge, HMAC-Rate-Limits, DeepL, Retention); `DownloadEvent`-Beschreibung präzisiert: Schema 27 enthält sechs Zusatzspalten, aktueller Anwendungscode befüllt sie nicht (Defaults `XX`/`unknown`/leer), Migration 28 entfernt sie.
  - `src/lib/legal-template.ts`, Admin-Action `createLegalTemplateDraftAction`: Vorlagenerzeugung nutzt `isMailDeliveryConfigured()` und `isTranslationConfigured()`, verlangt vollständige Pflichtangaben.
  - `src/lib/legal-metadata.ts`: `legalPageRobots` setzt `noindex,nofollow` bei unvollständigen Angaben, Build-Phase, ungültigem veröffentlichtem Inhalt (`findLegalContentProblems`) oder DB-Fehler.
  - `src/lib/rate-limit.ts`: Rate-Limit-Schlüssel als HMAC-SHA-256 mit `NEXTAUTH_SECRET` (Production wirft bei fehlendem Secret; Dev-Fallback nur außerhalb Production).
  - `src/lib/auth-data-cleanup.ts` neu: löscht abgelaufene `Session`-, `AuthToken`- und Rate-Limit-Zeilen; eingebunden in `/api/cron/notifications` und `/api/schedules/notifications` (nur Zähler in Antwort/Log).
  - Audit-Fixes (nach unabhängigem Audit): `LEGAL_MAIL_PROVIDER` ist nur noch bei aktivem E-Mail-Versand Pflicht (sonst 15 Pflichtfelder, mit E-Mail 16); Datenschutztext „Analyse-Tabellen“ statt „Analysedatenbank“; Integrationstest für `cleanupExpiredAuthData`; neue Unit-Tests für `legalPageRobots` (inkl. Build-Phase); Entwürfe neu erzeugt.
  - Tests angepasst/ergänzt: `legal`, `legal-template`, `legal-pages` (7 Locales, DB-Fehler), `notification-routes`, neu `rate-limit-hash`.
  - Dokumentation aktualisiert: `docs/DEPLOYMENT.md`, `docs/SECURITY.md`, `docs/PLATFORM_INVENTORY.md`; Phase-3D-Bericht um Korrekturhinweis zur DB-Fußzeile ergänzt.
- **Entwürfe (nicht veröffentlicht):** `docs/legal-drafts/DATENSCHUTZ_ENTWURF.md`, `IMPRESSUM_ENTWURF.md`, `NUTZUNGSBEDINGUNGEN_ENTWURF.md`, `README.md`; mit 21 `[LEGAL_*]`-Platzhaltern, `mailDeliveryConfigured=false`, `translationConfigured=true`; Platzhalter werden vom Validator blockiert.
- **7 Sprachen:** technische Hinweislogik für DE/EN/NL/FR/ES/IT/PL getestet; veröffentlichte Rechtstexte nur deutsch; Live-Deployment zeigte alten Stand ohne Sprachhinweis; 21/21 Seiten HTTP 200 und `noindex`.
- **`LEGAL_*`:** alle 21 Variablen dokumentiert (15 Pflicht, 5 optional; `LEGAL_MAIL_PROVIDER` nur bei aktivem E-Mail-Versand zusätzlich pflichtig, dann 16); Production 0/21; keine Werte erfunden; Verhalten bei Fehlen dokumentiert.
- **Vercel:** read-only Präsenzprüfung (17 Variablen, Zuordnung); lokale `.env.vercel.production` `NEXTAUTH_URL` auf `https://webradio-weld.vercel.app` korrigiert (gitignoriert); keine Produktionsvariable geändert.
- **Restore-DB:** erneut geprüft (`ready`, 1 Standardverbindung, keine Prüfungen); Option A (Löschung nach Freigabe, empfohlen) und B (befristete Aufbewahrung mit festem Datum) dokumentiert; nichts gelöscht.

### Phase 3F – Final Technical Acceptance

- Vollständigkeitsinventar des PR-Diffs (344 Dateien bei `f53cbdc`: 101 A, 242 M, 1 D), Kategorien und Feature-Abdeckung geprüft; keine fremden Dateien/Secrets im Diff.
- Migration 27/28 erneut geprüft (Struktur, Hashes, Vertragssnapshots, Datenverlust, Alternativen, Retention, Deployment-Reihenfolge).
- Alle lokal verfügbaren Prüfungen ausgeführt; finaler Code-Stand `e416bae` mit CI-Lauf `53232247573` **5/5 Jobs success** (Unit 135/1.611; Integration 22 Suiten: 21 passed, 1 skipped, 351 Tests passed, 6 skipped; `db:migrate` + `db:verify`); frühere Läufe `53227989340` (`f53cbdc`) und `53229537051` (`f512a0b`) success, `53231769430` (`4c36e30`) mit Integrationsfehler wegen Test-Fixture (behoben in `e416bae`); Integrations-/PostgreSQL-/Race-/S3-Tests lokal **NOT TESTED** (keine lokale DB/Docker), in CI **PASS**.
- Sicherheitsprüfung: Secret-Scan PR-Diff/PR-Historie 0 Treffer; Vollhistorie nur Test-Fixtures/Doku-Beispiele; Auth/RBAC/Origin/CSRF/Session-Revoke/Rate-Limits/Uploads/Downloads/Audit/DB-Zugriffe geprüft; keine `dangerouslySetInnerHTML`/`eval`-Nutzung in `src`.
- Unabhängiges Read-only-Audit: einmalig durchgeführt (Read-only, keine Änderungen). Bewertung vor Fixes: Spec 7/10, Design 6/10, Correctness 6/10, Quality 7/10. Einziger funktionaler Blocker (`LEGAL_MAIL_PROVIDER` unbedingt pflichtig) sowie Cleanup-Testlücke, „Analysedatenbank“-Formulierung und fehlender Build-Phase-Test wurden behoben; Sicherheit, Migrationen 27/28 und Nachweise wurden ausdrücklich als sauber bestätigt. Details Phase-3F-Bericht §6.

### Phase 3G – GitHub Merge Preparation

- PR #14 kontrolliert (offen, Draft, `mergeable: true`, keine Konflikte, CI grün); Merge-Strategie (Merge-Commit gemäß Projektkonvention) und Auswirkungen auf `master` dokumentiert; Merge-Befehl/API-Aktion vorbereitet, **nicht ausgeführt**.
- **Kritische Erkenntnis:** Vercel deployt `master` automatisch (Commit `0bd57bc` 20:30:01Z → Deployment 20:30:05Z). Ein Merge löst daher voraussichtlich sofort ein Produktionsdeployment aus – vor Migration 27, falls nicht zuerst migriert oder Auto-Deploy pausiert wird.
- PR-Beschreibung am 2027-01-02 mit Phase-3E–3H-Ergebnissen, Audit-/CI-Nachweisen und Berichtslinks aktualisiert; PR #14 ist **Ready for review** (nicht gemergt), CI auf finalem Code-Head `e416bae` 5/5 success.

### Phase 3H – Production Migration & Deployment Preparation

- Read-only-Produktionspreflight (DB, PG 17.2, Ledger 26, 80 Tabellen, kein `DownloadEvent`, Zeilenzahlen, Vercel-Env-Präsenz, Live-Endpunkte) ohne Abweichung.
- Backup/PITR: PITR verfügbar (Fenster 2027-01-01T13:18:53Z–2027-01-02T01:08:53Z, beobachtet 01:18:52Z); WAL-G 6 Full/271 Incr/33 Diff, 0 Fehler; Archivierung `caught_up`; Restore-Nachweis Phase 3C (82/83 Tabellen inhaltsgleich, 1 erwartete Live-Abweichung).
- Migrationsplan read-only: `--to 20261227T1611_download_events` → nur Migration 27; ohne `--to` → 27 **und** 28 (deshalb `--to` zwingend). Migration 27/28 nicht ausgeführt; Ledger bleibt 26.
- Deployment vorbereitet, nicht ausgeführt; 3H.5-Nullprüfung für Migration 28 vorbereitet, 28 **BLOCKED**.

## 3. Commits

| Commit | Inhalt | Status |
| --- | --- | --- |
| `f53cbdcefbb14c8ebb9dadacb261feb2239ba943` | Phase-3E-Codekorrekturen, Entwürfe, Doku, 3D-Korrektur | gepusht; CI `53227989340` 5/5 success |
| `f512a0b60cac4ae52f45ac4755e989c35c562116` | fünf Phase-3E–3H-Berichte unter `docs/` | gepusht; CI `53229537051` success (5 CI-Jobs + Vercel Preview Comments) |
| `4c36e30d7877ee93f431a81cd84365f8d25a7384` | Audit-Fix: `LEGAL_MAIL_PROVIDER` bedingt pflichtig, „Analyse-Tabellen“, Cleanup-Integrationstest, `legalPageRobots`-Tests, Entwürfe/Berichte aktualisiert | gepusht; CI `53231769430`: 4/5 success, Integration fehlgeschlagen wegen aktivem Test-Fixture-Token |
| `e416bae989f1815c6df43940a0eee638ac0fa051` | Test-Isolation: Cleanup-Fixture entfernt aktive Zeilen vor späterem Passwort-Reset-Test | gepusht; **finaler Code-Commit**; CI [`53232247573`](https://github.com/HobbyScripter/webradio-website/actions/runs/53232247573) **5/5 success** |
| Finaler Dokumentations-Commit | Audit-/CI-/Commit-Nachweise in den fünf Berichten, finale Hashes/Zahlen | Doku-only; PR-Head (19 Commits); CI-Lauf wird im PR angezeigt |

Die 18 Commits bis `e416bae` umfassen die Phase-1B/2-Historie (`10c7240` Snapshot, RBAC-/Security-Commits, Merge `origin/master`, Phase-2-Härtung/Migration 28, Phase-3A–3D-Doku), `f53cbdc`, `f512a0b`, `4c36e30` und `e416bae`; mit dem finalen Dokumentations-Commit sind es 19 Commits. Kein Force-Push.

## 4. Testresultate (lokal, 2027-01-02)

| Prüfung | Status | Ergebnis |
| --- | --- | --- |
| `npm run lint` | **PASS** | 0 Fehler, 13 bestehende Warnungen |
| `npm run type-check` | **PASS** | exit 0 |
| `npm test` | **PASS** | 135 Suiten, 1.611 Tests, 0 Fehler; Audit-Fix-Tests fokussiert 6 Suiten/102 Tests |
| `npm run i18n:audit` | **PASS** | exit 0; 4 vorbestehende Dateien mit Migrationshinweis |
| `npm run prisma:contract:emit` | **PASS** | exit 0, keine Diff-Änderung in `prisma/` |
| Produktions-Build | **PASS** | `npx next build --webpack` (920 Seiten; Turbopack lokal wegen `node_modules`-Symlink nicht nutzbar) |
| `npm audit --audit-level=critical` | **PASS** / **WARNING** | exit 0; 44 bekannte Lücken (22 high, 22 moderate, 0 critical; transitive Dev-/Prisma-RC-Abhängigkeiten) |
| Legal Validator Produktion | **FAIL** (erwartet) | DATENSCHUTZ 6 Meldungen (Platzhalter + `FOREIGN_RESPONSIBLE`); IMPRESSUM/NUTZUNGSBEDINGUNGEN 0 |
| Legal Validator Entwürfe | **PASS** | Platzhalter werden blockiert |
| Release Preflight | **PASS** (altes Prod-Deployment, 26/26) / **NOT TESTED** (neuer Build) | gegen `https://webradio-weld.vercel.app` |
| Integration/PostgreSQL/Race/S3 | **NOT TESTED** lokal / **PASS** CI | kein lokales PostgreSQL/Docker; CI-Integrationsjob im finalen Lauf `53232247573`: 22 Suiten (21 passed, 1 skipped), 351 Tests passed, 6 skipped, inkl. Cleanup-Test `9b` |
| `db:verify` Migration Verify | **NOT TESTED** lokal / **PASS** CI | CI `db:migrate` + `db:verify` success |
| Live-Check altes Deployment | **PASS** (21/21 HTTP 200 + noindex; Health/Ready 200; Cron 401) / **FAIL** Rechtsinhalt | DATENSCHUTZ-Platzhalter; kein Sprachhinweis alt |

## 5. CI-Nachweise

- **Run `53227989340`** (Head `f53cbdc`, Event `pull_request`, 2027-01-02T01:13:53Z–01:17:23Z): **success**, 5/5 Jobs:
  - Lint (01:15:20Z), Type Check (01:15:16Z), Unit Tests (01:15:10Z), Integration (PostgreSQL) (01:17:22Z), Build (01:16:05Z).
  - URL: https://github.com/HobbyScripter/webradio-website/actions/runs/53227989340
- **Run `53229537051`** (Head `f512a0b`, Event `pull_request`, 2027-01-02T01:28:13Z–01:33:27Z): **success** (5 CI-Jobs plus Vercel Preview Comments).
- **Run `53231769430`** (Head `4c36e30`, Audit-Fix): **failure** – 4/5 Jobs success; Integration fehlgeschlagen, weil das neue Cleanup-Test-Fixture aktive Zeilen hinterließ und ein späterer Passwort-Reset-Test 0 `PASSWORD_RESET`-Tokens erwartete.
- **Run `53232247573`** (Head `e416bae`, Test-Isolation, **finaler Code-Commit**, Event `pull_request`, 2027-01-02T01:53:51Z–01:58:33Z): **success**, 5/5 Jobs:
  - Lint (01:55:21Z), Type Check (01:55:30Z), Unit Tests (01:55:48Z; 135 Suiten/1.611 Tests), Build (01:55:56Z), Integration (PostgreSQL) (01:58:32Z; `db:migrate` + `db:verify` + 22 Suiten: 21 passed, 1 skipped; 351 Tests passed, 6 skipped).
  - URL: https://github.com/HobbyScripter/webradio-website/actions/runs/53232247573
- Finaler Dokumentations-Commit: Doku-only; CI-Lauf wird im PR angezeigt. CI auf `master`: nicht ausgelöst (kein Merge).

## 6. Rechtliche offene Punkte

1. **G-07 BLOCKED:** `DATENSCHUTZ` v1 veröffentlicht fehlerhaft (Platzhalter, `vercel.com`-Fußzeile, fehlende Verarbeitungen); Ersatz nur nach bestätigten Betreiberangaben, Rechtsprüfung und ausdrücklicher Freigabe.
2. 15 Pflicht- und 5 optionale `LEGAL_*`-Werte fehlen in Production (0/21); `LEGAL_MAIL_PROVIDER` wird zusätzlich Pflicht, sobald E-Mail-Versand aktiviert ist (dann 16 Pflichtfelder). Keine Werte erfunden. Vorlage/Admin-Workflow blockieren unvollständige Angaben; alleiniges Setzen ändert den Live-Text nicht.
3. Aufbewahrungsfristen (Audit-Log, LegalConsent, Entwickleranträge, Senderverzeichnis, Werbe-Bewerbungen, Übersetzungsnachweise) sind nicht automatisch implementiert und rechtlich zu bestätigen.
4. Rechtsgrundlage/Bewertung der Reichweiten- und Werbeplatzmessung ohne Cookies/IP („ohne direkte Kennungen“, nicht als „anonym“ bezeichnet), Auftragsverarbeitung/Drittlandfragen (Vercel, Prisma Postgres, DeepL), Hoster-Logs.
5. Sieben Sprachen: keine freigegebenen Übersetzungen der Rechtstexte; neue Sprachhinweise erst nach Deployment live; keine automatische Veröffentlichung.
6. E-Mail-Versand ist aus; bei Aktivierung muss der Datenschutztext neu erzeugt werden.

## 7. Vercel-Konfiguration

- Projekt `webradio`, Scope `ramonoltmann-3017s-projects`; Domain `https://webradio-weld.vercel.app`.
- Letztes Produktionsdeployment: `dpl_66dLSbzLJgERsjpL4AJ9jDXRgj5V`, `READY`, `master` `0bd57bc`, erstellt 2026-12-26T20:30:05Z.
- 17 Production-Variablen vorhanden (Secrets/Config, nur Präsenz/Zuordnung geprüft): `CRON_SECRET`, `DEEPL_API_KEY`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_APP_ID`, `GITHUB_CLIENT_ID`, `GITHUB_INSTALLATION_ID`, `GITHUB_WEBHOOK_SECRET`, `DATABASE_URL_POOLED`, `DIRECT_URL`, `DATABASE_URL`, `PRISMA_DATABASE_URL`, `POSTGRES_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `BLOB_STORE_ID`, `BLOB_READ_WRITE_TOKEN`, `BLOB_WEBHOOK_PUBLIC_KEY`.
- Nicht gesetzt: alle 21 `LEGAL_*`, E-Mail-Versandvariablen (`EMAIL_DELIVERY_ENABLED`, `EMAIL_FROM`, `RESEND_API_KEY`/SMTP), `NEXT_PUBLIC_SITE_URL`, `CONTACT_FORM_ENABLED`, `REGISTRATION_ENABLED`, `TRUST_PROXY`, `GITHUB_CLIENT_SECRET`, `STORAGE_*`. Code-Defaults: `REGISTRATION_ENABLED` an, `CONTACT_FORM_ENABLED` aus.
- Lokale ignorierte `.env.vercel.production`: 4 Zeilen; `NEXTAUTH_URL` lokal auf `https://webradio-weld.vercel.app` korrigiert, sonst unverändert; keine Produktionsvariable geändert.
- **Auto-Deploy-Kopplung:** Merge auf `master` → automatisches Produktionsdeployment (4 s nach letztem Master-Commit belegt). Merge erst nach Migration 27 oder nach Pausieren des Auto-Deploys.

## 8. Backup und Restore

- PITR verfügbar (Free-Plan, 12-h-Fenster); Beobachtung 2027-01-02T01:18:52Z: ältester Punkt 2027-01-01T13:18:53Z, neuester 2027-01-02T01:08:53Z (ca. 10 min Verzögerung).
- WAL-G-Backups: 6 Full (neuester 2026-12-27T17:36:07Z), 271 Incremental (neuester 2027-01-01T23:36:11Z), 33 Differential; 0 Fehler; Archivierung `archive_mode=on`, 1036 archiviert, 0 Fehler, `caught_up`, `segments_behind=1`; Worker laufen; `backup list` leer/`retentionDays=0` (Free).
- Restore-Nachweis Phase 3C: PITR-Restore in `phase3c-restore-test` (Ziel 2027-01-01T21:38:30.010Z), 80 Tabellen, Ledger 26, 8.248 Zeilen, 82/83 Tabellen inhaltsgleich (1 erwartete Live-Änderung), PG 17.2; Restore-DB am 2027-01-02 `ready`, 1 Standardverbindung; nicht gelöscht.
- Runbook vorhanden; formale Freigabe/Notfallkontakte (G-05) offen.

## 9. Migrationsstatus

| Migration | Plan | Status | Produktionswirkung |
| --- | --- | --- | --- |
| Ledger 26 | `20261218T2005_desktop_account_linking` | aktiv | Ausgangsstand |
| 27 `20261227T1611_download_events` | 1 Tabelle, 17 Spalten, 4 Indizes; additiv; `--to 20261227T1611_download_events` | **BLOCKED** (G-07, G-08); nicht ausgeführt | keine; Ledger bleibt 26 |
| 28 `20261229T1457_minimize_download_events` | 6 `dropColumn`; destruktiv; `db migrate` ohne `--to` würde 28 mit ausführen | **BLOCKED** (G-09, G-10); nicht ausgeführt | keine; keine Spalten/Daten gelöscht |

## 10. PR-Status, Merge-SHA, Deployment-ID

- **PR #14:** offen, **Ready for review** (nicht mehr Draft, nicht gemergt), `mergeable: true` / `mergeable_state: clean`, 18 Commits bis `e416bae` + finaler Dokumentations-Commit (19), 351 Dateien; Branch `feature/phase1b-rbac` → `master`; keine Konflikte; finaler CI-Lauf `53232247573` auf `e416bae` 5/5 success. PR-Beschreibung mit Phase-3E–3H-Ergebnissen, Audit-/CI-Nachweisen und Berichtslinks aktualisiert.
- **Merge-Strategie:** Merge-Commit (Projektkonvention); vorbereiteter Befehl/API in Phase-3G-Bericht; nicht ausgeführt.
- **Merge-Status:** nicht gemergt.
- **Merge-SHA:** nicht vorhanden.
- **Deployment-ID (neu):** nicht vorhanden (kein Produktionsdeployment); letztes bekanntes Deployment `dpl_66dLSbzLJgERsjpL4AJ9jDXRgj5V` (alt).
- **Dateien im PR:** 351 bei `e416bae` (344 bei `f53cbdc` + fünf Phase-3E–3H-Berichte = 349 bei `f512a0b` + neue Testdatei `src/lib/__tests__/legal-metadata.test.ts` + im PR geänderte `.env.example`), 18 Commits, `+96.417 / −7.958`; finaler Dokumentations-Commit nur `docs/` (19 Commits, 351 Dateien).

## 11. Offene Betreiberentscheidungen, Risiken und Rückfallplan

**Offene Entscheidungen (alle BLOCKED, keine eigenmächtige Ausführung):**

1. G-05: Formale Freigabe Restore-Runbook, Notfallkontakte/Alarmierung.
2. G-07: Betreiberangaben/`LEGAL_*`, rechtliche Prüfung und Veröffentlichung der Rechtstexte.
3. G-08: Freigabe Migration 27 + Wartungsfenster.
4. Deployment-Freigabe und Klärung der Vercel-Auto-Deploy-Kopplung (Migration 27 zuerst oder Auto-Deploy pausieren).
5. G-09/G-10: Migration 28 erst nach 90-Tage-Beobachtung/Nullprüfung und separater Freigabe.
6. Restore-DB: Option A (Löschen) oder B (befristete Aufbewahrung) nach Freigabe.
7. Optional: Setzen von `LEGAL_*`/E-Mail-/Kontakt-/Registrierungsvariablen, Vercel-Plan/Backup-Jobs, Klärung `GITHUB_CLIENT_SECRET`/`TRUST_PROXY`.

**Risiken:** Auto-Deploy vor Migration 27 (hoch); fehlerhafte veröffentlichte Rechtstexte (hoch für Compliance); Free-Plan-Backup-Grenzen/12-h-PITR und PITR-Verzögerung (mittel); fehlende formale Notfallfreigabe (mittel); App nicht lokal gegen Ledger-27-Schema getestet (mittel); versehentliches Ausführen von Migration 28 via `db migrate` ohne `--to` (mittel); Restore-DB mit Produktionsdaten (mittel); transitive npm-Lücken ohne kritisches Risiko (niedrig/mittel).

**Rückfallplan:** App-Rollback per Vercel auf `dpl_66dLSbzLJgERsjpL4AJ9jDXRgj5V` (schema-kompatibel mit Ledger 27, da additiv); DB-Rollback nur per PITR-Restore in neue DB nach Runbook (keine In-Place-Reparatur); bei Migrationsfehler sofort STOP; Rechtstexte werden nie automatisch veröffentlicht.

## 12. Abschluss nach Audit und finalem CI-Lauf

- **Unabhängiger Audit (einmalig, read-only):** Bewertung vor Fixes Spec 7/10, Design 6/10, Correctness 6/10, Quality 7/10. Befunde: (1) `LEGAL_MAIL_PROVIDER` war unbedingt Pflicht → bedingt pflichtig bei aktivem E-Mail-Versand; (2) Cleanup ohne DB-Test → Integrationstest `9b`; (3) „Analysedatenbank“ → „Analyse-Tabellen“; (4) fehlender Build-Phase-Test für `legalPageRobots` → neue Unit-Tests; (5) fehlende `id`/veraltete Zahlen in Berichten → korrigiert; (6) Design-Hinweise (doppelte E-Mail-/Übersetzungslogik, großer `legal.ts`-Block, zusätzlicher DB-Lesezugriff) als technische Schuld dokumentiert, nicht blockierend. Kein zweiter Audit.
- **Behebung/Commits:** `4c36e30` (Audit-Fix) und `e416bae` (Test-Isolation: Cleanup-Fixture entfernt aktive Sitzung/Token vor späterem Passwort-Reset-Test). Vorherige Commits: `f53cbdc` (Code/Entwürfe/Doku), `f512a0b` (Berichte). Finaler Dokumentations-Commit (Doku-only, PR-Head).
- **CI:** `53231769430` auf `4c36e30`: 4/5 success, Integration fehlgeschlagen wegen Fixture-Rest (Testisolation, kein Cleanup-/App-Fehler). **Finaler Code-Commit `e416bae`:** Run [`53232247573`](https://github.com/HobbyScripter/webradio-website/actions/runs/53232247573), **5/5 Jobs success** (Lint, Type Check, Unit 135 Suiten/1.611 Tests, Build, Integration 22 Suiten: 21 passed/1 skipped, 351 Tests passed/6 skipped, `db:migrate` + `db:verify`). Lauf `53232247573` ist der finale CI-Nachweis; der Doku-Commit ändert nur Markdown (CI-Lauf im PR).
- **PR #14:** offen, **Ready for review** (nicht mehr Draft), `mergeable: true` / `mergeable_state: clean`, 19 Commits, 351 Dateien; PR-Beschreibung mit Phase-3E–3H-Ergebnissen, Audit-/CI-Nachweisen und Berichtslinks aktualisiert. **Nicht gemergt:** kein Merge-SHA, kein neues Produktionsdeployment (`dpl_66dLSbzLJgERsjpL4AJ9jDXRgj5V` bleibt letztes Deployment).
- **Produktion:** unverändert; Ledger 26; Migration 27/28 nicht ausgeführt; keine Vercel-Variablen geändert; Restore-DB `phase3c-restore-test` nicht gelöscht; keine Rechtstexte veröffentlicht.
- **Offene Freigaben:** G-05, G-07, G-08, G-09/G-10 (Migration 28 separat nach 90-Tage-Beobachtung), Merge- und Deployment-Freigabe sowie Klärung der Vercel-Auto-Deploy-Kopplung (Migration 27 zuerst oder Auto-Deploy pausieren), Restore-DB-Löschung/-Aufbewahrung. **Es gilt weiter: kein Merge, keine Produktionsmigration 27/28, kein Produktionsdeployment, keine Vercel-Variablenänderung und keine Löschung der Restore-DB ohne ausdrückliche Freigabe.**
