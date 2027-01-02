# Phase 2B – Unabhängiger Nachaudit der Phase-2A-Korrekturen (F-01 bis F-12)

> **Historischer Prüfstand (vor 2026-12-21):** Dieses Dokument beschreibt einen früheren Stand ohne Produktionszugriff. Die Produktion steht seit 2026-12-21T14:49:38.285Z auf **Ledger 26** (Migration 26 angewendet; PR #10/Deployment `058ed9e`). Aussagen wie „Migration 26–28 ausstehend“ gelten nur für den damaligen Prüfstand; ausstehend sind 27 und 28. Aktueller Stand: `docs/PHASE3C_BLOCKER_RESOLUTION_AND_GITHUB_PR_REPORT.md`.

- **Datum:** 29.12.2026
- **Auditart:** unabhängiger, read-only Nachaudit
- **Worktree:** `F:/Dev/webradio-website-phase1b`
- **Branch:** `feature/phase1b-rbac`
- **HEAD:** `2738fdbdb3a058083fdff575eebd7be0b2d2ef89` (Parent `cd6497e`)
- **Referenzbericht Phase 2A:** `docs/PHASE2A_CORRECTION_REPORT.md` (untracked, 25.491 Zeilen; Aussagen wurden nicht als Beweis übernommen)
- **Einzige Änderung durch dieses Audit:** diese Datei `docs/PHASE2B_AUDIT_REPORT.md`

---

## 1. Auftrag, Umfang und Grenzen

Geprüft wurden die Phase-2A-Korrekturen F-01 bis F-12 eigenständig am Quellstand des Worktrees sowie durch unabhängige lokale Test-, Build- und Migrationsläufe. Zusätzlich wurde eine Migrationsvorprüfung für Phase 3 ohne Produktionszugriff durchgeführt.

**Grenzen (eingehalten):**

- Keine Codekorrektur, keine Formatierung, kein Refactoring.
- Kein Commit, Push, Merge, PR, Deploy, Tag, Release, Reset, Clean oder Branchwechsel.
- Keine Produktionsdatenbank, kein Produktionszugriff, keine Produktionsmigration, keine externen Systeme.
- Keine Änderung an anderen Worktrees oder am Desktop-Repo; keine Secrets ausgegeben.
- Keine Schreibaktion in einer Datenbank des Projekts (nur isolierte Temp-PostgreSQL-Instanz auf `127.0.0.1:55433`).

## 2. Ausgangszustand und Projektvorgaben (Phase 0)

| Prüfpunkt | Ergebnis |
|---|---|
| Repo/Pfad | `F:/Dev/webradio-website-phase1b` |
| Branch | `feature/phase1b-rbac` |
| HEAD | `2738fdbdb3a058083fdff575eebd7be0b2d2ef89`, Parent `cd6497e` |
| Git-Status zu Beginn | 61 modifizierte getrackte Dateien, 0 staged, 16 untracked Phase-2A-Dateien + `docs/PHASE2A_CORRECTION_REPORT.md` = 17 untracked (`-uall`) |
| `git diff --stat` | 61 Dateien, +1602/−703 (passend zum Phase-2A-Bericht) |
| Projektvorgaben | `AGENTS.md` enthält nur den Next.js-16-Agent-Hinweis (Doku in `node_modules/next/dist/docs/`); keine weiteren Projektregeln gefunden |
| `Pre_Changelog.md` | im Projekt nicht vorhanden; eine Datei außerhalb des Projekts (`../WebRadio/Pre_Changelog.md`) wurde nicht gelesen/verwendet. Fehlen wird hier dokumentiert, nicht ersetzt. |
| Phase-2A-Bericht | vorhanden und gelesen (Stichproben und gezielte Vergleiche); nicht als Nachweis übernommen |

**Migrations- und Vertragsstand:** 29 Migrationsverzeichnisse in `migrations/app` (ohne `refs`), davon 28 in der angewendeten Kette/Ledger bis Contract `06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f`. Das verbleibende Verzeichnis `migrations/app/20261031T1732_legal_documents` ist eine bekannte, nicht angewendete Alt-Branch-Migration (bereits im Phase-6-Bericht erwähnt; vorbestehend, nicht durch Phase 2A eingeführt). `migrations/app/refs/db.json` stand zu Beginn und steht weiterhin auf `54dabe35…` (siehe B-04).

## 3. Prüfmethodik und Statusdefinitionen

- Jede F-Anforderung wurde am Code, an Migrationen/Contract, an Doku/Rechtstexten und an den Tests eigenständig geprüft.
- Phase 2 wurde vollständig unabhängig ausgeführt: Unit, Integration, Typecheck, Lint, i18n-Audit, Contract-Emit, Fresh-DB-Migration, Upgrade-Migration ab `54dabe35…`, Strict-DB-Verify, `git diff --check`, isolierter Production-Build in einer Temp-Kopie.
- Zusätzlich wurden gezielte Einzelprüfungen durchgeführt (u. a. exakte F-05-Regex-Prüfung direkt aus dem Quelltext, Einzelklassifikation der 188 i18n-Strict-Treffer, Integrationslauf mit `--detectOpenHandles`).

**Statuswerte:**

- **PASS** – Anforderung erfüllt, unabhängig nachgewiesen.
- **WARNING** – Anforderung im Kern erfüllt, aber mit konkretem Restrisiko, Randfall oder offener Härtung.
- **FAIL** – Anforderung nicht erfüllt.
- **BLOCKED** – Prüfung/Nachweis ohne externe Umgebung oder Produktionszugriff nicht möglich.
- **NOT TESTED** – nicht ausgeführt (mit Begründung).

**Schweregrade:** Hoch / Mittel / Niedrig / Hinweis.

## 4. Befundübersicht

### 4.1 Prüfitems F-01 bis F-12

| ID | Schweregrad | Status | Begründung | Fundstelle (Datei:Zeile) | Maßnahme | Risiko |
|---|---|---|---|---|---|---|
| F-01 | Hinweis | **PASS** | DNT/GPC, Bots und Prefetch werden einheitlich übersprungen; Download-Weiterleitung 307 bleibt; Migration 28 entfernt die 6 alten Spalten; 90-Tage-Retention löscht auch `DownloadEvent`; Rechtstexte/Doku konsistent; Positiv-/Negativtests vorhanden. | `src/lib/analytics/website.ts:17-29,55-62,248-285`; `src/app/api/analytics/pageview/route.ts:38`; `src/app/api/downloads/[assetId]/route.ts:139-165`; `migrations/app/20261229T1457_minimize_download_events/ops.json` | Keine Korrektur nötig. Betriebshinweis: Retention hängt am Analytics-Schedule und ist vor Produktionsstart zu verifizieren (G-08). | Gering; ohne laufenden Schedule würden Daten länger als 90 Tage gehalten. |
| F-02 | Hinweis | **PASS** | Rate-Limits `profileUpdate` (10/15 min) und `profileUpdateIp` (20/15 min, nur bei vertrauenswürdigem Proxy) laufen vor Nutzer-Lesen und Passwortprüfung; `currentPassword` ist Pflicht; E-Mail-Wechsel setzt `emailVerified:null`, invalidiert ungenutzte Verify-/Reset-Tokens, rotiert den Token-Hash der aktuellen Session (Reauth-Bindung ungültig, Session bleibt über `sessionId` gültig), löscht andere Web-Sessions und widerruft Desktop-Sessions/-Geräte samt offener Requests in einer Transaktion; Audit ohne E-Mail/Passwort; Reauth-Cookie wird geleert und eine Sicherheitsbenachrichtigung erzeugt. Ein enger Login-Race bleibt (B-01). | `src/app/api/account/profile/route.ts:62-110,118-200`; `src/lib/reauth.ts:81-86,238`; `src/lib/server-auth.ts:65`; `src/lib/__tests__/desktop-account-linking.integration.test.ts:1142-1238`; `src/app/api/__tests__/profile-route.test.ts` | Optional: Login-Session-Erzeugung an erwartete E-Mail/Credential-Epoche binden (B-01). | Niedrig; eine parallele Anmeldung mit altem Passwort kann nach dem Wechsel eine Session behalten. |
| F-03 | Hinweis | **PASS** | DB-Fehler und fehlendes Dokument sind getrennt: `getPublishedLegalDocument` gibt nur bei fehlender Zeile `null` zurück und wirft sonst `LegalDocumentUnavailableError`; Logging nur mit Fehlerkette ohne Rohmessage; alle drei Legal-Seiten zeigen einen `role="alert"`-Fehlerzustand statt des Templates; `LegalConsentNotice` zeigt einen Inline-Fehler und loggt sicher; Registrierungs-Consent ist nicht kritisch; Fehlerpfade getestet. | `src/lib/legal-document-service.ts:20-45,214-245`; `src/lib/cached-content.ts:50-54`; `src/components/public/LegalDocument.tsx:130-170`; `src/components/public/LegalConsentNotice.tsx:21-38`; `src/app/[locale]/(public)/{datenschutz,impressum,nutzungsbedingungen}/page.tsx:43-73`; Tests in `legal-document-service.test.ts`, `legal-pages.test.tsx`, `legal-consent-notice.test.tsx` | Keine Korrektur nötig. | Gering. |
| F-04 | Hinweis | **PASS** | Advisory-xact-Lock `pg_advisory_xact_lock(864201503, hashtext(type))` serialisiert Schreiben je Dokumenttyp; der Namespace wird mit dem Report-Lock geteilt (B-10, geringes Kollisionsrisiko); Re-Read nach Sperre; Publish/Archivierung/Audit in einer Transaktion; parallele Publishes mit unterschiedlichem Inhalt erzeugen eindeutige Versionsnummern und nur eine PUBLISHED-Version. Restrisiko: erneutes/paralleles Publish desselben Drafts ist nicht idempotent (B-02). | `src/lib/legal-document-service.ts:43,50-56,186-201,340-411`; `src/lib/report-service.ts:53-58`; `src/lib/__tests__/legal-lifecycle.integration.test.ts:313-390` | Doppel-Publish auf Nicht-DRAFT mit 409 ablehnen oder bestehende Version idempotent zurückgeben (B-02). | Mittel: unbeabsichtigte Extra-Version/Archivierung bei Doppelklick oder Retry; keine doppelten Nummern oder mehreren PUBLISHED-Versionen. |
| F-05 | Mittel | **WARNING** | `FOREIGN_PROVIDER_PATTERN` ist entfernt; Rollenformen, `Verantwortlicher: vercel.com`, `Vercel ist der Verantwortliche`, `Verantwortlich für diese Website ist Vercel Inc.` und `Verantwortlich zeichnet Vercel Inc.` werden blockiert; legitime Hosting-Nennungen bleiben erlaubt. Die Substantivvariante `Die Verantwortung für diese Website liegt bei Vercel Inc.` wird nicht erkannt (B-03). | `src/lib/legal-template.ts:88-103,121-125`; `src/lib/__tests__/legal-template.test.ts:58-85` | Muster um `Verantwortung … (liegt|trägt) … bei`-Formen ergänzen und die fehlenden Block-/Allow-Varianten sowie die Substantivform als Testfälle aufnehmen (B-03). | Mittel: eine unzutreffende Verantwortlichen-Angabe könnte durch die Veröffentlichungsprüfung rutschen; redaktionelle/rechtliche Freigabe bleibt zusätzliches Gate. |
| F-06 | Hinweis | **PASS** | Seite nutzt `requireAdminSession('analytics.view')` und `canManage = hasPermissionKey(..., 'system.settings.manage')`; UI blendet Formular/Edit-Buttons ohne Manage-Recht aus und zeigt einen Nur-Lese-Hinweis; API: GET `analytics.view`, POST/PATCH `system.settings.manage` plus Same-Origin über `requireAdminActor`. | `src/app/[locale]/(admin)/admin/data-sources/page.tsx:22-26`; `src/components/radio-stations/AdminDataSources.tsx`; `src/app/api/admin/data-sources/route.ts:15,29,46`; `src/lib/radio-stations/api.ts:32-55`; `admin-data-sources-page.test.tsx:49-61`; `admin-data-sources.test.tsx:24-40` | API-Tests um die exakten Permission-Keys ergänzen (B-06). | Niedrig. |
| F-07 | Hinweis | **PASS** | `listManageableUserOverridePermissions` spiegelt `canActorManageUserPermission`; Seite übergibt serverseitig berechnete Auswahl sowie `canAssign`/`canRevoke`/`isTargetSystemAdmin`/`isSelf`; UI filtert Permission- und Effekt-Optionen und blendet das Formular bei SYSTEM_ADMIN, Selbständerung oder fehlender Berechtigung aus; Backend prüft Rollen, Target (kein SYSTEM_ADMIN, ADMIN-Target nur durch SYSTEM_ADMIN), Rollenfreigabe, `canActorManageUserPermission`, `roles.assign`/`roles.revoke`, Reauth und Sperren. Tests für UI und Backend vorhanden. | `src/lib/permissions.ts:372-430`; `src/lib/permission-service.ts:429-530`; `src/app/[locale]/(admin)/admin/users/[id]/page.tsx:82-90,366-369`; `src/components/admin/UserPermissionOverrides.tsx:30-40,53-120`; `permissions.integration.test.ts:445-760`; `user-permission-overrides.test.tsx` | Keine Korrektur nötig. | Gering. |
| F-08 | Hinweis | **PASS** | `isWebSessionActive` verwendet strikt `Temporal.Instant.compare(expiresAt, now) > 0`; alle Zähler/Listen (Konto, Admin-Benutzer, Konto-API, Admin-API, System-Admin Dashboard/Security/Infrastruktur) nutzen die Helfer; keine weiteren „Aktive Sitzungen“-Zähler gefunden (`auth-service.ts:754` nutzt `Session.all()` nur zum Widerrufen bei Rollenwechsel). Grenzfall `expiresAt == now` getestet. | `src/lib/account-sessions.ts:20-53`; Aufrufer: `account/page.tsx:38`, `admin/users/[id]/page.tsx:65`, `api/account/sessions/route.ts:24`, `api/admin/users/[id]/route.ts:23`, `system-admin/{page,security/page,infrastructure/page}.tsx`; `src/lib/__tests__/account-sessions.test.ts:57-90` | Keine Korrektur nötig. System-Admin-Seiten wurden nicht separat gerendert/getestet (Helper + Typecheck/Build decken die Verwendung ab). | Gering. |
| F-09 | Hinweis | **PASS** | Alle Website-Downloadlinks laufen über `trackedDownloadHref(assetId, entryPoint)` (URL-encodiert); Home-Hero und Home-DownloadSection nutzen `?src=home` (inkl. Copy-Link), `DownloadButton` Default `download-button`, `ReleaseAssets` Default `releases`; `asset.id`-Fallback auf validierte GitHub-URL; `sanitizeEntryPoint` Allowlist (`releases`, `home`, `download-button`, `release-card`, sonst `unknown`); Ziel-URL wird serverseitig mit `isValidGitHubReleaseDownloadUrl` geprüft; kein Open Redirect. | `src/lib/download-links.ts:8-10`; `src/components/public/home/HeroDownloadCta.tsx:179,196`; `src/components/public/home/DownloadSection.tsx:96`; `src/components/public/DownloadButton.tsx:132`; `src/components/public/ReleaseAssets.tsx:106`; `src/lib/download-tracking.ts:41,85`; `src/app/api/downloads/[assetId]/route.ts:128,170-173`; `download-section.test.tsx`, `public-ui.test.tsx` | Keine Korrektur nötig. | Gering. |
| F-10 | Hinweis | **PASS** | Legal-Chrome nutzt `legal.*`-Keys; `legal.translationNotice` nur bei `translated === true`, sonst `germanOriginalNote`; `translated` wird nur gesetzt, wenn lokalisierter Titel/Inhalt abweicht; 7 Sprachdateien haben je 1077 Keys, 0 fehlend/extra; keine erfundenen Rechtstext-Übersetzungen; Legal-Dateien enthalten 0 Strict-Hardcodes im öffentlichen Chrome (nur 5 im Admin-Editor). 188 vorbestehende Hardcodes verbleiben (B-08). | `src/lib/legal-page-labels.ts:25-65`; `src/lib/legal-document-service.ts:214-245`; `src/components/public/LegalDocument.tsx:152`; `src/components/public/LegalConsentNotice.tsx:32-36`; `src/i18n/messages/{de,en,nl,fr,es,it,pl}.json`; `scripts/i18n-audit.mjs` | i18n-Altbestand separat abbauen (B-08). | Niedrig; Strict-Gate bleibt repo-weit rot, aber ohne Rückschritt durch Phase 2A. |
| F-11 | Hinweis | **PASS** | Doku zu Analytics, Datenschutz, Downloads, Retention und Legal-Checkliste ist konsistent zu Code und Migration 28; Zielmarker in `PHASE_PLATFORM6_FINALIZATION_REPORT.md:221` auf `06df2836…` aktualisiert mit ehrlichem Historienhinweis (Produktionsangaben Ledger 25/Marker `8a2e5add…` nicht neu geprüft); `.env.vercel.production` enthält unverändert nur die Schlüsselnamen `DATABASE_URL_POOLED`, `DIRECT_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET` (keine Secrets ausgegeben). Offene Punkte: Ref `54dabe35…` (B-04) und destruktive Migration 28 gegen die DEPLOYMENT-Policy (B-05). | `docs/ANALYTICS.md:143-155`; `docs/PRIVACY.md:25,188-196,245`; `docs/DOWNLOAD_SYSTEM.md:69-129`; `docs/LEGAL_LAUNCH_CHECKLIST.md:45,195`; `docs/PHASE_PLATFORM6_FINALIZATION_REPORT.md:221`; `src/lib/legal.ts:441` | Ref fortschreiben und Betreiber-Ausnahme für destruktive Migration dokumentieren (B-04/B-05). | Mittel für die Migration (Policy/Rollback), gering für die Doku selbst. |
| F-12 | Mittel | **WARNING** | Tests für 10 Desktop-Geräte (11. → 409 `device_limit_reached`, Request bleibt PENDING, nach Widerruf wieder frei), Legal-DB-Fehler/ConsentNotice, Publish-Races, Berechtigungen, Retention/Tracking und Profil-E-Mail-Wechsel sind vorhanden und grün. S3-Suite wird ohne Testumgebung übersprungen (B-07). API-Permission-Keys nur mittelbar geprüft (B-06). Jest-Ein-Sekunden-Hinweis im Standardlauf, ohne offene Handles (B-09). Keine Test-/Temp-Dateien im Repo. | `src/lib/__tests__/desktop-account-linking.integration.test.ts:1099-1139`; `src/lib/__tests__/news-media-s3.integration.test.ts:38-43,167-305`; `src/app/api/admin/radio-stations/__tests__/admin-api.test.ts:150-152`; `src/lib/__tests__/legal-lifecycle.integration.test.ts:313-390`; `src/lib/__tests__/website-analytics.test.ts:271-305` | S3-Testumgebung bereitstellen; API-Test-Assertions ergänzen; Jest-Hinweis beobachten (B-06/B-07/B-09). | S3-Medienpfade ungeprüft; übrige Abdeckung gut. |

### 4.2 Zusatzbefunde B-01 bis B-10

| ID | Bezug | Schweregrad | Status | Begründung | Fundstelle (Datei:Zeile) | Maßnahme | Risiko |
|---|---|---|---|---|---|---|---|
| B-01 | F-02 | Niedrig | **WARNING** | Paralleler Login mit alter E-Mail kann eine Web-Session anlegen, nachdem der E-Mail-Wechsel andere Sessions gelöscht hat: `authenticateUser` prüft das Passwort vor der Session-Transaktion; `createDatabaseSession` sperrt die User-Zeile erst danach und prüft nur Kontostatus/Sperre, nicht die E-Mail. | `src/lib/auth-service.ts:392-411`; `src/lib/auth.ts:177-205`; `src/app/api/account/profile/route.ts:145-169` | Erwartete E-Mail oder Credential-Epoche in `createDatabaseSession` gegen die gesperrte User-Zeile prüfen; Test für den Race ergänzen. | Niedrig: kennt das korrekte Passwort voraus; Session bleibt nach Wechsel bestehen. |
| B-02 | F-04 | Mittel | **WARNING** | Doppeltes/paralleles Publish desselben Drafts ist nicht idempotent: Der zweite Aufruf sieht nach der Sperre `PUBLISHED` (nicht `DRAFT`), fällt in den Pfad „neue PUBLISHED-Version anlegen“ und erzeugt Version N+1, während die erste Version archiviert wird. Der Test bestätigt zwei erfolgreiche Aufrufe mit unterschiedlichen Versionsnummern. | `src/lib/legal-document-service.ts:348-387`; `src/lib/__tests__/legal-lifecycle.integration.test.ts:357-390` | Bei mitgegebener `documentId` und Status ungleich `DRAFT` mit 409 ablehnen oder die bestehende Version unverändert zurückgeben. | Mittel: unbeabsichtigte Zusatzversion und Doppel-Audit bei Doppelklick/Retry; keine doppelten Nummern, keine mehreren PUBLISHED-Versionen. |
| B-03 | F-05 | Mittel | **WARNING** | Regex-Lücke für die Substantivform: `Die Verantwortung für diese Website liegt bei Vercel Inc.` wird von keinem der drei Muster blockiert. Geprüft durch Ausführung der exakten Muster aus `legal-template.ts` gegen 14 Fälle; alle anderen erwarteten BLOCK-Fälle blockieren, alle erwarteten ALLOW-Fälle bleiben erlaubt. | `src/lib/legal-template.ts:88-103,121-125`; `src/lib/__tests__/legal-template.test.ts:58-85` | Zusätzliches Muster für `Verantwortung … liegt/trägt … bei <Fremdanbieter>` und Testfälle ergänzen. | Mittel: Falschangabe im Impressum könnte die Veröffentlichung passieren; rechtliche Freigabe bleibt Gate. |
| B-04 | F-11 | Niedrig | **WARNING** | `migrations/app/refs/db.json` steht weiter auf `54dabe35…` (Stand nach Migration 27) statt auf dem neuen Contract-Ziel `06df2836…`. README und DEPLOYMENT weisen ausdrücklich darauf hin, dass `db migrate` den Ref nicht fortschreibt und der nächste `migration plan` sonst von einem älteren Stand plant. | `migrations/app/refs/db.json:1-4`; `README.md:69-73`; `docs/DEPLOYMENT.md:338-340` | Ref auf `06df2836…` setzen bzw. mit `--advance-ref db` arbeiten und vor der nächsten Migrationsplanung prüfen. | Niedrig für Fresh-Migrate und expliziten `--to`-Pfad; Planungsfehler für Folge-Migrationen möglich. |
| B-05 | F-11/Phase 3 | Mittel | **WARNING** (Gate) | Migration 28 besteht aus 6 `dropColumn`-Operationen mit `operationClass: destructive`. `DEPLOYMENT.md` §10 verlangt bei destruktiven Operationen den Abbruch und eine additive Migration; §11 stellt klar, dass ein Vercel-Rollback DB-Migrationen nicht rückgängig macht und destruktive Migrationen nicht rückwärtskompatibel sind. | `migrations/app/20261229T1457_minimize_download_events/ops.json:5,55,105,155,205,255`; `docs/DEPLOYMENT.md:335-340,345-352` | Dokumentierte Betreiber-Ausnahme oder Policy-Anpassung, Wartungsfenster, Runbook mit Backup-/Restore-Kriterien und Deploy-Reihenfolge. | Ohne Ausnahme ist die Migration nicht regelkonform; Rollback nur über Backup/PITR. |
| B-06 | F-06/F-12 | Niedrig | **WARNING** | Die API-Tests mocken `assertPermission` und prüfen für `POST/PATCH /api/admin/data-sources` nicht die exakten Keys (`system.settings.manage` bzw. GET `analytics.view`); der Seitentest prüft dagegen `analytics.view` und `canManage`. Der Code setzt die richtigen Keys. | `src/app/api/admin/radio-stations/__tests__/admin-api.test.ts:150-152`; `src/app/api/admin/data-sources/route.ts:15,29,46`; `src/app/[locale]/(admin)/__tests__/admin-data-sources-page.test.tsx:49-61` | Assertions auf `assertPermissionMock` mit den konkreten Permission-Keys ergänzen. | Niedrig: geringerer Regressionsschutz für die API-Rechte. |
| B-07 | F-12 | Mittel | **BLOCKED** | S3-Integrationstests sind ohne `S3_TEST_ENDPOINT`, `S3_TEST_ACCESS_KEY`, `S3_TEST_SECRET_KEY` per `describe.skip` deaktiviert: 1 Suite, 6 Tests übersprungen. Keine isolierte S3-Testumgebung vorhanden; keine Produktions-S3-Zugriffe. | `src/lib/__tests__/news-media-s3.integration.test.ts:38-43,167-305` | Isolierte S3-kompatible Testinstanz bereitstellen und Suite ausführen. | Mittel: Upload-, WebP-, Sichtbarkeits- und Löschpfade sind in Phase 2B nicht geprüft. |
| B-08 | F-10 | Niedrig | **WARNING** | `node scripts/i18n-audit.mjs --strict` endet mit Exit 1 und 188 Treffern in 74 Dateien (Ausgangsbasis 191). Alle 188 Treffer sind echte UI-Texte, keine Marken-/Techniknamen; Verteilung: public 31, admin 84, account 17, developer 23, system-admin 11, auth 5, components 17. Legal-Chrome 0; Admin-Legal-Editor 5 (`admin/legal/[type]/page.tsx`: 4, `admin/legal/page.tsx`: 1). | `scripts/i18n-audit.mjs`; Beispiele: `src/app/[locale]/(public)/docs/page.tsx:119-182`; `src/app/[locale]/(admin)/admin/downloads/page.tsx:67-412`; `src/app/[locale]/(admin)/admin/legal/[type]/page.tsx:115,128,177,267`; `admin/legal/page.tsx:67` | Bestehende Hardcodes separat in die Kataloge überführen; Legal-Chrome ist sauber. | Niedrig; kein neuer Rückschritt durch Phase 2A, Strict-Gate bleibt repo-weit offen. |
| B-09 | F-12 | Niedrig | **WARNING** | Der Standard-Integrationslauf endet mit Exit 0, zeigt aber `Jest did not exit one second after the test run has completed`. Derselbe Lauf mit `--detectOpenHandles` endet mit Exit 0 und ohne Handle-Meldung (18 Suiten/295 Tests bestanden, 1 Suite/6 Tests übersprungen). | `C:/Users/DFark/AppData/Local/Temp/p2b-integration.log`; `C:/Users/DFark/AppData/Local/Temp/p2b-integration-handles.log` (außerhalb Repo; Laufzeitverhalten) | Teardown beobachten; bei CI-Einsatz `--detectOpenHandles` oder Force-Exit-Policy festlegen. | Niedrig; kein Handle-Leak nachgewiesen. |
| B-10 | F-04 | Niedrig | **WARNING** | Legal-Lock und Report-Lock teilen sich den Namespace `864201503` (`LEGAL_DOCUMENT_LOCK_NAMESPACE` und `REPORT_LOCK_NAMESPACE`), beide mit `hashtext(subject)`. Die Subjekte unterscheiden sich (`IMPRESSUM`/`DATENSCHUTZ`/`NUTZUNGSBEDINGUNGEN` vs. `report:…`/`report-decision:…`); nur eine 32-Bit-Hash-Kollision würde Transaktionen gegenseitig blockieren, keine Datenkorruption. Andere Locks sind getrennt (Developer `864201502`, Media `682341509`, System-Admin-Bigint-Key). | `src/lib/legal-document-service.ts:43,52`; `src/lib/report-service.ts:53-58,213,335`; `src/lib/developer-application-service.ts:38`; `src/lib/news/media-service.ts:360` | Eigenen Namespace für Legal-Dokumente vergeben (z. B. `864201504`) und Kollisionsfreiheit testen. | Niedrig: theoretische gegenseitige Blockade/Verzögerung, kein Datenverlust; die frühere Aussage „Namespace kollidiert nicht“ war falsch. |

## 5. Einzelprüfung F-01 bis F-12

### F-01 – Tracking-Filter, Datenminimierung, Migration 28, Retention, Datenschutztexte

- `shouldSkipTracking` (`src/lib/analytics/website.ts:55-62`) bündelt `isTrackingOptOut` (DNT `=== '1'`, GPC `=== '1'`), `isBotUserAgent` (BOT_PATTERN, Zeile 17-18) und `isPrefetchRequest` (`Sec-Purpose`/`Purpose`/`X-Purpose`/`X-Moz`). Pageview-Route (`api/analytics/pageview/route.ts:38`) und Download-Route (`api/downloads/[assetId]/route.ts:139`) verwenden denselben Filter.
- Der Download-Redirect bleibt unabhängig von Tracking: `Promise.allSettled` kapselt Ereignis/Aggregate; der 307-Redirect erfolgt immer (`route.ts:139-173`).
- `recordDownloadEvent` schreibt nur noch Zeitpunkt, Release-Tag, Kanal, GitHub-Asset-ID, internen Asset-Bezug, Dateiname, Plattform, Format und Einstiegspunkt (Allowlist in `src/lib/download-tracking.ts:41,85`).
- `prisma/contract.prisma`/Contract 28 führen `DownloadEvent` ohne die sechs alten Spalten; Migration 28 (`20261229T1457_minimize_download_events`) enthält genau 6 `dropColumn`-Operationen mit `operationClass: destructive`, Pre-/Postchecks und `from 54dabe35…` → `to 06df2836…`.
- `cleanupAnalyticsRetention` (`website.ts:248-285`) löscht `WebsitePageViewDaily`, `WebsiteDownloadRequestDaily`, `WebsiteDownloadStat` (`row.date.lt`) und `DownloadEvent` (`row.occurredAt.lt`) mit 90 Tagen; Test deckt alle vier Tabellen ab (`website-analytics.test.ts:271-305`).
- Rechtstexte und Doku beschreiben die Datenminimierung konsistent (`src/lib/legal.ts:441`; `docs/PRIVACY.md:25,188-196,245`; `docs/ANALYTICS.md:143-155`; `docs/DOWNLOAD_SYSTEM.md:69-129`; `docs/LEGAL_LAUNCH_CHECKLIST.md:45,195`). Keine widersprüchlichen Hinweise gefunden; ältere Planungsberichte (`ANALYTICS_SYSTEM_PLAN.md`, `PHASE_DA2_DOWNLOAD_ANALYTICS_REPORT.md`) sind als historische Dokumente eingeordnet.

**Ergebnis: PASS.** Hinweis: Die 90-Tage-Löschung ist nur wirksam, wenn der Analytics-Schedule in Produktion läuft; der Nachweis gehört zu den Betriebsgates (G-08).

### F-02 – Profil-Rate-Limit, E-Mail-Wechsel, Sessions, Reauth, Tokens, Parallelität

- Same-Origin-Prüfung zuerst (`profile/route.ts:64-67`), Session erforderlich (69-75), Rate-Limits `profileUpdate` (10/15 min) und `profileUpdateIp` (20/15 min) vor Body-Parsing, Nutzerlesen und Passwortprüfung (77-90). IP-Bucket nur bei vertrauenswürdigem Proxy (`getClientIp`); Unit-Test prüft beide Buckets (`profile-route.test.ts:123`).
- `currentPassword` ist im Zod-Schema Pflicht (`profile/route.ts:18`); ohne korrektes Passwort 401.
- E-Mail-Wechsel läuft in einer Transaktion (140-184): `User.email`, `emailVerified: null`; alle ungenutzten `EMAIL_VERIFICATION`- und `PASSWORD_RESET`-Tokens auf `usedAt`; Token-Hash der aktuellen Session rotiert; alle anderen Web-Sessions gelöscht; `revokeAllDesktopInTransaction(..., 'email_changed')` widerruft Desktop-Sessions und -Geräte und lehnt offene Auth-Requests ab (DENIED). `revokedReason` ist freier String ohne Enum-Constraint.
- Die aktuelle Web-Session bleibt gültig, weil die serverseitige Validierung über `sessionId` läuft (`validateDatabaseSessionById`, `server-auth.ts:65`); die Reauth-Bindung `computeReauthSessionBinding(session.token)` wird durch die Hash-Rotation ungültig und das Reauth-Cookie wird zusätzlich geleert (`profile/route.ts:191-194`). Integrationstest bestätigt ungültige alte Tokens, funktionierende neue Verifizierung, gelöschte andere Web-Session, widerrufene Desktop-Session/-Gerät, ungültige Reauth und 429-Rate-Limit (`desktop-account-linking.integration.test.ts:1142-1238`).
- Audit enthält nur `fieldsChanged` und Zähler, keine E-Mail/kein Passwort (173-189). Sicherheitsbenachrichtigung `security.email_changed` wird best-effort erzeugt (194-198).
- Parallelität: Rate-Limit ist atomar; ein paralleler Login mit alter E-Mail kann jedoch nach dem Löschen der Sessions eine neue Session anlegen (B-01, `auth-service.ts:392-411`). E-Mail-Kollisionen prüfen `existingUser` außerhalb der Transaktion; ein paralleler Doppelwechsel mit derselben Zieladresse kann im selben Konto münden, ohne Sicherheitsgrenze zu verletzen.

**Ergebnis: PASS mit WARNING B-01.**

### F-03 – DB-Fehler vs. fehlendes Dokument, Cache, Logging, ConsentNotice

- `getPublishedLegalDocument` (`legal-document-service.ts:214-245`) gibt `null` nur zurück, wenn keine veröffentlichte Zeile existiert (223); Lese-/Lokalisierungsfehler werden über `logLegalReadFailure` mit `describeErrorChain` (Name/Code/Root-Code/SQL-State/Tiefe, keine Rohmessage) protokolliert und als `LegalDocumentUnavailableError` geworfen (242-243). `getCachedLegalDocument` ist ein reiner Wrapper ohne `'use cache'` (`cached-content.ts:50-54`), sodass DB-Fehler nicht als leerer Cache-Inhalt kleben.
- Alle drei öffentlichen Legal-Seiten fangen den Fehler, setzen `unavailable = true` und übergeben es an `LegalDocument`; die Seite zeigt dann einen `role="alert"`-Fehlerzustand mit Titel/Text statt Template-Inhalt (`LegalDocument.tsx:152-170`; `datenschutz/page.tsx:43-71`; `impressum/page.tsx:45-72`; `nutzungsbedingungen/page.tsx:47-73`). Die Legal-Navigation/Footer bleibt erhalten (Test `legal-pages.test.tsx:192-232`).
- `LegalConsentNotice` fängt Fehler beim Laden offener Pflicht-Zustimmungen, loggt `describeErrorChain` und zeigt `legal.consentNoticeError` als Inline-Alert (`LegalConsentNotice.tsx:21-38`); es wird nie „keine Zustimmung nötig“ vorgetäuscht. Die Registrierungs-Zustimmung ist als nicht kritisch gekapselt; die Consent-Action leitet bei Fehler auf `?consentError=1`, die API antwortet generisch 500.
- Admin-Legal-Seiten lassen Fehler bewusst eskalieren (Admin-Kontext). Tests trennen `null` vs. Fehler, prüfen Logging ohne Rohinhalt und den Alert-Zustand (`legal-document-service.test.ts:78-115`; `legal-consent-notice.test.tsx:48-66`; `legal-pages.test.tsx:182-212`; `cache-revalidation.test.ts`).

**Ergebnis: PASS.**

### F-04 – Advisory-Lock, Transaktionen, Parallelität, Versionen, Restrisiko

- `lockLegalDocumentType` (`legal-document-service.ts:50-56`) setzt `pg_advisory_xact_lock(864201503, hashtext(type))` innerhalb der Transaktion. Der Namespace `864201503` wird mit dem Report-Lock geteilt (`REPORT_LOCK_NAMESPACE`, `report-service.ts:53-58`); die Subjekte unterscheiden sich (Dokumenttypen vs. `report:…`/`report-decision:…`), eine Kollision wäre nur bei gleichem `hashtext`-Wert möglich und würde Transaktionen serialisieren, nicht Daten beschädigen (B-10). Developer (`864201502`), Media (`682341509`) und der System-Admin-Bigint-Key sind getrennt. Create/Update/Publish/Restore nutzen die Sperre; Publish liest nach der Sperre erneut (350-355); Archivierung und Statuswechsel liegen in derselben Transaktion (360-404); `archivePublishedVersions` (186-201) lässt höchstens eine PUBLISHED-Version je Typ zu. Der xact-Lock wird bei Commit/Rollback automatisch freigegeben; keine zusätzliche Constraint-Migration nötig.
- Integrationstests: zwei parallele Publishes mit verschiedenem Inhalt erzeugen eindeutige Versionsnummern und genau eine PUBLISHED-Version (`legal-lifecycle.integration.test.ts:313-355`); zwei parallele Publishes desselben Drafts erzeugen ebenfalls eindeutige Nummern und eine PUBLISHED-Version (357-390).
- **Restrisiko B-02:** Der zweite Publish desselben Drafts ist kein No-Op. Er sieht `PUBLISHED`, überspringt den In-Place-Zweig und legt eine neue Version N+1 an; die zuvor veröffentlichte Version wird ARCHIVED. Der Test bestätigt ausdrücklich zwei erfolgreiche Aufrufe mit unterschiedlichen Versionsnummern. Das erfüllt die Anforderung „keine doppelten Versionsnummern und nicht mehrere gleichzeitig veröffentlichte Versionen“, ist aber bei Doppelklick/Retry überraschend und erzeugt eine unnötige Version samt Audit-Eintrag.

**Ergebnis: PASS mit WARNING B-02 und B-10.**

### F-05 – Vercel-Validierung: erlaubte und verbotene Varianten

- `FOREIGN_PROVIDER_PATTERN` ist entfernt. Es existieren drei Muster (`legal-template.ts:88-103`): `RESPONSIBLE_FALLBACK_PATTERN` (Subjekt `Verantwortlich…` bzw. `Verantwortlich für …` + Fremdanbieter-Muster), `VERCEL_AS_RESPONSIBLE_PATTERN` (`Vercel ist/als/wird … Verantwortlich`) und `VERCEL_BARE_AS_RESPONSIBLE_PATTERN` (bloßes `Vercel` nach Verantwortlichen-Subjekt mit optionalen Rollenwörtern).
- Eigene Prüfung mit den exakt aus der Quelldatei extrahierten Mustern gegen 14 Fälle:
  - Blockiert: `Verantwortlich für diese Website ist Vercel Inc.`, `Verantwortlich für den Inhalt dieser Internetseite ist die Vercel Inc.`, `Verantwortlich für den Inhalt dieser Internetseite: Vercel`, `Verantwortlich für den Betrieb der Website ist die Firma Vercel Inc.`, `Verantwortlich zeichnet Vercel Inc.`, `Verantwortlich: Vercel`, `Verantwortlicher ist der Hoster Vercel.`, `Vercel ist der Verantwortliche.`, `Verantwortlicher: vercel.com`.
  - Erlaubt: `Hosting: Vercel (vercel.com)`, `Hosting-Anbieter: Vercel Inc. (vercel.com)`, `Die Website wird bei Vercel gehostet. Verantwortlicher ist Testwert name.`, `Verantwortlich für den Inhalt: Testwert name. Technischer Hoster: Vercel.`.
  - **Nicht blockiert (B-03):** `Die Verantwortung für diese Website liegt bei Vercel Inc.` – die Substantivform `Verantwortung … liegt bei` ist von keinem Muster abgedeckt.
- Die Unit-Tests (`legal-template.test.ts:58-85`) decken eine Teilmenge ab (10 Block-Fälle, 6 Allow-Fälle; u. a. `Verantwortlich für diese Website ist Vercel Inc.`, `Verantwortlich ist der Hoster Vercel.`, `Vercel ist der Verantwortliche.` sowie die Hosting-Allow-Fälle). Mehrere in der manuellen Prüfung zusätzlich geprüfte Varianten fehlen dort: `Verantwortlich für den Inhalt dieser Internetseite: Vercel`, `Verantwortlich für den Inhalt dieser Internetseite ist die Vercel Inc.`, `Verantwortlich zeichnet Vercel Inc.`, `Verantwortlich: Vercel`, `Verantwortlich für den Betrieb der Website ist die Firma Vercel Inc.`; die Lücke B-03 ist ebenfalls nicht abgedeckt. Der Unit-Gesamtlauf ist grün.

**Ergebnis: WARNING (B-03).** Die Kernkorrektur wirkt, ist aber für eine häufige Schreibvariante noch unvollständig.

### F-06 – Data-Sources: serverseitige Rechte, UI/API-Konsistenz, SYSTEM_ADMIN-Ausschluss

- Seite: `requireAdminSession('analytics.view')`, effektive Permissions über `getEffectivePermissions`, `canManage` nur bei `system.settings.manage` (`admin/data-sources/page.tsx:22-26`). `AdminDataSources` blendet Formular und Edit-Buttons ohne `canManage` aus und zeigt `radioStation.admin.sourcesReadOnly`.
- API: `requireAdminActor` prüft Same-Origin (bei Mutationen), Session und `assertPermission` (`radio-stations/api.ts:32-55`); GET verlangt `analytics.view` (`data-sources/route.ts:15`), POST/PATCH `system.settings.manage` (29, 46).
- Tests: Seitentest prüft `analytics.view` und `canManage` true/false (`admin-data-sources-page.test.tsx:49-61`); Komponententest prüft Ausblenden/Anzeigen (24-40); API-Test prüft 401, Cross-Origin-403, 403 bei fehlender Berechtigung und Erfolgsfälle. Die exakten Permission-Keys für POST/PATCH werden im API-Test nicht explizit assertiert (B-06).
- SYSTEM_ADMIN erhält über die effektiven Permissions alle Rechte, wird also nicht ausgeschlossen; die Anforderung „SYSTEM_ADMIN-Ausschluss“ ist hier als korrekte Rechteauflösung erfüllt (kein Sonderfall nötig).

**Ergebnis: PASS mit Testlücke B-06.**

### F-07 – Benutzer-Overrides: serverseitige Rechte, UI/API-Konsistenz, SYSTEM_ADMIN-Ausschluss

- `listManageableUserOverridePermissions` (`permissions.ts:410-430`) iteriert denselben Katalog und dieselbe Prüfung `canActorManageUserPermission` wie das Backend (`permissions.ts:372-399`), sodass UI und API nicht auseinanderlaufen.
- Seite berechnet `isSelf`, `isTargetSystemAdmin`, `canAssign = hasPermissionKey(adminEffective, 'roles.assign')`, `canRevoke = ...'roles.revoke'` und die verfügbaren Override-Permissions serverseitig (`admin/users/[id]/page.tsx:82-90`) und übergibt sie an `UserPermissionOverrides`. Die Komponente filtert Permission-Optionen auf die übergebene Liste, blendet das Formular bei SYSTEM_ADMIN/Selbst/leerer Auswahl aus und zeigt `GRANT` nur bei `canAssign`, `DENY`/`NONE` nur bei `canRevoke`.
- Backend `setUserPermissionOverrideInternal` (`permission-service.ts:429-530`): Ziel-Rolle wird gelesen; SYSTEM_ADMIN-Targets werden immer abgelehnt; ADMIN-Targets nur durch SYSTEM_ADMIN; `GRANT` muss für die Zielrolle erlaubt sein (`isPermissionAllowedForRole`); `canActorManageUserPermission`; effektabhängig `roles.assign` bzw. `roles.revoke`; Reauth-Bindung an Session; Sperrprüfung. Action verlangt `roles.assign` oder `roles.revoke`.
- Tests: Integrationstests decken GRANT/DENY/NONE, Audit, Reauth, Selbständerung, ADMIN-Ziele, SYSTEM_ADMIN-Unantastbarkeit, verbotene Rechte und SYSTEM_ADMIN-Override auf ADMIN ab (`permissions.integration.test.ts:445-760`); UI-Test deckt Rollen-/Effektfilterung und Formularausblendung ab (`user-permission-overrides.test.tsx`).

**Ergebnis: PASS.**

### F-08 – `expiresAt > now` überall

- `isWebSessionActive` (`account-sessions.ts:20-25`) vergleicht `Temporal.Instant.compare(expiresAt, now) > 0`; damit ist `expiresAt == now` inaktiv. `listActiveWebSessions`, `countActiveWebSessions`, `countAllActiveWebSessions` filtern konsequent darüber (28-53).
- Alle Aufrufer geprüft: Kontoübersicht, Admin-Benutzerseite, `/api/account/sessions`, `/api/admin/users/[id]`, System-Admin-Übersicht, -Security und -Infrastruktur. Suche nach weiteren Session-Zählern ergab keinen weiteren Treffer; `auth-service.ts:754` nutzt `Session.all()` nur zum Widerrufen bei Rollenwechsel.
- Tests: Grenzfall `expiresAt == now` inaktiv, Nutzerfilter, 0-Fall bei nur abgelaufenen Sessions, systemweite Zählung (`account-sessions.test.ts:57-90`). Die System-Admin-Seiten selbst wurden nicht gerendert oder separat getestet; Typecheck und Build decken die Verwendung ab.

**Ergebnis: PASS.**

### F-09 – Tracking-Einstiege, Release-Einstiege, Open Redirect

- `trackedDownloadHref` (`download-links.ts:8-10`) erzeugt `/api/downloads/<id>?src=<entryPoint>` mit `encodeURIComponent` für beide Teile.
- Einstiege: Home-Hero `?src=home` inkl. Copy-Link (`HeroDownloadCta.tsx:179,196`); Home-`DownloadSection` `?src=home` (`DownloadSection.tsx:96`); `DownloadButton` mit übergebenem/default Einstiegspunkt (`DownloadButton.tsx:132`); `ReleaseAssets` Default `releases` (`ReleaseAssets.tsx:106`). Fallback ohne `asset.id` ist die zuvor validierte GitHub-URL.
- Serverseite: `sanitizeEntryPoint` Allowlist (`download-tracking.ts:41`), sonst `unknown`; Ziel wird vor Weitergabe mit `isValidGitHubReleaseDownloadUrl` geprüft (`downloads/[assetId]/route.ts:128`), Redirect ist fest auf die validierte GitHub-URL mit 307 (`170-173`). Kein nutzergesteuerter Redirect.
- Tests: `download-section.test.tsx` und `public-ui.test.tsx` decken `?src=home`/Einstiege und Fallbacks ab.

**Ergebnis: PASS.**

### F-10 – i18n Legal-Chrome in 7 Sprachen, Übersetzungshinweis, keine erfundenen Übersetzungen, 188 Strict-Treffer

- `legalPageTitle`, `legalPageDescription`, `legalDocumentLabels`, `legalLanguageNotice` (`legal-page-labels.ts:25-65`) liefern die Chrome-Labels aus `legal.*`; die drei öffentlichen Seiten, `LegalDocument` und `LegalConsentNotice` verwenden sie. `legalLanguageNotice` gibt für `de` nichts zurück, für andere Locales `translationNotice` nur bei `translated === true`, sonst `germanOriginalNote`.
- `getPublishedLegalDocument` setzt `translated` nur, wenn lokalisierter Titel oder Inhalt tatsächlich vom Original abweicht (`legal-document-service.ts:214-245`). Es wurden keine Rechtstext-Übersetzungen angelegt; die Dokumente bleiben in der Originalsprache und werden gekennzeichnet.
- Parität: alle sieben Sprachdateien (`de, en, nl, fr, es, it, pl`) haben je 1077 Keys; 0 fehlend/extra (`npm run i18n:audit`, Exit 0). `node scripts/i18n-audit.mjs --strict` Exit 1 mit 188 Treffern/74 Dateien (Ausgangsbasis 191; Rückgang um 3).
- Einzelklassifikation der 188 Treffer (temporäre Kopie des Audit-Skripts mit Einzelfund-Ausgabe, außerhalb Repo): alles echte UI-Texte (Fehlermeldungen, Buttons, Lade-/Leerzustände, aria-Labels, Platzhalter, Hilfssätze). Verteilung: public 31, admin 84, account 17, developer 23, system-admin 11, auth 5, components 17. Davon Legal-Chrome: 0. Admin-Legal-Editor: 5 (`admin/legal/[type]/page.tsx`: 4 – `Betreiberangaben unvollständig`, `Veröffentlichung blockiert`, `Änderungsbeschreibung`, `Noch keine Versionen.`; `admin/legal/page.tsx`: 1 – `Datenschutzrelevante Änderung markieren`). Kein Treffer in den neu hinzugefügten Legal-Chrome-Komponenten.
- Tests decken Original-Kennzeichnung, Übersetzungshinweis nur bei `translated`, Fehlerzustand und Legal-Navigation in allen drei Seiten ab (`legal-pages.test.tsx:192-300`).

**Ergebnis: PASS mit WARNING B-08 (vorbestehende i18n-Schuld außerhalb des Legal-Chrome).**

### F-11 – Doku-Konsistenz, Zielmarker, Vercel-Variablen

- Geprüfte Doku: `ANALYTICS.md` (Retention 90 Tage, `DownloadEvent` seit Migration 28 nur Produkt-/Einstiegspunkt-Dimensionen), `PRIVACY.md` (Tabelle, Zwecke, Retention 90 Tage, kein Browser/OS/Referrer/Land im Ereignis), `DOWNLOAD_SYSTEM.md` (Tabelle, erlaubte Einstiegspunkte, Migration 28, Retention, Erweiterungshinweis), `LEGAL_LAUNCH_CHECKLIST.md` (Datenkategorien, 90 Tage, Prüfpunkt Anonyme Reichweitenmessung). Keine Widersprüche zu Code/Migration 28 gefunden. Historische Berichte (`PHASE_PLATFORM6_IMPLEMENTATION_REPORT.md`, `PRODUCTION_MIGRATION_PLAN.md`/`EXECUTION_REPORT`, `ANALYTICS_SYSTEM_PLAN.md`, `PHASE_DA2_DOWNLOAD_ANALYTICS_REPORT.md`) enthalten ältere Marker/Stände; sie sind als historische Berichte eingeordnet und nicht als aktuelle Betriebsanleitung zu lesen.
- `PHASE_PLATFORM6_FINALIZATION_REPORT.md:221` nennt als Ziel `--to 06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f` und ordnet die historischen Produktionsangaben (Ledger 25, Marker `8a2e5add…`, Migration 26 pending) ausdrücklich als früheren, in Phase 2A nicht neu geprüften Stand ein. Das ist ehrlich und konsistent.
- `.env.vercel.production` wurde nur auf Schlüsselnamen geprüft (unverändert; keine Werte gelesen/ausgegeben): `DATABASE_URL_POOLED`, `DIRECT_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET`. `CRON_SECRET` ist in dieser Datei nicht enthalten; die Doku verlangt die Bestätigung in Vercel Production (Betriebsgate G-05, kein Doku-Widerspruch).
- `migrations/app/refs/db.json` steht noch auf `54dabe35…` (B-04). `DEPLOYMENT.md` §10/§11 kollidiert mit der destruktiven Migration 28 (B-05).

**Ergebnis: PASS mit WARNING B-04 und B-05.**

### F-12 – Testabdeckung, S3, Jest-Hinweis, keine Test-/Temp-Dateien im Repo

- Desktop-Geräte-Limit: `MAX_ACTIVE_DEVICES = 10`; Integrationstest prüft 10 Geräte, 11. → 409 `device_limit_reached`, Request bleibt PENDING ohne Code, nach Widerruf wieder 10 (`desktop-account-linking.integration.test.ts:1099-1139`).
- Publish-Races: Integrationstests mit echten parallelen Transaktionen und Advisory-Lock (`legal-lifecycle.integration.test.ts:313-390`).
- Legal-DB-Fehler/ConsentNotice: `legal-pages.test.tsx:192-232`, `legal-consent-notice.test.tsx:48-66`, `legal-document-service.test.ts:78-115`, `cache-revalidation.test.ts`.
- Berechtigungen: `permissions.integration.test.ts` (Overrides, Rollenbündel, SYSTEM_ADMIN-Schutz), `user-permission-overrides.test.tsx`, `admin-data-sources.test.tsx`, `admin-data-sources-page.test.tsx`, `admin-api.test.ts`. Lücke B-06 bei den exakten API-Keys.
- Retention/Tracking: `website-analytics.test.ts` (Filter, Bot/Prefetch/Opt-out, 90-Tage-Löschung inkl. `DownloadEvent`), `download-tracking.test.ts`, `download-route.test.ts`, `download-section.test.tsx`, `public-ui.test.tsx`.
- Profil/E-Mail-Wechsel: `profile-route.test.ts` (Rate-Limits, Same-Origin, Passwortpflicht, Transaktionsschritte, Reauth-Clear, Notification) und Integrationstest `desktop-account-linking.integration.test.ts:1142-1238`.
- S3: `news-media-s3.integration.test.ts` ist ohne `S3_TEST_ENDPOINT`/`S3_TEST_ACCESS_KEY`/`S3_TEST_SECRET_KEY` per `describe.skip` deaktiviert (1 Suite, 6 Tests). Keine isolierte S3-Testumgebung vorhanden → **BLOCKED** (B-07).
- Jest: Standard-Integrationslauf Exit 0 mit „Jest did not exit one second…“-Hinweis; `--detectOpenHandles`-Lauf Exit 0 ohne Handle-Meldung (B-09).
- Repo-Sauberkeit: keine Test-/Temp-Dateien im Repo; alle temporären Skripte/Logs lagen außerhalb des Repos in `%TEMP%`; die einzige durch dieses Audit neu angelegte Repo-Datei ist dieser Bericht.

**Ergebnis: WARNING (B-06, B-07 BLOCKED, B-09).**

## 6. Phase-2-Testprotokoll (unabhängig ausgeführt)

| Prüfung | Befehl / Umgebung | Ergebnis |
|---|---|---|
| Unit-Tests | `npm test -- --runInBand` | **Exit 0**; 133/133 Suiten, 1584/1584 Tests bestanden; 108,974 s |
| Integrationstests | `DATABASE_URL/DIRECT_URL/TEST_DATABASE_URL=…webradio_phase2b_test npm run test:integration` (isolierter Cluster `127.0.0.1:55433`) | **Exit 0**; 18 Suiten bestanden, 1 übersprungen (19); 295 Tests bestanden, 6 übersprungen (301); 87,925 s; Jest-Ein-Sekunden-Hinweis (B-09) |
| Integrationstests mit Handle-Prüfung | gleicher Befehl + `--detectOpenHandles` | **Exit 0**; gleiche Zählung; 77,276 s; keine Open-Handle-Meldung |
| Idempotenz-Wiederholung | `npx prisma db migrate --db …webradio_phase2b_idem` zweimal auf isolierter Temp-DB | Erster Lauf **Exit 0** (28 Migrationen); zweiter Lauf **Exit 0** mit „Already up to date“, keine Operationen; Ledger weiterhin 28 Einträge; Marker `06df2836…`; Temp-Cluster gestoppt und entfernt |
| Typecheck | `npm run type-check` | **Exit 0** |
| Lint | `npm run lint` | **Exit 0**; 0 Fehler, 13 Warnungen (vorbestehend, u. a. `<img>`-Hinweise) |
| `git diff --check` | im Worktree | **Exit 0** (nur CRLF-Hinweise, keine Whitespace-Fehler) |
| i18n normal | `npm run i18n:audit` | **Exit 0**; je Sprache 1077 Keys, 7/7 complete, 0 fehlend/extra; 188 Hardcodes |
| i18n strict | `node scripts/i18n-audit.mjs --strict` | **Exit 1** erwartet; 188 Treffer/74 Dateien (Baseline 191); Klassifikation siehe F-10/B-08 |
| Contract-Emit | `npm run prisma:contract:emit` | **Exit 0**; SHA-256 von `prisma/contract.json` und `prisma/contract.d.ts` vor/nach identisch; `storageHash 06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f`, `profileHash 3916f444a8a17ad749191acf9e08dad97d1a327b88c2f1d45d12f240296aa8b2` |
| Fresh-DB-Migration | `npx prisma db migrate --db postgresql://postgres@127.0.0.1:55433/webradio_phase2b_fresh_test` | **Exit 0**; 28 Migrationen angewendet; `prisma_contract.contract=28`, `ledger=28`, `marker=1` |
| Fresh-DB-Verify | `npx prisma db verify --strict --db …fresh_test` | **Exit 0**; „Database marker and schema match contract“; `DownloadEvent` hat exakt `assetId, entryPoint, entrySource, fileName, format, githubAssetId, id, occurredAt, platform, releaseChannel, releaseTag` (6 alte Spalten weg) |
| Upgrade-Baseline | `npx prisma db migrate --db …upgrade_test --to 20261227T1611_download_events` | **Exit 0**; 27 Migrationen bis `54dabe35…` |
| Upgrade + Datenprüfung | Alt-Zeile mit allen alten Spalten eingefügt (`id=0190a100-0000-7000-8000-0000000000aa`, `releaseTag v1.4.0`, `entryPoint releases`, `fileName WebRadio-1.4.0-win-x64.exe`, `platform windows`, `format Installer (EXE)`); danach `npx prisma db migrate --db …upgrade_test` | **Exit 0** mit Warnung „destructive operations may cause data loss“; `db verify --strict` **Exit 0**; Alt-Zeile erhalten (`v1.4.0|releases|WebRadio-1.4.0-win-x64.exe|windows|Installer (EXE)`), alte Spalten entfernt |
| Test-DB | `npx prisma db migrate --db …test` + `db verify --strict` | **Exit 0** |
| Isolierter Production-Build | Temp-Kopie ohne `node_modules`/`.next`/`.git`/`.local-db`/`tsconfig.tsbuildinfo`; `npm ci --ignore-scripts`; `npm run build` mit Dummy-Env (`NEXTAUTH_SECRET`, `NEXTAUTH_URL=http://localhost:3000`, `NEXT_PUBLIC_SITE_URL=http://localhost:3000`, `CRON_SECRET`, unerreichbare DB-Platzhalter) | **BUILD_EXIT=0**; 920/920 statische Seiten generiert; API-Routen mit generischen DB-Fehlerlogs erwartungsgemäß; kein Produktionszugriff |
| Direkter Build im Worktree | nicht erneut ausgeführt | vorbestehender `node_modules`-Symlink auf das Desktop-Repo (Turbopack-Problem aus Phase 2A); isolierte Kopie verwendet |
| S3-Integration | `news-media-s3.integration.test.ts` | **BLOCKED/SKIPPED**: 1 Suite, 6 Tests (keine Test-S3-Umgebung; siehe B-07) |

Alle Testläufe erfolgten gegen den isolierten Temp-Cluster auf `127.0.0.1:55433` (Datenbanken `webradio_phase2b_fresh_test`, `webradio_phase2b_upgrade_test`, `webradio_phase2b_test`); der laufende Dienst auf Port 5432 und die `.env`-Datenbanken `webradio_dev`/`webradio_test` wurden nicht verwendet. Logs liegen außerhalb des Repos unter `C:/Users/DFark/AppData/Local/Temp/p2b-*.log`.

## 7. Migrationsvorprüfung Phase 3 (ohne Produktionszugriff)

### 7.1 Kette bis Migration 28

| Nr. | Migration | From → To | Operationen | Klasse |
|---|---|---|---|---|
| 26 | `20261218T2005_desktop_account_linking` | `8a2e5add…` → `cc5b2ad5…` | 30 (4 Tabellen, Constraints, Indizes, FK) | additiv |
| 27 | `20261227T1611_download_events` | `cc5b2ad5…` → `54dabe35…` | 5 (Tabelle `DownloadEvent` + 4 Indizes) | additiv |
| 28 | `20261229T1457_minimize_download_events` | `54dabe35…` → `06df2836…` | 6 × `dropColumn` (`os`, `browser`, `browserVersion`, `deviceClass`, `referrerHost`, `countryCode`) | **destruktiv** (`operationClass: destructive`) |

- Migration 28 hat `migrationHash 7fc7daab3b9f5e7207b538959f21e068b14f26109fd7dca304850793d2246049`; das Ziel `06df2836…` entspricht `storageHash` des Contracts. Die Kette ist linear und vollständig; Fresh-DB 28 Migrationen, Upgrade ab `54dabe35…` und Strict-Verify sind lokal nachgewiesen.
- Das Verzeichnis `migrations/app/20261031T1732_legal_documents` (`from 297315b0…`, `to 1a8b3a12…`) liegt außerhalb der Kette und ist im Ledger nicht angewendet (vorbestehende Alt-Branch-Migration; bereits dokumentiert). Vor einer Produktionsmigration muss der Produktionsstatus diesen bekannten Sonderfall bestätigen.
- Reihenfolge/Abhängigkeit: Migration 27 legt die Spalten an, die Migration 28 entfernt; 28 setzt 27 (und 26 in der Ledger-Reihenfolge) voraus. Für den in der Doku genannten Produktionsstand `8a2e5add…` (Ledger 25) sind 26 → 27 → 28 als ein zusammenhängender Schritt bis `--to 06df2836…` anzuwenden.

### 7.2 Idempotenz und Upgrade-Kompatibilität

- Idempotenz (Wiederholungslauf): In einer isolierten Temp-DB wurde `npx prisma db migrate --db …` zweimal ausgeführt. Der erste Lauf endete mit Exit 0 (28 Migrationen), der zweite mit Exit 0 und der Ausgabe „Already up to date“ ohne Operationen; Marker `06df2836…`, Ledger weiterhin 28 Einträge. Ein erneuter Lauf gegen den bereits angewendeten Stand ist damit als No-Op belegt. Migration 28 hat Prechecks (jede Spalte muss vorhanden sein) und Postchecks; bei fehlender Spalte bricht sie ab, statt still weiterzulaufen. (Die Erst-/Upgrade-Läufe siehe Abschnitt 6.)
- Upgrade-Test ab `54dabe35…` mit Bestandszeile erfolgreich: Die Zeile bleibt erhalten, die sechs alten Spalten werden entfernt; die täglichen Aggregate (`WebsitePageViewDaily`, `WebsiteDownloadRequestDaily`, `WebsiteDownloadStat`) behalten ihre Dimensionen. Datenverlust beschränkt sich auf die sechs Spaltenwerte bestehender `DownloadEvent`-Zeilen; das ist der beabsichtigte Zweck der Datenminimierung (Doku/Rechtstexte konsistent). Ein Rückweg ohne Backup existiert für diese Werte nicht.
- `migrations/app/refs/db.json` zeigt weiterhin `54dabe35…`; vor der nächsten `migration plan`-Nutzung auf `06df2836…` fortschreiben (`README.md:69-73`, `DEPLOYMENT.md:338-340`; B-04). Fresh-Migrate und der explizite `--to`-Pfad sind davon nicht betroffen.

### 7.3 Auswirkung auf den aktuell deployten Code und Rückwärtskompatibilität

- **Prisma-8-Runtime-Marker:** Laut Prisma-8-Doku (`node_modules/@prisma/orm-postgres/skills/prisma-8/references/runtime.md:312`) sind `CONTRACT.MARKER_MISSING`/`CONTRACT.MARKER_MISMATCH` Warnungen der Runtime bei der ersten Query (sie werden nur mit konfiguriertem `log` ausgegeben); sie brechen Queries nicht hart ab. `src/lib/db.ts` konfiguriert kein solches `log`. Ein laufender alter Code gegen den neuen Marker `06df2836…` fällt daher nicht global aus, erzeugt aber Abweichungen bei Schreibzugriffen auf geänderte Tabellen. `db verify --strict` wäre für alten Code gegen neuen Marker rot.
- **Alter Code nach Migration 28:** `recordDownloadEvent` des alten Codes schreibt die sechs entfernten Spalten und schlägt fehl; der Download-Redirect bleibt dank `Promise.allSettled` funktionsfähig, Tracking-Events dieser Requests entfallen. Andere Tabellen/Queries sind nicht betroffen; die alte Retention löscht weiterhin Pageview-/Download-Request-Aggregate.
- **Neuer Code vor Migration 27/28:** `recordDownloadEvent` schlägt fehl (best-effort, Redirect bleibt intakt); `cleanupAnalyticsRetention` referenziert `DownloadEvent` und lässt `runAnalyticsRetention` mit `RETENTION_FAILED` scheitern, solange Tabelle/Spalten fehlen. Neuer Code gegen Stand 27 (alte Spalten noch vorhanden, Defaults) funktioniert; neuer Code gegen Stand 28 funktioniert vollständig.
- **Empfohlene Reihenfolge:** Backup/Restore-Nachweis → `db migrate --to 06df2836…` (26–28 in einem Lauf) → `db verify --strict` und Marker-/Ledger-Prüfung → unmittelbar danach Deployment des neuen Codes; kein längerer Mischbetrieb. Ein Vercel-Rollback nach Migration 28 macht die DB-Migration nicht rückgängig; alter Code läuft dann nur mit degradiertem Download-Event-Tracking weiter, eine echte Rückkehr erfordert Backup-Restore/PITR.

### 7.4 Destruktive Operation, Datenverlust, Rollback und Wiederherstellung

- Migration 28 ist die erste destruktive Operation dieses Umfangs und kollidiert mit `docs/DEPLOYMENT.md:335-337` („Bei einer destruktiven Operation abbrechen und eine additive Migration planen“). Für die Ausführung ist eine dokumentierte Betreiber-Ausnahme oder eine bewusste Policy-Anpassung erforderlich (B-05, Gate G-07). Eine additive Alternative (Spalten zunächst behalten, nur nicht mehr schreiben) würde die Datenminimierung verfehlen und ist daher eine Betreiberentscheidung, keine technische Notwendigkeit.
- Rollback: `DEPLOYMENT.md:345-352` stellt klar, dass ein Anwendungs-Rollback die DB nicht zurücknimmt und destruktive Migrationen nicht rückwärtskompatibel sind. Wiederherstellung nur aus verifiziertem Backup bzw. PITR; dabei gehen alle Datenänderungen seit dem Backup-Zeitpunkt verloren. Vor der Migration sind ein frisches Backup mit SHA-256, ein nachgewiesener Restore-Test und die Schlüsselverwahrung (Backup-Schlüssel getrennt von den Backups; vgl. `docs/DISASTER_RECOVERY_GUIDE.md:22-38,110-112,142`) zwingend nachzuweisen.

## 8. Produktionsnachweise und Betreiber-Gates (Phase 3)

Kein Produktionszugriff in Phase 2B. Daher sind alle produktionsbezogenen Nachweise **BLOCKED/NOT TESTED**:

| Gate | Erforderlicher Nachweis | Status in Phase 2B | Grund / Quelle |
|---|---|---|---|
| G-01 | Aktueller Produktionsstand: Marker, Ledger-Anzahl, Schema-/Ledger-Abgleich (`db:status`, `db verify --strict`), Bekanntheit der Alt-Branch-Migration | **BLOCKED / NOT TESTED** | Kein Produktionszugriff; historische Angaben (Ledger 25, Marker `8a2e5add…`) sind nicht neu geprüft |
| G-02 | Aktuelles, geprüftes Backup vor der Migration, inklusive dokumentierter SHA-256 | **BLOCKED / NOT TESTED** | Kein Produktionszugriff; lokale Phase-2B-Läufe sind kein Produktionsbackup |
| G-03 | Nachgewiesener Restore-Test (Drill/Probe) mit Ergebnis | **BLOCKED / NOT TESTED** | Kein Produktionszugriff |
| G-04 | Schlüsselverwahrung: Backup-Schlüssel getrennt/offline, zwei Kopien, Zugriff geklärt | **BLOCKED / NOT TESTED** | Kein Produktionszugriff; Vorgabe in `DISASTER_RECOVERY_GUIDE.md:28-38,110-112` |
| G-05 | Vercel-Env-Prüfung: `DATABASE_URL_POOLED`, `DIRECT_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `CRON_SECRET` (Template enthält `CRON_SECRET` nicht) | **BLOCKED / NOT TESTED** | Keine Vercel-/Production-Env-Einsicht; Doku `PHASE_PLATFORM6_FINALIZATION_REPORT.md:141,219-221` |
| G-06 | Rechtlich geprüfte und freigegebene Dokumente (DB-Fassung mindestens Datenschutz/Impressum/Nutzungsbedingungen passend zu Migration 28) | **BLOCKED / NOT TESTED** | Keine Rechtsfreigabe; rechtliche Bewertung ist Betreiberaufgabe; `LEGAL_LAUNCH_CHECKLIST.md` |
| G-07 | Dokumentierte Betreiberfreigabe inklusive Ausnahme für die destruktive Migration 28 (B-05) und Wartungsfenster | **BLOCKED / NOT TESTED** | Keine Freigabe vorhanden; `DEPLOYMENT.md:335-337` |
| G-08 | Finales Migrations-/Recovery-Runbook: Reihenfolge 26–28, `--to 06df2836…`, Verify, Deploy-Kopplung, Monitoring, Abbruchkriterien, Rollback/PITR, Retention-Schedule-Prüfung, Ref-Advance | **BLOCKED / NOT TESTED** (lokal analysiert) | Runbook noch nicht als freigegebenes Betriebsdokument nachgewiesen |
| G-09 | Rückwärtskompatibilität für den Übergang (alter Code neuer Marker, neuer Code alter Stand) und Deploy-Reihenfolge | **NOT TESTED in Produktion**; lokal analysiert | Siehe 7.3; kein Deployment/keine Produktionsprobe |
| G-10 | Ref-Fortschreibung `migrations/app/refs/db.json` auf `06df2836…` vor nächster Planung | **WARNING (B-04)**; lokal festgestellt | `refs/db.json:2`; `README.md:69-73` |

Zusätzlich gilt: Die Phase-2A-Änderungen sind im Worktree **uncommittet**. Vor jedem Produktionsschritt ist der geprüfte Stand durch den Betreiber zu committen/reviewen und über den regulären Deployment-Weg auszurollen; dies ist nicht Teil dieses Audits.

## 9. GO/NO-GO für Phase 3

**Gesamturteil:**

- **GO für Phase 3 als Vorbereitungs- und Freigabephase – mit Auflagen.** Kein Prüfitem F-01 bis F-12 ist mit FAIL bewertet. Die lokalen Prüfungen (Unit, Integration, Typecheck, Lint, i18n, Contract, Fresh-/Upgrade-Migration, Strict-Verify, isolierter Build) sind bestanden; die Migrationskette bis 28 ist lokal vollständig nachgewiesen.
- **NO-GO für die Ausführung der Produktionsmigration (einschließlich Migration 28), solange die Gates G-01 bis G-08 nicht dokumentiert erfüllt sind.** Insbesondere fehlen Produktions-Marker-/Ledger-Nachweis, aktuelles Backup mit SHA-256, Restore-Test, Schlüsselverwahrung, Vercel-Env-Bestätigung, rechtliche Freigabe, Betreiberfreigabe für die destruktive Operation und das finale Runbook.

**Auflagen für den weiteren Weg (nicht-blockierend für die Vorbereitung, vor Commit/Release zu adressieren):**

1. B-01 (Login-Race), B-02 (Doppel-Publish), B-03 (Regex-Lücke, inklusive fehlender Testfälle) und B-10 (eigener Lock-Namespace) beheben und mit Tests absichern.
2. B-04 (Ref auf `06df2836…`), B-05 (Betreiber-Ausnahme/Policy), B-06 (API-Permission-Test), B-08 (i18n-Altbestand) abarbeiten; B-07 (S3-Tests) in isolierter Umgebung nachholen.

## 10. Offene Blocker, Risiken und Einschränkungen

**Blocker für die Produktionsmigration (Gates):** G-01 bis G-08 (siehe Abschnitt 8). Diese sind keine Codefehler, sondern fehlende externe Nachweise.

**Nicht-blockierende Code-/Prozessrisiken:**

- B-01: Paralleler Login kann nach E-Mail-Wechsel eine Session behalten (niedrig).
- B-02: Doppeltes Publish desselben Drafts erzeugt eine Zusatzversion (mittel).
- B-03: `Verantwortung … liegt bei Vercel` wird nicht blockiert (mittel für Rechtstextprüfung).
- B-04: `refs/db.json` nicht fortgeschrieben (niedrig, Planungsrisiko).
- B-05: Destruktive Migration 28 gegen DEPLOYMENT-Policy; Rollback nur via Backup/PITR (mittel, Betreiberentscheidung).
- B-06: API-Tests prüfen exakte Permission-Keys nur mittelbar (niedrig).
- B-07: S3-Integrationstests BLOCKED (mittel, Medienpfade ungeprüft).
- B-08: 188 i18n-Strict-Treffer verbleiben außerhalb des Legal-Chrome (niedrig).
- B-09: Jest-Ein-Sekunden-Hinweis ohne nachgewiesene offenen Handles (niedrig).
- B-10: Legal- und Report-Lock teilen den Namespace `864201503`; nur theoretische Hash-Kollision mit gegenseitiger Blockade, keine Datenkorruption (niedrig).

**Einschränkungen dieses Audits:**

- Kein Produktionszugriff, keine Produktionsmigration, kein Deployment, keine externen Systeme, keine Secrets.
- S3-Tests nicht ausgeführt (keine Testumgebung).
- System-Admin-Seiten mit Session-Zählern nicht separat gerendert/getestet (Helper, Typecheck und Build geprüft).
- Direkter Worktree-Build nicht möglich (vorbestehender `node_modules`-Symlink); isolierte Temp-Kopie erfolgreich gebaut.
- `Pre_Changelog.md` fehlt im Repo; eine Datei außerhalb des Repos wurde nicht verwendet.

## 11. Nächste Schritte

1. **Code-Nachbesserungen (vor Commit/Release, nicht in diesem Audit):** B-01, B-02, B-03 (inklusive fehlender Testfälle) und B-10 beheben; B-06-Testassertions ergänzen; B-04-Ref auf `06df2836…` setzen. Danach betroffene Unit-/Integrationstests und Typecheck erneut laufen lassen.
2. **S3 nachholen:** isolierte S3-kompatible Testumgebung bereitstellen und `news-media-s3.integration.test.ts` ausführen (B-07).
3. **Betreiber-/Rechtsgates schließen:** G-06 rechtliche Prüfung der veröffentlichten Rechtstexte; G-07 dokumentierte Freigabe inklusive Ausnahme für destruktive Migration 28 und Wartungsfenster; G-08 Runbook finalisieren (Reihenfolge, Abbruchkriterien, Rollback/PITR, Retention-Schedule, Deploy-Kopplung).
4. **Produktionsnachweise erbringen (nur lesend bzw. durch Betreiber):** G-01 Marker/Ledger/Schema, G-02 Backup + SHA-256, G-03 Restore-Test, G-04 Schlüsselverwahrung, G-05 Vercel-Env inklusive `CRON_SECRET`; Ergebnisse im Runbook dokumentieren.
5. **Erst dann Ausführung:** Phase-2A-Änderungen commiten/reviewen und über den regulären Weg deployen; Migration 26–28 mit `--to 06df2836…` und `DB_EXPECT_FINGERPRINT` gemäß Runbook anwenden; unmittelbar danach `db verify --strict`, Marker-/Ledger-Prüfung, Health-/Smoke-Checks und Retention-Schedule-Kontrolle; Abweichungen führen zum Abbruch und Restore gemäß Runbook.
6. **Kein Phase-3-Start in diesem Audit:** Es wurden keine Produktionsaktionen, keine Commits und keine weiteren Phasen begonnen.

## 12. Geänderte Dateien, Git-Status und Bestätigung

**Im Audit geänderte/erstellte Dateien im Repo:**

- `docs/PHASE2B_AUDIT_REPORT.md` (neu, untracked) – **einzige** Dateiänderung.

**Git-Status:**

- Vor Berichtserstellung: 61 modifizierte getrackte Dateien, 0 staged, 16 untracked Phase-2A-Dateien + `docs/PHASE2A_CORRECTION_REPORT.md` (17 untracked mit `-uall`).
- Nach Berichtserstellung: 61 modifizierte getrackte Dateien, 0 staged, 18 untracked (16 Phase-2A-Dateien + `docs/PHASE2A_CORRECTION_REPORT.md` + `docs/PHASE2B_AUDIT_REPORT.md`); keine weitere Datei geändert, keine Datei gelöscht.
- Branch unverändert `feature/phase1b-rbac`; HEAD unverändert `2738fdbdb3a058083fdff575eebd7be0b2d2ef89`.
- Kein Commit, Push, Merge, PR, Deploy, Tag, Release, Reset, Clean, Stash oder Branchwechsel.

**Bestätigung:**

- Keine Produktionsaktion, keine Produktionsmigration, kein Produktionszugriff, keine externen Systeme, keine Secrets ausgegeben.
- Der isolierte lokale PostgreSQL-Testcluster (`127.0.0.1:55433`) wurde gestoppt; die Temp-Build-Kopie und das Temp-Cluster-Verzeichnis lagen außerhalb des Repos und wurden bereinigt. Der PostgreSQL-Dienst auf Port 5432 und die `.env`-Datenbanken des Projekts wurden nicht angefasst.
