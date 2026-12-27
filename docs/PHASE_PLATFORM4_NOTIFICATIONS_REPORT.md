# Abschlussbericht Phase 4 – Globales Notification-System

Stand: 18. Dezember 2026 · Umgebung: lokale Entwicklungsumgebung (temporäre
PostgreSQL-18-Instanz auf `127.0.0.1:5434`, Test-DB `webradio_test`).
**Keine Produktionsmigration, kein Produktionsdeployment, kein Commit/Push.**

## Ergebnis

Phase 4 ist in der Entwicklungsumgebung vollständig umgesetzt und getestet.
Alle Module verwenden einen zentralen Notification-Service; es gibt keine
unabhängigen Benachrichtigungssysteme. Zuerst wird der In-App-Kanal bedient;
E-Mail, Desktop-App, Discord und Push sind über dieselbe Schnittstelle
architektonisch vorbereitet und standardmäßig deaktiviert.

## 1. Architektur und Kernmodule

- `src/lib/notifications/catalog.ts` – zentraler Katalog:
  - Kategorien: `ACCOUNT`, `SECURITY`, `NEWS`, `RELEASES`, `STORE`, `DEVELOPER`,
    `MODERATION`, `DISCORD`, `HEARTBEAT`, `SYSTEM` (erweiterbar).
  - Prioritäten: `INFO`, `SUCCESS`, `WARNING`, `CRITICAL`.
  - Kanäle: `IN_APP`, `EMAIL`, `DESKTOP`, `DISCORD`, `PUSH`.
  - Vorlagen mit fester Kategorie/Priorität und `mandatory`-Kennzeichnung;
    Texte liegen in allen 7 Locales unter `notifications.templates.*`.
  - Retention 90 Tage, Seitengröße 20 (max. 50), externes Rate-Limit
    10 Zustellungen pro Nutzer/Kategorie/Stunde, max. 5 Versuche,
    Backoff 1/5/30/120/360 Minuten.
- `src/lib/notifications/channels.ts` – Adapter-Interface
  (`send(delivery) → SENT | RETRY | FAILED | SKIPPED`), Registry und Built-ins.
  `IN_APP` ist verfügbar; die externen Kanäle sind registrierbar, aber aktuell
  `available: false` und liefern `SKIPPED / CHANNEL_NOT_AVAILABLE`.
- `src/lib/notifications/service.ts` – zentrale Schnittstelle:
  `notify`, `notifyMany`, `notifySafely`, `sendSystemAnnouncement`,
  `listNotifications`, `getUnreadNotificationCount`,
  `markNotificationRead`, `markNotificationArchived`,
  `markAllNotificationsRead`, `getNotificationPreferences`,
  `updateNotificationPreferences`, `purgeExpiredNotifications`,
  `getNotificationAdminStats`, `getNotificationDeliveriesForUser`.
- `src/lib/notifications/worker.ts` – Worker für fällige externe Zustellungen
  mit Row-Lock/Lease, Retry/Backoff, Maximalversuchen und Bereinigung.

### Verhalten im Detail

- **Idempotenz/Dedupe:** Unique `[userId, dedupeKey]`; Vorabprüfung und
  Race-Fallback bei parallelen Aufrufen. Doppelte Auslösung erzeugt keinen
  zweiten Eintrag. `notifyMany` dedupliziert pro Empfänger.
- **Mehrsprachigkeit:** Gespeichert werden `templateKey` und unkritische
  Parameter, keine fertigen Texte. Titel/Text werden erst beim Lesen in der
  Lesersprache gerendert; fehlende Werte fallen auf Deutsch zurück.
- **Sensible Daten:** Parameter mit verbotenen Schlüsselbegriffen (u. a.
  Passwort, Secret, Token, E-Mail) werden abgelehnt; Werte sind längenbegrenzt.
  Links müssen relative interne Pfade sein; absolute, protokollrelative und
  `javascript:`-Links werden abgelehnt. Es werden keine Secrets/Tokens
  gespeichert oder geloggt.
- **Einstellungen:** Kategorie × Kanal, Standard In-App an und extern aus.
  Pflichtkategorien (`SECURITY`, `ACCOUNT`-Sperren, `MODERATION`-Warnungen/
  Entfernungen, `radio.suspended`) bleiben In-App immer aktiv (`locked`).
  Nicht verfügbare externe Kanäle können nicht aktiviert werden.
- **Externe Zustellung:** Eigene `NotificationDelivery`-Zeile je Kanal mit
  Status (`PENDING`, `SENT`, `FAILED`, `RETRY`, `SKIPPED`), Versuchen,
  Fehlercode, Zeitpunkt und `nextAttemptAt`. Fehler oder nicht verfügbare
  Kanäle blockieren In-App nicht. Rate-Limit-Überschreitung wird als
  `SKIPPED / RATE_LIMITED` protokolliert.
