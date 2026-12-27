# Phase 6 – Implementierungsbericht: Sichere Verknüpfung von Website und Desktop-App

**Stand:** 18. Dezember 2026  
**Status:** Implementierung der Arbeitspakete WP1–WP6 abgeschlossen, Tests auf Entwicklungs-/Testdatenbank durchgeführt. **Keine Commits, Pushes, Produktionsmigrationen oder Deployments durchgeführt.** Phase 5 bleibt **DEFERRED**; MFA und Discord OAuth2 sind nicht implementiert.

**Grundlagen:**
- `docs/PHASE_PLATFORM6_PLANNING_REPORT.md`
- `docs/architecture/DESKTOP_ACCOUNT_LINKING.md`
- Website-Repository: `F:/Dev/webradio-website` (Basis `04540ca`, Branch `release/etherpiraten-station-directory`)
- Desktop-Repository: `F:/Dev/WebRadio` (`YourEliteSystems/WebRadio`, Basis `ebde1ee`, Branch `main`)

> Beide Arbeitsbäume sind uncommitted. Der Website-Arbeitsbaum enthält zusätzlich ältere, nicht aus Phase 6 stammende Änderungen. Die unten aufgelisteten Phase-6-Dateien wurden ausschließlich in der Entwicklungsumgebung erstellt bzw. geändert.

---

## 1. Implementierte Funktionen

### WP1 – Datenbank und Migration
- Additive Prisma-8-Modelle im Contract ergänzt:
  - `DesktopClient`
  - `DesktopAuthRequest`
  - `DesktopDevice`
  - `DesktopSession`
  - Enum `DesktopAuthStatus` (`PENDING`, `APPROVED`, `DENIED`, `EXPIRED`, `CONSUMED`)
- Beziehungen zu `User` ergänzt; Indizes für Benutzer-/Status-/Ablaufabfragen angelegt.
- Migration `migrations/app/20261218T2005_desktop_account_linking/` erzeugt und selbst emittiert (`migration.ts`, `migration.json`, `ops.json`).
- Seed in der Migration legt den öffentlichen Client `webradio-desktop` mit `allowedScopes=['account:read']`, `isActive=true`, `minAppVersion=null` an. Es gibt kein Client-Secret.
- Tokens, Autorisierungscodes und States werden ausschließlich als SHA-256-Hashes gespeichert; Klartext-Tokens existieren nur bei der Ausgabe an den Client.
- Additive Migration auf frischer Testdatenbank (`webradio_test`, Port 5436) geprüft:
  - `db migrate` erfolgreich
  - `db verify --strict` erfolgreich
  - `migration check` erfolgreich
  - `storageHash`: `cc5b2ad5e684fd04da445a39fa94079e55458e5739caf1ec25ad570dc29bb523`
  - Seed: `webradio-desktop | {account:read} | t`
- Rückbau auf separater Klon-Testdatenbank geprüft: Nach Entfernen der vier Desktop-Tabellen blieb der bestehende `User`-Datensatz erhalten; keine Desktop-Tabellen mehr vorhanden. Die Klon-Datenbank wurde anschließend gelöscht.

### WP2 – Website-Authentifizierung
- **Consent-Seite** unter `/{locale}/account/desktop/authorize`:
  - Loginpflicht mit Rücksprung auf die Autorise-URL
  - Anzeige von App, Gerät, Plattform, App-Version, Scope `account:read`, Callback-Host und Gültigkeitsdauer
  - Frische Reauthentifizierung per Passwort direkt auf der Seite
  - Aktionen „Verknüpfung erlauben“ und „Ablehnen“
- **Frische Reauth**:
  - `POST /api/account/reauth` mit Passwortprüfung und Same-Origin-Schutz
  - HMAC-signiertes, `HttpOnly`-Cookie `webradio-reauth` (10 Minuten), gebunden an Web-Session und Benutzer
  - `GET /api/account/reauth` liefert den Verifikationsstatus
  - Fehlerhafte Passwortbestätigung wird auditiert, ohne das Link-Budget zu verbrauchen
- **Serverseitige Validierung**:
  - `client_id` gegen aktiven `DesktopClient`, Scope exakt `account:read`
  - Loopback-Redirect strikt `http://127.0.0.1:<port>/callback`
  - State mit Mindestentropie, PKCE `S256` (43-stellige Base64url-Challenge)
  - Gerätename, Plattform (`win32`/`linux`/`darwin`), App-Version und Mindestversion geprüft/bereinigt
- **Kurzlebige Autorisierungscodes**:
  - Format `wbr_ac_<secret>`, Gültigkeit 60 Sekunden
  - Einmalig, atomar unter Datenbank-Sperre konsumiert; parallele Einlösung führt zu genau einem Erfolg
  - Replay, falscher State, falsche PKCE-Verifier, falsche Redirect-URI oder falscher Client werden abgelehnt
- **Sichere Token-Ausgabe**:
  - Opaque Tokens `wbr_da_<sessionId>.<secret>` (Access) und `wbr_dr_<sessionId>.<secret>` (Refresh)
  - Antworten mit `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`
  - Keine Tokens, Codes, Verifier, States oder Passwörter in Audit-Details oder Logs
- **Fehler- und Abbruchbehandlung**:
  - Ablehnung im Browser/Consent liefert `redirect_uri?error=access_denied&state=...`
  - Abgelaufene/bereits verbrauchte Requests, ungültiger State und ungültige Eingaben liefern stabile Fehlercodes ohne interne Details
  - Fehlermeldungen auf der Consent-Seite für ungültige Anfrage, Rate-Limit und abgelaufene Sitzung

