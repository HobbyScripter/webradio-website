# Abschlussbericht: Phase 6 – Planung und Roadmap-Erweiterung

Stand: 18. Dezember 2026 · Status: **Analyse-/Konzeptphase abgeschlossen;
Umsetzung und Migration erst nach Freigabe**
Branch: `release/etherpiraten-station-directory`

## 0. Kurzfassung

Phase 6 (Desktop-App ↔ Website-Kontoverknüpfung) wurde geplant. Beide
Repositories konnten geprüft werden: die Website (`HobbyScripter/webradio-website`)
und die Desktop-Anwendung (`YourEliteSystems/WebRadio`, öffentlich, Commit
`ebde1ee`, Version `1.0.8-rc.1`). Die Desktop-App nutzt bereits
Systembrowser + Loopback + PKCE; deshalb wird für Phase 6 **Authorization Code
+ PKCE (S256) über den Systembrowser mit Loopback-Callback auf `127.0.0.1`**
empfohlen (kein Device Authorization Grant in v1). Die Roadmap wurde um MFA
(Phase 7) und Discord OAuth2 (Phase 8) erweitert und die Folgephasen neu
nummeriert; Phase 5 bleibt **DEFERRED**.

Es wurden **keine Anwendungscode-Dateien, Datenbanken oder Migrationen
geändert**, keine Commits/Pushes erstellt und keine produktiven Systeme,
DNS-/Mail-/Server-Einstellungen berührt. Der temporäre Desktop-Klon wurde nur
lesend verwendet und anschließend gelöscht.

## 1. Untersuchte Repositories

| Repository | Zugriff / Stand | Ergebnis |
|---|---|---|
| `HobbyScripter/webradio-website` (lokal, Branch `release/etherpiraten-station-directory`, Basis `04540ca`) | vorhanden; Quellcode/Docs gelesen | Next.js 16.4.6, Prisma ORM 8, PostgreSQL, NextAuth 4.24.15, DB-Session, 48 Permissions, Audit/Rate-Limits, keine Desktop-/MFA-/Discord-OAuth2-Implementierung |
| `YourEliteSystems/WebRadio` (öffentlich, Default-Branch `main`, Commit `ebde1ee` vom 18.12.2026, `1.0.8-rc.1`) | per GitHub erreichbar; lesend in temporären Klon unter `%LOCALAPPDATA%\Temp\webradio-desktop-analysis` geklont und analysiert; danach gelöscht | Electron 44.4.1, React 19, Node ≥ 26, JavaScript/JSX, esbuild, electron-builder, Apache-2.0; bestehende OAuth-/Credential-/Settings-Architektur dokumentiert; keine Konto-/Cloud-Anbindung |
| `HobbyScripter/Discord-Bot` (separat) | **nicht** in Phase 6 untersucht | Für Phase 9 (Bot) vorzusehen; keine Annahmen über dessen Inhalt getroffen |

Es wurden keine Annahmen über weitere/private Repositories getroffen. Der
Desktop-Klon wurde nicht ins Projekt übernommen; es sind keine Desktop-Dateien
im Arbeitsbaum.

## 2. Vorhandene Authentifizierungsmechanismen

**Website:**
- NextAuth 4.24.15, Credentials (E-Mail/Passwort). Das JWT-Cookie ist nur
  Transport; verbindliche Autorität ist die DB-Zeile `Session` (30 Tage,
  Token nur als SHA-256-Hash). Jede Serverprüfung liest Benutzer, Rolle,
  Sperre und Rechte live aus PostgreSQL.
- Passwort-Hashing bcrypt (12), E-Mail-Verifizierung/Passwort-Reset mit
  einmaligen gehashten `AuthToken`, Kontosperre (`isAccountAccessible`);
  Sperre/Reset/Passwortänderung widerrufen Web-Sessions.
- Rollen `USER < DEVELOPER < ADMIN < SYSTEM_ADMIN`, 48 granulare Permissions
  (Phase 2 + `news.submit`/`news.review`), Audit-Log, Rate-Limits in
  PostgreSQL, Same-Origin-Schutz, Zod, `no-store`.
