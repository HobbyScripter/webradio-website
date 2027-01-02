# Phase 6 – Unabhängige Abschlussprüfung: Desktop Account Linking

Stand: 18.12.2026
Prüfgegenstand: Website (`F:/Dev/webradio-website`, Branch `release/etherpiraten-station-directory`, Basis `04540ca`) und Desktop-Klon (`F:/Dev/WebRadio`, Branch `main`, Basis `ebde1ee`) mit den uncommitteten Phase-6-Änderungen.

**Prüfart:** Statische Code-, Migrations-, Konfigurations- und Textprüfung mit Abgleich gegen
`docs/PHASE_PLATFORM6_PLANNING_REPORT.md` und `docs/architecture/DESKTOP_ACCOUNT_LINKING.md`.
Es wurden in diesem Prüflauf **keine Funktionen geändert, keine Rechtstexte geändert, keine Tests
neu ausgeführt, keine Commits/Pushes/Merges und keine Migrationen oder Deployments durchgeführt**.
Die Testnachweise aus der Umsetzung wurden nur als Kontext herangezogen; wo keine eigene
Ausführung erfolgte, ist das unter „Nicht verifizierbare Punkte“ vermerkt.

---

## 1. Gesamtergebnis

Die Phase-6-Implementierung deckt die geplante Architektur weitgehend ab. Token-System,
atomare Code-Einlösung, Refresh-Rotation mit Reuse-Erkennung, Widerruf, DB-Kaskaden,
Cron-Authentifizierung und die Electron-IPC-/Speichergrenzen sind sauber umgesetzt und im
Quellcode nachvollziehbar. **Kritische (Critical) Sicherheitslücken wurden nicht gefunden.**

Vor einer Produktivfreigabe sind jedoch **zwei hohe Befunde** (Reauth-Cookie nach
Passwortänderung, unvollständige Datenschutz-/Rechtstexte) sowie **mehrere mittlere Befunde**
(zentrale/verifizierte Release-Base-URL, Geräteverwaltungs-UI, Cron-/Cleanup-Betrieb) zu beheben.
Die Empfehlung lautet daher: **Bedingte Freigabe des Entwicklungsstands, keine
Produktionsfreigabe bis zur Behebung der High- und Medium-Befunde.**

---

## 2. Prüfergebnisse je Prüfpunkt

### 2.1 Abgleich mit Planungsbericht und Architektur

| Vorgabe | Ergebnis | Fundstellen |
|---|---|---|
| Authorization Code + PKCE S256, Loopback `127.0.0.1` + `/callback`, State, 60-s-Code | Umgesetzt | `src/lib/desktop/validation.ts:127-160, 226-293`; `src/lib/desktop/service.ts:313-350`; `electron/core/services/AccountAuthService.js:780-817` |
| Opaque Tokens `wbr_da_…`/`wbr_dr_…`, nur SHA-256-Hashes in DB | Umgesetzt | `src/lib/desktop/validation.ts` (Tokenformat/Parsing); `src/lib/desktop/service.ts:457-486, 655-680`; `prisma/contract.prisma` |
| Access 15 min, Refresh 30 Tage inaktiv / 90 Tage absolut | Umgesetzt | `src/lib/desktop/validation.ts` (TTL-Konstanten); `src/lib/desktop/service.ts:472-484, 657-663` |
| Scope ausschließlich `account:read`, keine Adminrechte | Umgesetzt | `src/lib/desktop/validation.ts` (`isAllowedDesktopScope`); Seed in `migrations/app/20261218T2005_desktop_account_linking/migration.ts:338-356` |
| Kein Client-Secret, öffentlicher Client | Umgesetzt | `src/lib/desktop/validation.ts` (`DESKTOP_CLIENT_ID`); `prisma/contract.prisma` (`DesktopClient`) |
| Reauth als signierter HttpOnly-Cookie, session-/usergebunden, 10 min | Umgesetzt, aber Widerruf bei Passwortänderung fehlt | `src/lib/reauth.ts:48-140`; **Befund H-1** |
| MFA-/Step-up-Hook zentral, Phase 6 `required: false`, Phase 7 separat | Umgesetzt | `src/lib/desktop/step-up.ts:16-52`; Aufrufe in `src/lib/desktop/service.ts:293-308, 445-447, 649-651, 747-749` |
| Rate-Limits für Link, Token, Refresh, Revoke, Geräte | Umgesetzt | `src/app/api/v1/desktop/token/route.ts:59-84`; `src/app/api/v1/desktop/revoke/route.ts:30-42`; `src/app/api/account/desktop/devices/route.ts:12-35`; `src/app/api/account/desktop/authorize/route.ts:54-62` |
| Cleanup per Cron, 30 Tage Retention | Umgesetzt, Betriebsdetails offen | `src/app/api/cron/desktop-cleanup/route.ts`; `src/lib/desktop/service.ts:1026-1092`; **Befund M-3** |
| Geräteverwaltung mit Einzel-/Gesamtwiderruf und Bestätigung | Kernfunktion vorhanden, Fehler-/Ladezustände unvollständig | `src/app/[locale]/(account)/account/security/page.tsx:46-55, 185-218, 442-499`; **Befund M-2** |
| Rechtstexte um Gerätedaten/Widerruf ergänzen | **Nicht umgesetzt** | `src/lib/legal.ts:280-300, 358-369`; `docs/PRIVACY.md`; `F:/Dev/WebRadio/docs/PRIVACY.md`; **Befund H-2** |
| Phase 5 DEFERRED, MFA und Discord OAuth2 separaten Phasen | Eingehalten | Keine Phase-5-, MFA- oder Discord-OAuth2-Implementierung in den Phase-6-Dateien; `step-up.ts` ist nur der Phase-6-Hook |
| Keine Produktionsmigration/-deployments | Eingehalten | Keine ausgeführten Migrations-/Deploy-Schritte im Prüfgegenstand |

**Abweichungen zur Architektur (niedrig, kein akuter Sicherheitsfehler):**

- Das in der Architektur vorgeschlagene Feld `DesktopClient.allowedRedirectPattern` fehlt im
  Schema/Seed (`migrations/.../migration.ts:73-105`). Die Loopback-Beschränkung wird stattdessen
  zentral im Code erzwungen (`src/lib/desktop/validation.ts:127-160`). Funktional äquivalent,
  aber Schema- und Architekturdrift.
