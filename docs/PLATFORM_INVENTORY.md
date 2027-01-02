# Bestandsaufnahme WebRadio-Plattform

Stand: 18. Dezember 2026 · Aktualisiert für Phase 6 (Bestandsaufnahme Website
und Desktop-Anwendung, Roadmap-Erweiterung MFA/Discord OAuth2).
Grundlage für [`../ROADMAP.md`](../ROADMAP.md),
[`roadmap/webradio-cloud-platform-roadmap.md`](roadmap/webradio-cloud-platform-roadmap.md)
und die Konzepte in [`architecture/`](architecture/).

## 1. Anwendungen und Repositories

| Anwendung | Repository / Stand | Technik | Erreichbarkeit |
|---|---|---|---|
| Website | `HobbyScripter/webradio-website`; lokaler Branch `release/etherpiraten-station-directory` (Basis `04540ca`, Arbeitsbaum mit Phasen 2–4B) | Next.js 16.4.6, React 19, TypeScript, Prisma ORM 8, PostgreSQL, NextAuth 4.24.15, Tailwind 4 | lokal vorhanden; Analyse durchgeführt |
| Desktop-App | `YourEliteSystems/WebRadio`; öffentlich, Default-Branch `main`, Commit `ebde1ee` (18. Dezember 2026), Version `1.0.8-rc.1` | Electron 44.4.1, React 19, Node ≥ 26, JavaScript/JSX (CommonJS Main/Preload), esbuild, electron-builder, Apache-2.0 | per GitHub erreichbar; lesend in temporärem Klon geprüft (danach entfernt) |
| Discord-Bot | `HobbyScripter/Discord-Bot` (separat) | – | in Phase 6 **nicht** untersucht; für Phase 9 vorzusehen |

**Website-Bestand:** 7 Locales (de, en, nl, fr, es, it, pl), Übersetzungsmotor
(`ContentTranslation`, `TranslationJob`, `TranslationEvent`,
`TranslationUsage`), öffentliche Seiten/APIs, Konto-Bereich, Admin- und
Developer-Portal, News, Senderverzeichnis, Benachrichtigungen, Betriebskonzept
für Vercel und self-hosted (Docker/systemd).

**Desktop-Bestand (neu aufgenommen):** getrennte Fenster „Main“ und
„Einstellungen“ mit `contextIsolation: true`, `nodeIntegration: false`,
`sandbox: false` (Preload benötigt Node); privilegierte IPC über exakte
`webContents`-ID (`ipcTrust.js`); Plugin-Isolation über eigene
`WebContentsView`/Utility-Prozesse; kein Cloud-/Konto-Code, keine Telemetrie;
Discord Rich Presence lokal/opt-in; vorhandene OAuth-Referenz
`MediaHubOAuth.js` (Google/YouTube) mit Authorization Code + PKCE, Systembrowser
(`shell.openExternal`), Loopback auf `127.0.0.1` und `state`; vorhandener
`CredentialManager` (AES-256-GCM, Schlüsseldatei neben Credentials – für neue
Kontotokens nicht ausreichend); Einstellungs-UI `renderer/components/settings/`.
Lokalisierung nur `de-DE`/`en-US`; Tests als Node-Skripte.

## 2. Bereits implementierte Funktionen (belegt)

### Öffentliche Website
- Startseite, Downloads/Releases (GitHub als Quelle), Plugins, Themes, News mit
  dynamischen Kategorien, Suche/Filter/Pagination, Roadmap-Seite, Docs-Seite,
  Partner, Werbung, Senderverzeichnis (Etherpiraten), Rechtstexte.
- SEO: Metadaten, Sitemap, Robots; Detailseiten mit Slug-Prüfung im Proxy
  (unbekannte/ungültige Slugs → 404).
- Öffentliche APIs: `/api/plugins`, `/api/themes`, `/api/releases`,
  `/api/news`, `/api/radio-stations`, `/api/partners`, `/api/custom-links`;
  nur veröffentlichte Daten, `no-store`.

