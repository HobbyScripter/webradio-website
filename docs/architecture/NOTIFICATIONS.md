# Architektur: Zentrales Notification-System

Stand: 19. Dezember 2026 · Status: **umgesetzt** (Kern in `ea27239`,
Worker/UI/Doku/Tests im Notification-Commit) · Abschlussbericht:
[`../PHASE_PLATFORM4_NOTIFICATIONS_REPORT.md`](../PHASE_PLATFORM4_NOTIFICATIONS_REPORT.md)

## 1. Ziel und Umfang

Ein zentraler Dienst (`src/lib/notifications/`) ist die einzige Schnittstelle
für Benachrichtigungen aller WebRadio-Module. Es gibt keine unabhängigen
Postfächer oder Benachrichtigungssysteme. In-App ist vollständig umgesetzt und
der Standardkanal. E-Mail, WebRadio-Desktop-App, Discord und Push sind über
dieselbe Adapter-Schnittstelle anschließbar; ohne registrierten Adapter bleiben
sie deaktiviert und werden als `SKIPPED` verbucht.

## 2. Bausteine und Datenfluss

1. **Katalog (`catalog.ts`):** 10 Kategorien (`ACCOUNT`, `SECURITY`, `NEWS`,
   `RELEASES`, `STORE`, `DEVELOPER`, `MODERATION`, `DISCORD`, `HEARTBEAT`,
   `SYSTEM`), Prioritäten (`INFO`, `SUCCESS`, `WARNING`, `CRITICAL`), Kanäle
   (`IN_APP`, `EMAIL`, `DESKTOP`, `DISCORD`, `PUSH`), Vorlagen mit
   `mandatory`-Flag, Retention-, Rate-Limit- und Backoff-Konstanten.
2. **Kanäle (`channels.ts`):** Adapter-Interface
   `send(delivery) → { status, errorCode? }`, Registry, Built-ins.
   `IN_APP` ist verfügbar; externe Kanäle liefern ohne registrierten Adapter
   `SKIPPED / CHANNEL_NOT_AVAILABLE`.
3. **Service (`service.ts`):** `notify`, `notifyMany`, `notifySafely`,
   `sendSystemAnnouncement`, Auflistung/Zähler, Lesen/Archivieren, Präferenzen,
   Bereinigung, Admin-Statistik, Zustellstatus.
4. **Worker (`worker.ts`):** verarbeitet fällige externe Zustellungen mit
   Row-Lock/Lease, Retry/Backoff, Maximalversuchen und Batch-Limit.
5. **Einstiegspunkte:** `POST /api/cron/notifications` (portabel,
   `CRON_SECRET`) und `POST /api/schedules/notifications` (privater
   Vercel-Schedule `notifications-worker`).
6. **Oberfläche:** Glocke in Haupt- und Kontonavigation (Desktop und mobil),
   Seite `/account/notifications`, Einstellungen
   `/account/notifications/settings`, Admin-Seite `/admin/notifications`.

Datenfluss: Modul → `notify`/`notifyMany` → Vorlage + Parameterprüfung →
Präferenzen/Kanalauswahl → `Notification` plus `NotificationDelivery`-Zeilen
(In-App sofort `SENT`, extern `PENDING`) → Worker → Adapter → Status/Fehlercode.
Gelesen wird ausschließlich über `listNotifications`; Texte werden erst beim
Lesen aus den Locale-Bundles gerendert.

## 3. Datenmodell

- `Notification`: `id`, `userId`, `category`, `priority`, `templateKey`,
  `params` (JSON mit unkritischen Werten), `linkPath?`, `dedupeKey?`,
  `mandatory`, `readAt?`, `archivedAt?`, `createdAt`, `expiresAt?`;
  Unique `[userId, dedupeKey]`, Indizes für Postfach, Ungelesen, Ablauf,
  Kategorie.
- `NotificationPreference`: `userId`, `category`, `channel`, `enabled`;
  Unique je Tripel. Fehlende Zeilen nutzen Defaults: In-App an, externe Kanäle
  aus.