- `DesktopAuthRequest.userId` und `webSessionId` sind `NOT NULL`
  (`migration.ts:60-64`), in der Architektur waren sie optional vorgesehen. Da die Anfrage erst
  nach Web-Login erzeugt wird (`authorize/route.ts:22, 73`), ist das vertretbar; die Abweichung
  sollte dokumentiert oder angeglichen werden.
- `DesktopAuthRequest.webSessionId` ist nur `text` ohne Fremdschlüssel. Nach Logout bleibt eine
  offene Anfrage bis Ablauf/Cleanup bestehen; sie kann wegen der Bindung an `userId` und
  `webSessionId` (`service.ts:223`) nicht von einer anderen Sitzung abgeschlossen werden.
  Das ist sicher, aber eine DB-seitige Referenz bzw. explizite Löschung bei Logout wäre sauberer.

### 2.2 Token-System, Refresh-Rotation, Reuse-Erkennung, atomare Code-Einlösung, Widerruf

- **Code-Einlösung:** Die Anfragezeile wird in einer DB-Transaktion mit `forUpdate()` gesperrt
  (`src/lib/desktop/service.ts:406`). Danach werden Status, Ablauf, Code-Hash, Client,
  Redirect-URI, Scope, PKCE S256, Benutzer, Kontosperre, MFA-Policy und Gerätelimit geprüft
  (`service.ts:406-455`). Erst dann wird `status: 'CONSUMED'` gesetzt und Device/Session in
  derselben Transaktion angelegt (`service.ts:456-486`). Ein zweiter paralleler Tausch wartet
  auf die Sperre und erhält anschließend `code_already_used`
  (`service.ts:416-420`, Test `src/lib/__tests__/desktop-account-linking.integration.test.ts:337-366`).
- **Refresh-Rotation:** Die Session wird mit `forUpdate()` gesperrt (`service.ts:568`),
  der vorgelegte Hash konstantzeit verglichen (`service.ts:575`) und der alte Refresh-Token
  durch einen neuen ersetzt (`service.ts:657-663`). Der Access-Token-Hash wird mitrotieren
  bzw. ersetzt; die absolute Obergrenze `absoluteExpiresAt` bleibt unverändert
  (`service.ts:679`, `service.ts:484`).
- **Reuse-Erkennung:** Stimmt der vorgelegte Refresh-Hash nicht mit dem aktuellen überein,
  werden Session und Gerät widerrufen (`service.ts:588-595`) und Audit
  `DESKTOP_TOKEN_REUSE_DETECTED` geschrieben (`service.ts:598-603`). Der Access-Token ist
  danach durch die Live-Prüfung sofort ungültig.
- **Widerruf:** `POST /api/v1/desktop/revoke` ist idempotent und gibt unabhängig vom Ergebnis
  `{ success: true }` zurück (`src/app/api/v1/desktop/revoke/route.ts:45-53`). Einzel- und
  Gesamtwiderruf auf der Website prüfen die Eigentümerschaft (`service.ts:924-930`) und
  widerrufen transaktional (`service.ts:935-1007`); fremde Geräte erhalten 404 statt Daten.
  Passwortänderung und „alle anderen Sitzungen abmelden“ widerrufen alle Desktop-Sitzungen
  atomar in derselben Transaktion wie die Web-Sessions
  (`src/app/api/account/password/route.ts:94-110`; `src/app/api/account/sessions/route.ts:58-69`).
- **Access-Token-Prüfung:** `/api/v1/desktop/me` prüft live Hash, Ablauf, Session-/Gerätestatus,
  Kontostatus, Client, Scope und MFA-Policy (`service.ts:699-750`) und liefert nur das minimale
  Profil ohne E-Mail oder Berechtigungsliste.

**Bewertung:** Die Token-Logik ist korrekt und race-sicher auf DB-Ebene. Die bewusste Semantik,
dass ein paralleler Refresh mit demselben Alt-Token nach der Rotation als Reuse gewertet wird
und die Sitzung samt Gerät widerruft, entspricht der Architektur und ist dort als Risiko
(verlorene Antwort nach Rotation) dokumentiert. Die Desktop-App serialisiert Refreshs per
Single-Flight. **Testlücke:** Für parallele Refresh-Aufrufe mit demselben Token gibt es keinen
Integrationstest; die Race-Sicherheit stützt sich auf die `forUpdate()`-Sperre und die
PostgreSQL-Transaktionssemantik (siehe Abschnitt 5).

### 2.3 Reauthentifizierung: Session-Bindung, Cookie-Sicherheit, Ablauf, Wiederverwendung

Bestätigt (`src/lib/reauth.ts`):

- HMAC-SHA-256 über die Base64url-Payload (`reauth.ts:45-66`), Signaturprüfung mit
  `crypto.timingSafeEqual` (`reauth.ts:89-93`), Payload-Versionierung.
- Bindung an `sid` (Web-Session-ID) und `uid` (Benutzer-ID), Vergleich gegen die aktuelle
  Session (`reauth.ts:107-109`); `iat`-Prüfung auf maximal 60 s Zukunftstoleranz, Ablauf
  `exp` (`reauth.ts:102-109`), TTL 10 Minuten (`reauth.ts:15-16`).
- Cookie: `HttpOnly`, `SameSite=Lax`, `Path=/`, `maxAge=600`, `Secure` nur wenn
  `NEXTAUTH_URL` mit `https://` beginnt (`reauth.ts:128-142`). Kein Token im Renderer/URL.
- Ausstellung nur nach Same-Origin, gültiger Web-Session, Kontostatus und erneut korrekt
  eingegebenem Passwort, mit Rate-Limit und Audit (`src/app/api/account/reauth/route.ts:54-108`).
- Freigabe prüft Same-Origin, Web-Session und Reauth-Bindung an `user.sessionId`/`user.id`
  (`src/app/api/account/desktop/authorize/route.ts:17-60`).