### Benutzerkonto und Authentifizierung
- Registrierung, Login (NextAuth Credentials), E-Mail-Verifizierung,
  Passwortzurücksetzung (Token gehasht, einmalig, Ablauf).
- NextAuth-JWT-Cookie ist nur Transport; verbindliche DB-Session (`Session`,
  30 Tage, Token als SHA-256-Hash), Rolle/Sperre live aus PostgreSQL.
- Passwort-Hashing bcrypt (Kosten 12), Rate-Limits in PostgreSQL
  (`RateLimitBucket`), Audit-Log (`AuditLog`), First-Party-Same-Origin-Schutz.
- Kontosperre (`SUSPENDED`, dauerhaft/befristet, `isAccountAccessible`);
  Sperren/Reset/Passwortänderung widerrufen Web-Sessions.
- Sitzungsverwaltung `/api/account/sessions` (ansehen, einzelne/andere
  beenden), `/account/security`; Konto-Löschung über Admin; Profil, Sprache.
- **Kein** MFA-, Desktop-Geräte-/Token- oder Discord-OAuth2-Code.

### Rollen und granulare Berechtigungen
- Feste Hierarchie `USER < DEVELOPER < ADMIN < SYSTEM_ADMIN`; Rollen in
  PostgreSQL als Check-Constraint; letzter Systemadmin und
  `SYSTEM_ADMIN`-Konten geschützt; Bootstrapping nur per Operator-CLI.
- Phase 2 umgesetzt (Dev): 48 Permissions in 14 Modulen (inkl.
  `news.submit`/`news.review` aus Phase 4B), Rollen-Bündel,
  Benutzer-Overrides, zentrale Guards, Audit, Admin-UI, Tests.
- Effektive Rechte = Rollenbündel + Overrides, live aus PostgreSQL; `ADMIN`
  hält das Standardbündel, geschützte Rechte nur durch `SYSTEM_ADMIN` änderbar.
- Discord-Rechte vorhanden: `discord.integration.manage`,
  `discord.accounts.view`, `discord.bot.manage` (geschützt).
- **Fehlend:** MFA-Modul (`mfa.policy.manage`, `mfa.recovery.reset` geplant);
  keine Desktop-spezifischen Adminrechte (für Phase 6 nicht vorgesehen).

### News-System (Phase 3 + 4B, Dev)
- CRUD, dynamische Kategorien (`NewsCategory`), Redaktionsworkflow
  `DRAFT → IN_REVIEW → APPROVED → PUBLISHED/SCHEDULED → ARCHIVED` inkl.
  Rücknahmen/Pflichtgrund, Autor, Hervorheben, Zeitfenster/Cron.
- Titelbild/Inline-Bilder (`NewsMedia`: Upload-Prüfung, WebP-Re-Encoding,
  Metadaten entfernt, Quota, signierte URLs), eingeschränktes Markdown (kein
  HTML), Vorschau, SEO `seoTitle`/`seoDescription` je Sprache, `hreflang`,
  fehlende Übersetzungen gekennzeichnet, öffentliche Suche/Filter/Pagination.
- RSS bewusst zurückgestellt; Produktionsmigration/-deployment offen.

### Benachrichtigungen (Phase 4, Dev)
- Zentraler Service `src/lib/notifications/` mit Katalog (10 Kategorien),
  Vorlagen, Pflichtschutz, Dedupe, Rate-Limit, Retention (90 Tage),
  Zustellstatus/Retry/Backoff für externe Kanäle.
- In-App-Zentrum (Glocke, Zähler, Filter, gelesen/archiviert), Einstellungen
  je Kategorie/Kanal, Admin-Broadcast, Modul-Integrationen.