- `NotificationDelivery`: `notificationId`, `channel`, `status`
  (`PENDING`, `SENT`, `FAILED`, `RETRY`, `SKIPPED`), `attempts`, `maxAttempts`
  (Default 5), `nextAttemptAt?`, `lastAttemptAt?`, `sentAt?`, `lastErrorCode?`;
  Unique `[notificationId, channel]`, Index `[status, nextAttemptAt]`.
- `NewsCategoryNotificationPreference`: optionale Opt-outs je News-Kategorie
  (`userId`, `categoryId`, `enabled`, Unique je Paar, Cascade).

Migration: `migrations/app/20261218T1822_platform_notifications` (Contract-Hash
`0793812e…`), ergänzt um `20261218T1901_news_category_management`. Keine
Produktionsmigration ohne ausdrückliche Freigabe.

## 4. Service-Schnittstelle und Verhalten

```ts
notify({
  userId,
  templateKey,   // zentrale Vorlage; Kategorie/Priorität/Mandatory aus Katalog
  params?,       // nur unkritische Werte, verbotene Schlüssel werden abgelehnt
  linkPath?,     // nur relative interne Pfade
  dedupeKey?,    // z. B. "news:published:<id>"
  channels?,     // optional explizit; sonst Präferenzen
})
```

- **Idempotenz:** Vorabprüfung plus Unique-Key-Fallback; parallele Aufrufe mit
  gleichem `dedupeKey` erzeugen genau einen Eintrag pro Nutzer.
- **Mehrsprachigkeit:** Gespeichert wird nur die Vorlage mit Parametern; Texte
  werden beim Lesen aus den 7 Locale-Bundles (`notifications.templates.*`)
  gerendert, mit deutschem Fallback. Keine fertigen Texte in der DB.
- **Zustellung:** In-App sofort `SENT`; externe Kanäle nur nach explizitem
  Opt-in und nur wenn verfügbar. Nicht verfügbare oder über dem Limit liegende
  externe Zustellungen werden als `SKIPPED` protokolliert, blockieren aber
  nie die In-App-Zustellung.
- **Präferenzen:** In-App ist standardmäßig an, externe Kanäle aus. Nicht
  verfügbare Kanäle können nicht aktiviert werden. Optionale News-Kategorien
  lassen sich zusätzlich einzeln abbestellen; die globale `NEWS`-Präferenz
  bleibt der Hauptschalter. Jede Änderung schreibt ein Audit-Ereignis
  (`NOTIFICATION_PREFERENCES_UPDATED`).
- **Pflichtmitteilungen:** Sicherheits-/Kontosperr-/Moderationsmeldungen und
  `radio.suspended` sind `mandatory`; In-App ist in den Einstellungen gesperrt
  und kann auch durch manipulierte Präferenzen nicht unterdrückt werden.
  Externe Kanäle folgen weiterhin einem ausdrücklichen Opt-in.
- **Sicherheit:** Parameter-Whitelist (verbotene Schlüssel wie Passwort, Secret,
  Token, E-Mail), Wertelängen, relative Links ohne `//`, Backslashes oder
  `javascript:`. Admin-Broadcast prüft `system.notifications.manage` und
  schreibt `SYSTEM_NOTIFICATION_SENT` ins Audit-Log; Admin-Statistik ist rein
  aggregiert und enthält keine fremden Postfachinhalte.
- **Desktop-Kanal:** `DESKTOP` bleibt standardmäßig aus. Eine Kontoverknüpfung
  aktiviert ihn **nicht**; Zustellung erfordert separates Opt-in, einen
  registrierten Adapter und einen sicheren Abholweg. Keine Tokens in
  Nachrichtentexten oder Benachrichtigungsdaten.

## 5. Worker, Retry und Fehlerverhalten

- **Batch:** Ein Lauf nimmt höchstens `limit` fällige Zeilen
  (`PENDING`/`RETRY`, `nextAttemptAt <= jetzt`), Default 25, hart begrenzt auf
  1–100. Es gibt keine Endlosschleife; jeder Lauf endet nach dem Batch.