**Befund H-1 (High):** `clearReauthCookie()` ist definiert (`src/lib/reauth.ts:145-154`), wird
aber im gesamten Website-Code **nirgends aufgerufen**. Nach einer Passwortänderung
(`src/app/api/account/password/route.ts:94-110`) und nach „alle anderen Sitzungen abmelden“
(`src/app/api/account/sessions/route.ts:58-69`) bleibt die aktuelle Web-Session absichtlich
bestehen. Ein zuvor ausgestelltes Reauth-Cookie bleibt deshalb bis zu seinem Ablauf (maximal
10 Minuten) gültig und kann weiterhin zur Freigabe einer neuen Desktop-Verknüpfung genutzt
werden, ohne das neue Passwort erneut einzugeben. Voraussetzung ist Zugriff auf die aktuelle
Web-Session-Cookies; dennoch ist eine Passwortänderung typischerweise eine Sicherheitsreaktion
und muss den Reauth-Nachweis entwerten.

**Logout:** `signOut` löscht die DB-Session (`src/lib/auth.ts:251-260`;
`src/lib/auth-service.ts:478-484`). Der Reauth-Cookie ist an die alte `sid` gebunden
(`reauth.ts:107-109`); eine neue Anmeldung erzeugt eine neue Session-ID, sodass das alte Cookie
nicht wiederverwendet werden kann. Das Cookie wird jedoch nicht explizit gelöscht
(Defense-in-Depth, niedrig). Nach vollständigem Logout ist eine Wiederverwendung damit
**nicht** möglich; nach Passwortänderung bei fortbestehender Session **schon**.

**Weitere Beobachtung:** `secureCookie()` hängt von der Legacy-Umgebungsvariable
`NEXTAUTH_URL` ab (`reauth.ts:118-120`). Fehlt sie in der Produktion oder beginnt sie nicht mit
`https://`, wird das Cookie ohne `Secure` gesetzt. Das ist eine Deployment-Voraussetzung, die
beim Release geprüft werden muss.

### 2.4 Electron: IPC-Grenzen, `safeStorage`, Fehlerbehandlung, Token-Offenlegung

Bestätigt:

- **IPC-Grenzen:** `account:*`-Kanäle prüfen `isSettingsSender(event)` und antworten sonst mit
  `PERMISSION_DENIED` (`electron/core/ipc/accountHandlers.js:38-55`). `isSettingsSender` prüft
  die registrierte `webContents`-ID des Settings-Fensters, nicht die URL
  (`electron/core/ipc/ipcTrust.js:147-149`).
- **Preload:** `window.accountAPI` wird nur in `isSettingsContext` exponiert
  (`electron/preload.js:378-386`) und bietet ausschließlich `status`, `connect`, `cancel`,
  `disconnect`, `refresh` – keine Token-, Rohantwort- oder Dateizugriffe.
- **Tokenhaltung:** Tokens bleiben im Main-Prozess (`AccountAuthService`), der Renderer erhält
  nur Statusdaten; IPC-Fehler werden auf das Muster `^[A-Z][A-Z0-9_]{1,63}$` bereinigt
  (`accountHandlers.js:20-32`).
- **Fehlerklassen und Refresh:** Netzwerk-/Serverfehler löschen keine Tokens und werden als
  offline/retry-fähig behandelt; definitive Fehler wie `DEVICE_REVOKED`, `ACCOUNT_SUSPENDED`,
  `SESSION_REVOKED` lösen Token-Löschung aus. Refresh nutzt Single-Flight. `disconnect()`
  erhöht die Epoche mehrfach, was funktional unnötig, aber nicht sicherheitskritisch ist
  (`AccountAuthService.js:1010-1047`).
- **`safeStorage`:** `AccountTokenStore` nutzt ausschließlich `safeStorage` für persistente
  Speicherung. Fehlt `safeStorage`, ist die Verschlüsselung nicht verfügbar oder meldet Linux
  `basic_text`, erfolgt **keine** unverschlüsselte Speicherung; Tokens bleiben nur im
  Speicher der Sitzung (`AccountTokenStore.js:120-162`). Die Vault-Datei wird mit
  `0600`-Rechten, atomarem Temp-Datei-Rename und Größenbegrenzung geschrieben
  (`AccountTokenStore.js:246-310`).
- **URL-Validierung:** `validateAccountBaseUrl` akzeptiert im Packaged-Modus nur `https://`-
  Origins ohne Zugangsdaten, Query, Fragment oder Pfad; `http://127.0.0.1:<port>` ist nur bei
  `isPackaged === false` erlaubt (`AccountAuthService.js:53-84`). Die Loopback-Weiterleitung
  wird auf `http://127.0.0.1:<port>/callback` geprüft.
- **Scope:** Der Client fordert ausschließlich `account:read` an; die Profilabfrage sendet den
  Access-Token nur als Bearer-Header an die validierte Basis-URL.

**Befund L-1 (Low, Fehlerbehandlung):** Nach erfolgreichem Code-Tausch werden die Tokens
gespeichert und anschließend `_fetchMe` aufgerufen (`AccountAuthService.js:813-826`). Fehler
aus `_fetchMe`, die nicht `DEVICE_REVOKED`, `ACCOUNT_SUSPENDED`, `SESSION_REVOKED`,
`NETWORK_ERROR` oder `SERVER_ERROR` sind, werden verschluckt; die Methode gibt danach den
Status „verbunden“ zurück (`AccountAuthService.js:830-846`). Das betrifft z. B.
`MFA_REQUIRED` (Phase 7), `INVALID_RESPONSE` oder unerwartete Tokenfehler. Tokens werden dabei
nicht an den Renderer offengelegt und serverseitig weiterhin geprüft, aber der Nutzer erhält
einen irreführenden Erfolgsstatus bzw. in Phase 7 einen unklaren Zustand. Vor Phase 7 bzw.
vor Produktivfreigabe sollte die Fehlerbehandlung geschlossen werden.

