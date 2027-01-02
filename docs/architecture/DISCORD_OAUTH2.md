# Architekturkonzept: Discord OAuth2-Kontoverknüpfung

Stand: 18. Dezember 2026 · Status: Konzept (Phase 8, PLANNED; keine Umsetzung)
Abhängigkeiten: Phase 2 (Berechtigungen/Audit), Phase 6 (Reauth-Helfer),
Phase 7 (MFA/Step-up), Discord-Entwickler-App des Betreibers.
**Nicht** Bestandteil: Anmeldung bei WebRadio über Discord, Discord als
MFA-Faktor, Discord-Bot (Phase 9), Serverbeitritt/Rollenübernahme.

## 1. Ziel

Nutzer verknüpfen ihr persönliches Discord-Konto freiwillig mit dem
bestehenden WebRadio-Konto. Die Verknüpfung dient zunächst ausschließlich der
Kontoverknüpfung (Status, Discord-ID, später optionale Community-Funktionen).
Getrennt vom Discord-Bot (Phase 9). Keine automatische Verknüpfung, kein
Serverbeitritt, keine Rollenübernahme, kein Login über Discord.

Diskord OAuth2 ist **unabhängig von MFA** und ersetzt keinen zweiten Faktor:
Ein Discord-Konto kann weder MFA aktivieren noch eine MFA-Anmeldung ersetzen.
Umgekehrt verlangt eine MFA-geschützte Anmeldung keinen Discord-Account.

## 2. Bestand

- Website: Session-Auth, Rollen und 48 Permissions (Phase 2, inkl.
  `discord.integration.manage`, `discord.accounts.view`, `discord.bot.manage`),
  Audit-Log, zentrale Benachrichtigungen (Phase 4); **kein** Discord-OAuth2-
  Code, kein DiscordAccount-Modell, kein UI-Bereich.
- Verschlüsselungskonzept für sensible Tokens vorhanden (GitHub-Token als
  Vorbild; Schlüssel außerhalb der DB); MFA-Konzept (Phase 7) liefert
  Reauth/Step-up.
- Discord-Entwickler-App, Client-ID/-Secret und Redirect-URI sind noch nicht
  konfiguriert (Betreiber-/Freigabeaufgabe).

## 3. Ablauf

1. In den Kontoeinstellungen (Bereich „Discord“) klickt der Nutzer „Discord
   verbinden“. Vorher ist eine frische **Reauthentifizierung** erforderlich
   (Phase 6/7: Passwort, bei aktiver MFA zusätzlich TOTP/Recovery); ohne
   gültige Reauth wird keine Verknüpfung gestartet.
2. `GET /api/account/discord/connect` (Session + Reauth + Same-Origin)
   erzeugt `state` (≥ 128 Bit, gehasht in DB, einmalig, 10 min gültig, an
   `userId` und Session-ID gebunden) und PKCE `code_verifier`/`code_challenge`
   (S256, Verifier verschlüsselt/geschützt gespeichert), leitet zur
   Discord-Autorisierungs-URL (`https://discord.com/oauth2/authorize`) mit
   `client_id`, exakt registrierter `redirect_uri`, `response_type=code`,
   `scope=identify`, `state`, `code_challenge`, `code_challenge_method=S256`.
3. Discord zeigt die Berechtigungen; Nutzer stimmt zu oder bricht ab.
4. `GET /api/account/discord/callback?code&state` prüft den State (Existenz,
   Hash, Ablauf, Bindung an aktuelle Session/den aktuellen Benutzer,
   Einmaligkeit) und konsumiert ihn atomar. Bei Abbruch/Fehler klare
   Weiterleitung zurück in den Kontobereich; keine Verknüpfung.
5. Server tauscht den Code serverseitig bei Discord (`POST /oauth2/token`,
   `client_id`, `client_secret` nur Server, exakte `redirect_uri`,
   `grant_type=authorization_code`, `code_verifier`) und liest das Profil
   (`GET /api/users/@me` mit `identify`): Discord-ID, Benutzername,
   Global Name, Avatar-Hash (nur Anzeige).