- **Claim/Concurrency:** Jede Zeile wird in einer Transaktion mit
  `FOR UPDATE SKIP LOCKED` beansprucht. Der Claim erhöht `attempts`, setzt
  `lastAttemptAt` und eine 5-Minuten-Lease in `nextAttemptAt`. Ein paralleler
  Worker überspringt gesperrte oder bereits beanspruchte Zeilen. Ein Absturz
  gibt die Zeile nach Ablauf der Lease für einen erneuten Versuch frei.
- **Adapter-Aufruf:** Der Adapter läuft außerhalb der Sperre. Es werden nur
  Status und ein stabiler Fehlercode gespeichert; Ausnahmetexte werden nie
  persistiert oder geloggt (`DELIVERY_EXCEPTION`).
- **Retry/Backoff:** Maximal 5 Versuche (`maxAttempts`), Wartezeiten
  1/5/30/120/360 Minuten (`backoffInstant`). Nach dem letzten erfolglosen
  Versuch wird die Zustellung `FAILED` mit `nextAttemptAt = null`.
- **Statusregeln:** `SENT` bei Erfolg; `SKIPPED` bei fehlendem Adapter
  (`CHANNEL_NOT_AVAILABLE`) oder fehlendem Empfänger (`NO_RECIPIENT`);
  `FAILED` bei unbekannter Vorlage (`TEMPLATE_UNKNOWN`) oder fehlender
  Benachrichtigung (`NOTIFICATION_NOT_FOUND`); `RETRY` bei temporären Fehlern.
- **Rate-Limit:** max. 10 externe Zustellungen pro Nutzer und Kategorie pro
  Stunde (`NOTIFICATION_EXTERNAL_RATE_LIMIT`); darüber wird die Zustellung als
  `SKIPPED / RATE_LIMITED` angelegt.
- **Retention:** Standard 90 Tage (`expiresAt`); abgelaufene Einträge werden
  ausgeblendet und durch den Worker in begrenzten Batches gelöscht
  (Default 500, max. 1000). Die Löschung entfernt zugehörige Zustellungen per
  Cascade. Fehlgeschlagene Einträge bleiben bis zum Ablauf nachvollziehbar.

## 6. Cron und Vercel Schedule

- **Portabel:** `POST /api/cron/notifications` prüft
  `Authorization: Bearer <CRON_SECRET>` konstantzeitlich (SHA-256-Vergleich).
  Ohne konfiguriertes Secret antwortet die Route mit `503 CRON_DISABLED`
  (fail closed), bei fehlendem/falschem Secret mit `401 UNAUTHORIZED`; `GET`
  liefert `405`. Antworten sind `no-store`, enthalten nur Zähler und bei
  Fehlern einen generischen Code (`500 PROCESSING_FAILED`). Optional begrenzt
  `?limit=` den Batch; der Worker klemmt den Wert auf 1–100.
- **Vercel:** `vercel.json` enthält für `notifications-worker` den Schedule
  `*/30 * * * *` (UTC) auf `api/schedules/notifications` sowie den
  `schedule/v1beta`-Trigger, der die öffentliche URL entfernt. Die Route nutzt
  `handleSchedule` aus `@vercel/schedules`: Requests ohne gültigen
  Schedule-Event beantwortet das SDK mit `400`; erfolgreiche Läufe antworten
  mit `200`. Der Schedule nutzt die Vercel-eigene Authentifizierung und
  benötigt kein `CRON_SECRET`.
- **Protokollierung:** Beide Einstiegspunkte schreiben strukturiertes JSON mit
  `event`, `schedule`/`executionId` und reinen Zählern (`deliveries`,
  `retention`) bzw. bei Fehlern `errorName`. Keine Empfängeradressen, keine
  Nachrichteninhalte, keine Secrets. Ein fehlgeschlagener Schedule-Lauf wirft,
  damit Vercel die Ausführung nicht als grün wertet.
- **Betrieb:** Läufe sind idempotent und überlappen sicher; Einzellauf alle 30
  Minuten ist ausreichend für Backoff-Stufen ab 1 Minute, weil die nächste
  fällige Zeile beim folgenden Lauf verarbeitet wird. Ein manueller Lauf ist
  über den Cron-Endpunkt mit `CRON_SECRET` möglich.

## 7. Benötigte Umgebungsvariablen