### WP3 – Token-System
- Access-Token: **15 Minuten** Gültigkeit (`expires_in=900`).
- Refresh-Token: Rotation bei jedem Refresh; **30 Tage Inaktivitätsfenster**, **90 Tage absolutes Limit**.
- **Reuse-Erkennung**: Ein bereits rotierter/ungültiger Refresh-Token liefert `invalid_grant` mit `reason=reuse_detected`; die betroffene Sitzung wird widerrufen und auditiert.
- Widerruf:
  - Einzelne Sitzung/Gerät über Website-Sicherheitsseite oder `DELETE /api/account/desktop/devices/{deviceId}`
  - Alle Desktop-Sitzungen über `DELETE /api/account/desktop/devices`
  - Einzelnes Token über `POST /api/v1/desktop/revoke` (idempotent)
- Rate-Limits ergänzt:
  - `desktopAuthorize` 20/15 min, `desktopAuthorizeAccount` 10/15 min, `desktopLink` 3/h
  - `desktopToken` 60/5 min, `desktopTokenClient` 60/5 min, `desktopRefresh` 60/h, `desktopRevoke` 30/15 min
  - `desktopDevicesRead` 120/10 min, `desktopDevicesWrite` 30/10 min, `desktopMe` 600/10 min
- Keine Geheimnisse in Logs oder Audit-Details; Token-Werte werden nur gehasht gespeichert. `Authorization`-/Formularinhalte werden nicht geloggt.

### WP4 – Geräteverwaltung
- Abschnitt **„Verknüpfte Desktop-Geräte“** im Sicherheitsbereich der Website (`/{locale}/account/security`):
  - Anzeige von Gerätename, Plattform, App-Version, Verknüpfungszeit, letzter Aktivität und Status
  - Einzelnes Trennen je Gerät
  - Alle Desktop-Sitzungen trennen
  - Fehler- und Leerzustände lokalisiert
- Geräte-APIs:
  - `GET /api/account/desktop/devices` (nur eigene Geräte, mit Session-Zusammenfassung)
  - `DELETE /api/account/desktop/devices/{deviceId}` (Eigentumsprüfung, 404 bei fremdem Gerät)
  - `DELETE /api/account/desktop/devices` (alle eigenen Geräte/Sitzungen)
- Automatische Bereinigung:
  - Cron-Endpunkt `POST /api/cron/desktop-cleanup` mit `CRON_SECRET`-Prüfung (`verifyCronRequest`); `GET` liefert 405
  - Entfernt abgelaufene Autorisierungsrequests, abgelaufene Sitzungen und widerrufene Geräte nach 30 Tagen Aufbewahrungsfenster
  - Antwort enthält nur Zählerstände, keine personenbezogenen Details
- Sicherheitsintegrationen:
  - Kontosperrung (`suspendAccount`), Passwort-Reset (`consumePasswordResetToken`), Passwortänderung (`PUT /api/account/password`) und globaler Logout anderer Sitzungen (`DELETE /api/account/sessions`) widerrufen Desktop-Sitzungen und -Geräte; die Passwortänderung erfolgt transaktional mit dem Widerruf
  - Einzel- und Alle-Widerruf sowie sicherheitsrelevante Aktionen werden auditiert

### WP5 – Desktop-Anwendung (`F:/Dev/WebRadio`)
- **`AccountAuthService`** (`electron/core/services/AccountAuthService.js`):
  - Authorization Code + PKCE S256 über Systembrowser (`shell.openExternal`)
  - Loopback-Callback strikt an `127.0.0.1:<zufälliger Port>/callback` gebunden; ablehnend bei falschem Host-Header, falschem Pfad, Nicht-GET, falschem State
  - State 256 Bit, konstantzeitliche Prüfung; PKCE-Verifier 64 Zufallsbytes → S256-Challenge
  - Genau eine gültige Callback-Antwort; weitere Anfragen werden verworfen; Server wird danach geschlossen
  - Timeout 5 Minuten, Abbruch über `cancel()`, Wiederholung bei `EADDRINUSE` bis zu 3 Versuche
  - Basis-URL-Validierung: Produktion nur HTTPS; Entwicklung zusätzlich explizit `http://127.0.0.1:<port>`
  - Token-Client als `application/x-www-form-urlencoded` mit Client-ID `webradio-desktop`, ohne Client-Secret
  - Access-Token-Refresh mit **Single-Flight** (parallele Refreshes lösen genau einen Token-Request aus), Rotation, 60-Sekunden-Vorlauf
  - Definitiver Fehler (`invalid_grant`/`device_revoked`/`reuse_detected`/`refresh_expired`/`account_suspended`/`client_mismatch`) löscht Tokens; Netzwerk-, Server- und Rate-Limit-Fehler behalten Tokens und melden Offline-/temporären Status
  - `disconnect()` widerruft serverseitig per `/api/v1/desktop/revoke` und löscht lokal auch bei Offline-Fehler
  - Statusantworten enthalten niemals Tokens
- **Sichere Token-Verwaltung** (`electron/core/services/AccountTokenStore.js`):
  - Verschlüsselung ausschließlich über Electron `safeStorage`; Datei enthält nur `{version, encrypted, data}`
  - Atomarer Schreibvorgang über temporäre Datei im selben Verzeichnis, Modus `0600` (POSIX), Verzeichnis `0700`, anschließendes Rename
  - Fail-closed: ohne verfügbares `safeStorage` oder bei Linux-Backend `basic_text` wird keine Datei geschrieben; Tokens bleiben nur im Speicher dieser Sitzung (`persistent: false`, Warnung im UI)
  - Vorhandene verschlüsselte Datei ohne verfügbaren Schlüssel wird nicht still gelöscht oder überschrieben (`VAULT_UNAVAILABLE`)
  - Beschädigte/ manipulierte Dateien liefern `VAULT_CORRUPT`; Symlinks und übergroße Dateien werden abgelehnt
  - Schreib-/Verschlüsselungsfehler führen zum Sitzungsspeicher-Fallback ohne Klartextdatei (Temp-Datei wird bereinigt)
