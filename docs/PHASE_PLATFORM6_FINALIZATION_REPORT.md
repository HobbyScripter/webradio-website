# WebRadio – Abschlussbericht Phase 6 / Desktop Account Linking

**Datum:** 20./21.12.2026\
**Arbeitsort:** `F:/Dev/webradio-website` (Hauptprojekt) und `F:/Dev/WebRadio` (Desktop-Repo für M-1/F)\
**Status:** Phase 6 lokal technisch abgeschlossen; alle Abschlussprüfungen bestanden. **Keine Produktionsmigration, kein Deployment, kein Commit/Push/Merge.**\
**Rechtlicher Status:** Die Rechtstexte sind technische Entwürfe. Es liegt **keine anwaltliche Prüfung und keine rechtliche Freigabe** vor.

---

## 1. Ausgangslage und Git-Zustand

- Hauptprojekt: `F:/Dev/webradio-website`, Branch `feature/homepage-redesign`, HEAD `468794bdc08b8adbf6b0c03892899fd72e3adfb1`.
- Der Dateibaum entsprach zu Beginn `origin/master` (`d68792ae06a06229756a8fc08d8a5614b0f38040`); `git diff HEAD..origin/master` war leer. Das lokale `master` (`33f0237`) ist veraltet und war in einem bestehenden externen Worktree ausgecheckt.
- Es wurde **kein Branchwechsel, kein Stash, kein Commit, kein Push, kein Merge, kein Reset und kein Worktree** durchgeführt. Bestehende lokale und untracked Änderungen wurden erhalten.
- Ausgangssnapshot: `/tmp/webradio-website-status-before.txt` (101 Einträge: 64 ` M`, 37 `??`). Kein Eintrag des Ausgangssnapshots ist verschwunden. **Finaler Status (21.12.2026):** 158 Einträge (99 geändert, 59 untracked), davon 57 neue Pfade und 0 fehlende Pfade gegenüber dem Snapshot; HEAD, Branch und Desktop-HEAD sind unverändert. Details in Abschnitt 12.
- **Wichtiger Hinweis zu parallelen Fremdänderungen:** Während der Session sind im selben Arbeitsbaum außerhalb dieses Auftrags Änderungen an angrenzenden Admin-/System-Admin-/Developer-Bereichen aufgetreten (u. a. neue Seiten unter `(system-admin)` und `(developer)`, Änderungen an `roles.ts`, `server-auth.ts`, `permission-service.ts`, `auth-service.ts`, `account-suspension.ts`, `audit-log.ts`, `proxy.ts`, `DashboardNav.tsx`, Icons, Übersetzungen, `docs/SECURITY.md`). Sie wurden nicht von diesem Arbeitspaket verursacht, nicht zurückgesetzt und in den Arbeitsstand integriert belassen. Details in Abschnitt 12.
- Desktop-Repo `F:/Dev/WebRadio`: Branch `main`, HEAD `ebde1ee0e3fb7b427babdd5126e67f066207e8e2`; bestehende uncommittete Phase-6-Dateien blieben erhalten und wurden für M-1/F ergänzt. Kein Commit/Push. Dort ist **kein `node_modules`** installiert.

---

## 2. Erledigte Aufgaben A–F

### A – H-1: Reauth-Cookie zuverlässig entwerten

- `clearReauthCookie()` wird jetzt integriert in:
  - `PUT /api/account/password` nach erfolgreicher Passwortänderung (vor der Benachrichtigung),
  - `DELETE /api/account/sessions` („alle anderen Sitzungen abmelden“),
  - `DELETE /api/account/sessions/[sessionId]` (Einzel-Sitzungswiderruf),
  - NextAuth-`events.signOut` in `src/lib/auth.ts` als Defense-in-Depth (Fehler beim Cookie-Löschen blockieren Logout nicht).
- `clearReauthCookie()` setzt das Cookie zusätzlich mit `expires: new Date(0)` (zusammen mit `maxAge: 0`) und leerem Wert.
- **L-2 mitbehoben:** `secureCookie()` verlässt sich nicht mehr allein auf `NEXTAUTH_URL`. `https://` in `NEXTAUTH_URL`, `NODE_ENV=production` (fail-safe, auch bei fehlender/veralteter URL) und `x-forwarded-proto: https` außerhalb der Produktion führen zu `Secure`. Die Entscheidung ist als reine Funktion `isSecureReauthCookieConfig()` testbar.
- **Serverseitige Entwertung (Reauth v2):** Das Cookie enthält jetzt einen `v2`-Nachweis (`sid`, `uid`, `sb`, `lvl`, `iat`, `exp`). `sb` ist ein HMAC aus dem gespeicherten Session-Token-Hash (`computeReauthSessionBinding`). `issueReauthCookie()` verlangt eine aktive DB-Session und leitet `sb` aus deren gespeichertem Session-Token-Hash ab; `getReauthVerification()` prüft die DB-Session (Existenz, Benutzer, Ablauf) und die `sb`-Bindung des vorgelegten Nachweises. Bei Passwortänderung sowie globalem und einzelnem Sitzungswiderruf wird der gespeicherte Session-Token-Hash der aktuellen Session rotiert (`generateSessionTokenHash()`), sodass ein kopierter alter Reauth-Nachweis serverseitig mit `session_binding_mismatch` abgelehnt wird. Alte `v1`-Nachweise werden als `malformed` abgelehnt; bei Logout und Passwort-Reset wird die Session gelöscht.
- Tests: neue Unit-Tests `reauth-cookie.test.ts` (Cookie-Ausstellung, `v2`-Bindung, Löschattribute, Production-Fail-Safe, Forwarded-Proto, Session-Bindung, Ablehnung bei fehlender/abgelaufener Session) und `auth-signout-reauth.test.ts` (Logout ruft Session-Widerruf und Cookie-Löschung auf, auch bei Fehlern); Integrationstests in `desktop-account-linking.integration.test.ts` prüfen mit echtem `getReauthVerification()`, dass ein zuvor gültiger Nachweis nach Passwortänderung, globalem und einzelnem Sitzungswiderruf ungültig ist und die aktuelle Session bestehen bleibt. `clearReauthCookie` ist in Integrationstests gemockt, da `cookies()` außerhalb eines Request-Kontexts wirft.

### B – H-2: Rechtstexte und Datenschutz