- Sitzungsverwaltung `/api/account/sessions` und `/account/security` (nur
  Web-Sessions). Benachrichtigungssystem (Phase 4) mit vorbereitetem, aber
  standardmäßig inaktivem Kanal `DESKTOP`.
- **Nicht vorhanden:** Geräte-/Desktop-Token, Reauth-Helfer, MFA, Discord
  OAuth2.

**Desktop-App:**
- Eigenes Fenster „Einstellungen“ mit schmalen Preload-APIs; privilegierte IPC
  ist an die exakte `webContents`-ID des Einstellungsfensters gebunden
  (`ipcTrust.js`); Plugins laufen isoliert.
- `MediaHubOAuth.js` (Google/YouTube) nutzt bereits Authorization Code + PKCE
  (`S256`), Systembrowser (`shell.openExternal`), Loopback-Server auf
  `127.0.0.1` mit dynamischem Port, `state`-Prüfung und Timeout. **Altbefund:**
  Google-Client-Secret ist im Quellcode hinterlegt (separat außerhalb Phase 6
  zu bereinigen).
- `CredentialManager.js` verschlüsselt AES-256-GCM, legt den Schlüssel aber
  als Datei neben den Credentials ab und nutzt nicht den OS-Schlüsselspeicher.
  Für WebRadio-Kontotokens wird deshalb `safeStorage` mit Fail-closed
  vorgeschlagen.
- Keine Telemetrie, keine Cloud-Synchronisierung, keine Konto-/Geräte-
  verknüpfung; Sprachen `de-DE`/`en-US`; Tests als Node-Skripte.

## 3. Aktualisierte Dokumente

- **Neu:** `docs/architecture/MFA.md` – vollständiges MFA-Konzept (Phase 7).
- **Neu:** `docs/PHASE_PLATFORM6_PLANNING_REPORT.md` – dieser Bericht.
- **Erweitert:** `docs/architecture/DESKTOP_ACCOUNT_LINKING.md` – vollständiges
  Phase-6-Konzept (Bestandsaufnahme, Architektur, Auth-Ablauf, API/Datenmodell,
  Token-Lebenszyklus, Sicherheit, Geräteverwaltung, Fehlerfälle,
  Teststrategie, Migration, offene Entscheidungen, MFA-/Discord-Abhängigkeiten).
- **Aktualisiert (Phasen/Reihenfolge/Status):**
  - `ROADMAP.md`
  - `docs/roadmap/webradio-cloud-platform-roadmap.md`
  - `docs/roadmap/WORK_PACKAGES.md`
  - `docs/PLATFORM_INVENTORY.md` (Bestandsaufnahme Website + Desktop-Repo,
    korrigierter Umsetzungsstand, neue Abhängigkeiten, keine Migrationen)
  - `docs/architecture/DISCORD_OAUTH2.md` (jetzt Phase 8; nur Verknüpfung,
    Reauth/MFA-Step-up, kein Login/MFA-Faktor)
  - `docs/architecture/DISCORD_BOT.md` (jetzt Phase 9; Hosting abhängig von
    Phase 5 DEFERRED)
  - `docs/architecture/STORE_API.md` (jetzt Phase 10)
  - `docs/architecture/HEARTBEAT.md` (jetzt Phase 11; Modus 3 mit separater
    Einwilligung)
  - `docs/architecture/INFRASTRUCTURE_AND_MAIL.md` (Phase 5 ausdrücklich
    DEFERRED)
  - `docs/architecture/PERMISSIONS.md` (Katalogstand 48; geplante Module/Rechte
    für Phase 7, noch nicht implementiert)
  - `docs/architecture/NOTIFICATIONS.md` (Desktop-Kanal nur mit separatem
    Opt-in, nicht durch Kontoverknüpfung)
  - `docs/REQUIREMENTS.md`, `docs/SECURITY.md`, `docs/ARCHITECTURE.md`
    (Phasenfolge, Desktop-/MFA-/Discord-Sicherheitsanforderungen)