- **Sichere IPC-Kommunikation** (`electron/core/ipc/accountHandlers.js`):
  - Kanäle: `account:status`, `account:connect`, `account:cancel`, `account:disconnect`, `account:refresh`
  - Jeder Kanal prüft `isSettingsSender(event)`; fremde oder nicht registrierte Sender erhalten `{ok:false,error:{code:"PERMISSION_DENIED"}}`
  - Fehler werden auf stabile Code-Präfixe bereinigt; keine Stacktraces, Rohantworten oder Fehlermeldungen mit Geheimnissen
  - Registrierung in `electron/core/ipc/registerIpcHandlers.js`
- **Preload** (`electron/preload.js`):
  - `accountAPI` wird ausschließlich innerhalb von `if (isSettingsContext)` exponiert
  - Nur Status/Connect/Cancel/Disconnect/Refresh; keine Token-Lese- oder Setter-Methoden
- **Einstellungen**:
  - Neuer Navigationspunkt „Konto“ / „Account“ in `SettingsSidebar.jsx`
  - Seite `AccountSettings.jsx`: Status, Kontoname, Rolle, Gerät, Plattform, App-Version, Verknüpfungszeit, letzte Aktivität, Verbinden/Abbrechen/Aktualisieren/Trennen, Hinweis auf Sitzungsspeicher bei fehlendem `safeStorage`, lokalisierte Fehlermeldungen
  - Übersetzungen in `de-DE.json` und `en-US.json` (inkl. aller Fehlercodes und Warnhinweise)
- **Konfiguration**:
  - Standard-Produktions-URL `https://webradio-weld.vercel.app` (muss vor Release bestätigt werden), überschreibbar über `WEBRADIO_ACCOUNT_BASE_URL`
  - In Entwicklung ohne gesetzte URL: `http://127.0.0.1:3000` (nur bei `isPackaged=false` erlaubt)
  - Token-Datei: `<userData>/account/desktop-vault.json`

### WP6 – Tests und Sicherheitsprüfung
- Website-Unit-Tests, Integrationstests mit echtem PostgreSQL und Browser-E2E-Tests wurden ergänzt; Details siehe Abschnitt 4.
- Desktop-Test `scripts/tests/account-auth.test.js` deckt TokenStore, Basis-URL, Loopback/PKCE/State, Ablehnung/Abbruch/Timeout/Browserfehler, Single-Flight/Offline/Fehlerklassen, Scope-Schutz, Widerruf, IPC-Sender-Schutz, Preload-Grenze, Logfreiheit und Einstellungen/Lokalisierung ab und ist in `package.json` (`scripts.test`) eingetragen.
- Browser-E2E `e2e/desktop-account-linking.spec.ts` prüft den vollständigen Ablauf inkl. Login, Reauth-Fehler, erfolgreicher Freigabe, Loopback-Callback, PKCE-Code-Tausch, Code-Replay, minimalem Scope, Widerruf und Ablehnung.

---

## 2. Geänderte Dateien und Datenbankmodelle

### Website – neue Dateien
| Bereich | Datei(en) |
|---|---|
| Migration | `migrations/app/20261218T2005_desktop_account_linking/{migration.ts,migration.json,ops.json}` |
| Desktop-Kernlogik | `src/lib/desktop/validation.ts`, `src/lib/desktop/service.ts`, `src/lib/desktop/revocation.ts`, `src/lib/desktop/step-up.ts`, `src/lib/desktop/http.ts` |
| Reauth | `src/lib/reauth.ts` |
| Account-APIs | `src/app/api/account/reauth/route.ts`, `src/app/api/account/desktop/authorize/route.ts`, `src/app/api/account/desktop/devices/route.ts`, `src/app/api/account/desktop/devices/[deviceId]/route.ts` |
| Desktop-APIs | `src/app/api/v1/desktop/token/route.ts`, `src/app/api/v1/desktop/revoke/route.ts`, `src/app/api/v1/desktop/me/route.ts` |
| Wartung | `src/app/api/cron/desktop-cleanup/route.ts` |
| Consent-UI | `src/app/[locale]/(auth)/account/desktop/authorize/page.tsx`, `src/components/account/DesktopAuthorizeForm.tsx` |
| Tests | `src/lib/__tests__/desktop-auth.test.ts`, `src/app/api/__tests__/desktop-routes.test.ts`, `src/lib/__tests__/desktop-account-linking.integration.test.ts`, `e2e/desktop-account-linking.spec.ts` |
| Bericht | `docs/PHASE_PLATFORM6_IMPLEMENTATION_REPORT.md` |

### Website – geänderte Dateien
| Datei | Änderung |
|---|---|
| `prisma/contract.prisma`, `prisma/contract.json`, `prisma/contract.d.ts` | Desktop-Modelle/Enum und emittierter Contract |
| `src/app/[locale]/(account)/account/security/page.tsx` | Abschnitt „Verknüpfte Desktop-Geräte“ mit Einzel-/Alle-Trennung |
| `src/app/api/account/sessions/route.ts` | Globaler Sitzungswiderruf widerruft Desktop-Sitzungen mit |
| `src/app/api/account/password/route.ts` | Passwortänderung widerruft Desktop-Sitzungen transaktional |
| `src/lib/account-suspension.ts` | Kontosperrung widerruft Desktop-Sitzungen |
| `src/lib/auth-tokens.ts` | Passwort-Reset-Widerruf berücksichtigt Desktop-Sitzungen |
| `src/lib/rate-limit.ts` | Neue Desktop-Rate-Limit-Scopes |
| `src/i18n/messages/{de,en,nl,fr,es,it,pl}.json` | Texte für `desktop.authorize.*` und `desktop.devices.*` |
| `src/app/api/account/desktop/authorize/route.ts` | `desktopLink`-Rate-Limit erst nach gültiger Reauth |
| `docs/PHASE_PLATFORM6_IMPLEMENTATION_REPORT.md` | dieser Bericht |

