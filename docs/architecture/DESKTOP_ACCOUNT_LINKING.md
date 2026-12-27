# Architekturkonzept: Kontoverknüpfung Desktop-Anwendung ↔ Website

Stand: 18. Dezember 2026 · Status: Konzept (Phase 6, PLANNED; Umsetzung erst nach Freigabe)
Grundlage: Bestandsaufnahme Website (Branch `release/etherpiraten-station-directory`, lokaler Stand) und Desktop-Repository `YourEliteSystems/WebRadio` (öffentlich, Commit `ebde1ee`, 18. Dezember 2026, Version `1.0.8-rc.1`).

## 1. Ziel und Abgrenzung

Die WebRadio-Desktop-App soll ein bestehendes WebRadio-Website-Konto sicher
verknüpfen und für künftige Cloud-Funktionen nutzen können. Die Verknüpfung ist
**keine** Einwilligung zu Telemetrie, Heartbeat, Discord-Benachrichtigungen oder
zur Discord-Kontoverknüpfung. Es werden keine WebRadio-Passwörter dauerhaft in
der Desktop-App gespeichert, keine Admin-Rechte an die App übertragen und keine
Berechtigungen aus Clientdaten übernommen.

Nicht Bestandteil von Phase 6: Synchronisierung von Einstellungen/Favoriten
(Phase 12), Heartbeat (Phase 11), Discord OAuth2 (Phase 8), Discord-Bot
(Phase 9), Store-API (Phase 10), MFA-Umsetzung (Phase 7; Phase 6 legt nur die
Schnittstelle dafür fest), Anmeldung bei der Website über die Desktop-App.

## 2. Bestandsaufnahme

### 2.1 Website (`HobbyScripter/webradio-website`)

- Next.js 16.4.6 (App Router), React 19, TypeScript, Prisma ORM 8, PostgreSQL.
- Authentifizierung: NextAuth 4.24.15 mit Credentials (E-Mail/Passwort). Das
  NextAuth-JWT-Cookie ist nur Transport; verbindlich ist die Zeile in `Session`
  (30 Tage, Token nur als SHA-256-Hash). Jede Serverprüfung liest Benutzer,
  Rolle und Sperrstatus aus PostgreSQL (`src/lib/auth.ts`,
  `src/lib/auth-service.ts`, `src/lib/server-auth.ts`).
- Passwort-Hashing bcrypt (Kosten 12); E-Mail-Verifizierung und
  Passwort-Reset über einmalige, gehashte `AuthToken` (60 min bzw. 24 h).
- Kontosperre (`User.status = SUSPENDED`, befristet/unbefristet;
  `isAccountAccessible`); Sperren löscht alle Web-Sessions. Passwort-Reset und
  Passwortänderung widerrufen ebenfalls bestehende Web-Sessions.
- Rollen `USER < DEVELOPER < ADMIN < SYSTEM_ADMIN`; 48 granulare Permissions
  (Phase 2, inkl. `news.submit`/`news.review`), live aus PostgreSQL geprüft;
  `AuditLog` und `RateLimitBucket` (PostgreSQL, SHA-256-Schlüssel) vorhanden.
- Sitzungsverwaltung: `/api/account/sessions` (GET, DELETE = alle anderen
  Web-Sessions), `/api/account/sessions/[sessionId]` (DELETE), Oberfläche
  `/account/security`. Keine Desktop- oder Geräte-API vorhanden.
- Schutzmechanismen: Same-Origin-Prüfung (`isSameOriginRequest`), Zod,
  `no-store`, `nosniff`, CSRF-Schutz über NextAuth/SameSite, Rate-Limits.
- Benachrichtigungen (Phase 4): `notifySafely`, Template-System, externe Kanäle
  standardmäßig aus; Kanal `DESKTOP` ist als Adapter vorbereitet, aber an keine
  Desktop-Anmeldung gekoppelt.
- Es gibt **keinen** Code für Desktop-Verknüpfung, Geräte-Tokens, MFA oder
  Discord OAuth2.

### 2.2 Desktop-Anwendung (`YourEliteSystems/WebRadio`)

- Öffentliches, separates Repository; Analyse nur lesend in einem temporären
  Klon, danach entfernt. Metadaten: Electron 44.4.1, React 19, Node ≥ 26,
  JavaScript/JSX (CommonJS im Main-Prozess), esbuild, electron-builder,
  Apache-2.0, Version `1.0.8-rc.1`; Tests als Node-Skripte (`npm test`), ESLint,
  Prettier; Sprachen Deutsch/Englisch (`de-DE`, `en-US`).