- **Retention:** `expiresAt` standardmäßig +90 Tage; abgelaufene Einträge
  werden ausgeblendet und per Cron/Schedule samt Zustellungen gelöscht.
- **Berechtigungen:** Konto-Endpunkte nutzen ausschließlich die Session-ID
  (kein `userId` vom Client) und liefern für fremde IDs 404. Broadcast nutzt
  die bestehende Permission `system.notifications.manage`; keine neuen
  Permissions (Katalog unverändert 48). Admin-Statistik ist anonym/aggregiert,
  Admin sieht keine fremden Postfächer.

## 2. Datenmodell und Migration

- `prisma/contract.prisma` erweitert um die Enums `NotificationCategory`,
  `NotificationPriority`, `NotificationChannel`, `NotificationDeliveryStatus`
  sowie die Modelle `Notification`, `NotificationDelivery`,
  `NotificationPreference` einschließlich User-Relationen, Indizes und
  Unique-Constraints; `prisma/contract.json`/`contract.d.ts` neu erzeugt.
- Migration: `migrations/app/20261218T1822_platform_notifications`
  (from `a4c81a81…` → to `0793812eed8b7da0d5eab5b0f6344b5a8d2da1152a90b02e5a57ce4fa14364f7`).
- Angewendet ausschließlich auf der separaten Test-DB `webradio_test` in der
  temporären lokalen PostgreSQL-Instanz (mit `DB_EXPECT_FINGERPRINT`-Prüfung);
  keine Seeds, keine Produktionsdatenbank.
- `db verify --strict` grün: Contract-Storage-Hash
  `0793812eed8b7da0d5eab5b0f6344b5a8d2da1152a90b02e5a57ce4fa14364f7`,
  Profil-Hash `3916f444a8a17ad749191acf9e08dad97d1a327b88c2f1d45d12f240296aa8b2`.
  Die Test-DB enthielt weiterhin den bestehenden Legacy-Artikel
  `legacy-news-upgrade`; Phase-4-Testdaten wurden danach entfernt.

## 3. API-Routen

- `GET /api/account/notifications` – Liste mit Kategorie-/Statusfilter,
  Cursor-Pagination, Suche eingeschränkt auf eigene Einträge; Antwort enthält
  `notifications`, `nextCursor`, `unreadCount`, `total`.
- `GET /api/account/notifications/unread-count` – Zähler für die Glocke.
- `POST /api/account/notifications/[id]/read` – einzeln als gelesen markieren.
- `POST /api/account/notifications/read-all` – alle aktiven Einträge als
  gelesen markieren.
- `POST /api/account/notifications/[id]/archive` – archivieren.
- `GET`/`PATCH /api/account/notifications/preferences` – Einstellungen lesen/
  speichern (Zod-Validierung, Same-Origin, Rate-Limit).
- `POST /api/admin/notifications/broadcast` – Systemmitteilung an `ALL`,
  `ROLE` oder `PERMISSION`; Guard mit Same-Origin, Rate-Limit
  `notificationBroadcast` und Permission `system.notifications.manage`.
- `POST /api/cron/notifications` – portabler Maintenance-Trigger mit
  `CRON_SECRET`; Antwort enthält nur Zähler.
- `POST /api/schedules/notifications` – privater Vercel-Schedule; in
  `vercel.json` als `notifications-worker` (`*/30 * * * *`) eingetragen.

Alle Konto-Endpunkte sind `Cache-Control: no-store`, Same-Origin-geschützt und
pro Konto limitiert (`notificationRead`, `notificationPreference`).

## 4. Benutzeroberfläche

- **Glocke:** `NotificationBell` in der Hauptnavigation (Desktop und mobil) mit
  ungelesenem Zähler (ab 100 „99+“), Polling alle 60 s, Aktualisierung bei
  Fokus und bei Inbox-Aktionen über das Event `notifications:changed`.
- **Seite `/account/notifications`:** Übersicht, Status-Tabs (Alle, Ungelesen,
  Gelesen, Archiviert), Kategorienfilter, Prioritätskennzeichnung, Pflicht-
  Badge, Gruppierung Heute/Gestern/Früher in Europe/Berlin, Zeitangaben,
  Öffnen-Link, einzeln/alle als gelesen, archivieren, Mehr laden, Fehler-/
  Retry-Zustand, leere Zustände.
- **Einstellungen `/account/notifications/settings`:** Matrix Kategorie ×
  Kanal, gesperrte Pflicht-In-App-Zellen, nicht verfügbare externe Kanäle
  deaktiviert mit „In Vorbereitung“, Speichern/Fehlerstatus.