### Desktop – neue Dateien
| Datei | Zweck |
|---|---|
| `electron/core/services/AccountTokenStore.js` | `safeStorage`-Token-Speicher, fail-closed, atomar, 0600 |
| `electron/core/services/AccountAuthService.js` | OAuth/PKCE/Loopback, Refresh-Single-Flight, Status/Disconnect |
| `electron/core/ipc/accountHandlers.js` | Settings-only IPC-Handler `account:*` |
| `renderer/components/settings/AccountSettings.jsx` | Kontoverknüpfungs-UI in den Einstellungen |
| `scripts/tests/account-auth.test.js` | Desktop-Tests für WP5/WP6 |

### Desktop – geänderte Dateien
| Datei | Änderung |
|---|---|
| `electron/preload.js` | `accountAPI` nur im Settings-Kontext |
| `electron/core/ipc/registerIpcHandlers.js` | Registrierung der Account-Handler |
| `renderer/components/settings/SettingsApp.jsx` | Import und Rendering der Kontoseite |
| `renderer/components/settings/SettingsSidebar.jsx` | Navigationspunkt „Konto“ |
| `electron/core/localization/locales/de-DE.json`, `en-US.json` | `settings.nav.account`, `settings.account.*` inkl. Fehlertexte |
| `package.json` | `account-auth.test.js` in Testkette aufgenommen |

### Datenbankmodelle (Kurzüberblick)
- **`DesktopClient`**: `clientId` (unique), `name`, `allowedScopes[]`, `minAppVersion?`, `isActive`, Zeitstempel; Beziehungen zu Requests und Sessions.
- **`DesktopAuthRequest`**: `clientId`, `userId`, `webSessionId`, `stateHash`, `redirectUri`, `scope`, `codeChallenge`, `codeChallengeMethod`, `deviceName`, `platform?`, `appVersion?`, `status`, `codeHash?` (unique), `codeExpiresAt?`, `codeConsumedAt?`, `expiresAt`, Zeitstempel; Indizes auf `(userId,status)`, `(clientId,status)`, `expiresAt`.
- **`DesktopDevice`**: `userId`, `name`, `platform?`, `appVersion?`, `createdAt`, `lastSeenAt?`, `lastRefreshedAt?`, `revokedAt?`, `revokedReason?`; Indizes auf `(userId,revokedAt)`, `(userId,createdAt)`.
- **`DesktopSession`**: `deviceId`, `userId`, `clientId`, `accessTokenHash` (unique), `accessTokenExpiresAt`, `refreshTokenHash` (unique), `idleExpiresAt`, `absoluteExpiresAt`, `createdAt`, `lastUsedAt?`, `lastRefreshedAt?`, `revokedAt?`, `revokedReason?`; Indizes auf `(userId,revokedAt)`, `deviceId`, Ablaufzeitspalten.

---

## 3. API-Dokumentation

### OAuth-/Desktop-API (`/api/v1/desktop/*`)
Alle Endpunkte liefern `Cache-Control: no-store` und `X-Content-Type-Options: nosniff`.

| Endpunkt | Auth | Request | Erfolg | Wesentliche Fehler |
|---|---|---|---|---|
| `POST /api/v1/desktop/token` | Client-ID (öffentlich) | `application/x-www-form-urlencoded`; `grant_type=authorization_code` mit `code`, `redirect_uri`, `code_verifier`, `client_id`; oder `grant_type=refresh_token` mit `refresh_token`, `client_id`, optional `scope=account:read` | `200` mit `access_token`, `refresh_token`, `token_type=Bearer`, `expires_in=900`, `scope=account:read`, Ablaufzeiten für Refresh, `device_id?` | `400 invalid_request`/`invalid_grant` (`reason`: u. a. `pkce_mismatch`, `redirect_mismatch`, `device_revoked`, `reuse_detected`, `refresh_expired`, `invalid_refresh_token`), `401 invalid_client`, `403 account_suspended`/`mfa_required`, `426 unsupported_client_version`, `429 rate_limited` mit `Retry-After`, `503 feature_disabled` |
| `GET /api/v1/desktop/me` | `Authorization: Bearer <access_token>` | – | `200` mit `id`, `displayName`, `role`, `device`, `scopes`, `session` | `401 invalid_token`/`token_expired`/`device_revoked`, `403 account_suspended`/`insufficient_scope`/`mfa_required`, `429 rate_limited`, `503 feature_disabled` |
| `POST /api/v1/desktop/revoke` | keines (Token im Body) | JSON `{ "token": "..." }` oder Form `token=...` | `200 { "success": true }` (idempotent, verrät nicht, ob Token existierte) | `400 invalid_request`, `429 rate_limited` |

Header der Desktop-App: `X-WebRadio-App-Version`, `X-WebRadio-Platform`; Formular-Requests zusätzlich `Content-Type: application/x-www-form-urlencoded`. OAuth-Fehlerformat: `{ "error": "...", "error_description": "...", "reason": "..." }`; Account-Fehler: `{ "error": "...", "message": "..." }`.

### Account- und Consent-API
| Endpunkt | Auth | Request | Erfolg | Wesentliche Fehler |
|---|---|---|---|---|
| `GET /api/account/reauth` | Web-Session | – | `200 { verified, expiresAt }` | `401` ohne Session |
| `POST /api/account/reauth` | Web-Session, Same-Origin | JSON `{ "password": "..." }` | `200 { verified: true, expiresAt, authLevel: "password" }`, setzt `webradio-reauth` (HttpOnly, 10 min) | `400 VALIDATION_ERROR`, `401 INVALID_PASSWORD`, `403` Cross-Origin/Konto gesperrt, `429` |
| `GET /{locale}/account/desktop/authorize` | Web-Session | Query: `client_id`, `redirect_uri`, `response_type=code`, `scope=account:read`, `state`, `code_challenge`, `code_challenge_method=S256`, `device_name`, `platform?`, `app_version?` | `200` Consent-Seite | Redirect zum Login; Fehlerseite bei ungültiger Anfrage/Rate-Limit |
| `POST /api/account/desktop/authorize` | Web-Session, Same-Origin | JSON `{ requestId, state, decision: "approve" \| "deny" }` | `200 { redirectUrl }` (Loopback mit `code` oder `error` + `state`) | `400 VALIDATION_ERROR`, `401/403` Reauth erforderlich / ungültiger State / Cross-Origin, `404` Request nicht gefunden, `409` bereits verarbeitet, `410` abgelaufen, `429` |
| `GET /api/account/desktop/devices` | Web-Session | – | `200 { devices: [...] }` mit Status, Zeitstempeln und Session-Zusammenfassung | `401`, `429` |
| `DELETE /api/account/desktop/devices/{deviceId}` | Web-Session, Same-Origin | – | `200 { success: true, alreadyRevoked, sessionsRevoked }` | `403` Cross-Origin, `404 not_found` (auch bei fremdem Gerät), `429` |
| `DELETE /api/account/desktop/devices` | Web-Session, Same-Origin | – | `200 { success: true, sessionsRevoked, devicesRevoked }` | `403`, `429` |
| `POST /api/cron/desktop-cleanup` | `CRON_SECRET`-Header gemäß `verifyCronRequest` | – | `200 { ok: true, cleanup: { ...Zähler } }` | `401 UNAUTHORIZED`, `503 CRON_DISABLED` bei fehlender Konfiguration; `GET` → `405` |