- Kanäle `EMAIL`, `DESKTOP`, `DISCORD`, `PUSH` als Adapter vorbereitet,
  standardmäßig aus; E-Mail-Anbindung hängt an Phase 5 (DEFERRED), Desktop-
  Kanal an Phase 6 (separates Opt-in), Discord an Phase 8/9.

### Discord, Desktop-Anwendung, MFA, Heartbeat, Store
- **Discord OAuth2:** kein Code, keine App-Konfiguration, kein Modell; nur
  Permissions vorhanden. Konzept `architecture/DISCORD_OAUTH2.md` (Phase 8).
- **Discord-Bot:** kein Code in diesem Repository; Bot liegt in separatem
  Repository, nicht analysiert; Hosting benötigt Phase 5 (DEFERRED).
- **Desktop-Anwendung:** separater öffentlicher Code (siehe oben); Website hat
  keine Geräte-/Tokenverwaltung. Konzept `architecture/DESKTOP_ACCOUNT_LINKING.md`
  (Phase 6, Authorization Code + PKCE/Loopback, MFA-fähige Hooks).
- **MFA:** kein Code, keine Tabellen; Konzept `architecture/MFA.md` (Phase 7,
  TOTP/QR/Recovery/Rollenpflicht, unabhängig von Discord).
- **Heartbeat:** nur Konzept `architecture/HEARTBEAT.md` (Phase 11, DEFERRED),
  kein Code/Endpunkt/Modell; standardmäßig aus.
- **Store:** Web-Katalog, öffentliche APIs, Entwicklerportal, Moderation,
  Versionen mit Checksum/URL vorhanden; Desktop-Store-API, Updateprüfung,
  Integrität/Rollback, Artefakt-Speicher, Malware-Prüfung und Desktop-Client
  fehlen; Konzept `architecture/STORE_API.md` (Phase 10).

### Infrastruktur und Betrieb
- `deploy/` enthält Compose-Stack, Dockerfile, Caddy-Konfigurationen,
  systemd-Units/Timer, Installer, Preflight, verschlüsselte Backups,
  Restore-Drill, Offsite-Sync (nur lokal getestet), Monitoring.
- Self-hosted Betrieb in Testumgebung validiert; **kein Produktionsserver
  eingerichtet**, DNS/Firewall/ACME nicht ausgeführt, Offsite extern nicht
  getestet, Root-Installation auf Zielhost offen.
- **Phase 5 ist DEFERRED und wird nicht begonnen.** E-Mail nur Versand
  (pausiert, kein Provider), kein Empfang, keine Maildomäne, kein
  SPF/DKIM/DMARC; produktive Schritte nur mit Freigabe.
- Backup/Restore dokumentiert und in Testumgebung geübt.

## 3. Fehlende Funktionen (Lücken zum Zielbild)