**Befund L-2 (Low, Konfiguration):** Die Standard-Website-URL ist mit
`DEFAULT_WEBSITE_BASE_URL = "https://webradio-weld.vercel.app"` hart codiert
(`AccountAuthService.js:25`). Dieselbe Domain ist bereits als Standard im
`PluginCatalogClient` hinterlegt (`electron/core/plugins/update/PluginCatalogClient.js:20`),
spricht also für die beabsichtigte Produktionsdomain. Sie ist jedoch **nicht zentral** definiert
(zwei unabhängige Konstanten), und `createDefaultAccountAuthService` liest
`WEBRADIO_ACCOUNT_BASE_URL` zur Laufzeit aus der Prozessumgebung
(`AccountAuthService.js:1071-1110`). Im Packaged-Modus ist nur HTTPS zugelassen, lokales
`http://127.0.0.1:3000` wird nur bei `!app.isPackaged` verwendet
(`AccountAuthService.js:1085-1093`, Validierung `53-84`). Damit ist ein versehentlicher
Localhost-Aufruf in einem echten Paket ausgeschlossen, sofern `app.isPackaged` korrekt gesetzt
ist. Eine zentrale, build- oder release-seitig geprüfte Konfiguration und ein Nachweis, dass
`https://webradio-weld.vercel.app` die freigegebene Produktions-URL ist, fehlen aber; eine
gesetzte Umgebungsvariable kann die Release-App auf eine beliebige HTTPS-Origin umlenken.

Weitere Electron-Beobachtung: `isSettingsContext` im Preload und die Vertrauensprüfung im Main
sind konsistent; ein kompromittierter Settings-Renderer könnte die fünf bereitgestellten
Aktionen aufrufen, erhält aber keine Tokens und kann keine beliebigen Anfragen an fremde URLs
richten, da die Basis-URL im Main validiert wird.

### 2.5 Production-URL und Release-Konfiguration

Siehe Befund L-2/M-1 in Abschnitt 3. Zusammengefasst:

- Bestätigt: Im Packaged-Modus werden nur `https://`-Origins ohne Pfad/Query/Fragment/
  Zugangsdaten akzeptiert (`AccountAuthService.js:53-84`); der Dev-Fallback auf
  `http://127.0.0.1:3000` ist an `!app.isPackaged` gebunden (`AccountAuthService.js:1085-1093`).
- Nicht bestätigt: zentrale Konfiguration über Website und Desktop, formale Freigabe der
  Domain `webradio-weld.vercel.app`, Build-/Release-Prüfung der tatsächlich gebündelten URL.
  Die Domain stimmt mit dem bestehenden Plugin-Katalog-Standard überein, ist aber doppelt
  hart codiert und zur Laufzeit per Umgebungsvariable überschreibbar.

### 2.6 Datenbankmigration und Löschbeziehungen

Datei: `migrations/app/20261218T2005_desktop_account_linking/migration.ts`.

- **Additive Tabellen:** `DesktopAuthRequest`, `DesktopClient`, `DesktopDevice`,
  `DesktopSession`; keine Änderung bestehender Tabellen (`migration.ts:23-187`).
- **Eindeutigkeit:** Unique-Constraints auf `DesktopClient.clientId`,
  `DesktopAuthRequest.codeHash`, `DesktopSession.accessTokenHash` und
  `DesktopSession.refreshTokenHash` (siehe `contract.prisma` und Migration).
- **Indizes:** u. a. `DesktopSession.deviceId`, `userId`, `userId+revokedAt`,
  `DesktopSession.idleExpiresAt`, `DesktopDevice.userId` (Migration `188-277`).
- **Fremdschlüssel mit `ON DELETE CASCADE`:**
  - `DesktopAuthRequest.clientId -> DesktopClient.clientId` (`migration.ts:278-286`)
  - `DesktopAuthRequest.userId -> User.id` (`migration.ts:288-297`)
  - `DesktopDevice.userId -> User.id` (`migration.ts:298-306`)
  - `DesktopSession.deviceId -> DesktopDevice.id` (`migration.ts:308-316`)
  - `DesktopSession.userId -> User.id` (`migration.ts:318-326`)
  - `DesktopSession.clientId -> DesktopClient.clientId` (`migration.ts:328-336`)
- **Seed:** `webradio-desktop` wird idempotent per `ON CONFLICT ("clientId") DO NOTHING` mit
  `allowedScopes = {account:read}` angelegt (`migration.ts:338-356`). Kein Client-Secret.
- **Abweichungen:** kein `allowedRedirectPattern`, `userId`/`webSessionId` `NOT NULL`,
  `webSessionId` ohne Fremdschlüssel (siehe 2.1). Die Kaskaden an `User` erfüllen die
  Architekturvorgabe; Kontolöschung entfernt Anfragen, Geräte und Sitzungen.

### 2.7 Cron-Endpunkt und sichere spätere Ausführung

Datei: `src/app/api/cron/desktop-cleanup/route.ts`, Auth: `src/lib/cron-auth.ts`.

Bestätigt:

- Ausschließlich `POST`; `GET` liefert 405 (`route.ts:34-42`).
- `verifyCronRequest` arbeitet fail-closed: fehlendes/leeres `CRON_SECRET` ergibt
  `misconfigured` und HTTP 503, fehlender/falscher Bearer-Token HTTP 401
  (`cron-auth.ts:48-86`; `route.ts:18-30`).
- Vergleich über SHA-256-Digests beider Seiten und `timingSafeEqual`
  (`cron-auth.ts:40-67`), dadurch konstantzeit auch bei unterschiedlicher Länge; das Secret
  wird nicht geloggt oder zurückgegeben.
- Antwort enthält nur Zähler und `Cache-Control: no-store` sowie `nosniff`.
- `cleanupExpiredDesktopData` ist idempotent: löscht abgelaufene Auth-Requests, markiert
  refresh-abgelaufene Sessions (nicht solche mit nur abgelaufenem Access-Token) als
  `expired` und entfernt Geräte nach 30-Tage-Retention (`service.ts:1026-1092`).
- Kein Eintrag in `vercel.json` für `desktop-cleanup`: Der Endpunkt ist damit derzeit nicht
  automatisch geplant, was der Vorgabe „Produktivaktivierung nur mit Freigabe“ entspricht.

**Befund M-3 (Medium, Betrieb/Robustheit):**