### Desktop-IPC-Vertrag (Main-Prozess)
Alle Kanäle sind ausschließlich für das Settings-Fenster erlaubt und liefern niemals Tokens:

| Kanal | Ergebnis |
|---|---|
| `account:status` | `{ ok: true, status }` mit `connected`, `persistent`, `storageWarning`, `storageError`, `account`, `device`, `linkedAt`, `updatedAt`, `offline`, `errorCode` |
| `account:connect` | `{ ok: true, status }` oder `{ ok: false, error: { code } }` |
| `account:cancel` | `{ ok: true, cancelled: boolean }` |
| `account:disconnect` | `{ ok: true, status }` (Status enthält `remoteRevoked`) oder Fehlercode |
| `account:refresh` | `{ ok: true, status }` (bei temporären Fehlern mit `offline`/`errorCode`), bei definitiven Auth-Fehlern `{ ok: false, error: { code } }` |

Stabile Desktop-Fehlercodes (Auswahl): `PERMISSION_DENIED`, `LOGIN_CANCELLED`, `LOGIN_DENIED`, `LOGIN_TIMEOUT`, `LOGIN_IN_PROGRESS`, `ALREADY_CONNECTED`, `BROWSER_UNAVAILABLE`, `BROWSER_OPEN_FAILED`, `INVALID_WEBSITE_URL`, `INVALID_CALLBACK`, `LOOPBACK_FAILED`, `NETWORK_ERROR`, `SERVER_ERROR`, `RATE_LIMITED`, `ACCOUNT_SUSPENDED`, `MFA_REQUIRED`, `DEVICE_REVOKED`, `SESSION_REUSED`, `REFRESH_EXPIRED`, `SESSION_REVOKED`, `APP_OUTDATED`, `FEATURE_DISABLED`, `VAULT_UNAVAILABLE`, `VAULT_CORRUPT`, `VAULT_WRITE_FAILED`, `VAULT_DELETE_FAILED`, `INVALID_TOKEN_RESPONSE`.

---

## 4. Testergebnisse

Testumgebung: lokale PostgreSQL-18-Instanz auf `127.0.0.1:5436`, getrennte Datenbanken `webradio_test` und `webradio_e2e_phase6_test`; keine Produktions- oder Entwicklungsdatenbank berührt. Desktop-Tests mit Node `v26.8.2`.

### Website
| Prüfung | Befehl | Ergebnis |
|---|---|---|
| TypeScript | `npx tsc --noEmit` | **0 Fehler** |
| Unit-Tests | `npm test -- --runInBand src/lib/__tests__/desktop-auth.test.ts src/app/api/__tests__/desktop-routes.test.ts` | **2 Suites / 18 Tests grün** |
| Integrationstests | `TEST_DATABASE_URL=...5436/webradio_test npm run test:integration -- src/lib/__tests__/desktop-account-linking.integration.test.ts` | **1 Suite / 16 Tests grün** |
| Browser-E2E | `node node_modules/@playwright/test/cli.js test e2e/desktop-account-linking.spec.ts --timeout=240000` gegen Dev-Server auf `127.0.0.1:3000` mit `webradio_e2e_phase6_test` | **2 Tests grün (11,3 s)** |
| ESLint (Phase-6-Dateien) | `npx eslint ...` auf Desktop-, Account-, Consent-, Security-, Rate-Limit-, Auth- und E2E-Dateien | **0 Fehler** |
| E2E-DB-Migration | Frische DB `webradio_e2e_phase6_test`: `db migrate` + `db verify --strict` | **grün**, Seed `webradio-desktop` vorhanden |

Abgedeckte Website-Sicherheitsfälle:
- PKCE-S256- und State-Validierung, Redirect-URI-/Client-/Scope-/Versionsprüfung, Loopback-Form
- State-Mismatch, abgelaufene/bereits verwendete Requests, Code-Replay inkl. paralleler Einlösung
- Refresh-Rotation, Reuse-Erkennung, Idle- und Absolutablauf, Reauth-Pflicht
- Einzelner und globaler Widerruf, idempotenter Revoke-Endpunkt
- CSRF/Same-Origin bei Consent-/Reauth-/Geräte-Mutationen, IDOR bei fremden Geräten
- Berechtigungsprüfung: nur `account:read`, keine Admin-Scopes in Desktop-Tokens
- Rate-Limits (u. a. `desktopLink` erst nach gültiger Reauth)
- Kontosperrung, Passwort-Reset, Passwortänderung und globaler Sitzungswiderruf
- Audit-Protokollierung ohne Codes, Tokens, Verifier, States oder Passwörter
- Bereinigung abgelaufener Requests/Sessions/alte widerrufene Geräte
- Browser-E2E: Login → Consent → falsches Passwort abgelehnt → korrektes Passwort → Loopback-Callback → PKCE-Token-Tausch → `/me` nur `account:read` → Replay abgelehnt → Widerruf → Refresh abgelehnt; Ablehnung im Browser mit `access_denied`