| Bereich | Fehlt |
|---|---|
| MFA (Phase 7) | TOTP/QR/Verifizierung, verschlüsselte Secrets, Recovery-Codes, Aktivieren/Deaktivieren/Reset, Reauth/Step-up, Rollenpflicht, Audit/Rate-Limits, Login-Integration ohne NextAuth-Bypass |
| Desktop-Verknüpfung (Phase 6) | Autorisierungs-/Consent-Flow (Authorization Code + PKCE/Loopback), Modelle `DesktopClient`/`DesktopAuthRequest`/`DesktopDevice`/`DesktopSession`, Token-Rotation/Reuse-/Widerruf, Geräteverwaltung in `/account/security`, Reauth-Helfer, MFA-fähige Hooks, Desktop-Client (`AccountAuthService`, `safeStorage`-TokenStore, Settings-UI, IPC) |
| Discord OAuth2 (Phase 8) | OAuth2-Flow mit State/PKCE, verschlüsselte Tokens, Widerruf/Trennung, Kontobereich „Discord“, eindeutige Discord-ID, Discord-App/Secrets, Reauth/MFA-Step-up; **kein** Login/MFA über Discord |
| Discord-Bot (Phase 9) | Eigener Dienst (abhängig von Phase 5 DEFERRED), abgesicherte `/api/v1/bot`-API, minimale Rechte, Health/Shutdown/Reconnect, Monitoring, Updateprozess, Ankündigungen; Bot-Repo-Analyse |
| Store (Phase 10) | Versionierte Store-API, Suche/Filter/Details für Desktop, Download/Updateprüfung/Integrität/Rollback, Artefakt-Speicher, Uploadprüfung, Malware-Scan (geplant), Desktop-Store-Client |
| Heartbeat (Phase 11) | Alles; zuerst gesonderte technische und datenschutzrechtliche Spezifikation; Modus 3 zusätzlich getrennte Einwilligung, nie durch Kontoverknüpfung |
| Server/Mail (Phase 5, DEFERRED) | Zielserver, DNS, Firewall, ACME, Produktiv-Secrets, Maildomäne `.de`, Posteingang, SPF/DKIM/DMARC, Spam-/Missbrauchsschutz, Zustellungsmonitoring, getrennte Umgebungen |
| Weitere Cloud-Funktionen (Phase 12) | Einstellungs-/Favoritensynchronisierung, Release-Mitteilungen, erweiterte Store-/Community-Funktionen; nur bei Bedarf mit Einwilligung |

## 4. Technische Probleme und Risiken (bekannt)

- **Desktop `CredentialManager`:** AES-256-GCM, aber Schlüsseldatei neben den
  Credentials und kein OS-Schlüsselspeicher; für neue WebRadio-Kontotokens
  ungeeignet. Phase 6 nutzt `safeStorage` fail-closed (Linux ohne Keyring →
  keine dauerhafte Speicherung).
- **Desktop `MediaHubOAuth.js`:** Google-Client-Secret fest im Quellcode
  (Altbefund außerhalb Phase 6; separat bereinigen). Dient nur als Muster für
  Browser/Loopback/PKCE, nicht für Secrets.
- **Desktop/Website sind getrennte Repos:** API-Vertrag, Mindestversion,
  gemeinsame Tests und unabhängige Release-Zyklen müssen abgestimmt werden.
- **Kein CSP** auf der Website aktiv; Nonce-fähige Policy für Next.js fehlt.
- **Next.js-16.4-Cache-Verhalten bei negativen 404-Antworten** (dokumentiert in
  `SECURITY.md`, am CDN oder nach Framework-Update zu lösen).
- **Rate-Limit-Bereinigung** (`cleanupExpiredRateLimits`) läuft seit Phase 3E
  im Benachrichtigungs-Wartungslauf (alle 30 Minuten) zusammen mit der
  Bereinigung abgelaufener Sitzungen und Auth-Tokens; neue Desktop-/MFA-Scopes
  brauchen weiterhin Konfiguration.
- **E-Mail-Versand blockiert** Kontoverifizierung und automatische
  Wiederherstellungslinks (Phase 5 DEFERRED; MFA-Recovery daher über
  Recovery-Codes/Support-Reset).
- **Single Point of Failure Host** beim self-hosted Betrieb, solange kein
  externes Offsite-Ziel aktiv ist; kein Point-in-Time-Recovery (RPO 24 h).
- **Produktions-Cron in Vercel** war zum Zeitpunkt einer früheren Prüfung nicht
  registriert; Self-Hosting-Timer sind dokumentiert.
- **Desktop-Tests:** Node-Skripte statt eines vollständigen E2E-Frameworks;
  OS-Schlüsselspeicher (DPAPI/Keychain/Keyring) und Systembrowser müssen auf
  Zielplattformen separat geprüft werden.
- **MFA-/Discord-Abhängigkeit:** MFA muss unabhängig von Discord bleiben;
  Discord ist kein MFA-Faktor/Login. MFA-Pflicht für `SYSTEM_ADMIN` birgt
  Aussperrrisiko → Break-Glass/Recovery muss vor Aktivierung getestet sein.