- Historische Phasenberichte (`docs/PHASE_PLATFORM2–4B_*`) blieben als
  Nachweise unverändert.

## 4. Empfohlene Architekturentscheidung (Phase 6)

**Authorization Code + PKCE (S256) über den Systembrowser mit Loopback-Redirect
auf `http://127.0.0.1:<dynamischer Port>/callback`.**

Begründung: Die Desktop-App ist ein browserfähiger Desktop-Client und besitzt
bereits ein funktionierendes Systembrowser-/Loopback-/PKCE-Muster
(`MediaHubOAuth.js`). RFC 8252/RFC 9700 empfehlen für native Apps genau dieses
Verfahren. Gegenüber dem Device Authorization Grant (RFC 8628) entfällt die
manuelle Code-Eingabe auf der Website; das senkt das Risiko von
Device-Code-Phishing. RFC 8628 definiert selbst kein PKCE und ist für
eingabebeschränkte Geräte ohne Browser gedacht. Ein Device-Grant-Fallback wird
in v1 **nicht** implementiert.

Kernpunkte:
- Kein Client-Secret, kein eingebettetes Browserfenster; nur Systembrowser.
- `state` ≥ 128 Bit und PKCE-Verifier bleiben im Main-Prozess; Autorisierungs-
  code ≥ 256 Bit, nur gehasht, 60 s gültig, einmalig; exakte Bindung an Client,
  Redirect-URI, PKCE und Web-Session.
- Consent-Seite im Webkonto mit Anzeige von App/Gerät/Scopes; Bestätigung nur
  mit gültiger Web-Session und frischer Reauth (≤ 10 min), Same-Origin/CSRF,
  kein Auto-Approve; MFA-Hook (`mfa_required`) für Phase 7.
- Access-Token 15 min; Refresh-Token 30 Tage inaktiv / 90 Tage absolut,
  Rotation bei jedem Refresh, Reuse-Erkennung widerruft die Sitzung; sofortiger
  Widerruf über DB-Prüfung; App serialisiert Refresh (Single-Flight).
- Undurchsichtige Tokens mit Prefix/Session-ID; DB speichert nur SHA-256-Hashes.
- Desktop: Tokens nur im Main-Prozess, Speicherung über Electron `safeStorage`
  (DPAPI/Keychain/libsecret), fail-closed ohne sicheren Schlüsselspeicher
  (dann nur im Speicher); neue `account:*`-IPC nur für das Einstellungsfenster;
  Einstellungsseite „Konto“; keine Tokens im Renderer/Logs/Plugin-Daten.
- Scopes in Phase 6 nur `account:read`; spätere Scopes (`notifications:read`,
  Sync, Heartbeat) nur mit eigener Zustimmung. Keine Adminrechte im Token.
- Integration: Kontosperre, Passwort-Reset/-änderung und „alle Sitzungen“
  widerrufen Desktop-Sitzungen; Kontolöschung kaskadiert; `/account/security`
  erhält „Verknüpfte Desktop-Geräte“ mit Einzel-/Gesamtwiderruf.
- Verknüpfung ist **keine** Telemetrie-Einwilligung und aktiviert keinen
  Benachrichtigungskanal.

## 5. Erforderliche Datenbank- und API-Änderungen (Phase 6, noch nicht umgesetzt)

**Datenbank (additive Migration, keine Bestandsänderung):**
- `DesktopClient`: öffentliche Client-ID, Name, erlaubte Scopes,
  Loopback-Redirect-Regel, Mindestversion, aktiv; kein Secret.
- `DesktopAuthRequest`: Client/User/Session-Bindung, State-Hash, Redirect-URI,
  Scope, PKCE-Challenge, Gerätedaten, Status, Code-Hash/Ablauf/Einmaligkeit.
- `DesktopDevice`: Benutzer, Name, Plattform, App-Version, Zeitstempel,
  Widerrufsstatus; keine Hardware-ID, keine dauerhafte IP.