Hinweis: Jest meldete nach dem Integrationstest einen offenen Handle-Hinweis („Jest did not exit one second after…“), der Prozess endete aber mit Exit-Code 0 und alle 16 Tests waren grün. Das ist ein bestehendes Test-Harness-/DB-Handle-Verhalten, kein Fehlschlag.

### Desktop
| Prüfung | Befehl | Ergebnis |
|---|---|---|
| Neue Account-Tests | `node scripts/tests/account-auth.test.js` | **22 bestanden, 0 fehlgeschlagen** |
| Security-Hardening | `node scripts/tests/security-hardening.test.js` | **16 bestanden, 0 fehlgeschlagen** |
| Lokalisierung | `node scripts/tests/localization.test.js` | **56 bestanden, 0 fehlgeschlagen** |
| Lokalisierung Integration | `node scripts/tests/localization-integration.test.js` | **18 bestanden, 0 fehlgeschlagen** |
| MediaHub-OAuth (Preload-/OAuth-Muster) | `node scripts/tests/mediahub-oauth.test.js` | **20 bestanden, 0 fehlgeschlagen** |
| Fensterverwaltung | `node scripts/tests/window-manager.test.js` | **grün** |
| i18n-Validierung | `npm run i18n:validate` | **Exit 0** (bestehende Hinweise zu nicht statisch erkannten Schlüsseln) |
| Settings-Bundle | `esbuild renderer/settings.jsx --bundle --format=esm --minify` (mit esbuild aus dem Website-`node_modules`) | **Bundelung erfolgreich, 316,1 kB** |
| Syntaxprüfung | `vm.Script`/`node --check` für alle neuen/geänderten JS-Dateien | **grün** |

Abgedeckte Desktop-Sicherheitsfälle:
- Loopback nur `127.0.0.1` + `/callback`; falscher Host-Header (DNS-Rebinding), falscher Pfad, Nicht-GET und falscher State werden abgelehnt; genau eine gültige Antwort
- PKCE S256: Verifier 43–128 Zeichen, Challenge = SHA-256(Verifier); State ≥ 43 Zeichen Base64url, konstantzeitliche Prüfung
- Abbruch, Timeout und Browser-Startfehler schließen den Loopback-Server; Ablehnung tauscht keinen Code
- `safeStorage`-Tests: verschlüsselte Datei ohne Klartext-Tokens, Modus 0600, atomarer Schreibpfad, Beschädigung, bestehende Datei ohne Schlüssel, Linux `basic_text` fail-closed, Schreibfehler-Fallback nur im Speicher
- Refresh-Single-Flight, Rotation, Offline- und 5xx-Verhalten (Tokens bleiben), definitive Fehler löschen Tokens, unzulässiger Scope (`admin`) wird verworfen
- Trennen widerruft serverseitig und löscht lokal auch offline
- IPC: alle `account:*`-Kanäle lehnen fremde Sender mit `PERMISSION_DENIED` ab; Fehler enthalten keine Secrets/Stacktraces; Preload exponiert `accountAPI` nur im Settings-Kontext ohne Token-Methoden
- Keine Logging-Aufrufe in Service/Store/Handler; Einstellungen und beide Sprachdateien konsistent

**Nicht ausführbare bestehende Desktop-Prüfungen in diesem Klon:** Der Desktop-Klon hat kein `node_modules`. Deshalb schlägt `npm run build-settings` mit fehlendem `esbuild` fehl; `beta2-security.test.js` scheitert an fehlendem `fluent-ffmpeg`; `beta2-runtime.test.js` hat 7 bestanden/1 fehlgeschlagen wegen fehlendem SCSS-Compiler; `localization-api.test.js` scheitert an einem fehlenden Modul in `LogManager`. Diese Fehler sind Umgebungsabhängigkeiten des unvorbereiteten Klons, nicht durch Phase-6-Code verursacht. Vor einem vollständigen Desktop-Testlauf ist `npm install` im Desktop-Repository nötig.

---

## 5. Sicherheitsprüfungen

- **Minimaler Scope:** Ausschließlich `account:read`; der Client-Seed und die serverseitige Validierung lassen keinen anderen Scope zu. Die Desktop-App verwirft Token-Antworten mit abweichendem Scope (z. B. Admin-Scopes) und fordert niemals Admin-Rechte an.
- **Keine Adminrechte in Desktop-Tokens:** Desktop-Tokens sind opaque und ausschließlich für `/me` mit `account:read` verwendbar. Die Rolle im `/me`-Profil wird nur angezeigt und gewährt keine lokalen oder administrativen Rechte.
- **Keine automatische Telemetrie-Einwilligung:** Die Kontoverknüpfung setzt weder Telemetrie-Opt-in noch sonstige Einwilligungen; UI und Consent-Seite weisen darauf hin.
- **MFA-/Step-up-Vorbereitung:** Zentraler Hook `getDesktopMfaRequirement`/`evaluateDesktopStepUp` in `src/lib/desktop/step-up.ts`; in Phase 6 `required: false`, liefert bei künftiger Aktivierung `mfa_required`. Reauth-Cookie trägt `authLevel` (`password`), sodass Phase 7 MFA/Step-up anschließen kann.
- **Kontosperre/Passwort-Reset/globale Widerrufe:** Alle genannten Wege widerrufen Desktop-Sitzungen und -Geräte; gesperrte Konten werden bei Consent, Code-Tausch, Refresh und `/me` abgelehnt.
- **CSRF/IDOR:** Mutationen im Account-Bereich prüfen Same-Origin; Geräte-Widerruf prüft Eigentum (`userId`) und liefert für fremde Geräte 404. State-/PKCE-Bindung verhindert fremde Callback-Übernahme.
- **Rate-Limits und Missbrauchsschutz:** Eigene Scopes für Consent, Token, Refresh, Revoke, Geräte und `/me`; `desktopLink` wird nur nach gültiger Reauth verbraucht.
- **Keine Geheimnisse in Logs/Audit:** Audit-Details enthalten nur IDs, Gerätenamen, Plattform, Ergebnisse und Zähler. Tests prüfen explizit, dass Codes, Tokens, Verifier, States und Passwörter nicht in Audit-Details erscheinen. Desktop-Service/Store/Handler loggen nicht.
- **Speicherung:** Website speichert nur SHA-256-Hashes von Tokens/Codes/States; Desktop speichert Tokens nur `safeStorage`-verschlüsselt mit 0600/atomarem Schreiben oder ausschließlich im Speicher. Keine Klartext-Fallbacks.
- **Transport:** Produktion erzwingt HTTPS für die Website-Basis-URL; Entwicklung erlaubt Loopback-HTTP nur explizit für `127.0.0.1:<port>`. Loopback-Callback ist an `127.0.0.1` gebunden und prüft Host-Header, Pfad, Methode und State.
- **Token-Lebensdauer:** Access 15 min, Code 60 s, Refresh 30 Tage inaktiv / 90 Tage absolut; Reuse-Erkennung und Rotation.
- **Browser-E2E bestätigt:** falsches Passwort führt zu keiner Freigabe; Replay des Codes liefert keine Tokens; `/me` liefert ausschließlich `account:read`; widerrufene Sitzung liefert weder `/me`-Erfolg noch Refresh-Tokens.