- **Admin `/admin/notifications`:** anonyme Statistik, Broadcast-Formular,
  Zustellstatus je Kanal, Vorlagenkatalog; nur mit `system.notifications.manage`.
- **Navigation:** Eintrag in Kontonavigation/Account-Layout und Admin-Layout
  (nur mit Permission), Glocke zusätzlich im mobilen Menükopf.
- i18n: alle neuen Schlüssel in `de, en, nl, fr, es, it, pl`; Paritätstests
  grün.

## 5. Integration in bestehende Module

| Modul | Auslöser / Vorlage | Datei(en) |
|---|---|---|
| Konto/Sicherheit | Passwort geändert, E-Mail geändert, Passwort-Reset abgeschlossen, Konto gesperrt/entsperrt (Pflicht) | `src/app/api/account/password/route.ts`, `src/app/api/account/profile/route.ts`, `src/lib/account-service.ts`, `src/lib/account-suspension.ts` |
| News | Veröffentlichung/geplanter Versand: `news.published` an aktive Nutzer außer Autor, Opt-out beachtet, Dedupe `news:published:<id>` | `src/lib/news-service.ts` |
| Store | Review-Entscheidungen (`store.approved/rejected/changes_requested`) und Takedown (`store.removed`) | `src/lib/developer-catalog-service.ts`, `src/lib/catalog-moderation-service.ts` |
| Entwicklerportal | Antragsentscheidungen (`developer.application_approved/rejected`) | `src/lib/developer-application-service.ts` |
| Moderation | Meldungsentscheidungen (`moderation.report_dismissed/report_resolved`, Warnung/Entfernung) | `src/lib/report-service.ts` |
| Senderverzeichnis | Moderationsentscheidungen (`radio.approved/rejected/suspended/suspension_lifted/info_requested/status_changed`) | `src/lib/radio-stations/service.ts` |
| Administration | System-Broadcast (`system.announcement`), Audit `SYSTEM_NOTIFICATION_SENT` | Admin-Seite/Action, Service |
| Discord/Heartbeat/Releases | Kategorien und Vorlagen `discord.linked`, `heartbeat.alert`, `releases.published` vorbereitet; keine aktiven Module vorhanden | `catalog.ts`, i18n |

Die bestehende transaktionale E-Mail-Hilfe des Senderverzeichnisses bleibt
vorerst bestehen (siehe offene Punkte).

## 6. Tests und Prüfungen

- **Unit-Tests:** `src/lib/__tests__/notifications.test.ts` (7 Tests):
  Kategorien/Kanäle/Prioritäten, Pflichtmarkierungen, Defaults, Retention/
  Backoff, Channel-Registry, sichere Links/Template-Prüfung.
- **UI-Komponententests:** `src/components/__tests__/notifications.test.tsx`
  (6 Tests): Glocke/Badge/Event, Gruppierung/Priorität/Pflicht-Badge, Gelesen/
  Archivieren, Filter/Fehlerzustand, Einstellungsmatrix inkl. gesperrter und
  nicht verfügbarer Zellen.
- **API-Tests:** `src/app/api/__tests__/notification-routes.test.ts` (20 Tests):
  Session-Bindung, Same-Origin, Rate-Limit, Filter, IDOR-404, Validierung,
  Broadcast-Permission, Cron-/Schedule-Autorisierung.
- **Integrationstests (echtes PostgreSQL):**
  `src/lib/__tests__/notifications.integration.test.ts` (14 Tests):
  Erzeugen/Rendern in DE/EN, Dedupe sequenziell und parallel, Mandatory-Bypass,
  Kanal-Opt-in, `SKIPPED` bei nicht verfügbarem Kanal, Retry/Backoff/Maxversuche,
  Adapter-Exception, Rate-Limit, ungelesen/lesen/alle/archivieren/Filter/Cursor/
  IDOR, Link-/Param-Validierung, Retention-Cleanup, Broadcast-Permission/Audit,
  `notifyMany`, Konto-Sperre/Entsperrung, News-Veröffentlichung mit Autor-
  Ausschluss, Opt-out und Dedupe.
- **Gesamtläufe:**
  - `npx tsc --noEmit` grün.
  - `npm run lint`: 0 Fehler, 12 bestehende Warnungen (u. a. `<img>`).
  - `npm test`: 105 Suites, 1207 Tests grün.
  - `TEST_DATABASE_URL=… npm run test:integration`: 15 Suites bestanden,
    1 Suite übersprungen, 230 Tests bestanden, 6 übersprungen.
  - `db verify --strict`: grün (siehe Abschnitt 2).