- `src/lib/legal.ts`:
  - falsche Aussage „Weitere Cookies werden nicht gesetzt“ entfernt; Abschnitt 4 beschreibt Sitzungscookie, NextAuth-Schutz-Cookies und `webradio-reauth` (10 Minuten, HttpOnly, SameSite=Lax, Secure unter HTTPS, HMAC-signiert, an Web-Session/Benutzer gebunden, Löschung bei Passwortänderung/Sitzungswiderruf/Abmeldung);
  - Datenkategorien-Tabelle um Reauth, Desktop-Kontoverknüpfung (Gerätename, Plattform, App-Version, IDs, Zeitstempel, Scope, SHA-256-Hashes, Aufbewahrung, Cleanup, Widerruf), Benachrichtigungen, Werbung/Sponsoring und E-Mail ergänzt; Audit-Zeile um Desktop-Ereignisse erweitert;
  - neue Abschnitte **10. Desktop-Kontoverknüpfung**, **11. Benachrichtigungen**, **12. Werbung und Sponsoring**; Empfänger/Rechte/Stand auf 13–15 verschoben;
  - `REAUTH_COOKIE_NAME = 'webradio-reauth'` exportiert; `BUILTIN_LEGAL_DOCUMENT_IDS.DATENSCHUTZ = 'builtin:datenschutz:2'`.
- Rollenmodell an die tatsächliche Implementierung angepasst: vier Rollen (Nutzer, Entwickler, Administratoren, Systemadministratoren) statt zuvor fälschlich drei; Systemadministratorenrechte werden ausschließlich durch die Betreiber vergeben.
- `docs/PRIVACY.md` und `docs/LEGAL_LAUNCH_CHECKLIST.md` aktualisiert; Reauth-Beschreibung auf `v2` und die serverseitige Sitzungsbindung angepasst.
- Neu: `docs/LEGAL_DESKTOP_ACCOUNT_LINKING_REVIEW.md` mit Änderungen, rechtlich zu bestätigenden Aussagen, offenen Entscheidungen und Desktop-Textentwurf. Der Entwurf wurde als technischer, nicht anwaltlich freigegebener Text in `F:/Dev/WebRadio/docs/PRIVACY.md` übernommen (Abschnitt „WebRadio-Konto und Kontoverknüpfung (opt-in)“ und Datenfluss-Zusammenfassung); die veraltete Angabe „dort noch einzufügen“ wurde korrigiert.
- Tests: `src/lib/__tests__/legal.test.ts` und `src/components/__tests__/legal-pages.test.tsx` erweitert (u. a. `webradio-reauth`, entfernte Falschaussage, Desktop-Datenkategorien/Hashes/Aufbewahrung/Widerruf, Benachrichtigungen/Werbung, Built-in-Version 2).
- **Offene Widersprüche/Freigaben** siehe Abschnitt 5.

### C – M-1: Desktop-URL-Sicherheit

- Zentrale Konfigurationsdatei `F:/Dev/WebRadio/electron/core/config/webradioEndpoints.js` mit `DEFAULT_WEBSITE_BASE_URL = "https://webradio-weld.vercel.app"` sowie den gemeinsamen Funktionen `validateWebsiteBaseUrl()` und `resolveDefaultWebsiteBaseUrl()`. `AccountAuthService.js` und `PluginCatalogClient.js` verwenden dieselbe Validierung und Domain-Auflösung.
- `validateAccountBaseUrl()` gehärtet:
  - Produktion (`isPackaged=true`): nur kanonisches `https://` mit öffentlichem DNS-Hostnamen; kein Port (auch nicht `:443`), keine Zugangsdaten, kein Pfad/Query/Fragment, keine Leer-/Steuerzeichen, kein Trailing-Dot; IP-Adressen (IPv4/IPv6), `localhost`, reservierte interne Namen (`.local`, `.internal`, `.test`, `.invalid`, `.example`, `.localhost`, `.lan`, `.home.arpa` usw.) und Einzel-Labels werden abgelehnt;
  - Entwicklung (`isPackaged=false`): zusätzlich exakt `http://127.0.0.1:<port>` mit explizitem Port; alle anderen HTTP-/Loopback-Varianten (z. B. `localhost`, `127.0.0.2`, dezimale IP-Form, Pfad/Query) werden abgelehnt;
  - Validierung erfolgt nun bereits im Konstruktor (fail-closed).
- `resolveDefaultBaseUrl()`: im Packaged-Modus ist die Release-App fest an `DEFAULT_WEBSITE_BASE_URL` gebunden; `WEBRADIO_ACCOUNT_BASE_URL` wird dort ignoriert und kann die App nicht umlenken. Im Development-Modus bleibt ein expliziter Override möglich (wird bei Nutzung validiert).
- `_request()` des `AccountAuthService`: `redirect: "manual"`; 3xx-Antworten, `response.redirected === true` und fremde `response.url`-Origins werden als `INVALID_RESPONSE` abgelehnt.
- **`PluginCatalogClient` gehärtet:** validiert `options.baseUrl` bereits im Konstruktor mit derselben `validateWebsiteBaseUrl()`-Regel (Domänen-Auflösung über `resolveDefaultWebsiteBaseUrl()`; `isPackaged` standardmäßig `true`; Development-Loopback nur exakt `http://127.0.0.1:<port>`), sendet `redirect: "manual"` und lehnt 3xx, `response.redirected === true`, ungültige oder fremde `response.url`-Origins sowie ungültiges JSON/Format mit `catalog_invalid_response` ab. `PluginUpdateRuntime` übergibt `catalogOptions: { isPackaged: Boolean(app.isPackaged) }`.
- Loopback-Server: prüft weiterhin exakt `Host: 127.0.0.1:<port>` und State (konstante Zeit); zusätzlich wird ein vorhandener `Origin`-Header nur akzeptiert, wenn er exakt `http://127.0.0.1:<port>` entspricht (Cross-Origin- und `null`-Origin werden mit 403 abgelehnt; Zähler begrenzt Fehlversuche).
- Tests in `F:/Dev/WebRadio/scripts/tests/account-auth.test.js` umfangreich erweitert (gültige/ungültige URLs beider Clients, zentrale Domain, Packaged-Override, Konstruktor-Fehler, Redirect/Response-Origin inkl. `PluginCatalogClient`, Loopback-Origin, `_fetchMe`-Fehler und Scope-Prüfung, Offline-Toleranz, erneute Verknüpfung nach Widerruf). Testpfade sind über `__dirname` statt `process.cwd()` auflösbar und laufen aus beiden Verzeichnissen.