---

## 6. Architekturentscheidungen und Abweichungen

1. **Reauth-Nachweis als HMAC-Cookie** (`webradio-reauth`, 10 min, HttpOnly, an Session+User gebunden) statt eines DB-Feldes `reauthAt`. Die Architektur nennt dies als zulässige Alternative; der Nachweis bleibt kurzlebig und serverseitig prüfbar. Zusätzlich existiert der wiederverwendbare Endpoint `/api/account/reauth`.
2. **MFA-Hook zentral** in `step-up.ts`; Phase 6 liefert `required: false`. Keine MFA-Implementierung.
3. **Bereinigung über Cron-Route** `POST /api/cron/desktop-cleanup` mit `CRON_SECRET`; es wurde kein externer Scheduler eingerichtet (keine Infrastrukturänderung).
4. **Desktop ohne `safeStorage`:** Die App bricht nicht hart ab, sondern bietet die vom Auftrag erlaubte reine Sitzungsspeicherung an (`persistent: false` mit Warnung im UI). Eine vorhandene verschlüsselte Datei wird dabei nicht gelöscht.
5. **Website-Basis-URL:** Standardwert `https://webradio-weld.vercel.app` (vor Produktionsrelease zu bestätigen) mit Override `WEBRADIO_ACCOUNT_BASE_URL`; Paket-Validierung erzwingt HTTPS, Dev nur Loopback. Kein Client-Secret.
6. **Fehlercodes:** Stabile, lokalisierte Code-Präfixe statt roher Server-/Exception-Texte; die Desktop-UI mappt Codes auf Übersetzungen.
7. **Kein `reauthAt`-Feld in der DB**, keine Telemetrie, keine Änderung an Phase 5 oder Discord OAuth2.

---

## 7. Bekannte Einschränkungen

- **Keine Produktionsmigration, kein Deployment, kein Commit/Push** – alle Änderungen sind lokal und uncommitted.
- **Desktop-Klon ohne `node_modules`:** Native `npm run build-settings`- und vollständige Desktop-Testkette nicht ausführbar; neue Tests, Sicherheits-/Lokalisierungstests und ein unabhängiger esbuild-Bundle-Check waren erfolgreich. Ein vollständiger Lauf mit `npm install` steht aus.
- **Keine reale Electron-/OS-Schlüsselbund-Prüfung:** `safeStorage` (Windows DPAPI, macOS Keychain, Linux Keyring/`basic_text`) wurde mit injizierten Fakes getestet, nicht in einer gestarteten Electron-App auf allen Zielbetrieben. Die Einstellungen-UI wurde gebündelt, aber nicht visuell in Electron geprüft.
- **Browser-E2E nur Chromium (Playwright, headless)** gegen lokalen Dev-Server und Testdatenbank; keine Firefox-/WebKit- oder Produktionsumgebung geprüft.
- **Website-Sicherheitsseite „Verknüpfte Desktop-Geräte“** ist durch Integrationstests der Service-/API-Ebene abgedeckt, aber nicht durch einen Browser-E2E-Klickpfad verifiziert.
- **Produktions-Website-Domain** muss vor Release bestätigt und – falls abweichend – über `WEBRADIO_ACCOUNT_BASE_URL` gesetzt werden.
- **Cron-Ausführung** setzt einen externen Scheduler mit `CRON_SECRET` voraus; ohne ihn wachsen abgelaufene/widerrufene Datensätze bis zur manuellen Bereinigung.
- **Beschädigte Desktop-Vault-Datei** wird nicht still gelöscht; die UI meldet den Fehler. Überschrieben wird sie erst durch eine erfolgreiche neue Verknüpfung oder Trennen.
- **Rate-Limit-Speicher** folgt der bestehenden Projektimplementierung; bei Multi-Instanz-Deployment gelten die bestehenden Betriebsannahmen des Projekts.
- **Jest-Handle-Hinweis** im Integrationstest (siehe oben) ist kosmetisch; Exit-Code 0.

---

## 8. Offene Punkte