1. `listDesktopDevices` ruft bei jedem `GET /api/account/desktop/devices`
   `cleanupExpiredDesktopData()` auf (`service.ts:855-857`). Damit führt eine Lese-Operation
   regelmäßig Lösch-/Update-Transaktionen aus, lädt alle Sessions mit abgelaufenem
   Access-Token (nicht nur refresh-abgelaufene, `service.ts:1038-1047`) und kann die
   Geräte-UI bei einem Cleanup-Fehler komplett scheitern lassen. Der Cleanup gehört primär in
   den Cron-Pfad; ein GET sollte keine schreibenden Massenoperationen auslösen.
2. Die Cron-Route hat kein `try/catch` um `cleanupExpiredDesktopData()` (`route.ts:31-32`).
   Ein DB-Fehler führt zu einem unstrukturierten 500 ohne die definierten JSON-Header. Für
   den späteren sicheren Betrieb sollte die Route Fehler abfangen, einheitlich JSON liefern
   und geloggt werden (ohne sensible Details).
3. Vor der späteren Aktivierung sind zusätzlich erforderlich: `CRON_SECRET` als starkes
   Geheimnis in der Zielumgebung setzen; einen Scheduler konfigurieren, der ausschließlich
   `POST` mit `Authorization: Bearer …` sendet; die Migration vorher anwenden; Fehlerauswertung
   und Monitoring einrichten; einen dedizierten Routentest für `desktop-cleanup`
   (401/503/200/405, Fehlerpfad) ergänzen. In `src/app/api/__tests__` bzw. den vorhandenen
   Tests ist kein spezifischer Test für diese Route auffindbar; `cleanupExpiredDesktopData`
   selbst wird im Integrationstest geprüft
   (`desktop-account-linking.integration.test.ts:709`).

### 2.8 Datenschutz- und Rechtstexte

Geprüfte Stellen: `src/lib/legal.ts` (erzeugt die öffentliche Datenschutzerklärung),
`docs/PRIVACY.md` (Website, Analytics-Dokumentation), `F:/Dev/WebRadio/docs/PRIVACY.md`
(Desktop). Es wurden **keine** Rechtstexte geändert.

**Befund H-2 (High, Compliance/Release-Blocker):** Die Texte beschreiben die Phase-6-
Datenverarbeitung nicht und enthalten eine durch Phase 6 **unrichtige** Aussage:

- `src/lib/legal.ts:368-369` nennt nur das NextAuth-Session-Cookie und behauptet:
  „Weitere Cookies werden nicht gesetzt“. Tatsächlich setzt die Reauth-Funktion zusätzlich
  das technisch notwendige Cookie `webradio-reauth` (`src/lib/reauth.ts:15, 128-142`).
- Die Datenkategorien-Tabelle (`src/lib/legal.ts:280-300`) enthält keine Verarbeitung für
  Desktop-Kontoverknüpfung: Gerätebezeichnung, Plattform, App-Version, Geräte-ID, Zeitpunkte
  (`createdAt`, `lastSeenAt`, `lastRefreshedAt`), Sitzungsstatus, gehashte Tokens, Scope,
  Auth-Request-/Code-Hashes, Audit-Einträge (`DESKTOP_LINK_*`,
  `DESKTOP_TOKEN_REUSE_DETECTED`), Aufbewahrung (u. a. 30 Tage für widerrufene Geräte) und
  Empfänger.
- `docs/PRIVACY.md` der Website behandelt ausschließlich anonyme Analytics und erwähnt die
  Kontoverknüpfung nicht. Zusätzlich ist zu beachten, dass eine in der DB veröffentlichte
  Fassung (`LegalDocument`, Typ `DATENSCHUTZ`) Vorrang vor dem Code-Text hat und separat
  gepflegt werden muss (vgl. Kopf von `docs/PRIVACY.md`).
- `F:/Dev/WebRadio/docs/PRIVACY.md` erwähnt weder die Kontoverknüpfung noch die lokale
  verschlüsselte Speicherung der Tokens per `safeStorage` (bzw. reinen Sitzungsspeicher ohne
  sicheren Schlüsseldienst) noch die dabei an die Website übertragenen Daten
  (Gerätebezeichnung, Plattform, App-Version, Refresh-/Access-Token, Profilabfrage).
- Die erläuternde Tabelle sollte auch klären, dass Access-/Refresh-Tokens und
  Autorisierungscodes nur als SHA-256-Hashes gespeichert werden und die App keine Passwörter
  erhält; ferner Rechtsgrundlage (Art. 6 Abs. 1 lit. b DSGVO für die Verknüpfung, lit. f für
  Sicherheits-Audit), Widerrufsmöglichkeit über `/account/security` und Löschung mit dem Konto.

Die inhaltliche und rechtliche Endfassung muss durch den Betreiber/Rechtsverantwortlichen
erfolgen; die technische Prüfung bestätigt nur die Notwendigkeit und die aufzunehmenden
Sachverhalte.

### 2.9 Website-Sicherheitsseite: vollständige Geräteverwaltung

Datei: `src/app/[locale]/(account)/account/security/page.tsx`.

Bestätigt:

- Die Seite lädt `/api/account/desktop/devices` und zeigt aktive, widerrufene und abgelaufene
  Geräte mit Status, Plattform, App-Version, Verknüpfungs- und Aktivitätszeitpunkt
  (`page.tsx:46-55, 442-499`; Statusabbildung `service.ts:870-910`).
- Einzelwiderruf und Gesamtwiderruf sind vorhanden, jeweils mit `confirm()`-Bestätigung
  (`page.tsx:185-218`); der Gesamtwiderruf ist nur aktiv, wenn widerrufbare Geräte existieren
  (`page.tsx:443-451`); der Einzelwiderruf wird nur bei Status `active` angeboten
  (`page.tsx:489-497`).
- Fehler beim Widerruf werden als Meldung gesetzt (`setError`), Erfolg als `setSuccess`
  (`page.tsx:193-199, 212-218`); der Server liefert für fremde/unbekannte Geräte 404 und für
  Wiederholung `alreadyRevoked` (idempotent, `service.ts:924-930`).
- Die API liefert zusätzlich Sitzungsdetails je Gerät (`service.ts:870-892`).

**Befund M-2 (Medium, Fehler-/Zustandsbehandlung):**