### D – M-2: Geräteverwaltung

- `src/app/[locale]/(account)/account/security/page.tsx`:
  - Desktop-Zustände `loading` / `ready` / `error` mit Retry und Latest-Wins-Schutz gegen veraltete Antworten;
  - Pending-Deaktivierung (`disabled`, `aria-busy`, passende Texte) während Widerruf;
  - konsistentes Mapping von API-Antworten/Fehlercodes auf verständliche Meldungen;
  - Sitzungsdetails je Gerät in `<details>`, lokalisierte Datumsformatierung über `format.dateTime`;
  - 15 neue Keys unter `desktop.devices` in allen sieben Message-Katalogen (`de, en, es, fr, it, nl, pl`; je 36 Keys insgesamt).
- Test: `src/app/[locale]/(account)/account/security/__tests__/account-security-page.test.tsx` mit 19 Tests (Lade-/Fehler-/Retry-/Pending-/Widerrufs-/Sitzungsdetails-/Lokalisierungsfälle).

### E – M-3: Cleanup und Cron

- Cleanup aus den Lesepfaden in `src/lib/desktop/service.ts` entfernt (`listDesktopDevices`, `createDesktopAuthRequest`); keine versteckten Datenänderungen mehr durch GET/Leseoperationen.
- Cleanup begrenzt auf abgelaufene AuthRequests, refresh-abgelaufene Sessions (nicht Access-Token-Ablauf), Geräte ohne aktive Session werden als `expired` markiert; Löschung von Geräten nur bei `revokedAt < now - 30 Tage`; idempotent.
- **Cleanup-Zeitstempel korrigiert:** Refresh-abgelaufene Sessions erhalten als `revokedAt` ihre tatsächliche Ablaufzeit (`min(idleExpiresAt, absoluteExpiresAt)`) statt der Cron-Laufzeit. Dadurch wird das Gerät zuverlässig als `expired` markiert und die 30-Tage-Aufbewahrung beginnt zum Ablaufzeitpunkt. Der Randfall mit gerundeten PostgreSQL-Zeitstempeln, der zu einem sporadischen Fehlschlag im Cleanup-Integrationstest führte, ist damit behoben.
- `src/app/api/cron/desktop-cleanup/route.ts`: Authentifizierung über `verifyCronRequest`/`CRON_SECRET` (fail-closed, timing-safe), nur `POST` (405 mit `Allow: POST`), try/catch, strukturierte 500-Antwort/Logs ohne Rohdetails/Secrets.
- Neue private Route `src/app/api/schedules/desktop-cleanup/route.ts` mit `handleSchedule`.
- `vercel.json`: Funktions-Trigger für `src/app/api/schedules/desktop-cleanup/route.ts` und Schedule `desktop-cleanup` (`30 2 * * *`, UTC, Funktion `api/schedules/desktop-cleanup`) ergänzt; bestehende Einträge unverändert.
- Tests: neuer Route-Test `src/app/api/__tests__/desktop-cleanup-routes.test.ts`; Cleanup-Integrationstest in `desktop-account-linking.integration.test.ts` angepasst/ergänzt (idempotent, Lesepfade ohne Mutation, Löschgrenzen).

### F – Desktop-Integration, Token-Speicherung und Sicherheitstests

- **L-1:** Nach dem Code-Tausch gespeicherte Tokens werden bei jedem `_fetchMe`-Fehler außer `NETWORK_ERROR`/`SERVER_ERROR` gelöscht und der Fehler wird geworfen (z. B. `MFA_REQUIRED`, `INVALID_RESPONSE`, `INSUFFICIENT_SCOPE`, Widerruf). Netzwerk-/Serverausfälle bleiben offline-tolerant (Tokens bleiben verschlüsselt gespeichert, Status `offline`). Ein erneuter `connect()` nach Fehler/Widerruf ist sauber möglich.
- **`_fetchMe`-Scope-Prüfung verschärft:** `scopes` muss ein Array sein und `account:read` enthalten; fehlende/falsch typisierte `scopes` liefern `INVALID_RESPONSE`, ein Array ohne `account:read` liefert `INSUFFICIENT_SCOPE`. Der leere `SESSION_REVOKED`-Zweig in `refresh()` wurde entfernt.
- Token-Speicherung (`AccountTokenStore`) weiterhin ausschließlich über Electron `safeStorage`; ohne verfügbaren sicheren Schlüsseldienst (oder Linux `basic_text`) keine Klartextdatei, nur Sitzungsspeicher.
- Geprüft/getestet: Loopback/PKCE S256/State, Ablehnung, Abbruch, Timeout, Browser-Fehler, Refresh-Single-Flight, Rotation, Reuse-Erkennung, Offline-/Serverfehler, definitive Fehler mit Token-Löschung, Scope-Prüfung, Trennen (online/offline), erneute Verknüpfung nach Widerruf, IPC-Sender-Prüfung/Settings-only, Preload-Grenzen, keine Token-Logs, UI-/Lokalisierung.
- **Einschränkung:** Echte Electron-Laufzeit- und OS-Keychain-Tests (Windows DPAPI/macOS Keychain/Linux libsecret) waren nicht möglich, weil im Desktop-Repo `F:/Dev/WebRadio/node_modules` fehlt und keine Electron-Runtime installiert ist. Alle Keychain-Tests laufen mit gemocktem `safeStorage`. Es wird **kein** erfolgreicher echter OS-Keychain-Test behauptet.

---

## 3. Geänderte Dateien

### Website `F:/Dev/webradio-website`