- **Browserprüfung (Playwright, Dev-Server auf `127.0.0.1:3100`, Test-DB):**
  grün ohne Page-Errors/Console-Errors – Login, Glocke mit Zähler, Seite mit
  Gruppierung Heute/Gestern/Früher, Pflicht-Badge, Kategorie-Filter,
  „Als gelesen markieren“, „Alle als gelesen markieren“, Archivieren,
  Archiv-Tab, Einstellungen (gesperrte Pflichtzelle, deaktivierte externe
  Kanäle, Speichern + Persistenz nach Reload), mobiles Layout 390×844 ohne
  horizontales Überlaufen mit Glocke und Menü, Admin-Broadcast an Rolle `USER`
  inkl. Erfolgsmeldung und Sichtbarkeit im Nutzer-Postfach. Screenshots wurden
  nur temporär außerhalb des Projekts erzeugt und danach gelöscht.
- Testdaten (Browser-Nutzer/Admin, Benachrichtigungen, Rate-Limit-Buckets)
  wurden aus der Test-DB entfernt.

## 7. Offene Punkte

1. **E-Mail-Adapter:** Der zentrale E-Mail-Kanal ist nur als Schnittstelle/
   Registry vorbereitet. Die Anbindung an den Mailversand (Phase 5) und die
   Aktivierung (`available: true`) stehen aus; bis dahin werden E-Mail-
   Zustellungen als `SKIPPED / CHANNEL_NOT_AVAILABLE` protokolliert.
2. **Senderverzeichnis-Mails:** Die bestehende E-Mail-Hilfe für Sender-
   Moderationsentscheidungen bleibt unverändert; die Umstellung auf den
   zentralen E-Mail-Kanal ist nach Aktivierung des Adapters vorgesehen.
3. **Desktop/Discord/Push:** Desktop-Anwendung (Phase 6), Discord (Phase 7/8)
   und Push sind architektonisch vorbereitet, aber nicht als Adapter aktiv.
   Discord-/Heartbeat-/Releases-Vorlagen warten auf die jeweiligen Module.
4. **Admin-Broadcast-Zielgruppen:** `ALL`/`ROLE`/`PERMISSION` sind umgesetzt;
   eine separate Vorlagen-/Einstellungsverwaltung über den Katalog hinaus ist
   nicht Teil dieser Phase.
5. **Produktivbetrieb:** Produktionsmigration, Setzen von `CRON_SECRET`,
   Schedule-Deployment und Freigabe der externen Kanäle sind offen und nur
   nach ausdrücklicher Freigabe vorgesehen.
6. **Unverändert aus Phase 3:** RSS bleibt zurückgestellt; die Volltext-Idee
   und bestehende Suchverfahren wurden nicht geändert.

## 8. Geänderte/neue Dateien (Phase 4, Auszug)

- Schema/Migration: `prisma/contract.prisma`, `prisma/contract.json`,
  `prisma/contract.d.ts`, `migrations/app/20261218T1822_platform_notifications/`.
- Service/Katalog: `src/lib/notifications/{catalog,channels,service,worker}.ts`.
- API: `src/app/api/account/notifications/**`,
  `src/app/api/admin/notifications/broadcast/route.ts`,
  `src/app/api/cron/notifications/route.ts`,
  `src/app/api/schedules/notifications/route.ts`, `vercel.json`.
- UI: `src/components/notifications/{NotificationBell,NotificationsCenter,NotificationPreferencesForm}.tsx`,
  `src/app/[locale]/(account)/account/notifications/**`,
  `src/app/[locale]/(admin)/admin/notifications/page.tsx`.
- Integrationen: `src/lib/news-service.ts`, `src/lib/report-service.ts`,
  `src/lib/radio-stations/service.ts`, `src/lib/account-service.ts`,
  `src/lib/account-suspension.ts`, `src/lib/developer-catalog-service.ts`,
  `src/lib/catalog-moderation-service.ts`, `src/lib/developer-application-service.ts`,
  `src/app/api/account/{password,profile}/route.ts`,
  `src/app/[locale]/(admin)/admin/actions.ts`.
- Navigation/i18n/Rate-Limit: `Header.tsx`, `MobileMenu.tsx`, `icons.tsx`,
  `roles.ts`, Account-/Admin-Layout, `src/i18n/messages/*.json` (7 Sprachen),
  `src/lib/rate-limit.ts`.
- Dokumentation: `docs/architecture/NOTIFICATIONS.md`, `ROADMAP.md`,
  `docs/roadmap/webradio-cloud-platform-roadmap.md`,
  `docs/roadmap/WORK_PACKAGES.md`, dieser Bericht.

**Keine Produktionsmigration, kein Produktionsdeployment, kein Commit/Push.**
Die nächste Phase beginnt erst nach Prüfung dieses Berichts.