## 5. Bestehende Sicherheitsmechanismen (Auswahl)

- Serverseitige Autorisierung in jedem geschützten Zugriff; Rolle und effektive
  Rechte aus PostgreSQL; Same-Origin-Prüfung; CSRF-Schutz über
  NextAuth/SameSite; HttpOnly-/Secure-Cookies.
- Passwort-Hashing bcrypt (Kosten 12), Timing-Ausgleich bei unbekannter E-Mail,
  Passwortregeln, Session-Widerruf bei Logout/Reset/Sperre.
- Eingabevalidierung mit Zod; Parameterbindung in Prisma; eine rohe
  SQL-Anweisung mit gebundenen Parametern (Rate-Limit-Zähler).
- Rate-Limits in PostgreSQL, Schlüssel als SHA-256-Digest.
- Geheimnisse nur in Umgebungsvariablen; `.env*` und `deploy/env.production`
  ignoriert; Docker-Kontext schließt Env-Dateien aus.
- Audit-Log für Rollen-, Moderations-, News-, Sender- und
  Kontoverwaltungsaktionen.
- Upload-Prüfung (Magic Bytes, Dekodierung, Re-Encoding, Größen-/Maßgrenzen,
  kein SVG, Quota mit Advisory Lock).
- Cron-Endpunkte fail-closed über `CRON_SECRET` mit konstantzeit-Vergleich;
  Webhook-Signaturprüfung für GitHub.
- Backups verschlüsselt, SHA-256, Restore-Drill, Monitoring prüft Alter und
  Prüfsumme.
- Desktop: Plugin-Isolation, Capability-/Egress-Policy, IPC-Senderbindung,
  Log-Maskierung; keine Telemetrie.

## 6. Datenbank und Migrationen

- Bestehende Plattform-Migrationen bleiben unverändert:
  `20261218T1707_platform_permissions`, `20261218T1736_platform_news_workflow`,
  `20261218T1822_platform_notifications`,
  `20261218T1901_news_category_management`.
- **In Phase 6 wurden keine Migrationen erstellt und keine Datenbank geändert.**
  Die geplanten Modelle für Desktop (Phase 6), MFA (Phase 7) und Discord
  (Phase 8) sind additive Konzepte; jede Umsetzung erfordert eine eigene
  Migration, Test in frischer Test-DB, Rückbau-Test und vor Produktion eine
  ausdrückliche Freigabe.
- Bestehende Daten/Funktionen bleiben erhalten; keine Produktionsmigration,
  kein Produktionsdeployment.

## 7. Abhängigkeiten zwischen den Phasen

```
Phase 1 Bestandsaufnahme/Spezifikation (COMPLETED)
   │
   ├─ Phase 2 Berechtigungen (COMPLETED Dev) ── Grundlage für 3, 4, 7, 8, 9, 10, 11
   │        ├─ Phase 3 News (COMPLETED Dev)
   │        └─ Phase 4 Benachrichtigungen (COMPLETED Dev)
   │
   ├─ Phase 5 Server & Mail (DEFERRED, nicht begonnen) ── E-Mail-Kanal (4), Bot-Hosting (9),
   │                          ── optionale MFA-E-Mail-Wiederherstellung (7)
   ├─ Phase 6 Desktop-Kontoverknüpfung (PLANNED; Konzept) ── Reauth/MFA-Hooks,
   │                          ── Phase 11 Heartbeat Modus 3 (nur mit separater Einwilligung)
   ├─ Phase 7 MFA (PLANNED; unabhängig von Discord) ── nutzt Reauth aus 6, schützt 6/8
   ├─ Phase 8 Discord OAuth2 (PLANNED) ── nutzt Reauth/MFA aus 6/7; unabhängig vom Bot
   ├─ Phase 9 Discord-Bot (PLANNED; Hosting blockiert durch 5 DEFERRED; optional 8/4)
   ├─ Phase 10 Store-API (IN PROGRESS; Web-Katalog vorhanden; Desktop-Repo)
   ├─ Phase 11 Heartbeat (DEFERRED; Spezifikation + Phase 6 für Modus 3)
   └─ Phase 12 Weitere Cloud-Funktionen + abschließende Sicherheitsprüfung
              (baut auf 2, 4, 6, 7, 8, 9, 10 auf; Produktivstart nur mit Freigabe)
```