| Aufgabe | Dateien |
|---|---|
| A H-1/L-2 | `src/lib/reauth.ts`, `src/lib/auth.ts`, `src/lib/auth-service.ts` (`generateSessionTokenHash`), `src/app/api/account/password/route.ts`, `src/app/api/account/sessions/route.ts`, `src/app/api/account/sessions/[sessionId]/route.ts`, `src/lib/__tests__/reauth-cookie.test.ts` (neu), `src/lib/__tests__/auth-signout-reauth.test.ts` (neu), `src/lib/__tests__/desktop-auth.test.ts`, `src/lib/__tests__/desktop-account-linking.integration.test.ts`, `src/app/api/__tests__/desktop-routes.test.ts`, `src/lib/__tests__/db.integration.test.ts` (veraltete Audit-Erwartung an Desktop-Widerrufszähler angepasst) |
| B H-2 | `src/lib/legal.ts`, `docs/PRIVACY.md`, `docs/LEGAL_LAUNCH_CHECKLIST.md`, `docs/LEGAL_DESKTOP_ACCOUNT_LINKING_REVIEW.md` (neu), `src/lib/__tests__/legal.test.ts`, `src/components/__tests__/legal-pages.test.tsx` |
| D M-2 | `src/app/[locale]/(account)/account/security/page.tsx`, `src/app/[locale]/(account)/account/security/__tests__/account-security-page.test.tsx` (neu), `src/i18n/messages/{de,en,es,fr,it,nl,pl}.json` (nur `desktop.devices`-Keys) |
| E M-3 | `src/lib/desktop/service.ts`, `src/app/api/cron/desktop-cleanup/route.ts`, `src/app/api/schedules/desktop-cleanup/route.ts` (neu), `vercel.json`, `src/app/api/__tests__/desktop-cleanup-routes.test.ts` (neu), `src/lib/__tests__/desktop-account-linking.integration.test.ts` |
| Doku | `docs/ADMIN_DASHBOARD_INVENTORY_AND_REDESIGN.md` (neu, Bestandsaufnahme + Redesign-Konzept inkl. Nachtrag zu parallelen Arbeitsbaumänderungen), `docs/PHASE_PLATFORM6_FINALIZATION_REPORT.md` (neu, dieses Dokument) |

Hinweis: Die übrigen im `git status` sichtbaren Änderungen (u. a. `prisma/contract.*`, zahlreiche Admin-/Developer-Dateien, `Documentation`) waren bereits vor Beginn lokal vorhanden oder entstanden parallel außerhalb dieses Auftrags; sie wurden nicht verändert/zurückgesetzt, soweit sie nicht oben aufgeführt sind.

### Desktop `F:/Dev/WebRadio`

| Aufgabe | Dateien |
|---|---|
| C/F | `electron/core/config/webradioEndpoints.js` (neu), `electron/core/services/AccountAuthService.js`, `electron/core/plugins/update/PluginCatalogClient.js`, `electron/core/plugins/update/PluginUpdateRuntime.js`, `scripts/tests/account-auth.test.js`, `docs/PRIVACY.md` |
| Bestand | Unveränderte bestehende Phase-6-Änderungen: `electron/core/ipc/accountHandlers.js`, `electron/core/ipc/registerIpcHandlers.js`, `electron/core/services/AccountTokenStore.js`, `electron/preload.js`, `renderer/components/settings/AccountSettings.jsx`, `renderer/components/settings/SettingsApp.jsx`, `SettingsSidebar.jsx`, Lokalisierungsdateien, `package.json` |

---

## 4. Sicherheitskorrekturen im Überblick

1. **Reauth-Widerruf (serverseitig):** Reauth-Cookie wird bei Passwortänderung, globalem und einzelnem Sitzungswiderruf sowie Logout gelöscht; `expires` zusätzlich gesetzt; `Secure` fail-safe in Produktion. Zusätzlich bindet `v2` den Nachweis über `sb` an den gespeicherten Session-Token-Hash; Hash-Rotation bei Passwortänderung/Sitzungswiderruf macht kopierte alte Nachweise serverseitig ungültig.
2. **Desktop-URL (beide Clients):** zentrale Produktionsdomain und gemeinsame Validierung für `AccountAuthService` und `PluginCatalogClient`; strikte kanonische HTTPS-Validierung mit öffentlichem DNS-Host; Ablehnung von IP/localhost/internen Namen/Ports/Pfaden/Credentials/Whitespace; Dev-Loopback nur exakt `http://127.0.0.1:<port>`; Packaged-Override wirkungslos; Konstruktor fail-closed.
3. **Redirect/Origin (beide Clients):** `redirect: "manual"`, Ablehnung von 3xx/`redirected`/fremder Response-Origin; Loopback prüft Host, Origin und State.
4. **L-1 und Scope-Prüfung:** Keine irreführende „verbunden“-Statusmeldung nach `_fetchMe`-Fehlern; Tokens werden bei definitiven/unerwarteten Fehlern gelöscht und Fehler geworfen; `scopes` muss ein Array mit `account:read` sein.
5. **Cleanup:** Keine Mutation in GET/Lesepfaden; separate authentifizierte Cron-Route; Löschung nur abgelaufener/widerrufener Datensätze mit 30-Tage-Grenze; idempotent; keine Secrets in Logs/Fehlern; `revokedAt` abgelaufener Sessions entspricht der tatsächlichen Ablaufzeit.
6. **Rechtstexte:** Falsche Cookie-Aussage entfernt, Rollenmodell auf vier Rollen korrigiert, tatsächliche Verarbeitungen und Desktop-Datenflüsse dokumentiert.

---

## 5. Rechtliche Änderungen und offene Freigaben

**Keine anwaltliche Prüfung, keine rechtliche Freigabe.** Alle Rechtsgrundlagen und Fristen sind technische Einordnungen. Vollständige Liste: `docs/LEGAL_DESKTOP_ACCOUNT_LINKING_REVIEW.md`.

Offene Punkte vor Veröffentlichung/Launch:

- [ ] Qualifizierte rechtliche Prüfung und Freigabe aller Texte (Website und Desktop-Entwurf).
- [ ] **Veröffentlichte DB-Fassung:** In Produktion ist `LegalDocument` `DATENSCHUTZ` Version 1 (`PUBLISHED`, 2026-10-31) vorhanden. Die DB-Fassung hat Vorrang vor dem Code-Text (`builtin:datenschutz:2`). Nach rechtlicher Freigabe muss der Betreiber die veröffentlichte Fassung separat aktualisieren (Version/Datum/Consent).
- [ ] Rechtsgrundlagen je Verarbeitung bestätigen (u. a. lit. b/f, optionale Benachrichtigungen, Reichweiten-/Werbeplatzmessung).
- [ ] Einwilligungsfreiheit/Gestaltung technisch notwendiger Cookies (Session, NextAuth, Reauth) bestätigen; Cookie-/Einwilligungsentscheidung dokumentieren.
- [ ] Aufbewahrungsfristen bestätigen: Desktop-Daten (10 min / 60 s / 15 min / 30 Tage / 90 Tage, Cleanup 30 Tage nach Widerruf), Audit-Logs, Sessions, Rate-Limits, Benachrichtigungen (90 Tage).
- [ ] **Werbung/Sponsoring:** `AdPlacement` ist in keiner öffentlichen Seite eingebunden, `/advertising` beschreibt aber Auslieferung mit Impression-/Klickmessung. Entscheidung: Komponente einbinden oder Werbetext anpassen; bis dahin bleibt die Formulierung „soweit Werbeplätze ausgeliefert werden“.
- [ ] Automatische Löschfristen für `AdvertisingApplication`, `AdImpression`, `AdClick` festlegen und umsetzen (derzeit keine automatische Löschung).
- [ ] E-Mail-Versand: `EMAIL_DELIVERY_ENABLED` ist standardmäßig pausiert; bei Aktivierung Anbieter, AV-Vertrag, Drittlandtransfer und Aufbewahrung klären (u. a. Bestätigungs-, Reset-, Kontakt-, Senderbenachrichtigungs- und Betriebsalarm-Mails; Notification-E-Mail ist nicht als Adapter registriert).
- [ ] Desktop-Datenschutztext (`F:/Dev/WebRadio/docs/PRIVACY.md`) rechtlich prüfen/freigeben.
- [ ] Auftragsverarbeitungsverträge mit Hosting-, Datenbank- und ggf. E-Mail-Anbietern prüfen.
- [ ] Produktionsvariablen prüfen: `NEXTAUTH_URL` (HTTPS), `NEXTAUTH_SECRET`, `CRON_SECRET`, E-Mail-Konfiguration.