- `DesktopSession`: Gerät, Benutzer, Client, Access-/Refresh-Hash, Ablauf-
  zeiten (Access 15 min, Refresh idle/absolut), Widerruf.
- Optional nullable Reauth-Spalte an `Session` (Alternative: signierter
  HttpOnly-Cookie); Phase 7 ergänzt `authLevel`/`mfaVerifiedAt` additiv.
- Aufräumjob für abgelaufene Anfragen/Challenges und widerrufene Geräte
  (Vorschlag 30 Tage Anzeige); Kaskade bei Kontolöschung; Rückbau-Test.

**API:**
- `POST /api/v1/desktop/token` (`authorization_code` + `refresh_token`,
  PKCE, Rotation, Reuse-Erkennung), `POST /api/v1/desktop/revoke`,
  `GET /api/v1/desktop/me`.
- `GET /{locale}/account/desktop/authorize` (Consent-Seite/Login-Redirect),
  `POST /api/account/desktop/authorize` (Freigabe/Ablehnung, Same-Origin,
  Reauth).
- `GET/DELETE /api/account/desktop/devices` und
  `DELETE /api/account/desktop/devices/[deviceId]`.
- Neuer wiederverwendbarer Reauth-Helfer `/api/account/reauth` (Passwort,
  10 min, sessiongebunden; Phase 7 erweitert um MFA).
- Versionierung `/api/v1`, stabile Fehlercodes, `no-store`/`nosniff`;
  Rate-Limits (`RateLimitBucket`) für Authorize/Token/Refresh/Revoke/Geräte;
  Audit-Aktionen ohne Tokens/Codes.
- Keine API- oder DB-Änderung wurde in dieser Planungsphase ausgeführt.

## 6. Integration von MFA und Discord OAuth2

**MFA (Phase 7, Konzept `docs/architecture/MFA.md`):**
- TOTP (RFC 6238, 30 s, 6 Ziffern, ±1 Fenster, Replay-Schutz
  `lastUsedTimeStep`), lokal gerenderter QR-Code (kein externer QR-Dienst),
  manueller Schlüssel, Verifizierung vor Aktivierung.
- 10 einmalige Recovery-Codes (nur bcrypt-Hash, Klartext einmalig);
  Neuregistrierung/Deaktivieren nur mit Reauth und aktuellem Faktor;
  supportgestützter Reset (`mfa.recovery.reset`) mit Grund, Audit,
  Pflichtbenachrichtigung, Sitzungswiderruf und Break-Glass für Systemadmins.
- MFA-Geheimnis AES-256-GCM mit `MFA_ENCRYPTION_KEY` (Schlüssel außerhalb DB,
  getrennt von Token-/NextAuth-Schlüssel), `keyVersion`/Rotation, fail-closed.
- Anmeldung: Passwortprüfung von NextAuth-Session-Erzeugung trennen
  (Login-Ticket/MFA-Challenge, HttpOnly-Cookie, einmalig, max. 5 Versuche);
  kein direkter Passwort-Login am MFA-Schritt vorbei. Rollenpflicht
  (`MfaPolicy`, `mfa.policy.manage` geschützt) mit eingeschränkter
  Enrollment-Session/Grace.
- Phase 6 liefert den Reauth-Helfer und den Hook `mfa_required`; Phase 7
  erzwingt MFA auch bei Desktop-Freigabe/Code-Tausch/Refresh (Sitzung braucht
  dann `authLevel=MFA`) sowie bei Discord-Verknüpfung. MFA ist unabhängig von
  Discord; Discord ist kein MFA-Faktor.
- WebAuthn/Passkeys nur als spätere Erweiterung dokumentiert (Tabelle
  `WebAuthnCredential` als Ausblick), keine Umsetzung in Phase 7.

**Discord OAuth2 (Phase 8, Konzept `docs/architecture/DISCORD_OAUTH2.md`):**
- Nur freiwillige Kontoverknüpfung; **kein Login über Discord, kein MFA-Faktor,
  keine Rollenübernahme, kein Serverbeitritt, keine automatische Verknüpfung**.