6. Speichern: Discord-ID eindeutig; ist dieselbe Discord-ID bereits einem
   anderen WebRadio-Konto zugeordnet → Konflikt (409, klare Meldung), keine
   automatische Umhängung, Audit `DISCORD_LINK_CONFLICT`. Ein WebRadio-Konto
   kann genau eine aktive Discord-Verknüpfung haben.
7. Weiterleitung zurück in den Kontobereich mit Statusmeldung.

**Trennung:** `DELETE /api/account/discord` (Session + Reauth + Same-Origin)
ruft Discords Token-Revoke-Endpunkt best effort auf, löscht Tokens und
Verknüpfung (oder markiert sie widerrufen und löscht Token-Werte) und
schreibt `DISCORD_UNLINKED` ins Audit. Erneutes Verbinden ist danach möglich.

## 4. Datenmodell (Vorschlag, additive Migration in Phase 8)

- **`DiscordAccount`**: `id`, `userId` (unique; ein WebRadio-Konto),
  `discordId` (unique; Snowflake als String), `username`, `globalName?`,
  `avatarHash?`, `scopes` (nur `identify`), `accessTokenEncrypted`,
  `refreshTokenEncrypted`, `tokenExpiresAt?`, `linkedAt`, `lastSyncedAt?`,
  `revokedAt?`; optional `lastVerifiedAt?`.
- **`DiscordOAuthState`**: `id`, `stateHash` (unique), `userId`,
  `sessionId`, `codeVerifierEncrypted?`, `redirectUri`, `expiresAt`,
  `usedAt?`, `createdAt`; Aufräumjob für abgelaufene States.
- Verschlüsselung: AES-256-GCM mit `TOKEN_ENCRYPTION_KEY` (32 Byte, Base64,
  ausschließlich Env/Secret-Store, getrennt von `MFA_ENCRYPTION_KEY` und
  `NEXTAUTH_SECRET`), AAD mit `userId`/`DiscordAccount.id`; Schlüsselversion
  für Rotation; ohne Schlüssel ist die Verknüpfung fail-closed nicht
  verfügbar, kein Klartext-Fallback. Nur die für `identify` nötigen Daten
  speichern; Tokens werden nur verschlüsselt gehalten, nie an den Client
  gegeben oder geloggt.
- Kontolöschung kaskadiert auf Verknüpfung und States; Konto-Sperre/
  Löschung widerruft Verknüpfung (Tokens löschen/Revoke best effort).

## 5. Konfiguration

- Discord-Entwickler-App mit OAuth2-Client; Client-ID und Client-Secret nur
  serverseitig (`DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`,
  `DISCORD_REDIRECT_URI`, `TOKEN_ENCRYPTION_KEY`).
- Redirect-URI exakt in Discord registriert
  (`https://<domain>/api/account/discord/callback`), keine Wildcards, keine
  lokalen HTTP-Callbacks in Produktion.
- Scopes: ausschließlich `identify`. `email` nur mit konkretem beschriebenem
  Zweck; `guilds`, `guilds.join`, `role_connections.write`, `connections`
  werden **nicht** verwendet.
- Anlegen der App, Secrets und Redirect-URI sind freigabepflichtig
  (Betreiberkonto); keine Secrets im Repository/Chat/Logs.

## 6. Kontobereich „Discord“ (UI)

- Status: nicht verbunden / verbunden / Fehler.
- Verbunden: Discord-Benutzername, Global Name (falls vorhanden), Discord-ID,
  Zeitpunkt der Verknüpfung, Scope, klarer Hinweis „WebRadio erhält nur deine
  Discord-ID und deinen Anzeigenamen; kein Serverbeitritt, keine
  Website-Rechte“.
- Aktionen: „Erneut verbinden/autorisieren“ (bei fehlendem/abgelaufenem
  Token, Scope-Änderung oder Widerruf), „Verbindung trennen“ mit Bestätigung.
- Hinweis: Verknüpfung ist freiwillig und keine Einwilligung zu
  Benachrichtigungen, Bot-Nachrichten oder Telemetrie; Discord-Benachrichtigungen
  benötigen später eine separate Einwilligung über den Notification-Service.