---

## 6. Testergebnisse (tatsächliche Zahlen)

Testumgebung: isolierter temporärer PostgreSQL-17.6-Cluster (Port `55432`, Trust-Auth) für `webradio_test` und `webradio_e2e_phase6_test`; `webradio_test` per Migrationen bis `cc5b2ad…` migriert. Keine Dev-/Produktionsdatenbank berührt. Produktions-DB nur lesend geprüft. Der Testcluster wurde nach den Prüfungen kontrolliert gestoppt; das zugehörige Temp-Verzeichnis wurde entfernt.

| Prüfung | Ergebnis | Details |
|---|---|---|
| Unit-Tests (`npm test -- --runInBand`) | **112 Suites bestanden, 0 fehlgeschlagen; 1313 Tests bestanden, 0 fehlgeschlagen** | Finaler Lauf `/tmp/webradio-unit-all-final6.log` (21.12.2026); enthält Legal-, Reauth-v2-, Security-, Geräte-, Cleanup- und alle übrigen Unit-Tests |
| Integrationstests (`npm run test:integration`, `webradio_test`) | **17 Suites bestanden, 1 übersprungen (18 gesamt); 262 Tests bestanden, 6 übersprungen, 0 fehlgeschlagen** | Finaler Lauf `/tmp/webradio-integration-all-final6.log`; inkl. `desktop-account-linking.integration.test.ts` 18/18 (mit echtem Reauth-v2-Negativtest), `news-workflow.integration.test.ts` 15/15, `db.integration.test.ts` 54/54 und der parallel hinzugekommenen externen `role-protection.integration.test.ts`; übersprungen: S3-Medien-Suite ohne S3-Umgebung (6 Tests) |
| Browser-E2E (`playwright test e2e/desktop-account-linking.spec.ts`) | **2/2 bestanden** | Finaler Lauf `/tmp/webradio-e2e-desktop-final6.log` (17,4 s); Chromium, Playwright 1.65.2, Dev-Server `127.0.0.1:3000`, E2E-Test-DB `webradio_e2e_phase6_test`; prüft Login, Reauth-v2 (falsch/richtig), PKCE-Code-Tausch, Scope, Code-Replay, `/me`, Widerruf, Refresh-Ablehnung, Browser-Ablehnung |
| Desktop-Tests (`node scripts/tests/account-auth.test.js`) | **29 bestanden, 0 fehlgeschlagen** | Finaler Lauf `/tmp/webradio-desktop-auth-final6.log`; gemocktes `safeStorage`; aus `F:/Dev/WebRadio` und aus dem Website-Verzeichnis bestanden; keine echte Electron-/OS-Keychain-Ausführung |
| Produktionsbuild (`npm run build`) | **Exit 0** | Finaler Lauf `/tmp/webradio-build-final6.log`; inkl. `prisma contract emit`; SHA-256 von `prisma/contract.json` und `prisma/contract.d.ts` vor/nach Build identisch; Route `/api/schedules/desktop-cleanup` im Build enthalten |
| TypeScript (`npx tsc --noEmit`) | **Exit 0** | Finaler Lauf `/tmp/webradio-tsc-final6.log`; keine Fehler |
| ESLint (`npm run lint`) | **Exit 0; 0 Fehler, 15 Warnungen** | Finaler Lauf `/tmp/webradio-lint-final6.log`; Warnungen bestehende Stil-/`<img>`-/ungenutzt-Hinweise, keine Fehler |
| `git diff --check` | **Exit 0** | Finaler Lauf; keine Whitespace-Fehler |
| DB-Vertrag (`node scripts/prisma-db.mts db verify --strict`) | **Exit 0** | Finaler Lauf `/tmp/webradio-db-verify-final6.log`: „Database marker and schema match contract“, `storageHash cc5b2ad5e684fd04da445a39fa94079e55458e5739caf1ec25ad570dc29bb523`, `profileHash 3916f444a8a17ad749191acf9e08dad97d1a327b88c2f1d45d12f240296aa8b2`; ohne DB-Verbindung (Cluster gestoppt) nicht erneut ausführbar |

Zusätzliche Sicherheits-/Regressionstests sind in den Läufen enthalten: `desktop-auth.test.ts`, `desktop-routes.test.ts`, `desktop-cleanup-routes.test.ts`, `reauth-cookie.test.ts`, `auth-signout-reauth.test.ts`, `legal.test.ts`, `legal-pages.test.tsx`, `account-security-page.test.tsx`, `auth-security-routes.test.ts`, Desktop-Integration (Autorisierungsfluss, PKCE/Replay, Rotation/Reuse, Widerruf, Cleanup, Audit-Hygiene) sowie E2E.

---

## 7. Ergebnis Electron- und Keychain-Tests