- `loadDesktopDevices` verschluckt Fehler vollständig: Bei Netzwerkfehler oder HTTP-Fehler
  bleibt die bisherige Liste (beim Erstladen leer) stehen (`page.tsx:46-55`). Dadurch zeigt
  die Seite bei einem Ladefehler fälschlich „keine Geräte“ statt eines Fehlerzustands
  (`page.tsx:461-463`). Das ist irreführend, weil der Nutzer nicht erkennt, dass möglicherweise
  aktive Geräte nicht angezeigt werden.
- Es gibt keinen Ladeindikator für die Geräteliste und keine Pending-Deaktivierung der
  Widerrufsbuttons während einer laufenden DELETE-Anfrage (`page.tsx:185-218, 489-497`).
  Mehrfachklicks sind möglich (serverseitig idempotent, aber unnötige Requests und unklarer
  UI-Zustand).
- **Niedrig (L-3):** Die Sitzungsdetails (`sessions`) aus der API werden nicht angezeigt; die
  Anforderung „Geräte/Sitzungen auflisten“ ist auf Geräteebene erfüllt, auf Sitzungsebene aber
  nicht. Das Datumsformat ist fest `de-DE` (`page.tsx:226`), obwohl die Website sieben Locales
  unterstützt.

---

## 3. Sicherheits- und Qualitätsbefunde nach Schweregrad

| ID | Schweregrad | Bereich | Befund | Fundstelle |
|---|---|---|---|---|
| H-1 | **High** | Auth/Reauth | Reauth-Cookie wird nach Passwortänderung und „alle anderen Sitzungen abmelden“ nicht entwertet; bis zu 10 min weiter zur Gerätefreigabe nutzbar, solange die aktuelle Web-Session besteht. `clearReauthCookie()` ist ungenutzt. | `src/lib/reauth.ts:145`; `src/app/api/account/password/route.ts:94-110`; `src/app/api/account/sessions/route.ts:58-69` |
| H-2 | **High** | Datenschutz/Recht | Rechtstexte behaupten „Weitere Cookies werden nicht gesetzt“, obwohl `webradio-reauth` gesetzt wird; Desktop-Verknüpfung, Gerätedaten, Token-Hashes, Audit und Retention fehlen in Website- und Desktop-Datenschutztexten. Release-Blocker bis zur rechtlich geprüften Ergänzung. | `src/lib/legal.ts:280-300, 368-369`; `docs/PRIVACY.md`; `F:/Dev/WebRadio/docs/PRIVACY.md` |
| M-1 | **Medium** | Release-Konfiguration | Produktions-URL ist doppelt hart codiert (Account-Service und Plugin-Katalog) und zur Laufzeit über `WEBRADIO_ACCOUNT_BASE_URL` überschreibbar; keine zentrale/build-seitige Prüfung, keine dokumentierte Freigabe der Domain. Packaged-HTTPS-Zwang und Dev-Loopback-Begrenzung funktionieren. | `F:/Dev/WebRadio/electron/core/services/AccountAuthService.js:25, 53-84, 1071-1110`; `electron/core/plugins/update/PluginCatalogClient.js:20` |
| M-2 | **Medium** | Geräte-UI | Ladefehler der Geräteliste werden verschluckt; bei Fehler erscheint „keine Geräte“. Kein Ladeindikator, keine Pending-Deaktivierung der Widerrufsbuttons. | `src/app/[locale]/(account)/account/security/page.tsx:46-55, 185-218, 461-463, 489-497` |
| M-3 | **Medium** | Cron/Betrieb | Cleanup wird bei jedem Geräte-GET als Seiteneffekt ausgeführt und lädt alle Sessions mit abgelaufenem Access-Token; Cron-Route ohne `try/catch`/JSON-Fehlerbehandlung; kein dedizierter Routentest, noch kein Scheduler (beabsichtigt). | `src/lib/desktop/service.ts:855-857, 1038-1047`; `src/app/api/cron/desktop-cleanup/route.ts:18-32` |
| L-1 | **Low** | Electron-Fehlerbehandlung | `_fetchMe`-Fehler außer den bekannten Revocation-/Netzwerkfällen werden nach dem Token-Speichern verschluckt; Status meldet „verbunden“, z. B. bei künftigem `MFA_REQUIRED` oder `INVALID_RESPONSE`. Keine Token-Offenlegung. | `F:/Dev/WebRadio/electron/core/services/AccountAuthService.js:813-846` |
| L-2 | **Low** | Reauth-Cookie-Flags | `Secure` hängt allein von `NEXTAUTH_URL` mit `https://` ab; falsche/fehlende Produktionsvariable würde das Cookie ohne `Secure` setzen. | `src/lib/reauth.ts:118-120, 128-142` |
| L-3 | **Low** | UI/Lokalisierung | Sitzungsdetails je Gerät werden nicht dargestellt; Datumsformat fest `de-DE`; Reauth-Cookie wird beim Logout nicht explizit gelöscht (Wiederverwendung durch Session-Bindung verhindert, Defense-in-Depth fehlt). | `security/page.tsx:226, 442-499`; `src/lib/auth.ts:251-260` |
| L-4 | **Low** | Migration/Architektur | Schema-Drift: `allowedRedirectPattern` fehlt, `userId`/`webSessionId` sind `NOT NULL`, `webSessionId` ohne FK. Code erzwingt Loopback; Bindung an `userId`/`webSessionId` verhindert Missbrauch. | `migrations/app/20261218T2005_desktop_account_linking/migration.ts:60-64, 73-105`; `src/lib/desktop/service.ts:223` |
| — | **Kritisch** | — | Keine Critical-Befunde festgestellt. | — |

---

## 4. Bestätigte Anforderungen

1. **Planungs- und Architekturabgleich:** Die Kernarchitektur (Authorization Code + PKCE S256,
   Loopback, kurzlebige Einmalcodes, opaque Tokens, Scopes, Lebensdauern, Gerätelimit,
   Step-up-Hook, Admin-Ausschluss, Phase-5-/MFA-/Discord-Abgrenzung) ist umgesetzt.
2. **Token-System:** Nur Hashes in der DB; 256-Bit-Zufallstokens; Access 15 min; Refresh
   30 Tage inaktiv / 90 Tage absolut; Rotation bei jeder Nutzung; Reuse-Widerruf von Session
   und Gerät mit Audit; sofortige Live-Prüfung bei jedem Access-Token-Aufruf.