**Reihenfolge:** 1–4 abgeschlossen, 5 DEFERRED, dann 6 Desktop-Verknüpfung,
7 MFA, 8 Discord OAuth2, 9 Discord-Bot, 10 Store, 11 Heartbeat, 12 weitere
Cloud-Funktionen + Abschluss-Sicherheitsprüfung. Die Reihenfolge ist technisch
tragfähig: Phase 6 enthält bereits Reauth und MFA-Hooks, MFA vor Discord OAuth2
ist sicherheitstechnisch begründet; MFA ist unabhängig von Discord, Discord
OAuth2 unabhängig vom Bot, Store unabhängig von MFA/Discord. Phase 9 bleibt
beim Hosting an Phase 5 gebunden; Website-API/Bot-Vorbereitung sind möglich,
Produktiv-Hosting nicht. Abweichungen werden nicht künstlich erzwungen; die
tatsächlichen Abhängigkeiten sind oben dokumentiert.

**Repository-Zugriffe:** Website und Desktop-Repo sind erreichbar und wurden
untersucht. Für Phase 9 ist das Bot-Repo (`HobbyScripter/Discord-Bot`) noch zu
lesen. Keine Annahmen über weitere/private Repositories.

## 8. Dokumentationslage

- `ROADMAP.md`, Detail-Roadmap und `WORK_PACKAGES.md` spiegeln die Reihenfolge
  inkl. MFA (Phase 7) und Discord OAuth2 (Phase 8) sowie Phase 5 DEFERRED wider.
- Konzepte unter `docs/architecture/`: `DESKTOP_ACCOUNT_LINKING.md` (Phase 6,
  erweitert), `MFA.md` (Phase 7, neu), `DISCORD_OAUTH2.md` (Phase 8),
  `DISCORD_BOT.md` (Phase 9), `STORE_API.md` (Phase 10), `HEARTBEAT.md`
  (Phase 11), `PERMISSIONS.md` (Phase 2 + geplante Module),
  `NOTIFICATIONS.md`, `NEWS.md`, `INFRASTRUCTURE_AND_MAIL.md`.
- `REQUIREMENTS.md`, `SECURITY.md`, `ARCHITECTURE.md` sind um Plattform-Themen
  und die neue Phasenreihenfolge ergänzt.
- Abschlussbericht Phase 6:
  [`PHASE_PLATFORM6_PLANNING_REPORT.md`](PHASE_PLATFORM6_PLANNING_REPORT.md).
- Frühere Phasenberichte (`docs/PHASE*`) bleiben als historische Nachweise
  erhalten.

## 9. Ergebnis

Die Website ist eine reife Next.js-Plattform mit DB-Session-Auth, Rollen/
48 Permissions, News (inkl. Kategorien/Review), Benachrichtigungen und
Self-Hosting-Konzept. Die Desktop-App ist als separates öffentliches
Electron-Repository erreichbar und besitzt bereits Systembrowser-/Loopback-
PKCE-Muster, aber noch keine Kontoanbindung. Für Phase 6 liegt ein belastbares
Konzept (Authorization Code + PKCE/Loopback, sichere Tokens, Geräteverwaltung,
Reauth/MFA-Hooks) vor. MFA und Discord OAuth2 sind als eigenständige Phasen 7
und 8 geplant; Phase 5 bleibt DEFERRED. Es wurde keine Anwendung, Datenbank
oder Produktivumgebung geändert.