- **Erfolgreich (gemockt):** 29/29 Desktop-Tests. Abgedeckt: verschlüsselte Speicherung, atomares Schreiben, Löschen, fehlende `safeStorage`, Linux `basic_text`-Ablehnung, beschädigte/manipulierte Vault-Datei, Fallback auf Sitzungsspeicher bei Schreibfehler ohne Klartextdatei, Token-Lebenszyklus, Single-Flight-Refresh, Widerruf, Re-Link, Fehlerfälle, `_fetchMe`-Scope-Prüfung, `PluginCatalogClient`-URL-/Redirect-/Origin-Härtung, IPC-/Preload-Grenzen, keine Token-Logs, UI/Lokalisierung.
- **Nicht ausgeführt / nicht möglich:** echte Electron-Integration und echte OS-Keychain-Tests (Windows DPAPI, macOS Keychain, Linux libsecret). Ursache: `F:/Dev/WebRadio/node_modules` und Electron-Runtime fehlen in dieser Umgebung.
- **Bewertung:** Die Logik ist über gemockte `safeStorage`-Tests und Quellprüfungen abgesichert; die tatsächliche Betriebssystem-Keychain-Anbindung bleibt vor einem Release auf einem echten Windows-/macOS-/Linux-Build zu verifizieren. Keine Aussage „OS-Keychain getestet“.

---

## 8. Datenbankvertrag und Migration 26

Migration: `migrations/app/20261218T2005_desktop_account_linking/`\
`from`: `8a2e5add292b2fd8351606c01308cddc7cb596b8b060986390929ee6e8aaab92`\
`to`: `cc5b2ad5e684fd04da445a39fa94079e55458e5739caf1ec25ad570dc29bb523`\
`migrationHash`: `cb593f069709e553e4c5958249ffc3ca2f41f5ef7fe399f8e23021480cefcc5c`

- **30 Operationen, ausschließlich additiv:**
  - 4 neue Tabellen: `DesktopAuthRequest`, `DesktopClient`, `DesktopDevice`, `DesktopSession`;
  - 4 Unique-Constraints auf den neuen Tabellen;
  - 15 Indizes auf den neuen Tabellen;
  - 6 Fremdschlüssel mit `ON DELETE CASCADE` (auf den neuen Tabellen; Referenzen auf `User` bzw. `DesktopClient`);
  - 1 idempotenter Seed: Client `webradio-desktop` mit `allowedScopes = {account:read}`, `ON CONFLICT ("clientId") DO NOTHING`; kein Client-Secret.
- **Vertragsvergleich der Snapshots:** genau die vier Modelle `DesktopAuthRequest, DesktopClient, DesktopDevice, DesktopSession` hinzugefügt, keine entfernt, **keine bestehenden Modellfelder/-speicherstrukturen geändert**; `User` erhält nur die drei virtuellen Relationen `desktopAuthRequests`, `desktopDevices`, `desktopSessions`; neues Enum `DesktopAuthStatus`. Keine unbeabsichtigten Änderungen an bestehenden Tabellen.
- **Lokale Prüfung:** Frische Test-DB mit allen Migrationen bis inkl. 26 auf PostgreSQL 17.6 erfolgreich migriert; `db verify --strict` bestätigt Marker + Schema + Contract (`storageHash cc5b2ad5…`, `profileHash 3916f444…`). `prisma contract emit` im Build erzeugte keine Änderung an `prisma/contract.json` oder `prisma/contract.d.ts` (SHA-256 vor/nach Build identisch).
- **Produktion (nur lesend geprüft):**
  - `migration status` gegen `DIRECT_URL` (Prisma Postgres): **25 Ledger-Einträge**, Datenbank-Marker **`8a2e5add292b2fd8351606c01308cddc7cb596b8b060986390929ee6e8aaab92`** (entspricht dem erwarteten Vorgänger), **1 ausstehende Migration**: `20261218T2005_desktop_account_linking` (30 ops). 25 Migrationen sind als `applied` geführt.
  - Keine `Desktop*`-Tabellen in `public` vorhanden.
  - Ledger-Tabellen: `prisma_contract.ledger`, `prisma_contract.marker`, `prisma_contract.contract`.
  - Die ältere, nicht angewendete Branch-Migration `20261031T1732_legal_documents` erscheint in der Statusanzeige ohne Anwendungsstatus; Zielmarker und empfohlener expliziter Zielpfad (`--to cc5b2ad5e684…`) betreffen nur Migration 26.
- **Nicht ausgeführt:** Produktionsmigration. Freigabegate siehe Abschnitt 10.

---

## 9. Produktionsvorbereitung, Backup und Deployment-Konfiguration

### 9.1 Backup- und Wiederherstellbarkeit (Bewertung)

- Letzter dokumentierter unabhängiger logischer Backup: `docs/PRODUCTION_BACKUP_REPORT.md` vom 2026-11-26, Custom-Format, 379.888 Bytes, SHA-256 `dd6b7ad0…`, erfolgreich in isolierter PostgreSQL-18-Instanz wiederhergestellt (53/53 Tabellen, Zeilenzahlen verglichen); verschlüsselte Zweitkopie laut `docs/PRODUCTION_BACKUP_ENCRYPTION_REPORT.md` vorhanden, Schlüsselablage offen.
- **Aktualität:** Dieser Backup ist älter als der aktuelle Produktionsstand. Aktuelle lesende Zählung (20./21.12.2026): `User = 2`, `Session = 8`, `Plugin = 1`, `LegalDocument = 3`; im Backup-Report waren es `User = 2`, `Session = 7`, `Plugin = 1`, `LegalDocument = 3`. Der vorhandene Dump ist damit **nicht als aktueller Pre-Migration-Backup-Stand** geeignet.
- Prisma-Postgres-Plattformbackups: automatische Backups sind laut CLI dokumentiert, aber Zeitpunkt/Umfang/Aufbewahrung waren im bestehenden Report nicht verifizierbar (CLI nicht angemeldet); ein Plattform-Restore überschreibt die Zieldatenbank und wurde nicht getestet.
- **Bewertung:** Für Migration 26 (rein additive neue Tabellen) ist das Risiko technisch gering, aber die Wiederherstellbarkeit des aktuellen Stands ist **nicht ausreichend nachgewiesen**. Vor Ausführung ist ein frischer logischer Backup (`pg_dump -Fc` mit SHA-256) plus Restore-Test in einer isolierten Datenbank erforderlich; dieser wurde in diesem Lauf nicht erstellt (keine Produktionsänderung/kein Schreiben).

### 9.2 Deployment- und Cron-Konfiguration