- Prozessmodell: getrennter Main-Prozess, Hauptfenster und Einstellungsfenster
  (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: false` wegen
  Preload). Privilegierte IPC ist an die exakte `webContents`-ID des jeweiligen
  Fensters gebunden (`electron/core/ipc/ipcTrust.js`); Plugins laufen isoliert
  in eigenen `WebContentsView`/Utility-Prozessen und haben keinen Zugriff auf
  Core-IPC oder Core-Speicher.
- Einstellungen: eigenes Fenster (`renderer/components/settings/SettingsApp.jsx`)
  mit Seiten für Integrationen, Plugins, Themes, Updates, Player, Sprache,
  Diagnose, Über. Preload stellt nur schmale, kontextgebundene APIs bereit
  (`window.integrationsAPI`, `window.updatesAPI` usw.); schreibende APIs sind
  auf das Einstellungsfenster beschränkt.
- Vorhandene OAuth-Referenz: `electron/core/services/MediaHubOAuth.js` nutzt
  Authorization Code + PKCE (`S256`) über den Systembrowser
  (`shell.openExternal`), einen kurzlebigen Loopback-Listener auf
  `127.0.0.1` mit dynamischem Port, `state`-Prüfung und Timeout; Token-Austausch
  und Refresh laufen ausschließlich im Main-Prozess. **Risiko im Bestand:**
  Google-Client-Secret ist fest im Quellcode hinterlegt; das ist ein separates
  Google-Thema und nicht Vorbild für Phase 6.
- Vorhandene Credential-Ablage: `CredentialManager.js` verschlüsselt mit
  AES-256-GCM, legt den Schlüssel aber als Datei neben den Credentials ab
  (`userData`) und nutzt **nicht** den OS-Schlüsselspeicher. Für
  WebRadio-Konten-Tokens ist diese Ablage nicht ausreichend: Phase 6 nutzt
  Electron `safeStorage` (DPAPI/Keychain/libsecret) mit Fail-closed-Verhalten
  und getrennter Ablage von Plugin-Daten.
- Einstellungen und Integrationen: Discord Rich Presence ist lokal/opt-in und
  nutzt keine Discord-Kontodaten. Es gibt keine Telemetrie, keine Cloud-
  Synchronisierung und keine Konto- oder Geräteverknüpfung.
- Diagnose/Logging: `LogManager` mit Maskierung sensibler Felder; dennoch
  gilt für Phase 6: Tokens, Codes und Authorization-Header dürfen nie in Logs,
  Crash-Reports, Fehlermeldungen oder Renderer-Zustand gelangen.

## 3. Architekturentscheidung

**Empfohlen wird Authorization Code + PKCE (S256) über den Systembrowser mit
Loopback-Redirect auf `127.0.0.1`.**

Begründung anhand des tatsächlichen Bestands:

- Die Desktop-App ist ein browserfähiger Desktop-Client und besitzt bereits
  eine erprobte Umsetzung genau dieses Musters (`MediaHubOAuth.js`). RFC 8252
  und RFC 9700 empfehlen für native Apps Authorization Code + PKCE mit
  externem Browser; ein eingebettetes Browserfenster wird nicht verwendet.
- Gegenüber dem OAuth 2.0 Device Authorization Grant (RFC 8628) entfällt die
  Notwendigkeit, kurze Benutzercodes manuell auf der Website einzugeben; das
  senkt das Risiko von Device-Code-Phishing und passt besser zum bestehenden
  Systembrowser-/Loopback-Modell. RFC 8628 ist für eingabebeschränkte Geräte
  ohne Browser gedacht und definiert selbst kein PKCE.
- PKCE bindet den kurzlebigen Autorisierungscode an den Code-Verifier, der nur
  im Main-Prozess der App bleibt. Ein abgefangener Code ist ohne Verifier nicht
  einlösbar. Ein Client-Secret gibt es nicht (öffentlicher Client).
- Der Device Authorization Grant wird **nicht** zusätzlich implementiert. Er
  bleibt eine mögliche spätere Alternative, falls eine Zielumgebung Loopback
  technisch verhindert; das ist im Bestand nicht der Fall.
- Die lokale Callback-Adresse wird auf `http://127.0.0.1:<zufälliger Port>/callback`
  festgelegt (kein `localhost`, kein Wildcard-Host, kein Custom-Scheme, kein
  Fragment, keine Zugangsdaten). Der Server akzeptiert für den registrierten
  öffentlichen Client nur diese Loopback-Form mit exaktem Pfad `/callback`.

## 4. Architekturübersicht

```
Desktop-App (Main-Prozess)                 Website (Next.js / PostgreSQL)
┌──────────────────────────┐              ┌─────────────────────────────────┐
│ AccountAuthService      │              │ /{locale}/account/desktop/      │
│ - PKCE/State (nur RAM)  │              │   authorize (Consent, Web-Session)│
│ - Loopback 127.0.0.1:0  │              │ POST /api/account/desktop/       │
│ - shell.openExternal    │              │   authorize (Same-Origin, Reauth)│
│ - Token-Client (HTTPS)  │              │                                  │
│ - TokenStore            │              └──────────────┬──────────────────┘
│   (safeStorage/OS)      │                             │
└──────────┬──────────────┘                             ▼
           │  HTTPS (Form/JSON)              ┌─────────────────────────────────┐
           └────────────────────────────────►│ /api/v1/desktop/*                │
                                             │ Token, Refresh, Revoke, Me       │
                                             │ DesktopClient/AuthRequest/Device │
                                             │ DesktopSession + Audit + Limits  │
                                             └──────────────┬──────────────────┘
                                                            ▼
                                                 PostgreSQL (bestehend)
```

- Der Renderer erhält **nie** Access-/Refresh-Tokens. Er sieht über eine
  schmale `window.accountAPI` nur Status, Kontoname, Gerätename und Fehlercodes.
- Token-Austausch, Refresh, Reuse-Erkennung und Speicherung laufen im
  Main-Prozess. Die Einstellungsseite „Konto“ ruft nur IPC-Methoden auf, die
  über `isSettingsSender` geschützt sind.
- Die Website bleibt einzige Autoritätsquelle für Konto, Rollen, Rechte und
  Sperrstatus. Jeder Desktop-API-Aufruf prüft die Datenbank live; es werden
  keine Website-Permissions an die App übertragen.
- Alle Endpunkte sind versioniert unter `/api/v1/desktop/*`; die
  Browser-Bestätigungsseite liegt im bestehenden Konto-Bereich.

## 5. Authentifizierungsablauf

1. **Start in der App:** Nutzer wählt in den Einstellungen „Konto“ →
   „Mit WebRadio-Konto verbinden“. Der Main-Prozess erzeugt `state` (≥ 128 Bit)
   und PKCE `code_verifier` (≥ 256 Bit) sowie `code_challenge = S256(verifier)`,
   startet einen Loopback-Server nur auf `127.0.0.1:0` (Pfad `/callback`,
   5 Minuten Timeout) und öffnet die Website im Systembrowser
   (`shell.openExternal`, nur erlaubte HTTPS-Origin; lokale Entwicklung
   ausdrücklich per Konfiguration).
2. **Autorisierungsanfrage:** URL:
   `GET /{locale}/account/desktop/authorize?client_id=<public-id>&redirect_uri=http%3A%2F%2F127.0.0.1%3A<port>%2Fcallback&response_type=code&scope=account%3Aread&state=<state>&code_challenge=<challenge>&code_challenge_method=S256&device_name=<label>&platform=<win32|linux|darwin>&app_version=<version>`
   Optionale, nicht vertrauenswürdige Metadaten (`device_name`, `platform`,
   `app_version`) werden serverseitig gekürzt, normalisiert und nur angezeigt.
3. **Login/Consent:** Ist keine gültige Web-Session vorhanden, leitet die Seite
   auf die bestehende Anmeldung mit sicherem relativen `callbackUrl` zurück.
   Nach Anmeldung zeigt die Consent-Seite App-Name, Gerätebezeichnung,
   Plattform, App-Version, angeforderte Scopes und die Dauer der Verknüpfung.
   Eine Bestätigung erfordert eine **frische Reauthentifizierung** (max. 10 min
   alt, Passwort erneut; Phase 7 ergänzt bei aktiver MFA einen zweiten Faktor).
   Die Anfrage wird an die aktuelle Web-Session und den Benutzer gebunden.
   Kein automatisches oder vorausgewähltes Bestätigen; Abbruch ist jederzeit
   möglich. Nach Freigabe erzeugt der Server einen einmaligen Autorisierungscode
   (≥ 256 Bit, nur als Hash gespeichert, 60 s gültig) und leitet top-level auf
   die geprüfte Loopback-URI mit `code` und `state` zurück; bei Ablehnung mit
   `error=access_denied` und `state`.
4. **Callback in der App:** Der Loopback-Server akzeptiert nur `GET /callback`,
   prüft `state` konstantzeit, nimmt genau eine Antwort an, antwortet mit
   `Cache-Control: no-store` und schließt sich. Ein manipulierter/abgelaufener
   oder fremder Callback wird verworfen. Die Erfolgsseite im Browser enthält
   keine Tokens und fordert zur Rückkehr in die App auf.
5. **Code-Tausch:** Der Main-Prozess sendet
   `POST /api/v1/desktop/token` (`application/x-www-form-urlencoded`) mit
   `grant_type=authorization_code`, `client_id`, `code`, `redirect_uri` und
   `code_verifier`. Der Server prüft Client, Redirect-URI-Gleichheit, Code-Hash,
   Ablauf, Einmaligkeit (atomar), PKCE S256 und Kontosperre. Bei Erfolg werden
   `DesktopDevice` und `DesktopSession` in einer Transaktion angelegt und
   Access- und Refresh-Token zurückgegeben.
6. **Abmelden:** Die App ruft `POST /api/v1/desktop/revoke` mit ihrem Token auf
   und löscht lokal gespeicherte Tokens; die Website bietet in
   `/account/security` „Verknüpfte Desktop-Geräte“ mit Einzel- und
   Gesamtwiderruf.

## 6. API-Endpunkte

Alle Antworten: `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`,
stabile Fehlercodes, keine Stacktraces oder Token-Werte. Token-Endpunkt nutzt
OAuth-Formfehler (`invalid_request`, `invalid_grant`, `invalid_client`,
`invalid_scope`, `unsupported_grant_type`), andere Endpunkte JSON-Fehler.

| Endpunkt | Auth | Zweck |
|---|---|---|
| `GET /{locale}/account/desktop/authorize` | Web-Session (sonst Login-Redirect) | Consent-Seite, Parameterprüfung |
| `POST /api/account/desktop/authorize` | Web-Session + Reauth + Same-Origin | Freigabe/Ablehnung; liefert Redirect-URL mit Code oder `access_denied` |
| `POST /api/v1/desktop/token` | öffentlicher Client + PKCE bzw. Refresh-Token | Code-Tausch (`authorization_code`) und Refresh-Rotation (`refresh_token`) |
| `POST /api/v1/desktop/revoke` | Access- oder Refresh-Token | eigene Sitzung idempotent widerrufen |
| `GET /api/v1/desktop/me` | Access-Token | minimales Konto-/Geräteprofil, Scopes, Sitzungsstatus |
| `GET /api/account/desktop/devices` | Web-Session | eigene verknüpfte Geräte/Sitzungen auflisten |
| `DELETE /api/account/desktop/devices/[deviceId]` | Web-Session + Same-Origin | ein Gerät widerrufen |
| `DELETE /api/account/desktop/devices` | Web-Session + Same-Origin | alle Desktop-Geräte widerrufen |
| `/api/account/reauth` (neu, wiederverwendbar) | Web-Session + Same-Origin + Passwort | 10-Minuten-Nachweis für sensible Aktionen; Phase 7 erweitert um MFA |

**Scopes:** Phase 6 fordert ausschließlich `account:read` an. Reserviert, aber
nicht angefordert: `notifications:read` (nur nach separatem Opt-in des
Notification-Kanals), `sync:read`/`sync:write` (Phase 12), `heartbeat:write`
(nur Phase 11 mit separater Einwilligung). Keine Scope-Erweiterung ohne
zureichende erneute Zustimmung; keine Admin- oder Rollenrechte im Token.
`/api/v1/desktop/me` liefert nur `id`, Anzeigename, Rolle als Anzeigewert,
Geräte-ID/Name, Scopes und Sitzungszeitpunkte; keine E-Mail, keine
Berechtigungsliste, keine Admin-Daten.

**Fehler:** `authorization_pending`/`access_denied` (Browser-Flow),
`invalid_grant` (Code/Refresh ungültig, abgelaufen, gebraucht, Reuse),
`invalid_scope`, `account_suspended`, `device_revoked`, `mfa_required`
(Phase 7), `rate_limited`, `unsupported_client_version` (426),
`feature_disabled` (503 bei deaktiviertem Client). Interne Details und
Unterscheidungen, die Konto-Enumeration erlauben, werden vermieden.

**Versionierung/Kompatibilität:** `/api/v1` bleibt innerhalb der Hauptversion
additiv kompatibel; Breaking Changes nur über `/api/v2` mit Übergangsfrist.
Die App sendet `User-Agent` sowie `X-WebRadio-App-Version` und
`X-WebRadio-Platform`; der Server kann Mindestversionen je Client-Kanal
durchsetzen (426). Deprecations werden im Header `Deprecation`/`Sunset`
angekündigt. Unbekannte JSON-Felder werden ignoriert, unbekannte Scopes
abgelehnt.

## 7. Datenmodell (Vorschlag, additive Migration in Phase 6)

Bestehende Tabellen (`User`, `Session`, `AuthToken`, `RateLimitBucket`,
`AuditLog`) bleiben unverändert; neue Tabellen mit Kaskade bei Kontolöschung:

- **`DesktopClient`**: `id`, `clientId` (unique, öffentlich), `name`,
  `allowedScopes`, `allowedRedirectPattern` (nur Loopback `127.0.0.1` +
  `/callback`), `minAppVersion?`, `isActive`, `createdAt`, `updatedAt`.
  Kein Client-Secret. Pflege per Seed/Operator, nicht über HTTP.
- **`DesktopAuthRequest`**: `id`, `clientId`, `userId?`, `webSessionId?`,
  `stateHash`, `redirectUri`, `scope`, `codeChallenge`,
  `codeChallengeMethod = S256`, `deviceName`, `platform`, `appVersion`,
  `status` (`PENDING`, `APPROVED`, `DENIED`, `EXPIRED`, `CONSUMED`),
  `codeHash?` (unique), `codeExpiresAt?`, `codeConsumedAt?`, `expiresAt`
  (10 min), `createdAt`, `approvedAt?`. Aufräumjob löscht abgelaufene Zeilen.
- **`DesktopDevice`**: `id`, `userId`, `name` (max. 64 Zeichen, bereinigt),
  `platform?`, `appVersion?`, `createdAt`, `lastSeenAt?`, `lastRefreshedAt?`,
  `revokedAt?`, `revokedReason?`; Index `[userId, revokedAt]`.
  Keine Hardware-Fingerprints, keine dauerhafte IP-Speicherung.
- **`DesktopSession`**: `id`, `deviceId`, `userId`, `clientId`,
  `accessTokenHash` (unique, SHA-256), `accessTokenExpiresAt`,
  `refreshTokenHash` (unique, SHA-256), `idleExpiresAt`, `absoluteExpiresAt`,
  `createdAt`, `lastUsedAt?`, `lastRefreshedAt?`, `revokedAt?`,
  `revokedReason?`; Index `[userId, revokedAt]`, `[deviceId]`.
- **Reauth (Phase 6/7):** kurzlebiger, sessiongebundener, signierter
  HttpOnly-Cookie-Nachweis (kein neues Token im Renderer); alternativ
  `Session.reauthAt` als nullable Spalte. Die endgültige Variante wird in
  AP 6.1 festgelegt; Phase 7 ergänzt `authLevel`/`mfaVerifiedAt` additiv.

Rollen/Rechte: Benutzer verwalten ausschließlich eigene Geräte; für
Administratoren ist in Phase 6 keine Einsicht in fremde Geräte vorgesehen.
Falls später nötig, nur mit eigener Permission und Audit (siehe
`PERMISSIONS.md` unter geplante Module).

## 8. Token-Lebenszyklus

- **Format:** undurchsichtige Zufallstokens (≥ 256 Bit) mit Prefix und
  Session-ID (`wbr_da_<sessionId>.<secret>` bzw. `wbr_dr_<sessionId>.<secret>`);
  in der DB steht nur der SHA-256-Hash des Geheimnisses. Die Session-ID im
  Prefix dient dem gezielten Nachschlagen und der Reuse-Erkennung, nicht als
  Geheimnis. Damit ist sofortiger Widerruf ohne JWT-Blacklist möglich.
- **Access-Token:** 15 Minuten; an genau eine `DesktopSession` gebunden; bei
  jedem Aufruf werden Hash, Ablauf, Session-/Gerätestatus, Kontosperre und
  Scope live geprüft. Refresh ersetzt den Access-Token-Hash (maximal ein
  gültiger Access-Token je Sitzung).
- **Refresh-Token:** 30 Tage Inaktivitätsfrist (`idleExpiresAt`, bei Rotation
  verlängert) und 90 Tage absolute Obergrenze (`absoluteExpiresAt`, nicht
  verlängerbar). Jede Nutzung rotiert das Refresh-Token; das alte wird
  ungültig. Wird ein alter Refresh-Token erneut vorgelegt (Hash stimmt nicht
  mit dem aktuellen überein, Session existiert noch), gilt das als
  **Reuse-Verdacht**: die gesamte Desktop-Sitzung wird widerrufen, der
  Access-Token sofort ungültig, Audit `DESKTOP_TOKEN_REUSE_DETECTED`, die App
  muss neu verknüpfen. Die App serialisiert Refresh-Aufrufe (Single-Flight),
  um parallele Rotation zu vermeiden.
- **Ablauf/Widerruf:** Abgelaufene Access-Tokens → 401 `token_expired`;
  Refresh abgelaufen → 401 `invalid_grant`; widerrufene Sitzung → 401
  `device_revoked`; gesperrtes Konto → 403/401 `account_suspended`. Bei
  Widerruf werden Access- und Refresh-Token sofort ungültig (DB-Prüfung).
  Kontolöschung kaskadiert auf Geräte/Sitzungen/Anfragen. Kontosperre,
  Passwort-Reset, Passwortänderung (alle anderen Sitzungen) und „alle
  Sitzungen abmelden“ widerrufen zusätzlich alle Desktop-Sitzungen; diese
  Integrationspunkte werden in Phase 6 mitgetestet.
- **Refresh-Fehler:** Netzwerk-/Serverfehler (5xx, offline) löschen keine
  Tokens; die App wartet mit Backoff und nutzt das Access-Token bis zum
  Ablauf. Erst definitive Antworten (`invalid_grant`, `device_revoked`,
  `account_suspended`) führen zur lokalen Token-Löschung und Neuanmeldung.

## 9. Sicherheitskonzept

- **Keine Passwörter in der App:** Das WebRadio-Passwort wird nur im
  Systembrowser auf der Website eingegeben; die Desktop-App erhält es nie.
  Reauth für die Freigabe erfolgt auf der Website.
- **Kein Client-Secret:** Öffentlicher Client; Schutz über PKCE S256,
  `state` (≥ 128 Bit, einmalig, konstantzeit geprüft), exakte Loopback-URI,
  kurze Code-Lebensdauer (60 s), Einmaligkeit (atomare Transaktion/Sperre),
  Bindung an Client, Redirect-URI und Verifier.
- **Keine Tokens in unsicheren Speicherorten:** Refresh-Token nur verschlüsselt
  über Electron `safeStorage` (Windows DPAPI, macOS Keychain, Linux
  libsecret/Keyring) in einem separaten Konto-Vault, nicht in Plugin-Daten,
  Settings-JSON, Logs, Crash-Dumps oder Renderer-State. Ist `safeStorage` nicht
  sicher verfügbar (z. B. Linux `basic_text`/fehlender Keyring), wird **nicht**
  dauerhaft gespeichert: Die Sitzung bleibt nur im Speicher und der Nutzer wird
  klar informiert (erneute Anmeldung nach Neustart). Kein Rückfall auf
  `CredentialManager` mit Schlüsseldatei neben dem Chiffrat.
- **Keine Geheimnisse in Logs:** Keine Tokens, Codes, Verifier, Passwörter,
  Authorization-Header oder Query-Strings mit Code/State loggen; Fehler nur als
  stabile Codes. Diagnose-/Crash-Maskierung wird um Konto-Felder erweitert und
  getestet.
- **Replay/Missbrauch:** Autorisierungscode einmalig und kurzlebig;
  Refresh-Rotation mit Reuse-Erkennung; `state` einmalig; Loopback-Server
  nimmt nur eine Anfrage an und beendet sich; Schutz vor lokalem
  Callback-Diebstahl durch PKCE; keine Tokens in Redirect-URLs.
- **Browser-Bestätigung:** Nur mit gültiger Web-Session, Same-Origin auf
  POST, CSRF-Schutz, frischer Reauth (≤ 10 min), ausdrückliche Anzeige von App
  und Gerät, kein Auto-Approve; Ablehnung/Fremdzugriff werden auditiert.
- **Rate-Limits:** Neue Scopes in `RateLimitBucket` u. a. für
  Autorisierungsseite je IP/Konto, Token-Endpunkt je IP/Client, Refresh je
  Sitzung, Revoke und Geräteverwaltung; Reauth nutzt das bestehende
  Passwort-Limit. Werte werden in AP 6.1 mit Last-/Missbrauchstests
  festgelegt (Vorschlag: Authorize 20/15 min IP und 10/15 min Konto; Token
  60/5 min IP; Refresh 60/h Sitzung; parallele Code-Einlösung wird atomar
  abgelehnt). Bei Überschreitung `429` mit `Retry-After`, keine Details.
- **Kontozuordnung:** Code nur für den angemeldeten Benutzer und die
  bestätigende Web-Session; ein Code kann nie für ein anderes Konto
  eingelöst werden. Kontosperre wird bei Freigabe, Code-Tausch, jedem
  API-Aufruf und Refresh geprüft.
- **Minimale Rechte:** nur `account:read`; alle künftigen Aktionen prüfen
  serverseitig Benutzer, Rolle, effektive Permissions, Kontostatus und Scope.
  Die Desktop-App ist kein Admin-Weg.
- **MFA-Bereitschaft:** Die Zustimmung nutzt den gemeinsamen Reauth-Helfer und
  einen zentralen Policy-Hook (`mfa_required`/Step-up), der in Phase 6 ohne
  aktive MFA-Policy true liefert und in Phase 7 ohne Umbau greift. Bei
  aktiver MFA-Pflicht werden Freigabe, Code-Tausch und ggf. Refresh blockiert,
  bis die MFA-Anforderung erfüllt ist.
- **Audit:** `DESKTOP_LINK_REQUESTED`, `DESKTOP_LINK_APPROVED`,
  `DESKTOP_LINK_DENIED`, `DESKTOP_DEVICE_LINKED`, `DESKTOP_DEVICE_REVOKED`,
  `DESKTOP_ALL_DEVICES_REVOKED`, `DESKTOP_TOKEN_REUSE_DETECTED`,
  `DESKTOP_LINK_REJECTED` (ohne Tokens/Codes/Secrets; mit IDs, Client,
  Gerätename, Plattform, Ergebnis). Kein Audit-Eintrag für jeden
  Routine-Refresh. Zusätzlich optionale Sicherheitsbenachrichtigung über den
  zentralen Notification-Service (`security.desktop_linked`,
  `security.desktop_revoked`) ohne Secrets.
- **Datenschutz:** Gerätedaten minimal (Anzeigename, Plattform, App-Version,
  Zeitstempel, Status). Keine Hardware-ID, keine Standortdaten, keine
  Nutzungsinhalte. Verknüpfung ist keine Telemetrie-Einwilligung; Heartbeat
  und Desktop-Benachrichtigungskanal benötigen separate ausdrückliche
  Einwilligungen.

## 10. Geräteverwaltung

- Im Konto unter `/account/security` neuer Abschnitt „Verknüpfte
  Desktop-Geräte“: Gerätename, Plattform, App-Version, verknüpft seit, letzter
  Kontakt, Status (aktiv/widerrufen/abgelaufen), Aktion „Gerät trennen“ mit
  Bestätigung. Keine fremden Geräte sichtbar (IDOR-Schutz).
- „Alle Desktop-Geräte trennen“ widerruft alle Geräte/Sitzungen des Kontos;
  die bestehende Aktion „Alle anderen Web-Sitzungen beenden“ wird so erweitert,
  dass sie auch alle Desktop-Sitzungen widerruft (der aktuelle Web-Browser
  bleibt angemeldet). Passwortänderung/-reset und Kontosperre widerrufen
  Desktop-Sitzungen ebenfalls.
- Die App zeigt in den Einstellungen Status, Kontoname, Gerätename,
  Verknüpfungszeit und Aktionen „Verbinden“, „Trennen“, „Konto aktualisieren“;
  Token-Refresh läuft automatisch.
- Grenzen: maximal 10 aktive Desktop-Geräte je Konto (Vorschlag; ältere
  inaktive Geräte müssen zuerst getrennt werden), maximal 3 Geräte-Links pro
  Stunde je Konto. Widerrufene Geräte bleiben für die Anzeige/Audit-Nachvoll-
  ziehbarkeit 30 Tage sichtbar, danach bereinigt der Aufräumjob sie; die
  Audit-Logs bleiben nach bestehender Aufbewahrung erhalten.
- Umbenennen des Gerätenamens optional in einem späteren AP; Standardname
  generisch („WebRadio auf Windows“), Hostname nur nach ausdrücklicher Eingabe.

## 11. Desktop-Client-Umsetzung (Vorschlag)

- Neuer Main-Prozess-Service `electron/core/services/AccountAuthService.js`
  (OAuth-Flow, Loopback, Token-Client, Single-Flight-Refresh) und
  `AccountTokenStore.js` (safeStorage, atomare Datei, 0600, keine Logs).
  Wiederverwendung der Muster aus `MediaHubOAuth.js`, aber ohne Secret,
  ohne Google-Code und mit OS-Schlüsselspeicher.
- Neue IPC-Handler `account:*` ausschließlich für `isSettingsSender`, z. B.
  `account:status`, `account:connect`, `account:cancel`, `account:disconnect`,
  `account:refresh`; Fehler als stabile Codes, keine rohen HTTP-Antworten.
- Neues `renderer/components/settings/AccountSettings.jsx`, Eintrag in
  `SettingsApp.jsx` und `SettingsSidebar`/Navigation, Locale-Schlüssel in
  `de-DE.json` und `en-US.json` (nur Deutsch/Englisch im Desktop-Repo).
- Basis-URL der Website konfigurierbar (Produktion nur HTTPS, Entwicklung
  explizit `http://127.0.0.1:<port>` erlaubt); keine Tokens/Header in
  Fehlermeldungen. Einmalige Migration des Account-Vaults bei Änderungen der
  Speicherform mit klarer Fehlermeldung statt stillem Datenverlust.
- Keine Änderungen an Plugins, MediaHub oder Discord Rich Presence nötig.

## 12. Fehler- und Wiederherstellungsfälle

| Fall | Verhalten |
|---|---|
| Nutzer bricht im Browser ab | Redirect `error=access_denied&state`; App schließt Listener, löscht `state`/Verifier, zeigt „Verknüpfung abgebrochen“ |
| Browser startet nicht | Erneut öffnen oder URL kopieren (nur gültige Website-URL), Listener läuft bis Timeout; kein eingebettetes Browserfenster |
| Port belegt/Bindefehler | Neuen dynamischen Port versuchen (bis zu 3), dann verständliche Fehlermeldung |
| Loopback-Timeout (5 min) | Listener schließen, Verifier verwerfen, erneut versuchen |
| Code abgelaufen/gebraucht | `invalid_grant`; App verwirft Code und startet neuen Flow (kein automatisches Wiederholen) |
| State/PKCE falsch | Callback verwerfen, Listener schließen, Fehler anzeigen, Vorfall nicht als Erfolg werten |
| Kein Netz beim Link/Refresh | Lokale Funktionen bleiben nutzbar; Backoff mit Jitter; Tokens nicht löschen; verständlicher Offline-Hinweis |
| Refresh-Token abgelaufen/widerrufen | Lokale Tokens löschen, Status „nicht verbunden“, Hinweis neu zu verknüpfen; kein Endlos-Refresh |
| Reuse erkannt | Sitzung serverseitig widerrufen; App löscht Tokens, Hinweis „Sitzung aus Sicherheitsgründen beendet“ |
| Konto gesperrt | Verknüpfung/Vorschau abgewiesen (`account_suspended`), lokale Tokens löschen, Hinweis an Kontoinhaber/Support |
| Passwort geändert/zurückgesetzt | Alle Desktop-Sitzungen widerrufen; App fällt auf „nicht verbunden“ zurück |
| App zu alt | Serverantwort 426; Update-Hinweis, keine Umgehung |
| safeStorage nicht verfügbar | Keine dauerhafte Speicherung; Sitzung nur im Speicher, Warnung in Einstellungen |
| Website nicht erreichbar/5xx | Kein stilles Abmelden; Status „temporär nicht erreichbar“, Retry |
| Verknüpfung auf zweitem Gerät | Erlaubt bis Gerätelimit; jedes Gerät eigene Sitzung, getrennt widerrufbar |
| Konto gelöscht | Kaskade entfernt Geräte/Sitzungen/Anfragen; App erhält `invalid_grant` und löscht Tokens |
| Uhrzeit verstellt (Tokens) | Ablauf nach Serverzeit berechnet; bei 401/Refresh-Fehler kontrollierte Neuanmeldung |

Wiederherstellung: Der Nutzer kann jederzeit im Webkonto einzelne Geräte oder
alle Geräte trennen und neu verknüpfen. Ein verlorenes Gerät wird über
`/account/security` widerrufen; die App erkennt den Widerruf spätestens beim
nächsten API-Aufruf/Refresh. Es gibt keine serverseitige „Gerät wiederbeleben“-
Funktion; eine erneute Verknüpfung erzeugt eine neue Sitzung.

## 13. Teststrategie

**Website (Jest/Integration wie bestehend):**
- Unit: PKCE-S256-Prüfung, Token-Erzeugung/Hashing/Lookup, Scope-Prüfung,
  Redirect-URI-Loopback-Validierung, Ablauf/Statusübergänge, Fehlercode-Mapping,
  Bereinigung abgelaufener Anfragen.
- Integration (Test-DB): vollständiger Link-Flow mit Login, Reauth, Consent,
  Code-Einlösung, Geräte-/Sitzungsanlage; Ablehnung, Ablauf, Mehrfach-Einlösung
  und parallele Einlösung; PKCE-Mismatch, falsche Redirect-URI, falscher
  Client, fremde Session; Refresh-Rotation, Reuse-Erkennung, Inaktivitäts- und
  Absolutablauf; Widerruf einzeln/alle; IDOR bei Geräte-API; Kontosperre,
  Passwortänderung/-reset, Kontolöschung; keine Tokens in Audit/Logs;
  Reauth-Nachweis abgelaufen/gefälscht; Rate-Limits.
- Sicherheit: CSRF/Same-Origin auf Consent/Revoke/Geräte-API, offene
  Redirects, Header-Injection in Gerätename, Session-Fixation, Enumeration,
  Replay von Codes, Header-/Body-Injection in Token-Endpunkt; `no-store`.
- UI/E2E (Browser + Mock-Desktop-Client): Anmeldung → Consent → Redirect →
  Gerät in `/account/security` sichtbar → Trennen → Zugriff 401; 7 Locales,
  Tastaturbedienung, Fehlerzustände; Migrationstest (frische Test-DB, Rückbau).

**Desktop (Node-Skript-Tests analog `scripts/tests/`, Electron-Integration):**
- Unit: PKCE/State-Erzeugung, Loopback nur `127.0.0.1`, nur `/callback`, eine
  Anfrage, Timeout; URL-Validierung der Website-Origin; Token-Client;
  Single-Flight-Refresh, Rotation, Fehlerklassen, Backoff; TokenStore mit
  gemocktem `safeStorage` (kein Klartext, 0600, Fail-closed); Log-Redaktion.
- IPC-Sicherheit: `account:*` nur vom Einstellungsfenster; Renderer erhält
  keine Tokens; Preload-API minimal; Hauptfenster/Plugin-Views abgewiesen.
- Integrations-/Systemtest: Mock-Website mit echtem Loopback; Browser-Start
  wird simuliert; vollständiger Link-, Refresh- und Revoke-Ablauf; Kaltstart
  mit gespeicherten Tokens; Absturz/Neustart; Offline/Timeout.
- Plattformprobe (manuell/release-nah): Windows DPAPI, macOS Keychain, Linux
  Keyring; jeweils Systembrowser; Package-Build; kein Klartext im
  `userData`-Verzeichnis.

**Abnahme:** Alle Sicherheitsfälle, Migrations-/Rückbautest, keine offenen
hohen Befunde, Doku und Sicherheitsprüfung aktualisiert; Produktivaktivierung
nur mit Freigabe.

## 14. Migrationsbedarf

- Phase 6 benötigt eine additive Migration mit `DesktopClient`,
  `DesktopAuthRequest`, `DesktopDevice`, `DesktopSession` (plus Indizes/
  Unique-Constraints/Fremdschlüssel); optional nullable Reauth-Spalte an
  `Session`, falls die Cookie-Variante verworfen wird. Keine Änderung
  bestehender Spalten oder Daten; Kaskade an `User`.
- Neue Rate-Limit-Scopes und Audit-Aktionen sind reine Code-Konstanten.
- Seed für den öffentlichen Desktop-Client (ID, Scopes, Loopback-Regel) sowie
  optional einen Entwicklungs-Client; kein Secret in der Migration.
- Rückbau: neue Tabellen in FK-Reihenfolge löschen; bestehende Tabellen/Daten
  bleiben unberührt. Test auf frischer Test-DB und in Wegwerf-DB.
- **Keine Migration in dieser Konzeptphase ausführen oder anwenden.** Keine
  Produktionsmigration.

## 15. Abhängigkeiten und Schnittstellen

- **Phase 2 (Berechtigungen):** vorhanden; Desktop-Tokens tragen keine
  Website-Permissions; künftige Aktionen prüfen effektive Rechte serverseitig.
- **Phase 7 (MFA):** Phase 6 wird vor MFA umgesetzt, bleibt aber MFA-fähig:
  gemeinsamer Reauth-Helfer, Hook für `mfa_required`/Step-up und
  `assuranceLevel` in der Sitzung. Phase 7 erzwingt MFA bei Anmeldung,
  sensiblen Aktionen, Desktop-Freigabe/Code-Tausch und ggf. Refresh sowie bei
  rollenbasierter MFA-Pflicht; aktivierte MFA kann bestehende Desktop-Sitzungen
  widerrufen. MFA ist unabhängig von Discord.
- **Phase 8 (Discord OAuth2):** nutzt denselben Reauth-/MFA-Step-up-Helfer,
  ist aber eine getrennte Verknüpfung; Desktop-Verknüpfung und
  Discord-Verknüpfung berechtigen sich nicht gegenseitig.
- **Phase 9 (Discord-Bot):** keine Abhängigkeit der Desktop-Verknüpfung;
  Bot-Hosting hängt an Phase 5 (DEFERRED).
- **Phase 11 (Heartbeat):** Modus 3 setzt eine Desktop-Verknüpfung voraus,
  benötigt aber zusätzlich eine separate ausdrückliche Einwilligung; Phase 6
  erteilt keine Telemetrie-Einwilligung.
- **Phase 12 (Cloud-Funktionen):** können auf den Desktop-Scopes aufbauen;
  jeweils eigene Einwilligung, Rechte, Tests und Rückbau.

## 16. Offene Entscheidungen und Risiken

**Vor Umsetzung freizugeben:**
1. Ablaufentscheidung Authorization Code + PKCE/Loopback (empfohlen) gegenüber
   Device Grant; Bestätigung, dass kein Device-Grant-Fallback in v1 nötig ist.
2. Website-Basis-URL, Client-ID-Namensschema/Kanäle und Mindest-App-Version;
   kein Produktionsdeployment ohne Freigabe.
3. Token-Lebensdauern (Access 15 min, Refresh 30 Tage inaktiv/90 Tage absolut)
   und Gerätelimit (10); Verhalten bei parallelem Refresh (empfohlen: strikte
   Reuse-Erkennung + Single-Flight in der App).
4. Reauth-Nachweis: signierter Cookie vs. `Session.reauthAt`; Phase 7 erweitert
   um MFA. Consent-Seite zeigt nur minimales Profil (`me` ohne E-Mail).
5. UI-Texte/Rechtstexte: Datenschutzerklärung um Gerätedaten und Widerruf
   ergänzen; 7 Website-Locales, 2 Desktop-Locales.

**Risiken:**
- **Loopback-Kompatibilität:** lokale Firewall/AV kann Ports blockieren;
  Fallback ist erneuter Versuch/anderer Port, kein eingebetteter Browser.
- **safeStorage auf Linux:** ohne Keyring keine sichere Speicherung →
  Sitzung nur im Speicher; Nutzerkomfort sinkt, Sicherheit bleibt erhalten.
  Zu testen auf Ziel-Distributionen.
- **Bestehender CredentialManager:** schwache Schlüsselablage in Datei; nicht
  für neue Tokens verwenden. Google-Client-Secret im Desktop-Code ist ein
  Altbefund außerhalb Phase 6 (separat melden/bereinigen).
- **Race bei Refresh:** verlorene Antwort nach Rotation kann zu Reuse-Widerruf
  führen; App muss Single-Flight und kontrollierte Neuanmeldung beherrschen.
- **Altbestand/Drift:** Desktop-Repo ist unabhängig versioniert; API-Version,
  Mindestversion und Tests müssen bei Desktop-Releases mitgeführt werden.
- **Kein Produktivtest:** Phase 6 bleibt Entwicklung; reale Browser-/OS-Probe
  und Produktivmigration erst nach Freigabe.