3. **Atomare Code-Einlösung und paralleler Code-Tausch:** Zeilensperre per `forUpdate()` in
   einer Transaktion; Statuswechsel `CONSUMED` und Device-/Session-Anlage atomar; paralleler
   Tausch wird abgelehnt; Integrationstest bestätigt genau einen Erfolg.
4. **Paralleler Refresh:** Durch `forUpdate()` auf der Sessionzeile serialisiert; der zweite
   Aufruf mit demselben Alt-Token wird deterministisch als Reuse erkannt und widerruft die
   Sitzung. Desktop-Single-Flight verhindert gleichzeitige Refreshs in der App.
5. **Widerruf:** Einzel-/Gesamtwiderruf, Token-Revoke (idempotent), Passwortänderung,
   „alle anderen Sitzungen abmelden“ und Kontosperre wirken sofort und transaktional;
   Eigentümerprüfung verhindert IDOR.
6. **Reauth-Grundmechanik:** HMAC-signiert, `timingSafeEqual`, Bindung an Session-ID und
   Benutzer-ID, 10-Minuten-Ablauf, `HttpOnly`/`SameSite=Lax`/`Secure` unter HTTPS,
   Same-Origin- und Passwortprüfung; **Logout** entwertet den Nachweis über die gelöschte
   DB-Session und die neue Session-ID.
7. **Electron-Sicherheit:** IPC nur für das registrierte Settings-Fenster; Preload minimal;
   keine Tokens/Rohfehler an den Renderer; Fehlercode-Bereinigung; `safeStorage` fail-closed
   mit reinem Sitzungsspeicher-Fallback; Linux-`basic_text`-Erkennung; atomare Vault-Datei
   mit `0600`; HTTPS-Zwang und Loopback-Beschränkung der Basis-URL im Packaged-Modus.
8. **Datenbankmigration:** Additive vier Tabellen, Uniques, Indizes, durchgängige
   `ON DELETE CASCADE`-Fremdschlüssel an `User`, `DesktopClient` und `DesktopDevice`,
   idempotenter Seed des öffentlichen Clients mit ausschließlich `account:read`.
9. **Cron-Authentifizierung:** Fail-closed ohne Secret (503), konstantzeitiger Bearer-Vergleich
   (401 bei falschem/fehlendem Token), nur POST (405), keine Secret-Werte in Antworten/Logs,
   idempotenter Cleanup, keine automatische Aktivierung in `vercel.json`.
10. **Geräteverwaltung:** Liste mit Status „aktiv/widerrufen/abgelaufen“, Einzel- und
    Gesamtwiderruf mit Bestätigung, Erfolgs-/Fehlermeldungen für Widerrufsaktionen,
    idempotente Serverantworten; Einschränkungen siehe M-2/L-3.
11. **Phasengrenzen:** MFA-Policy in Phase 6 `required: false` mit zentralem Hook; Discord
    OAuth2 und Phase 5 nicht Teil der Änderungen; keine Produktivmigration/-deployments.

---

## 5. Nicht verifizierbare Punkte

- **Keine Testausführung in diesem Prüflauf:** Die in der Umsetzung genannten Testergebnisse
  (Website-Unit/Integration/E2E, Desktop-Account-Tests, Security-Hardening, Lokalisierung)
  wurden nicht erneut ausgeführt. Insbesondere fehlt ein Integrationstest für **parallele
  Refresh-Aufrufe mit demselben Token** und für die **Reauth-Cookie-Entwertung nach
  Passwortänderung**; beide Lücken sind durch statische Analyse bzw. den fehlenden
  `clearReauthCookie`-Aufruf belegt.
- **Echte Desktop-Laufzeit:** Reale Electron-UI, Systembrowser-/Loopback-Ablauf,
  Package-Build und OS-Schlüsseldienste (Windows DPAPI, macOS Keychain, Linux Keyring) wurden
  nicht geprüft. Die Desktop-Tests konnten im Klon wegen fehlendem `node_modules` nicht
  vollständig ausgeführt werden (u. a. `build-settings`, `beta2-security`,
  `beta2-runtime`, `localization-api`). Die `safeStorage`- und IPC-Grenzen sind nur statisch
  und über die vorhandenen gemockten Tests bewertet.