- `vercel.json` enthält für `src/app/api/schedules/desktop-cleanup/route.ts` den Funktionstrigger (`schedule/v1beta`) und den Schedule `desktop-cleanup` (`30 2 * * *`, `UTC`, Funktion `api/schedules/desktop-cleanup`). Bestehende Schedules/Funktionen unverändert. Route ist im Produktionsbuild enthalten.
- Cron-Route ist fail-closed über `CRON_SECRET` geschützt (`verifyCronRequest`); ohne Secret antwortet sie mit 503, mit falschem/fehlendem Bearer mit 401, `GET` mit 405.
- **Lokale Produktions-Env-Datei `.env.vercel.production`:** enthält `DATABASE_URL_POOLED`, `DIRECT_URL`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL`; **kein `CRON_SECRET`**, kein `NEXT_PUBLIC_SITE_URL`.
  - `NEXTAUTH_URL` in der lokalen Kopie ist `https://webradio-website.vercel.app`; diese Domain antwortet live mit HTTP 404. Die aktive Produktionsdomain ist `https://webradio-weld.vercel.app` (live `/api/health` HTTP 200; `/api/auth/providers` meldet `signinUrl`/`callbackUrl` auf `webradio-weld.vercel.app`). Der Live-Betrieb nutzt also offenbar die korrekte Vercel-Variable; die lokale Kopie ist veraltet und darf vor einem manuellen Deploy/Migrationslauf nicht als Quelle verwendet werden.
  - **Vor Deployment zwingend:** `CRON_SECRET` in Vercel Production setzen/prüfen, `NEXTAUTH_URL`/`NEXTAUTH_SECRET` in Vercel bestätigen, Schedule nach Deployment beobachten. Kein Deployment durchgeführt.
- Produktions-DB-Fassung `LegalDocument`: `DATENSCHUTZ`, `IMPRESSUM`, `NUTZUNGSBEDINGUNGEN` jeweils Version 1, Status `PUBLISHED` (DATENSCHUTZ vom 2026-10-31). Die neue Code-Fassung `builtin:datenschutz:2` wird erst nach Aktualisierung der DB-Fassung wirksam (rechtliche Freigabe abwarten).

### 9.3 Freigabegates vor Produktionsmigration

1. Ausdrückliche Freigabe durch den Betreiber.
2. Frischer, geprüfter Backup + dokumentierter Restore-Test.
3. Bestätigung `CRON_SECRET` und korrekter Auth-/Site-Env in Vercel Production.
4. Rechtliche Freigabe der Datenschutztexte/DB-Fassung (mindestens parallel vor Launch).
5. Explizite Ausführung nur gegen `db.prisma.io` mit `DIRECT_URL`, `DB_EXPECT_FINGERPRINT` und Ziel `--to 06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f` (Wrapper `scripts/prisma-db.mts`), danach `db verify --strict` und read-only Marker-Prüfung. Dieser Zielmarker entspricht dem Contract-Stand nach Migration 27 (`20261227T1611_download_events`) und Migration 28 (`20261229T1457_minimize_download_events`); die historischen Produktionsaussagen in diesem Dokument (Ledger 25, Marker `8a2e5add…`, Migration 26 pending) beziehen sich auf den früheren Prüfstand und wurden in Phase 2A nicht erneut gegen die Produktion geprüft. Betriebshinweis: `CRON_SECRET` und `NEXTAUTH_URL` werden in Vercel Production benötigt und sind vor einem Deployment zu bestätigen; in Phase 2A wurden keine Umgebungsvariablen geändert.

---

## 10. Admin-Dashboard: Bestandsaufnahme und Redesign-Konzept

- Dokument: `docs/ADMIN_DASHBOARD_INVENTORY_AND_REDESIGN.md`.
- Inhalt: Bestandsaufnahme der Admin-Routen (40 Seiten unter `(admin)/admin`, 33 APIs unter `api/admin`, separater `/system-admin`-Bereich), Navigation, Rollen-/Berechtigungssystem (48 Permission-Keys), Benutzerverwaltung, News/Kategorien, Benachrichtigungen, Analytics/Statistiken, Moderation/Systemverwaltung, responsives Verhalten/Designsystem; anschließend vollständiges Redesign-Konzept (Zielstruktur mit 7 Bereichen, Seitenstruktur, Navigation, Komponenten, Berechtigungslogik, Migrationsphasen, Risiken, 16 offene Entscheidungen).
- **Durch dieses Arbeitspaket wurden keine Admin-Code-Änderungen vorgenommen.** Der Nachtrag in Abschnitt 4 des Dokuments dokumentiert die parallel im Arbeitsbaum aufgetretenen Änderungen an `(system-admin)`/`(developer)`/Rollen/Navigation, die vor der eigentlichen Redesign-Phase gegen den dann gültigen Stand abgeglichen werden müssen.
- Nächste Phase (Admin-Redesign) beginnt erst nach Freigabe dieses Abschlussberichts; die Bestandsaufnahme ist als Grundlage vorhanden.

---

## 11. Verbleibende Risiken und offene Punkte

| Risiko / offener Punkt | Schwere | Maßnahme |
|---|---|---|
| Keine anwaltliche Prüfung/Freigabe der Rechtstexte; veröffentlichte `LegalDocument`-Fassung (Version 1) übersteuert Code-Text | Hoch (Launch) | Rechtliche Prüfung, dann DB-Fassung nachziehen |
| `CRON_SECRET` fehlt in lokaler Produktions-Env-Kopie; Vercel-Wert nicht verifiziert | Hoch (Betrieb) | Vor Deployment in Vercel setzen/prüfen; Cron-Route bleibt sonst fail-closed 503 |
| Kein frischer aktueller Produktionsbackup/Restore-Test | Hoch (Betrieb) | Vor Migration neuen `pg_dump -Fc` + SHA-256 + Restore-Test durchführen |
| Echte OS-Keychain-/Electron-Tests fehlen (kein `node_modules`/Electron) | Mittel (Release) | Auf echtem Windows/macOS/Linux-Build verifizieren |
| Lokale `.env.vercel.production` nennt tote Domain `webradio-website.vercel.app`; Live-System nutzt `webradio-weld.vercel.app` | Mittel (Betrieb) | Lokale Kopie aktualisieren; bei Deploy korrekte Vercel-Variablen verwenden; `NEXT_PUBLIC_SITE_URL` prüfen |
| Werbung/Sponsoring: `AdPlacement` nicht eingebunden, `/advertising` beschreibt Auslieferung; keine automatische Löschung | Mittel (Recht) | Entscheidung und technische Umsetzung durch Betreiber |
| Arbeitsbaum enthält viele vorbestehende und parallele Fremdänderungen (inkl. Admin-/Developer-Bereiche), Branch ist nicht `master`, kein Commit | Mittel (Integration) | Kontrollierte Übernahme/Commit durch Betreiber nach Prüfung; keine Änderungen zurückgesetzt |
| Migrationen 26–28 noch nicht in Produktion angewendet (laut Phase-2-Bericht Produktions-Ledger 25 / Marker `8a2e5add…`; in Phase 2A nicht erneut gegen Produktion geprüft) | Erwartet | Erst nach Freigabe und Backup; Migration 27 legt `DownloadEvent` an, Migration 28 entfernt nicht mehr benötigte Spalten aus `DownloadEvent`; lokal auf PostgreSQL 18.4 per Fresh- und Upgrade-Test geprüft |
| Abhängigkeit der Desktop-App von zentraler Domain `webradio-weld.vercel.app` | Mittel | Bei Domainwechsel `electron/core/config/webradioEndpoints.js` und Website-Env gemeinsam aktualisieren |