- Alle Texte in 7 Website-Locales.

## 7. Sicherheit und Datenschutz

- State einmalig, gehasht, kurzlebig, an Session/User gebunden; Schutz vor
  Login-CSRF und Account-Linking-Angriffen (ein Angreifer kann sein Discord-
  Konto nicht unbemerkt mit einem fremden WebRadio-Konto verknüpfen).
  Callback prüft aktive Web-Session und Reauth-Bindung; nach Ablauf muss der
  Flow neu gestartet werden.
- PKCE S256, exakte Redirect-URI, Same-Origin auf Init/Trennung, CSRF-Schutz,
  Rate-Limits für Connect/Callback/Disconnect; Callback-Fehler ohne Tokens,
  Codes oder Stacktraces; `Cache-Control: no-store`.
- Tokens verschlüsselt, nie im Client, nie in Logs/Fehlermeldungen/Audit;
  Client-Secret nur Server; Token-Revoke best effort, lokale Tokens werden
  unabhängig davon gelöscht.
- Keine Discord-Passwörter, keine Übernahme von Discord-Rollen als
  Website-Rechte, kein automatischer Serverbeitritt, keine Anmeldung über
  Discord.
- Einwilligung durch aktive Aktion; Zweck und Daten im UI sichtbar; Trennung
  jederzeit. Bei aktiver MFA-Policy gelten Reauth/Step-up wie bei anderen
  sensiblen Aktionen; Discord ist kein MFA-Faktor.
- Berechtigungen: Nutzer nur eigenes Konto; Admin-Einsicht
  (`discord.accounts.view`) optional, datensparsam und nur mit Recht;
  Integrationseinstellungen nur mit `discord.integration.manage`; Bot-Rechte
  getrennt (`discord.bot.manage`, Phase 9).
- Audit: `DISCORD_LINKED`, `DISCORD_UNLINKED`, `DISCORD_LINK_CONFLICT`,
  `DISCORD_REAUTHORIZED`, `DISCORD_LINK_FAILED` (ohne Tokens/Codes/Secrets).
  Optional Pflicht-/Sicherheitsbenachrichtigung über Phase 4.

## 8. Tests und Abnahme

- Unit: State-Erzeugung/Hashing/Prüfung, PKCE, Token-Verschlüsselung/
  Entschlüsselung und Schlüsselrotation, Scope-Prüfung, Fehlercode-Mapping.
- Integration (Mock-Discord): vollständiger Connect/Callback, Abbruch,
  abgelaufener/gebrauchter/fremder State, Session-Wechsel, Konflikt derselben
  Discord-ID, erneute Autorisierung, Trennung inkl. Revoke, Token-Refresh falls
  verwendet, Schlüssel fehlt (fail-closed), Kontolöschung/Sperre, IDOR,
  Berechtigungen für Admin-Sicht.
- Sicherheit: CSRF auf Init/Trennung, offene Redirects, Callback mit falschem
  State/Code, Rate-Limits, keine Tokens in Logs/Audit/Client, Reauth/MFA-
  Step-up erforderlich; direkter Discord-Login existiert nicht.
- E2E (Mock): Verbinden, Statusanzeige, erneutes Verbinden, Trennen;
  7 Locales; Migrationstest inkl. Rückbau.
- Abnahme: Discord-App/Redirect-URI konfiguriert (freigegeben), keine
  unnötigen Scopes, Doku/Security aktualisiert, Produktivaktivierung nur mit
  Freigabe.

## 9. Offene Punkte

Discord-App und Secrets (Betreiber/Freigabe), genaue UI-Position
(`/account/security` oder `/account/settings`), ob Admin eine aggregierte
Statistik erhält, Schlüsselverwaltung/Rotation `TOKEN_ENCRYPTION_KEY`,
Umgang mit widerrufenen Datensätzen (Aufbewahrung), 7 Locales; Entscheidung
über eine spätere **Anmeldung über Discord** bleibt ausdrücklich eine
separate, später zu treffende Entscheidung (eigene Phase/Änderung, nicht
Phase 8).