| Variable | Zweck | Pflicht |
|---|---|---|
| `DATABASE_URL_POOLED` | Laufzeitdatenbank (auch für Worker/Notification-Tabellen) | ja, Production/Preview |
| `DIRECT_URL` | DB-Kommandos/Migrationen | ja für Migrationen |
| `CRON_SECRET` | Bearer-Secret für `/api/cron/notifications` | ja, wenn der portable Cron genutzt wird |
| `NEXTAUTH_URL` | Auth-Origin der Anwendung | ja, Production (HTTPS) |
| `NEXT_PUBLIC_SITE_URL` | öffentliche Domain für Links/Metadaten | empfohlen/erforderlich für Produktion |
| `EMAIL_SERVER_*` | SMTP der bestehenden Mail-Funktionen | optional; der Notification-E-Mail-Adapter ist noch nicht aktiv |

Secrets gehören ausschließlich in die Umgebungskonfiguration, nie in Repo,
Doku oder Logs. Der Worker benötigt aktuell keinen externen Provider-Schlüssel.

## 8. Kategorien und Auslöser

| Bereich | Vorlagen / Auslöser |
|---|---|
| Konto/Sicherheit | `security.password_changed` (Passwort-API), `security.email_changed` (Profil-API), `security.password_reset_completed` (Reset-Abschluss), `account.suspended`, `account.suspension_lifted` (Pflicht) |
| News | `news.published` bei Veröffentlichung/geplantem Versand; Autor ausgeschlossen, globale Präferenz und Kategorie-Opt-out beachtet |
| Store | `store.approved`, `store.rejected`, `store.changes_requested` (Katalogprüfung), `store.removed` |
| Entwicklerportal | `developer.application_approved`, `developer.application_rejected` |
| Moderation | `moderation.warning`, `moderation.content_removed` (Pflicht), `moderation.report_dismissed`, `moderation.report_resolved`; Sender: `radio.approved/rejected/suspended/suspension_lifted/info_requested/status_changed` |
| System/Administration | `system.announcement` für Broadcast an `ALL`/`ROLE`/`PERMISSION` |
| Releases/Discord/Heartbeat | `releases.published`, `discord.linked`, `heartbeat.alert` vorbereitet, bis die Module vorhanden sind |

Alle fachlichen Auslöser laufen über `notifySafely`: Ein Benachrichtigungsfehler
bricht die auslösende Geschäftsaktion nicht ab. Es wird nur Scope und
Fehlername geloggt.

## 9. Schnittstellen und Berechtigungen

- `GET /api/account/notifications?category=&status=&cursor=&limit=&locale=`
- `POST /api/account/notifications/[id]/read`,
  `POST /api/account/notifications/[id]/archive`,
  `POST /api/account/notifications/read-all`
- `GET /api/account/notifications/unread-count`
- `GET`/`PATCH /api/account/notifications/preferences`
- `POST /api/admin/notifications/broadcast`
  (`system.notifications.manage`, Same-Origin, Rate-Limit)
- `POST /api/cron/notifications` (`CRON_SECRET`) und privater Schedule
  `POST /api/schedules/notifications` (`notifications-worker`, `*/30 * * * *`)

Alle Konto-Endpunkte verwenden ausschließlich die Session-ID, prüfen
Same-Origin und Rate-Limits (`notificationRead`, `notificationPreference`) und
antworten für fremde Benachrichtigungen mit 404 (`no-store`, IDOR-Schutz).
Schreibende Konto-Aktionen benötigen keine zusätzliche Permission; jeder
angemeldete Nutzer verwaltet nur das eigene Postfach. Der Admin-Broadcast prüft
`system.notifications.manage` sowohl an der Route als auch erneut im Service
aus PostgreSQL; die Permission ist geschützt und im Standardbündel für `ADMIN`
enthalten. Die Admin-Seite `/admin/notifications` ist rollenbasiert
(`requireAdminSession`) und zusätzlich permissionsgebunden; der Navigationseintrag
erscheint nur mit `system.notifications.manage`. Details zum
Berechtigungssystem stehen in [`PERMISSIONS.md`](PERMISSIONS.md).

## 10. Aufbewahrung und Datenschutz

