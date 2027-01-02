# Architekturkonzept: Integration des Discord-Bots

Stand: 18. Dezember 2026 · Status: Konzept (Phase 9, PLANNED; Hosting abhängig von Phase 5 DEFERRED; keine Umsetzung)

## 1. Ziel und Abgrenzung

Der bestehende Bot (`HobbyScripter/Discord-Bot`) wird als eigenständiger,
dauerhaft laufender Dienst in die Plattform integriert. Er läuft **nicht** in
der serverlosen Next.js-Laufzeit. Die persönliche Discord-Kontoverknüpfung
(Phase 8) und der Bot sind technisch getrennt, aber miteinander verbunden.
Bot und Website tauschen nur über eine abgesicherte API aus; der Bot erhält
keinen Datenbankzugriff. Discord-Konten werden nicht als Website-Login oder
MFA-Faktor verwendet.

Bestand in diesem Repository: kein Bot-Code. Das Bot-Repository ist vor der
Umsetzung zu analysieren (AP 9.1); vorhandene Funktionen bleiben erhalten.
Das Bot-Repository ist nicht Teil dieses Arbeitsbaums und wurde in Phase 6
nicht untersucht.

**Abhängigkeit Phase 5:** Das Hosting als systemd-Unit/Container auf eigenem
Server setzt Phase 5 voraus. Phase 5 ist **DEFERRED** und wird nicht begonnen.
Website-seitige Bot-API und Bot-Repo-Analyse können vorbereitet werden;
Produktiv-Hosting und -Start sind erst nach Aufhebung von Phase 5 und
ausdrücklicher Freigabe möglich.

## 2. Architektur

```
Discord Gateway ◄──► Bot-Prozess (Node.js, eigener Host/Container)
                         │  HTTPS + Bot-Token (nur ausgehend)
                         ▼
                 Website-API /api/v1/bot/*
                         │
              Next.js-Services (News, Releases, Store, Notifications, Rechte)
                         │
                    PostgreSQL (nur Website-Zugriff)
```

- Bot-Prozess: dauerhafte Gateway-Verbindung, automatische Wiederverbindung,
  Shutdown bei `SIGTERM` (Gateway schließen, laufende Arbeit beenden),
  Health-Check (lokaler HTTP-Endpunkt oder Heartbeat-Datei für systemd/Docker),
  strukturiertes Logging ohne Secrets.
- Hosting: systemd-Unit oder Container auf dem eigenen Server (Phase 5);
  `Restart=always`/`unless-stopped`, Ressourcenlimits, kein öffentlicher Port.
- Kein Datenbankzugriff für den Bot: ausschließlich die Bot-API.

## 3. Bot-API (Website-Seite, versioniert)

Basis `/api/v1/bot`, Authentifizierung mit `Authorization: Bearer <bot-token>`
(Token gehasht in DB, rotierbar, Scopes). Alternativ mTLS oder HMAC-signierte
Requests; Standard ist Bearer mit gehashtem Token, Vergleich konstantzeit wie
`cron-auth.ts`.

| Endpunkt | Scope | Zweck |
|---|---|---|
| `GET /api/v1/bot/health` | – | Dienststatus der Website (DB ok) |
| `GET /api/v1/bot/announcements?since=` | `announcements.read` | neue freigegebene Ankündigungen (News, Releases, Store, Status) |
| `POST /api/v1/bot/deliveries` | `notifications.report` | Zustellstatus gesendeter Discord-Nachrichten melden |
| `GET /api/v1/bot/notifications/pending` | `notifications.read` | optional: freigegebene Discord-Benachrichtigungen abholen |

- Modell `BotClient`: `id`, `name`, `tokenHash` unique, `scopes`,
  `createdAt`, `lastUsedAt?`, `revokedAt?`, `rotatedAt?`.
- Modell `BotAnnouncementOutbox` (oder Nutzung von `NotificationDelivery`):
  idempotente Auslieferung mit `dedupeKey`; Bot quittiert Zustellung,
  Wiederholung nur bei Fehler.
- Rate-Limits je Bot-Client; Antworten `no-store`; keine personenbezogenen
  Daten in Listen (nur öffentliche Inhalte).
