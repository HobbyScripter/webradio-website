# Phase 3G – GitHub Merge Report (PR #14)

**Datum:** 2027-01-02 (UTC)
**PR:** https://github.com/HobbyScripter/webradio-website/pull/14
**Titel:** `feat: Phase-2-Härtung, Migration 27/28 und Phase-3D-Production-Readiness`
**Branch:** `feature/phase1b-rbac` → `master`
**Basis (`origin/master`):** `0bd57bc7cea737ff7e4f33296838d24d5c67329e`
**Geprüfter Head:** Berichtsstand `f512a0b60cac4ae52f45ac4755e989c35c562116` (16 Commits) plus Audit-Fix-Commit; finaler Head und CI-Lauf in §7
**Status:** **NICHT GEMERGT – vorbereitet, wartet auf ausdrückliche Nutzerfreigabe**

## Statusübersicht

| Punkt | Status |
| --- | --- |
| PR-Kontrolle (Branch, Commits, Doku, Konflikte, Secrets) | **PASS** |
| CI auf Head `f53cbdc` | **PASS** (Run `53227989340`, 5/5 Jobs success) |
| Draft-Status | derzeit **Draft**; wird erst nach Audit und finalem CI-Lauf auf „Ready for review“ gesetzt |
| Merge-Konflikte | keine (`mergeable: true`) |
| Merge-Strategie | dokumentiert: Merge-Commit (Projektkonvention), Alternative Squash dokumentiert |
| Merge-Befehl / GitHub-Aktion | vorbereitet, **nicht ausgeführt** |
| Merge-Entscheidung | **BLOCKED** – ausdrückliche Nutzerfreigabe erforderlich |
| Merge-SHA | **nicht vorhanden** (nicht gemergt) |
| Zielbranch-Kontrolle / CI auf `master` | **NOT TESTED** (erst nach Freigabe/Merge) |

## 1. PR-Prüfung

- Branchstand lokal = `origin/feature/phase1b-rbac`; keine Force-Pushes; PR offen gegen `master`.
- Stand `f512a0b` gegen `master`: 349 Dateien (344 bei `f53cbdce` + fünf Phase-3E–3H-Berichte), 16 Commits; mit dem Audit-Fix kommt die neue Testdatei `src/lib/__tests__/legal-metadata.test.ts` hinzu (350 Dateien im finalen Code-Stand; exakte Werte in §7).
- Enthalten: RBAC/Auth/Sessions/Reauth, Desktop Account Linking, Admin, News Assistant, Legal-Management, Download-System, Migrationen 27/28 (Ledger-konsistent, 27 vor 28), API-Sicherheit, 7-sprachige i18n, Dokumentation, Tests, Deployment-Konfiguration.
- Keine unzugehörigen Dateien; einzige Löschung `src/lib/auth-middleware.ts` gehört zur RBAC-Ablösung. Keine `.env`/Schlüssel/Secrets im Diff; Secret-Scan PR-Diff/PR-Historie 0 Treffer.
- Keine Merge-Konflikte: GitHub meldet `mergeable: true` (zum Prüfzeitpunkt `mergeable_state: unstable`, weil der CI-Lauf noch lief; nach Abschluss grün).
- PR-Beschreibung wird nach dem finalen Commit um Phase-3E–3H-Ergebnisse und Berichtslinks aktualisiert.

## 2. GitHub CI

CI-Workflow `.github/workflows/ci.yml` (Permissions nur `contents: read`), Trigger u. a. `pull_request` und `push` auf `master`:

| Job | Inhalt | Ergebnis Run `53227989340` (Head `f53cbdc`) |
| --- | --- | --- |
| Lint | `npm ci`, Contract emit, `npm run lint` | **success** (01:15:20Z) |
| Type Check | `npm ci`, Contract emit, `npm run type-check` | **success** (01:15:16Z) |
| Unit Tests | `npm ci`, Contract emit, `npm test`, `npm audit --audit-level=critical` | **success** (01:15:10Z) |
| Integration (PostgreSQL) | Postgres 18.4 Service, `db:migrate`, `db:verify`, `npm run test:integration` (22 Suites inkl. Race/S3) | **success** (01:17:22Z) |
| Build | `npm ci`, Contract emit ohne DB-Credentials, `npm run build` | **success** (01:16:05Z) |

Run-URL: https://github.com/HobbyScripter/webradio-website/actions/runs/53227989340 — Lauf 2027-01-02T01:13:53Z bis 01:17:23Z, Gesamtergebnis `success`. Keine Checks umgangen oder übersprungen. Der finale CI-Lauf auf dem letzten Commit (nach Audit/Berichtsergänzung) wird in §7 nachgetragen.

## 3. Merge-Strategie und Auswirkungen auf `master`

**Empfohlene Strategie: Merge-Commit („Create a merge commit“).**

- Projektkonvention: `master` integriert PRs bereits über Merge-Commits (z. B. `#8`, `#9`, `#10` in der jüngeren Historie).
- Erhält die 15 nachvollziehbaren Commits inklusive Migrations-/Audit-Historie und die PR-Referenz; kein Rebase, kein Force-Push.
- Alternative Squash-Merge würde einen einzelnen Commit erzeugen und die Zwischenhistorie (u. a. Snapshot-Commit) glätten; nicht gewählt, weil die Projektkonvention Merge-Commits ist und die Migrations-/Prüfhistorie erhalten bleiben soll.
- Branch `feature/phase1b-rbac` nach Merge zunächst **nicht löschen** (Nachvollziehbarkeit bis Abschluss von Migration 28/Produktionsprüfung); Löschung nur mit Freigabe.