- Gespeichert werden Nutzer-ID, Kategorie, Vorlage, unkritische Parameter,
  optionaler interner Link, Les-/Archivstatus, Zeitstempel und Zustellmetadaten.
- Keine fertigen Nachrichtentexte, keine E-Mail-Adressen in
  Benachrichtigungszeilen, keine Tokens/Passwörter/Secrets in Parametern oder
  Logs. Empfänger-E-Mail/Name wird erst zur Laufzeit des Adapters aus der
  `User`-Tabelle gelesen.
- Lesen/Archivieren ist nur für den Eigentümer möglich; Admin-Statistiken sind
  aggregiert.
- Ablauf nach 90 Tagen; Löschung durch den Worker. Nutzer können Einträge
  archivieren und Kategorien/Kanäle abbestellen (außer Pflicht-In-App).
- Derzeit werden keine externen Nachrichten versendet; E-Mail, Desktop,
  Discord und Push sind Adapter-Platzhalter.

## 11. Tests und Abnahme

- Unit: `src/lib/__tests__/notifications.test.ts` (Katalog, Kanäle, Validierung),
  `src/lib/__tests__/cron-auth.test.ts` (Secret fehlt/falsch/richtig).
- API: `src/app/api/__tests__/notification-routes.test.ts` (Session-Bindung,
  Same-Origin, Rate-Limits, IDOR-404, Broadcast-Permission, Cron-Auth
  401/503/405, generischer 500, Schedule-Ausführung).
- Komponenten: `src/components/__tests__/notifications.test.tsx`.
- Integration (echtes PostgreSQL, nur `_test`-DB):
  `src/lib/__tests__/notifications.integration.test.ts` (Mehrsprachigkeit,
  Deduplizierung inkl. paralleler Aufrufe, Präferenzen/Pflicht, Kanäle,
  erfolgreiche/fehlgeschlagene Zustellung, Retry/Backoff/Maxversuche,
  Batch-Limit, leere Warteschlange, parallele Worker ohne Doppelzustellung,
  Rate-Limit, IDOR, Retention, Broadcast/Audit, Konto- und News-Integration).
- Ein dedizierter Notification-E2E-Spec existiert nicht; die Oberflächen wurden
  im Entwicklungsstand geprüft und die Komponenten sind unit-getestet.
- Migration und Contract wurden auf einer frischen und einer aufgebauten
  Testdatenbank geprüft (siehe Release-Bericht).

## 12. Offene Punkte

- E-Mail-Adapter an den Mailversand anbinden und aktivieren; danach
  Senderverzeichnis-Mails umstellen.
- Desktop-, Discord- und Push-Adapter bei Bedarf über die Registry anbinden.
- Discord-/Heartbeat-/Releases-Module existieren noch nicht; Vorlagen sind
  vorbereitet.
- Produktionsmigration, `CRON_SECRET`, Schedule-Deployment und Freigaben stehen
  aus (nur nach ausdrücklicher Freigabe).
- RSS aus Phase 3 bleibt unverändert zurückgestellt.

## Nachtrag: News-Kategorie-Präferenzen (Phase 4B)

- Tabelle `NewsCategoryNotificationPreference` (`userId`, `categoryId`, `enabled`,
  Unique je Paar, Cascade). Fehlende Zeile = Kategorie benachrichtigt.
- Die globale Präferenz `NEWS` bleibt der Hauptschalter. Die neuen Einstellungen
  sind optionale Opt-outs je aktiver News-Kategorie und ändern die
  Pflicht-/Kanalregeln nicht.
- `getNotificationPreferences(userId, locale)` liefert `newsCategories`
  (lokalisierter Name, Icon, Farbe, `enabled`); `updateNotificationPreferences`
  akzeptiert `newsCategories` und schreibt Änderungen ins Audit-Log.
- `filterRecipientsForNewsCategory` entfernt Empfänger mit `enabled=false` vor
  `notifyMany`; `announceNewsPublished` (Publish und Scheduler) übergibt die
  `categoryId` des Artikels.
- Einstellungsseite `/account/notifications/settings` zeigt die Kategorie-
  Auswahl; die API `/api/account/notifications/preferences` unterstützt
  `newsCategories` und optional `locale` abwärtskompatibel.