- Ablauf: Reauth vor Start/Trennen (bei MFA Step-up), State (gehasht,
  einmalig, 10 min, an User+Session gebunden), PKCE S256, exakte Redirect-URI,
  Scope nur `identify`; serverseitiger Code-Tausch und Profilabruf; eindeutige
  Discord-ID (Konflikt 409); Tokens AES-256-GCM mit `TOKEN_ENCRYPTION_KEY`
  (getrennt von MFA); Widerruf/Trennung löscht Tokens/Verknüpfung; Audit.
- Discord-App/Secrets/Redirect-URI sind freigabepflichtig (Betreiber).
- Abhängigkeit: Phase 2 (Rechte/Audit), Reauth aus Phase 6, MFA-Step-up aus
  Phase 7; keine Abhängigkeit vom Bot. Reihenfolge 6 → 7 → 8 bleibt technisch
  sinnvoll; MFA vor Discord schützt sensible Verknüpfungen.

**Weitere Phasen / Abhängigkeitsprüfung:**
- Phase 5 (Server/Mail) bleibt DEFERRED und wird nicht begonnen; produktive
  E-Mail-Zustellung und Bot-Hosting hängen daran.
- Phase 9 (Bot) kann website-seitig/Bot-Repo vorbereitet werden, Hosting erst
  nach Phase 5 und Freigabe.
- Phase 10 (Store) unabhängig von MFA/Discord, Desktop-Client und API-Vertrag
  noch abzustimmen.
- Phase 11 (Heartbeat) DEFERRED; Modus 3 nur mit separater Einwilligung, nie
  durch Kontoverknüpfung.
- Phase 12 bündelt weitere Cloud-Funktionen und die abschließende
  Sicherheitsprüfung/Produktivstart.
- Es wurden keine künstlichen Abhängigkeiten erzeugt; die gewünschte Reihenfolge
  6 → 7 → 8 → 9 → 10 → 11 → 12 ist tragfähig.

## 7. Vorgesehene Tests (Phase 6)

**Website:** Unit (PKCE S256, State/Loopback-Validierung, Token-Hashing/
Rotation/Reuse, Scope, Ablauf, Fehlercodes, Aufräumjob); Integration auf
Test-DB (vollständiger Flow mit Login/Reauth/Consent/Code-Tausch; Ablehnung,
Ablauf, Replay, parallele Einlösung, PKCE-Mismatch, falscher Client/Redirect,
fremde Session; Refresh-Rotation/Reuse/Ablauf; Widerruf einzelner/aller Geräte;
IDOR; Kontosperre, Passwortänderung/-reset, Kontolöschung; Audit/Logs ohne
Secrets; Rate-Limits); Sicherheit (CSRF/Same-Origin, offene Redirects,
Header-Injection, Session-Fixation, Enumeration); Browser-E2E mit
Mock-Desktop; 7 Locales; Migrationstest inkl. Rückbau.

**Desktop:** Node-Skript-Tests analog `scripts/tests/` (PKCE/State, Loopback
nur `127.0.0.1`/`/callback`, eine Anfrage, Timeout, URL-Allowlist,
Single-Flight-Refresh, Fehlerklassen/Backoff, TokenStore mit gemocktem
`safeStorage`, keine Klartext-Tokens, Log-Redaktion); IPC-Sicherheit
(`account:*` nur Einstellungsfenster, keine Tokens im Renderer/Preload);
Integration mit Mock-Website; Kaltstart/Offline/Revoke; manuelle
Plattformprobe Windows DPAPI, macOS Keychain, Linux Keyring/Systembrowser sowie
Package-Build.

**MFA (Phase 7, geplant):** RFC-6238-Testvektoren, Replay, Verschlüsselung/
Rotation/fail-closed, Recovery-Einmaligkeit, Lockout, Rollenpflicht, Reauth,
Bypass-Test gegen direkten NextAuth-Passwort-Login, Desktop-/Discord-Hooks,
Audit ohne Secrets, Migration/7 Locales.