1. Produktions-Website-URL und Marken-/Datenschutztexte für die Kontoverknüpfung final bestätigen; ggf. `WEBRADIO_ACCOUNT_BASE_URL` setzen.
2. Desktop-Abhängigkeiten installieren (`npm install`) und die vollständige Desktop-Testkette (`npm test`, `npm run build-settings`, `npm run lint`) sowie einen echten Electron-Smoke-Test mit OS-Schlüsselbund nachholen.
3. Cron-Job für `/api/cron/desktop-cleanup` in der späteren Produktionsumgebung einrichten und `CRON_SECRET` setzen (separate Freigabe).
4. Mindest-App-Version (`DesktopClient.minAppVersion`) und Client-Kanal-Namensschema für spätere Releases festlegen.
5. Phase 7 (MFA/Step-up): `getDesktopMfaRequirement` aktivieren und Reauth-/Consent-Flows um MFA-Level erweitern; Phase 5 bleibt DEFERRED.
6. Optional: Browser-E2E für die Geräteverwaltung auf der Sicherheitsseite ergänzen; weitere Browser-Engines prüfen.
7. Optional: rechtliche/Datenschutz-Dokumentation um die neuen verknüpften Desktop-Gerätedaten ergänzen.

---

## 9. Anleitung für spätere Produktionsmigration und Deployment

> **Nur nach separater ausdrücklicher Freigabe ausführen.** In dieser Phase wurden weder Migration noch Deployment durchgeführt.

### 9.1 Datenbankmigration (nach Freigabe)
1. Wartungsfenster/Backup planen; Datenbank-Backup erstellen und Wiederherstellung verifizieren.
2. Ziel prüfen (nie blind migrieren):
   ```bash
   node scripts/check-db-target.mts --fingerprint
   ```
   Erwarteten Fingerabdruck in `DB_EXPECT_FINGERPRINT` setzen; `DATABASE_URL` muss auf die Produktionsdatenbank zeigen.
3. Additive Migration anwenden:
   ```bash
   DATABASE_URL="<produktions-url>" DB_EXPECT_FINGERPRINT="<fingerprint>" node scripts/prisma-db.mts db migrate
   ```
   Die Migration `20261218T2005_desktop_account_linking` legt nur neue Tabellen/Enum/Indizes an und seedet `webradio-desktop` (`account:read`).
4. Schema verifizieren:
   ```bash
   DATABASE_URL="<produktions-url>" DB_EXPECT_FINGERPRINT="<fingerprint>" node scripts/prisma-db.mts db verify --strict
   ```
   Erwarteter `storageHash`: `cc5b2ad5e684fd04da445a39fa94079e55458e5739caf1ec25ad570dc29bb523`.
5. Seed prüfen: `DesktopClient` mit `clientId='webradio-desktop'`, `allowedScopes=['account:read']`, `isActive=true`.
6. **Rollback-Konzept:** Migration ist additiv; bestehende `User`- und andere Daten bleiben erhalten. Bei Rückbau der Anwendung können die vier Desktop-Tabellen nach Freigabe entfernt werden, ohne Benutzerdaten zu verlieren (auf Testklon geprüft). Bei unerwarteten Datenproblemen Backup-Restore gemäß Betriebsplan. Kein destruktives Down-Script Teil der Migration.

### 9.2 Website-Deployment (nach Freigabe)
1. Erforderliche Umgebungsvariablen prüfen: `DATABASE_URL`, `NEXTAUTH_URL` (HTTPS-Produktionsdomain), `NEXTAUTH_SECRET`, `CRON_SECRET`. Keine Secrets in Logs/Commits.
2. Website-App gemäß bestehendem Projektprozess deployen (nicht Teil dieser Phase).
3. Cron-Job einrichten: `POST https://<produktionsdomain>/api/cron/desktop-cleanup` mit gültigem `CRON_SECRET` (z. B. täglich). `GET` ist deaktiviert, fehlendes `CRON_SECRET` liefert 503.
4. Smoke-Checks (mit Testkonto, nicht mit Adminrechten verbinden):
   - Login → `/{locale}/account/desktop/authorize` mit gültigem PKCE-Request zeigt Consent-Seite
   - Reauth mit Passwort setzt Cookie; Freigabe leitet auf Loopback-Callback
   - Code-Tausch über `/api/v1/desktop/token` liefert Scope `account:read`
   - `/api/v1/desktop/me` funktioniert; `/account/security` listet Gerät; Widerruf beendet Sitzung
   - Audit-Logs enthalten keine Tokens/Codes/Passwörter
5. Notfall-Deaktivierung ohne Schema-Rückbau: `DesktopClient.isActive=false` setzen; Consent-/Token-Flows liefern dann `feature_disabled`. Bestehende Sitzungen werden über die Widerrufslogik ungültig; bei Bedarf `DesktopSession`/`DesktopDevice` über die Sicherheitsfunktion widerrufen.

### 9.3 Desktop-App-Veröffentlichung (nach Freigabe)
1. `WEBRADIO_ACCOUNT_BASE_URL` auf die bestätigte HTTPS-Produktionsdomain setzen (oder Standardwert im Code vorher anpassen und verifizieren).
2. Sicherstellen, dass die App nur über HTTPS spricht und `safeStorage` auf den Zielsystemen verfügbar ist; Linux-Systeme ohne Keyring zeigen den Sitzungsspeicher-Hinweis.
3. Version/Release gemäß bestehendem Signier-/Release-Prozess des Desktop-Repositories bauen und veröffentlichen; `minAppVersion` in `DesktopClient` bei Bedarf setzen.
4. Nach Release mit realem Systembrowser prüfen: Verknüpfung, Statusanzeige, Abmelden, Abbruch im Browser, Verhalten bei gesperrtem Konto/widerrufenem Gerät.
5. Keine Telemetrie aktivieren, keine MFA-/Phase-5-Funktionen mitdeployen.

---

## 10. Ergebnis

WP1–WP6 sind auf Entwicklungs-/Testdatenbank umgesetzt und geprüft. Die Website-Unit-, Integrations- und Browser-E2E-Tests sowie die neuen Desktop-Tests sind grün; TypeScript und ESLint melden keine Fehler. Verbleibende Umgebungsarbeiten (Desktop-`npm install`/vollständige Testkette, realer Electron-Check, Produktionsfreigaben) sind oben dokumentiert. **Es wurden keine Commits, Pushes, Produktionsmigrationen oder Deployments durchgeführt.**