---

## 12. Arbeitsstand, Reproduzierbarkeit und Zeitstempel

- **Finale Prüfläufe (21.12.2026, nach allen Nachbesserungen):** Unit `/tmp/webradio-unit-all-final6.log` (112 Suites, 1313 Tests bestanden), Integration `/tmp/webradio-integration-all-final6.log` (17/18 Suites bestanden, 1 übersprungen; 262 Tests bestanden, 6 übersprungen, 0 fehlgeschlagen), Desktop `/tmp/webradio-desktop-auth-final6.log` (29/29 bestanden), Browser-E2E `/tmp/webradio-e2e-desktop-final6.log` (2/2 bestanden), Build `/tmp/webradio-build-final6.log` (Exit 0; Contract-Hashes vor/nach Build identisch), Lint `/tmp/webradio-lint-final6.log` (Exit 0; 0 Fehler, 15 Warnungen), TypeScript `/tmp/webradio-tsc-final6.log` (Exit 0), Contract/DB-Verify `/tmp/webradio-db-verify-final6.log` (Exit 0). Temporäre Dateien, nicht im Repository.
- **Produktions-Evidenz:** Die Produktionsaussagen (Ledger 25, Marker `8a2e5add…`, Migration 26 pending, keine `Desktop*`-Tabellen, Zählung 2/8/1/3, drei `LegalDocument` v1 `PUBLISHED`) wurden read-only über `migration status` (`/tmp/webradio-prod-migration-status.log`) und direkte SQL-Abfragen bestätigt. Der ältere Erkundungslog `/tmp/webradio-prod-readonly.log` enthält fehlgeschlagene Explorationsqueries (u. a. Spalte `version` in `prisma_contract._prisma_migrations`) und dient nicht als Nachweis.
- **Audit-Nachbesserungen:** Nach dem ersten Abschluss-Audit wurden behoben und erneut geprüft: serverseitige Reauth-v2-Bindung mit Session-Token-Hash-Rotation (H-1), URL-/Redirect-/Origin-Härtung im `PluginCatalogClient` (M-1), Rollenkorrektur im Rechtstext (B), strikte `scopes`-Prüfung in `_fetchMe` (F), Cleanup-Zeitstempel auf tatsächliche Ablaufzeit (E), cwd-unabhängige Desktop-Tests sowie Berichtskorrekturen. Der Audit wurde einmal durchgeführt; die Nachbesserungen wurden direkt geprüft.
- **Cleanup-Zwischenlauf:** Der zuvor sporadische Fehlschlag im Cleanup-Integrationstest war ein echter Randfall: `revokedAt` einer abgelaufenen Session wurde auf die Cron-Laufzeit gesetzt und anschließend mit dem gerundeten Datenbankzeitstempel verglichen. Mit der tatsächlichen Ablaufzeit als `revokedAt` ist der vollständige Integrationslauf reproduzierbar grün (17/18 Suites, 262 bestanden, 6 übersprungen). Ein einmaliger `news-workflow`-Fehlschlag in einem früheren Zwischenlauf trat in allen Wiederholungen nicht mehr auf.
- **Finaler Git-Status (21.12.2026):** HEAD `468794bdc08b8adbf6b0c03892899fd72e3adfb1`, Branch `feature/homepage-redesign`, unverändert. `git status --short` hat 158 Einträge (99 geänderte, 59 untracked); gegenüber dem Ausgangssnapshot (101 Einträge) fehlen 0 Pfade, 57 Pfade sind neu. Desktop-Repo `F:/Dev/WebRadio`: HEAD `ebde1ee0e3fb7b427babdd5126e67f066207e8e2`, 16 Status-Einträge. Kein Commit, Push, Merge, Reset, Stash, Clean, Branchwechsel oder Worktree; keine fremden Änderungen überschrieben oder gelöscht.
- **Testcluster und Dev-Server:** PostgreSQL-17.6-Testcluster (`127.0.0.1:55432`) mit `pg_ctl stop -m fast` kontrolliert gestoppt (Exit 0, Port frei, kein Prozess mit dem Test-Datenverzeichnis); das eindeutig zu diesem Testlauf gehörende Temp-Verzeichnis `/tmp/webradio-pg-test-55432` wurde nach dem Stoppen entfernt. Dev-Server auf Port 3000 wurde nach dem E2E-Lauf gestoppt.
- **Hinweis zu parallelen Fremdänderungen:** Während der Phase traten außerhalb dieses Auftrags Änderungen an Admin-/Rollen-/Audit-/Proxy-/Analytics-Bereichen im selben Arbeitsbaum auf (u. a. `src/lib/audit-log.ts`, `permission-service.ts`, `account-suspension.ts`, `server-auth.ts`, `proxy.ts`, `roles.ts`, `(system-admin)`-/`(developer)`-/Admin-Analytics-Seiten, `src/lib/__tests__/role-protection.integration.test.ts`, `analytics-pages.test.tsx`, `docs/SECURITY.md`). Die finalen Prüfläufe beziehen sich auf den Stand nach der letzten beobachteten externen Quelländerung (21.12.2026, 00:42 Uhr); vor einem Commit/Release sind die Prüfungen auf dem dann eingefrorenen Gesamtstand erneut auszuführen. Dieser Bericht und die Änderungen dieses Auftrags wurden nicht zurückgesetzt.
- **Keine Produktionsänderung, keine Produktionsmigration, kein Deployment, kein Commit/Push/Merge/Reset/Clean.**