- **Produktionsumgebung:** Es wurde keine Produktionsmigration, kein Deployment, keine
  Prüfung der tatsächlich gesetzten Umgebungsvariablen (`CRON_SECRET`, `WEBRADIO_ACCOUNT_BASE_URL`,
  `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `DATABASE_URL`) und keine Prüfung einer veröffentlichten
  `LegalDocument`-Fassung in der Produktionsdatenbank vorgenommen.
- **Rechtliche Endbewertung:** Die Datenschutztexte wurden nur technisch auf Vollständigkeit
  und Widerspruchsfreiheit geprüft; die rechtliche Bewertung und Formulierung muss durch den
  Betreiber/Rechtsverantwortlichen erfolgen.
- **Domain-Freigabe:** Ob `https://webradio-weld.vercel.app` die dauerhafte, freigegebene
  Produktionsdomain ist, wurde nur aus der bestehenden Verwendung im Plugin-Katalog abgeleitet
  und nicht durch eine ausdrückliche Konfigurations-/Release-Freigabe bestätigt.
- **Browser-/Same-Origin-Verhalten:** Same-Origin-Prüfung und Cookie-Verhalten hinter
  Proxy/CDN (z. B. `X-Forwarded-*`, HTTPS-Terminierung) wurden nur im Code, nicht in der
  Zielumgebung geprüft.

---

## 6. Notwendige Korrekturen

**Vor Produktivfreigabe zwingend (High):**

1. **H-1 – Reauth-Widerruf bei Passwortänderung:** `clearReauthCookie()` in
   `PUT /api/account/password` und beim Widerruf aller anderen Web-Sessions aufrufen (jeweils
   nach erfolgreicher Transaktion); optional zusätzlich `reauthIssuedAt`/`passwordChangedAt`
   serverseitig gegen den Cookie-Zeitstempel prüfen. Tests ergänzen: Passwortänderung
   entwertet altes Reauth-Cookie; Logout lässt es nicht wiederverwenden; „alle anderen
   Sitzungen abmelden“ entwertet es ebenfalls. Keine neuen Funktionen, nur diese
   Sicherheitskorrektur.
2. **H-2 – Rechtstexte:** `src/lib/legal.ts` (`privacySections`), die ggf. veröffentlichte
   `LegalDocument`-Fassung, `docs/PRIVACY.md` der Website und
   `F:/Dev/WebRadio/docs/PRIVACY.md` nach rechtlicher Prüfung durch den Betreiber ergänzen:
   `webradio-reauth`-Cookie (Zweck, Speicherdauer, HttpOnly/SameSite/Secure, Session-Bindung),
   Datenkategorien der Desktop-Verknüpfung (Gerätebezeichnung, Plattform, App-Version,
   Geräte-/Sitzungs-IDs, Zeitstempel, gehashte Tokens/Codes, Scope, Audit), Aufbewahrung
   (u. a. 30 Tage für widerrufene Geräte, Session-Laufzeiten), Empfänger, Rechtsgrundlage,
   Widerruf über `/account/security`, lokale Token-Speicherung per `safeStorage` bzw.
   Sitzungsspeicher-Fallback und Löschung mit dem Konto. Die falsche Aussage „Weitere Cookies
   werden nicht gesetzt“ muss korrigiert werden.

**Vor Produktivfreigabe erforderlich (Medium):**

3. **M-1 – Zentrale, verifizierte Basis-URL:** Website-URL in eine gemeinsame Desktop-
   Konfiguration überführen (idealerweise Build-/Release-Konstante oder signierte
   Ressourcenkonfiguration), Produktionsdomain ausdrücklich freigeben und im Release erzwingen.
   Den Laufzeit-Override `WEBRADIO_ACCOUNT_BASE_URL` in Paketen entfernen oder auf geprüfte
   Origins beschränken; im Packaged-Modus muss die Anwendung bei unzulässiger/abweichender URL
   fail-closed starten. Dev-Loopback-Fallback darf weiterhin nur bei `!app.isPackaged` gelten.
4. **M-2 – Geräte-UI:** Fehlerzustand beim Laden der Geräteliste mit Wiederholungsmöglichkeit
   anzeigen (nicht „keine Geräte“), Ladeindikator ergänzen und Widerrufsbuttons während der
   Anfrage deaktivieren (Pending-State). Sitzungsdetails je Gerät entweder anzeigen oder die
   API-/UI-Anforderung dokumentiert einschränken; Datumsformat an die aktive Locale binden.
5. **M-3 – Cron/Cleanup:** Schreibenden Cleanup aus `GET /api/account/desktop/devices`
   entfernen und ausschließlich über den Cron-Pfad ausführen; Abfrage auf tatsächlich
   refresh-abgelaufene Sessions eingrenzen. Cron-Route mit `try/catch` und einheitlicher
   JSON-Fehlerantwort versehen; dedizierten Routentest ergänzen. Für die spätere Aktivierung
   `CRON_SECRET` setzen, Scheduler mit `POST` und Bearer-Header konfigurieren, Monitoring und
   Fehlerauswertung einrichten.

**Empfohlene Korrekturen vor Produktivfreigabe (Low):**

6. **L-1:** Fehler von `_fetchMe` nach erfolgreichem Code-Tausch vollständig behandeln:
   Bei `MFA_REQUIRED`/`INVALID_RESPONSE`/unerwarteten Fehlern den Fehler melden und Tokens
   nicht als „verbunden“ darstellen (ggf. Token-Speicherung rückgängig machen bzw. Status
   „Fehler“ mit stabilem Code); Test ergänzen.
7. **L-2:** Beim Release prüfen, dass `NEXTAUTH_URL` mit `https://` gesetzt ist; alternativ
   `Secure` unabhängig von einer Legacy-Variable an die Produktionsumgebung koppeln.
8. **L-3:** `clearReauthCookie()` zusätzlich beim Logout aufrufen (Defense-in-Depth);
   Sitzungsdetails und Locale im UI nachziehen.
9. **L-4:** Schema/Architektur dokumentieren oder angleichen: `allowedRedirectPattern` als
   DB-Feld aufnehmen oder die bewusste Codeprüfung in der Architektur festhalten;
   `DesktopAuthRequest.webSessionId` mit FK versehen oder Löschung/Verfall bei Logout
   explizit dokumentieren.

---

## 7. Abschließende Empfehlung zur Freigabe

**Keine Produktionsfreigabe („nicht freigegeben“) in der aktuellen Form.**

Der Phase-6-Entwicklungsstand ist technisch weit fortgeschritten und die sicherheitskritischen
Kernmechanismen (PKCE/Code-Einlösung, Refresh-Rotation/Reuse, Widerruf, IPC-/`safeStorage`-
Grenzen, DB-Kaskaden, Cron-Authentifizierung) sind überzeugend umgesetzt. Wegen der beiden
High-Befunde H-1 (Reauth-Cookie nach Passwortänderung) und H-2 (unzutreffende/unvollständige
Rechtstexte) sowie der Medium-Befunde M-1 bis M-3 ist eine Freigabe für Produktion oder eine
Produktivmigration derzeit jedoch nicht vertretbar.

**Empfohlener Ablauf:** Zuerst die zwingenden Korrekturen H-1 und H-2 sowie die Medium-Punkte
M-1 bis M-3 nach gesonderter Freigabe umsetzen (keine neuen Funktionen), anschließend
gezielte Regressionstests (paralleler Refresh, Reauth-Entwertung nach Passwortänderung/Logout,
Geräte-UI-Fehlerzustand, Cron-Route, URL-Validierung im Packaged-Modus) und eine erneute
Prüfung der korrigierten Stellen. Danach kann bei Bestätigung der Produktionsdomain und
rechtlich freigegebener Texte eine Freigabe ausgesprochen werden.

**Unverändert:** Phase 5 bleibt DEFERRED. MFA und Discord OAuth2 bleiben separate spätere
Phasen. Keine Commits, Pushes, Merges, Produktionsmigrationen oder Deployments durchgeführt.

---

*Ende des Prüfberichts. Es wird auf die Freigabe durch den Nutzer gewartet.*