**Auswirkungen auf `master`:**

- `master` erhält Änderungen an 349 Dateien (nach Berichten), darunter Migrationen 27 und 28, Vertragsartefakte, RBAC/Feature-Code und Dokumentation.
- Der Merge selbst führt **keine** Datenbankmigration aus.
- **Kritische Kopplung:** Vercel ist mit dem GitHub-Repository verbunden und deployt `master`-Commits automatisch in Production. Beleg: Master-Commit `0bd57bc` (2026-12-26T20:30:01Z) → Produktionsdeployment `dpl_66dLSbzLJgERsjpL4AJ9jDXRgj5V` erstellt 2026-12-26T20:30:05Z (4 Sekunden später); frühere Production-Deployments stammen ebenfalls von `master`. Ein Merge in `master` löst daher voraussichtlich **sofort ein Produktionsdeployment** des neuen Codes aus – **bevor** bei derzeit Ledger 26 die erforderliche Migration 27 läuft. Das verletzt die Reihenfolge „Migration 27 vor neuem Anwendungscode“ und die Trennung von Merge und Deployment.
- **Konsequenz für die Freigabe:** Entweder (A) zuerst Migration 27 im freigegebenen Wartungsfenster ausführen und unmittelbar danach mergen (Auto-Deploy), oder (B) Vercel-Production-Auto-Deploy vor dem Merge pausieren (Einstellung muss durch Betreiber/Nutzer erfolgen; nicht geändert) und nach Migration 27 separat deployen. Ein Merge ohne eine dieser Maßnahmen ist nicht empfohlen.

## 4. Vorbereiteter Merge-Befehl / GitHub-Aktion (nicht ausgeführt)

Nach ausdrücklicher Nutzerfreigabe **und** Klärung der Auto-Deploy-Kopplung:

1. Vorab: `db migrate --show --to 20261227T1611_download_events` read-only prüfen, Ledger 26 bestätigen, Freigaben G-07/G-08 (und ggf. Deployment-Freigabe) dokumentieren.
2. Aktuellen PR-Head prüfen (`sha` muss dem freigegebenen Commit entsprechen).
3. Merge über GitHub-UI „Create a merge commit“ **oder** API (äquivalent; `gh` ist lokal nicht installiert):

```bash
# Vorbereitet, NICHT ausführen ohne ausdrückliche Freigabe:
# GitHub REST API (Token aus Umgebung, kein Token in Logs):
# PUT https://api.github.com/repos/HobbyScripter/webradio-website/pulls/14/merge
# Body: {"merge_method":"merge","sha":"<FREIGEGEBENER_HEAD_SHA>"}

# Falls gh installiert wird:
gh pr merge 14 --merge --match-head-commit <FREIGEGEBENER_HEAD_SHA>
```

4. Merge-SHA aus der API-Antwort erfassen, `master` auf den Merge-Commit prüfen, CI-Lauf auf `master` (`push`-Event) abwarten und protokollieren; Vercel-Deployment-ID nur nach Freigabe/Deployment erfassen.
5. Kein Force-Push, kein eigenständiges Mergen, kein eigenständiges Deployen.

**Erforderlicher Freigabe-Wortlaut (Vorschlag):** „Ich genehmige den Merge von PR #14 (`feature/phase1b-rbac`) in `master` auf dem geprüften Commit `<SHA>` unter Berücksichtigung der Vercel-Auto-Deploy-Kopplung. [ ] Migration 27 wurde vorher freigegeben/durchgeführt **oder** [ ] Vercel-Production-Auto-Deploy ist vor dem Merge pausiert und das Deployment erfolgt separat nach Freigabe.“

## 5. Offene Punkte vor Merge

1. Unabhängiges Audit (Phase 3F.6) abschließen; Befunde beheben, Tests erneut ausführen, Berichte ergänzen.
2. G-05: Formale Freigabe Restore-Runbook/Notfallkontakte.
3. G-07: Betreiberangaben/Rechtsprüfung/Veröffentlichung der Rechtstexte.
4. G-08: Freigabe Migration 27 + Wartungsfenster (und Klärung Auto-Deploy/Deployment-Freigabe).
5. G-09/G-10: Migration 28 separat, nicht Teil des Merges/Deployments.
6. Draft-Status nach abgeschlossenem Audit und finalem grünen CI-Lauf auf „Ready for review“ setzen (Audit abgeschlossen, Befunde behoben; CI-Bestätigung in §7).
7. PR-Beschreibung mit Phase-3E–3H-Ergebnissen und Links aktualisieren.

## 6. Merge-Status

- **Gemergt:** nein (PR offen, Draft).
- **Merge-SHA:** nicht vorhanden.
- **Merge-Commit auf `master`:** nicht vorhanden.
- **CI auf `master`:** nicht ausgelöst (kein Merge).
- **Deployment:** kein neues Produktionsdeployment; letztes bleibt `dpl_66dLSbzLJgERsjpL4AJ9jDXRgj5V` (master `0bd57bc`).

## 7. Nachtrag nach Audit und finalem Commit

Wird nach dem unabhängigen Audit ausgefüllt: finaler Head-Commit, finaler CI-Lauf (Run-ID, 5/5 Jobs), PR-Beschreibungsstand, Draft-Status, Dateizahl. **Merge bleibt bis zur ausdrücklichen Freigabe gesperrt.**