- Verwaltung nur mit `discord.bot.manage` (geschützt, Phase 2; Token
  anlegen/rotieren/widerrufen), Audit-Eintrag ohne Token.
- Optionale Discord-Benachrichtigungen an verknüpfte Konten (Phase 8) nur mit
  separater Einwilligung und ausschließlich über den zentralen
  Notification-Service (Phase 4), nicht am Service vorbei. Keine Nutzung als
  Login oder MFA.

## 4. Funktionen (nach Freigabe ergänzt)

- Release-Ankündigungen (GitHub-Releases/Website-Releases).
- Wichtige WebRadio-News (nur veröffentlichte Artikel, Status + Zeitfenster).
- Store-Mitteilungen (neue/aktualisierte veröffentlichte Plugins/Themes).
- Community-Informationen und ausgewählte Statusinformationen.
- Optionale Benachrichtigungen an Discord-Konten nur mit Einwilligung und über
  den zentralen Notification-Service (Phase 4), nicht am Service vorbei.
- Keine Moderations-, Konten- oder Admin-Daten ohne eigenes Konzept.

## 5. Discord-Berechtigungen und Secrets

- Minimale Gateway-Intents (z. B. nur `Guilds`/`GuildMessages` soweit für
  Ankündigungen nötig; keine privilegierten Intents ohne Bedarf).
- Bot-Berechtigungen auf dem Server: Senden von Nachrichten/Embeds in
  festgelegten Kanälen, keine Administratorrechte, keine Rollenverwaltung.
- Secrets (`DISCORD_BOT_TOKEN`, Website-Bot-Token) nur in Env/Secret-Dateien
  (0600) bzw. Secret-Store; nie in Images, Logs, Repo oder Chat.
- Token-Rotation dokumentiert und ohne Ausfall möglich (alt + neu parallel
  kurzzeitig).

## 6. Betrieb

- Health Check: Bot meldet Status lokal; systemd/Docker/Monitoring prüft
  Prozess und letzte erfolgreiche Gateway-Verbindung; Alarm über bestehendes
  `OnFailure`/Monitoring.
- Updateprozess: neuen Stand bauen/deployen, Unit neu starten, Verbindung/
  Health prüfen, Rollback auf vorherige Version; dokumentiert.
- Logging: strukturiert, ohne Nachrichteninhalte personenbezogener Art, ohne
  Secrets; Rotation.
- Fehlerbehandlung: Wiederverbindung mit Backoff, API-Fehler tolerieren
  (Retry), keine Endlosschleifen.

## 7. Sicherheit und Datenschutz

- Abgesicherte Schnittstelle, minimale Scopes, Rate-Limits, Replay-Schutz
  (Zeitfenster/`dedupeKey`), keine pauschalen DB-Rechte.
- Bot sieht nur öffentliche/freigegebene Inhalte; keine Discord-Nutzerdaten
  ohne Zweck.
- Einwilligungen für optionale Nutzerbenachrichtigungen über Phase 4;
  Widerruf wirkt.
- Keine automatische Verknüpfung von Discord-Rollen mit Website-Rechten;
  Discord-Login und Discord-MFA sind nicht Teil dieses Konzepts.

## 8. Tests und Abnahme

- API-Auth: fehlendes/falsches/widerrufenes Token → 401, Scope fehlt → 403,
  Rotation.
- Integration mit Bot-Stub: Ankündigung abholen, quittieren, kein Duplikat
  bei Wiederholung.
- Betrieb: Neustart, Gateway-Ausfall/Wiederverbindung, Graceful Shutdown,
  Health/Alarm.
- Update-Probe und Rollback dokumentiert.

## 9. Offene Punkte

Bot-Repository lesen und Funktionsumfang festlegen (AP 9.1), Bot-Token/
Website-Token anlegen (Freigabe), Hosting auf Phase 5 (DEFERRED), Kanäle/
Server-Konfiguration, Abstimmung mit Phase 4 und Phase 8 (Discord-
Kontoverknüpfung), Datenschutzprüfung für optionale Nutzerbenachrichtigungen.