**Discord OAuth2 (Phase 8, geplant):** State-/PKCE-/Redirect-/CSRF-Tests,
Mock-Discord-Callback, Konflikt, Reauth/MFA, Trennung/Revoke, Verschlüsselung,
keine Tokens in Logs/Client, Migration.

## 8. Offene Fragen und Risiken

**Vor Phase-6-Umsetzung zu klären/freigeben:**
1. Bestätigung Authorization Code + PKCE/Loopback (empfohlen) und Verzicht auf
   Device-Grant in v1.
2. Website-Basis-URL/Client-ID-Schema/Mindestversion; Entwicklung vs.
   Produktion; kein Produktivdeployment ohne Freigabe.
3. Token-Lebensdauern (15 min / 30 Tage inaktiv / 90 Tage absolut),
   Gerätelimit (10) und strikte Reuse-Erkennung bei parallelem Refresh.
4. Reauth-Variante (signierter Cookie vs. `Session.reauthAt`).
5. UI-Texte (Website 7, Desktop 2 Sprachen) und Datenschutzerklärung
   (Gerätedaten, Widerruf, Aufbewahrung widerrufener Geräte).

**Risiken:**
- Loopback kann durch lokale Firewall/AV blockiert sein → neue Ports/Retry,
  kein eingebetteter Browser.
- `safeStorage` auf Linux ohne Keyring → keine dauerhafte Speicherung, nur
  Speicher-Sitzung (Nutzerkomfort sinkt, Sicherheit bleibt).
- Bestehender `CredentialManager` (Schlüsseldatei) und Google-Secret im
  Desktop-Code sind Altbefunde; nicht für neue Tokens nutzen, separat bereinigen.
- Verlorene Refresh-Antwort nach Rotation kann Reuse-Widerruf auslösen →
  Single-Flight in der App und klare Neuanmeldung nötig.
- Unabhängige Release-Zyklen Website/Desktop → Mindestversion/API-Version und
  gemeinsame Tests Pflicht.
- MFA-Pflicht kann bei Verlust zu Aussperrung führen → Recovery-Codes,
  Support-Reset, Break-Glass vor Aktivierung testen; Mail-Wiederherstellung
  erst mit Phase 5.
- Phase 9 Bot bleibt bis Phase 5 ohne Produktiv-Hosting; Phase 5 darf nicht
  begonnen werden, solange DEFERRED.
- Kein Produktivtest in dieser Phase; reale OS-/Browserprobe und
  Produktionsmigration nur nach Freigabe.

## 9. Empfohlener nächster Implementierungsschritt

1. **Freigabe des Phase-6-Konzepts und API-Vertrags einholen** (insbesondere
   Auth Code + PKCE/Loopback, Token-Lebensdauern, Reauth-Variante,
   Client-ID/Basis-URL).
2. Danach Phase 6 in kleinen, testbaren Schritten umsetzen:
   - **6.2:** additive Migration/Test-DB inkl. Rückbau (keine Produktionsmigration);
   - **6.3/6.4:** Website-Consent/Reauth + Token-Endpunkt + Rotation/Reuse/Widerruf
     samt Sicherheits- und Integrationstests;
   - **6.5:** Geräteverwaltung in `/account/security` mit 7 Locales;
   - **6.6:** Desktop-Client im separaten Repo (`AccountAuthService`,
     `safeStorage`-TokenStore, `account:*`-IPC, Settings-UI, Tests) – nur nach
     separater Freigabe für das Desktop-Repo;
   - **6.7:** Sicherheitsprüfung, Doku, Abschlussbericht.
3. Erst danach Phase 7 (MFA) und Phase 8 (Discord OAuth2) gemäß Roadmap
   freigeben; Phase 5 bleibt DEFERRED.

**Freigabestatus:** Es wird auf ausdrückliche Freigabe gewartet. Keine
Commits, Pushes, Produktionsmigrationen oder Deployments wurden durchgeführt.
