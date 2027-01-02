# Architektur: Globales Rollen- und Berechtigungssystem

Stand: 27. Dezember 2026 · Status: **Phase 1B auf isoliertem Branch umgesetzt,
nicht gemergt/deployed** · Abschlussbericht Phase 2:
[`../PHASE_PLATFORM2_PERMISSIONS_REPORT.md`](../PHASE_PLATFORM2_PERMISSIONS_REPORT.md)

> **Phase 1B (Stand 27. Dezember 2026):** Die Abschnitte 1–9 dokumentieren den
> Ausgangsstand vor Phase 1B. Wo sie Phase 1B widersprechen (insbesondere
> geschützte Rechte für `ADMIN`, Rollenverwaltung, Seiten-Guards und
> Session-Widerruf), gilt Abschnitt 10.

> Hinweis: Die Produktionsmigration und das Produktionsdeployment sind **nicht**
> erfolgt und bleiben bis zur ausdrücklichen Freigabe offen.
>
> Release-Abgrenzung (Stand 19. Dezember 2026): Der Kern des Berechtigungssystems
> (`permissions.ts`, `permission-service.ts`, Migration `20261218T1707_platform_permissions`,
> Prüfungen in Services/Routen) ist mit `ea27239` committed. Die Admin-Oberfläche
> für Rollenbündel und Nutzer-Overrides (`/admin/roles`,
> `UserPermissionOverrides`, zugehörige API-Routen und Tests) liegt weiterhin
> ausschließlich im Working Tree und ist nicht Teil des Notification-Commits.

## 1. Ziel und Bestand

Die Rollenhierarchie `USER < DEVELOPER < ADMIN < SYSTEM_ADMIN` (`ROLE_RANK` in
`src/lib/roles.ts`) bleibt erhalten und wurde nicht ersetzt. Zusätzlich prüft
ein granulares Permission-System alle Berechtigungen serverseitig aus
PostgreSQL. Bestehende Nutzerrechte bleiben vollständig erhalten: `ADMIN` hält
im Standardbündel alle 46 Katalog-Berechtigungen, `SYSTEM_ADMIN` hält implizit
immer alle Rechte, `DEVELOPER` behält seine vier Portal-Rechte, `USER` startet
ohne Zusatzrechte.

## 2. Berechtigungskatalog (48 Berechtigungen; Phase 2 = 46, Phase 4B ergänzt `news.submit`/`news.review`)

Quelle: `src/lib/permissions.ts` (DB-frei, auch von Migration und Tests genutzt).

| Modul | Berechtigungen |
|---|---|
| Benutzer (`users`) | `users.view`, `users.manage`, `users.suspend`, `users.delete`, `users.verify_email` |
| Rollen (`roles`) | `roles.view`, `roles.manage` (geschützt), `roles.assign`, `roles.revoke` |
| News (`news`) | `news.view`, `news.create`, `news.edit_own`, `news.edit_any`, `news.publish`, `news.archive`, `news.categories.manage`, `news.media.manage` |
| Store (`store`) | `store.view`, `store.manage`, `store.moderate`, `store.publish` |
| Entwicklerportal (`developer`) | `developer.view`, `developer.manage`, `developer.publish` |
| System (`system`) | `system.settings.manage` (geschützt), `system.audit.view`, `system.notifications.manage` (geschützt), `system.translations.manage`, `system.legal.manage`, `system.custom_links.manage` |
| Heartbeat (`heartbeat`) | `heartbeat.view`, `heartbeat.manage` (geschützt) |
| Discord (`discord`) | `discord.integration.manage`, `discord.accounts.view`, `discord.bot.manage` (geschützt) |
| Moderation (`moderation`) | `moderation.view`, `moderation.decide` |
| Meldungen (`reports`) | `reports.view`, `reports.manage` |
| Senderverzeichnis (`radio_stations`) | `radio_stations.view`, `radio_stations.moderate` |
| Partner (`partners`) | `partners.view`, `partners.manage` |
| Werbung (`advertising`) | `advertising.view`, `advertising.manage` |
| Analytics (`analytics`) | `analytics.view` |

Geschützte Berechtigungen (`protected: true`) sind
`roles.manage`, `system.settings.manage`, `system.notifications.manage`,
`heartbeat.manage` und `discord.bot.manage`. Sie können nur von `SYSTEM_ADMIN`
geändert (erteilt/entzogen) werden. `ADMIN` hält sie weiterhin über das
Standardbündel, damit keine bisherige Admin-Funktion verloren geht.

Neue Module ergänzen ihren Schlüssel in `PERMISSION_DEFINITIONS` und erhalten
eine additive Migration mit `INSERT ... ON CONFLICT ("key") DO NOTHING` sowie
die nötigen Bündel-Zeilen.

## 3. Datenmodell

- `Permission`: `id`, `key` (unique), `module`, `description`, `protected`, `createdAt`.
- `RolePermission`: `id`, `role` (Text mit CHECK auf die vier Rollen), `permissionId` (FK, Cascade), `createdAt`; unique `(role, permissionId)`.
- `UserPermissionOverride`: `id`, `userId` (FK, Cascade), `permissionId` (FK, Cascade), `effect` (`GRANT`/`DENY`), `reason`, `grantedById`, `expiresAt?`, `createdAt`, `updatedAt`; unique `(userId, permissionId)`.
- Keine Änderung an bestehenden Tabellen oder Spalten (nur die neue Rückrelation im Contract).
- Audit-Einträge im bestehenden `AuditLog`: `ROLE_PERMISSION_CHANGED` und `USER_PERMISSION_CHANGED`, Details als JSON (Ziel, Recht, Vorher/Nachher, Grund, Ablauf), ohne Secrets.

### Migration und Rückbau

Migration `migrations/app/20261218T1707_platform_permissions/`:
- 15 additive Schema-Operationen (3 Tabellen, 3 Unique-Indizes, 6 Indizes, 3 FKs),
- 2 Daten-Operationen (Katalog-Seed und Standardbündel, idempotent via `ON CONFLICT DO NOTHING`).

Getestet auf einer frischen lokalen PostgreSQL-DB: alle 23 Migrationen liefen
durch, `db verify --strict` bestätigte Marker und Schema, danach 46
`Permission`-Zeilen, `ADMIN` = 46, `DEVELOPER` = 4, `USER` = 0.

Rückbau-SQL (nur die drei neuen Tabellen; bestehende Daten bleiben unberührt):

```sql
DROP TABLE IF EXISTS "public"."UserPermissionOverride";
DROP TABLE IF EXISTS "public"."RolePermission";
DROP TABLE IF EXISTS "public"."Permission";
```

Getestet in einer Wegwerf-DB: vor dem Rückbau 71 Tabellen (68 + 3), ein
Bestandskonto blieb mit Rolle `ADMIN` erhalten; nach dem Rückbau 68 Tabellen,
das Konto unverändert vorhanden, die drei neuen Tabellen entfernt.

## 4. Auflösung und Prüfung

Effektive Rechte (`src/lib/permissions.ts` + `src/lib/permission-service.ts`):

- `SYSTEM_ADMIN` → immer alle Katalog-Berechtigungen (nicht aussperrbar).
- sonst → Rollenbündel `RolePermission` + aktive `GRANT`-Overrides − aktive
  `DENY`-Overrides; `DENY` gewinnt; abgelaufene Overrides (`expiresAt <= jetzt`)
  werden ignoriert.

Alle Prüfungen lesen die effektiven Rechte live aus PostgreSQL; nichts wird aus
JWT, Cookie oder Client übernommen. Zentrale Helfer:

- `requirePermissionSession(key)` / `requireAnyPermissionSession(keys)` in `src/lib/server-auth.ts` für Seiten, Server Actions und Route Handler.
- `requireAdminSession(key?)`, `requireDeveloperSession(key?)`, `requireRoleSession(role)` bleiben kompatibel (Rollenprüfung wie bisher, optional zusätzlich Permission).
- `assertPermission(user, key)`, `hasPermission(user, key)`, `assertAnyPermission` im Service.
- `authorizeAdminMutation(request, scope?, permission?)` (`src/lib/admin-api.ts`), `authorizeDeveloperMutation(request, permission = 'developer.manage')` (`src/lib/developer-api.ts`), `requireAdminActor(permission = 'radio_stations.view')` (`src/lib/radio-stations/api.ts`).

## 5. Schutzregeln (im Service, in der Transaktion erneut geprüft)

- `SYSTEM_ADMIN`-Rollenbündel ist unveränderlich; `SYSTEM_ADMIN`-Konten sind nicht per Override änderbar.
- Ein Nutzer kann die eigenen Berechtigungen nicht ändern.
- Geschützte Berechtigungen nur durch `SYSTEM_ADMIN` (Rolle aus DB).
- Akteur braucht verifizierte E-Mail-Adresse und die passende Berechtigung: `roles.manage` für Bündel, `roles.assign` für GRANT, `roles.revoke` für DENY/NONE.
- Grund ist Pflicht (3–500 Zeichen); Ablaufdatum muss in der Zukunft liegen.
- Jede Änderung läuft in einer Transaktion mit `lockPrivilegedUsers(tx)` (gleiche Sperre wie `changeUserRole`), liest die Akteursrechte neu und schreibt genau einen Audit-Eintrag. Wiederholte no-op-Änderungen erzeugen keinen Eintrag.
- Bestehender Schutz des letzten Systemadministrators (`src/lib/system-admin.ts`, `changeUserRole`) bleibt unverändert wirksam.

## 6. Umgestellte Routen, Aktionen und UI

Admin-API (jeweils Permission statt reiner Rollenprüfung):
- Benutzer: `GET /api/admin/users` und `/[id]` → `users.view`; `users/role` → `roles.assign`; `users/verify-email` und `/[id]/verify-email` → `users.verify_email`.
- Audit: `GET /api/admin/audit-logs` → `system.audit.view`.
- Moderation: `GET` → `moderation.view`, `POST decision` → `moderation.decide`.
- News: Liste/Abruf → `news.view`; Anlegen → `news.create`; Bearbeiten → `news.edit_any`; PATCH (Veröffentlichung/Planung) → `news.publish`; Löschen → `news.edit_any`; Medien → `news.view`/`news.media.manage`.
- Partner: GET → `partners.view`, Mutationen → `partners.manage`.
- Werbung: GET → `advertising.view`, Mutationen → `advertising.manage`.
- Senderverzeichnis: GET → `radio_stations.view`, Mutationen → `radio_stations.moderate`.
- Datenquellen: GET → `analytics.view`, Mutationen → `system.settings.manage`.
- Analytics-Sync und Download-Sync: `analytics.view` (Cron-Pfad bei Download-Sync bleibt erhalten); Custom-Links: `system.custom_links.manage`.
- Developer-API: GET-Routen → `developer.view`, Mutationen → `developer.manage`.

Server Actions (`src/app/[locale]/(admin)/admin/actions.ts`): Rollenwechsel
`roles.assign`, Sperren/Entsperren `users.suspend`, E-Mail-Verifizierung
`users.verify_email`, Moderation `moderation.decide`, Meldungen `reports.manage`,
Entwickleranträge `developer.manage`, Rechtstexte `system.legal.manage`, News
`news.create`/`news.edit_any`/`news.publish`/`news.media.manage`, neue Aktionen
`updateRolePermissionAction` (`roles.manage`) und
`setUserPermissionOverrideAction` (Service prüft `roles.assign`/`roles.revoke`).

Neue Verwaltung:
- `GET /api/admin/roles` (`roles.view`) liefert Katalog und Matrix; `PATCH /api/admin/roles` (`roles.manage`) ändert ein Bündel (Same-Origin, Rate-Limit, Grund).
- `GET /api/admin/users/[id]/permissions` (`users.view` oder `roles.view`) liefert Overrides und effektive Rechte; `PUT` setzt `GRANT`/`DENY`/`NONE` (`roles.assign` bzw. `roles.revoke`).
- Seite `/admin/roles`: Matrix Module × Rechte × Rollen, Schutzmarkierung, Bündeländerung mit Grund; `SYSTEM_ADMIN`-Spalte statisch „immer“; Nav-Eintrag nur bei `roles.view`.
- Nutzerdetail `/admin/users/[id]`: Overrides-Liste, Formular (Recht, Wirkung, Ablauf optional, Grund), effektive Rechteanzahl; gesperrt für SYSTEM_ADMIN-Ziel und Selbstbearbeitung.

Seiten und Admin-Layout behalten die bestehende Rollenprüfung (`ADMIN`), damit
die bisherige Zugangslogik nicht aufgeweicht wird; die API/Service-Schicht
prüft zusätzlich granular.

## 7. Tests

- Unit `src/lib/__tests__/permissions.test.ts`: Katalog eindeutig, Module, Standardbündel, geschützte Rechte, Auflösung (SYSTEM_ADMIN, GRANT, DENY, Ablauf, unbekannte Schlüssel), `canActorModifyPermission`.
- Sicherheit `src/app/api/__tests__/permissions-routes.test.ts`: 403 ohne Recht, Same-Origin-Schutz, Pflicht-Grund, `SYSTEM_ADMIN` nicht als Bündel änderbar, `roles.assign` vs. `roles.revoke` bei Overrides, 404 bei unbekanntem Nutzer, 403-Mapping der Service-Schutzfehler.
- Integration `src/lib/__tests__/permissions.integration.test.ts` (lokale `_test`-DB): Seed-Vollständigkeit, Bestandsrechte, Bündeländerung mit genau einem Audit-Eintrag, No-op ohne Audit, SYSTEM_ADMIN-Bündel unveränderlich, geschützte Rechte nur für SYSTEM_ADMIN, Pflichtfelder, verifizierte E-Mail, Override-Zyklus GRANT/DENY/NONE, abgelaufene Overrides, Selbst- und SYSTEM_ADMIN-Schutz, DENY schlägt Rollenbündel.
- Bestehende Rollen-/Auth-/Routen-Tests bleiben grün (Mocks für die neuen Guard-Aufrufe angepasst).

## 8. Geplante Module/Rechte (noch nicht implementiert)

Für die nächsten Phasen vorgesehen; der aktuelle Katalog und die Migrationen
bleiben unverändert, bis die jeweilige Phase freigegeben und umgesetzt wird:

- **Phase 6 (Desktop-Verknüpfung):** Benutzer verwalten eigene Geräte ohne
  zusätzliche Permission. Keine Admin-Einsicht in fremde Geräte in Phase 6;
  falls später nötig, nur mit eigener Permission und Audit.
- **Phase 7 (MFA):** Modul `mfa` mit `mfa.policy.manage` (geschützt, nur
  `SYSTEM_ADMIN`: rollenbasierte MFA-Pflicht/Richtlinien verwalten) und
  `mfa.recovery.reset` (supportgestützter Reset mit Pflichtgrund, Audit und
  Pflichtbenachrichtigung). Eigene MFA-Verwaltung benötigt keine Permission.
- **Phase 8 (Discord OAuth2):** nutzt die vorhandenen
  `discord.integration.manage`, `discord.accounts.view`, `discord.bot.manage`;
  keine neuen Rechte für die reine Kontoverknüpfung nötig.
- **Phase 9 (Bot):** `discord.bot.manage` bleibt das geschützte Verwaltungsrecht.
- Neue Module/Rechte werden additiv in `PERMISSION_DEFINITIONS`, per Migration
  (`INSERT ... ON CONFLICT DO NOTHING`) und Rollen-Bündel ergänzt; bestehende
  Rechte bleiben erhalten. `ADMIN` erhält neue Standardrechte nur, soweit die
  bisherige Funktion erhalten bleibt; geschützte Rechte bleiben `SYSTEM_ADMIN`.

## 9. Offene Punkte / bewusst zurückgestellt

- Produktionsmigration und Produktionsdeployment (nur mit Freigabe).
- Eigene benutzerdefinierte Rollen (das Modell unterstützt aktuell die vier bestehenden Rollen; Erweiterung nur additiv).
- Feingranulare Rechte auf Seitenebene und für einzelne Aktionen innerhalb von `PATCH /api/admin/news/[id]` (dort gilt `news.publish`; Archivierung teilt sich den Endpunkt).
- Vollständige Zuordnung jeder Admin-Seite zu Leserechten (Seiten bleiben rollenbasiert, API granular).
- Nebenläufigkeitstest „letzter Systemadmin“ über den bestehenden Rollenwechsel hinaus (Schutz unverändert vorhanden).

## 10. Phase 1B: Rechte-Härtung, Reauth, Sessions und CSRF

Umgesetzt auf dem isolierten Branch `feature/phase1b-rbac`; keine
Schemaänderung und keine neue Migration. Bestehende Rollen- und Override-Daten
werden nicht automatisch verändert; unzulässige Altzuweisungen werden bei der
Auflösung neutralisiert.

### 10.1 Erlaubte Rollenrechte und Filter

- `SYSTEM_ADMIN` hält alle Katalogrechte. Exklusiv für `SYSTEM_ADMIN` sind
  `roles.manage`, `system.settings.manage`, `heartbeat.manage` und
  `discord.bot.manage`; `system.audit.view` bleibt für `ADMIN` lesbar.
- `USER`: `news.*` und `store.view`. `DEVELOPER`: `developer.*`, `news.*` und
  `store.view`. `ADMIN`: alle Katalogrechte außer den vier exklusiven Rechten.
- `resolveEffectivePermissions` (`src/lib/permission-resolver.ts`) filtert
  Rollenbündel und Overrides gegen diese Allowlists. Ein `DENY` gewinnt weiterhin;
  ein `GRANT` kann ein für die Rolle verbotenes Recht nicht wirksam machen.
  `SYSTEM_ADMIN` kann alle zulässigen Rollen und Rechte verwalten.

### 10.2 Rollen-, Konto- und Developer-Prüfungen im Service

- `ADMIN` darf `USER` und `DEVELOPER` verwalten, aber keine `ADMIN`- oder
  `SYSTEM_ADMIN`-Konten hochstufen, herabstufen, sperren, entsperren oder manuell
  verifizieren; diese Aktionen sind `SYSTEM_ADMIN` vorbehalten.
- Rollen-Bündel: `ADMIN` verwaltet nur die Bündel von `USER`/`DEVELOPER`, nur mit
  eigenem Recht (`roles.assign`/`roles.revoke`) und nur innerhalb der Allowlist des
  Zielrangs. Das eigene Bündel, das `SYSTEM_ADMIN`-Bündel und `roles.manage`
  bleiben unveränderbar.
- `ADMIN`-Konten können nur von `SYSTEM_ADMIN` geändert werden; `changeUserRole`
  verhindert Selbstprivilegierung und die Vergabe von `SYSTEM_ADMIN` über die
  normale Rollenverwaltung. Mehrere `SYSTEM_ADMIN` sind zulässig; der letzte
  `SYSTEM_ADMIN` und der letzte `ADMIN` sind geschützt.
- Moderations-, Meldungs- und Developer-Pfade prüfen dieselben Regeln
  serverseitig in `account-service`, `account-suspension`, `report-service`,
  `developer-application-service`, `developer-catalog-service` und
  `catalog-moderation-service`.

### 10.3 Reauth, Session-Widerruf und Recovery

- Kritische Änderungen (`changeUserRole`, `setRolePermission`,
  `setUserPermissionOverride`, Rollenfreigabe von Developer-Anträgen) verlangen
  ein gültiges Reauth (`src/lib/reauth.ts`), gebunden an die aktuelle
  DB-Session; Session-Widerruf macht das Reauth ungültig.
- Rollenwechsel widerrufen alle DB-Sessions und Desktop-Sessions des Kontos in
  derselben Transaktion (`revokeAllDesktopInTransaction`,
  `src/lib/desktop/revocation-core.ts`); Fehler rollen vollständig zurück.
- Der Recovery-Transfer (`src/lib/system-admin.ts`,
  `applySystemAdminRecoveryInTransaction`) ist ein atomarer Tausch alter gegen
  neuer `SYSTEM_ADMIN`, prüft alte und neue Rolle explizit, widerruft die
  Sessions beider Konten, protokolliert ohne Bestätigungsphrase und sperrt gegen
  veraltete Bootstrap-Sessions.

### 10.4 CSRF/Origin, Sperrreihenfolge und Audit

- Cookie-authentifizierte Mutationen prüfen `isStrictSameOriginRequest`
  (`src/lib/api-response.ts`): fehlende/ungültige Origin wird abgelehnt; mit
  `NEXTAUTH_URL` gilt exakt dessen Origin, sonst nur Loopback-Host in
  Nicht-Produktion. `X-Forwarded-Host` wird nie ungeprüft übernommen.
  Cron-/Bearer-Pfade bleiben ohne Origin nutzbar; `analytics/sync` und
  `downloads/sync` sind mit Cookie nur noch per POST erreichbar.
- Privilegierte Sperren laufen über `lockPrivilegedUsers` in
  `src/lib/privileged-locks.ts` in stabiler ID-Reihenfolge (Login,
  Rollenwechsel, Recovery, Bootstrap).
- Rollen-/Rechteänderungen und ihre Erfolgs-Audits laufen in derselben
  Transaktion; abgelehnte privilegierte Aktionen schreiben `*_DENIED`-Audits
  best-effort über die Audit-Hilfe, auch wenn die Fachtransaktion
  zurückgerollt wird. Audit-Einträge sind über die Anwendung nicht änderbar
  oder löschbar. Bestätigungsphrasen, Tokens und Geheimnisse werden nicht
  gespeichert.
- Seiten, Server Actions und API-Routen prüfen konkrete Berechtigungen
  (`requireAdminSession(key)`, `requirePermissionSession`,
  `requireDeveloperSession(key)`, `sessionHasPermission` in
  `src/lib/server-auth.ts`); eine reine Rollenprüfung genügt nicht mehr.
  Client-Seiten unter `admin/advertising/*`, `admin/partners` und
  `admin/settings/custom-links` werden durch server-seitige Section-Layouts
  (`advertising.view`, `partners.view`, `system.custom_links.manage`) geschützt.
- Für den Browser-Reauth-Fluss zeigt das Admin-Layout
  `src/components/admin/AdminReauthPanel.tsx` auf jeder Admin-Seite ein
  Passwort-Formular. Es prüft den Status über `GET /api/account/reauth`, setzt
  über `POST /api/account/reauth` (same-origin) das HttpOnly-Reauth-Cookie und
  zeigt Ablauf bzw. Fehler an. Kritische Admin-Aktionen nutzen dieses Cookie
  über `getReauthTokenFromCookies()`; ohne gültige Bestätigung antworten sie mit
  `REAUTH_REQUIRED`.
- `resolveEffectivePermissions` wendet alle aktiven `GRANT`-Overrides vor allen
  aktiven `DENY`-Overrides an; `DENY` gewinnt damit unabhängig von der
  Reihenfolge der Eingabe. Auch No-op-Rollenwechsel und No-op-Rechteänderungen
  prüfen die konkrete Berechtigung und das frische Reauth. Der veraltete
  JWT-Helfer `src/lib/auth-middleware.ts` wurde entfernt; abgelehnte Aktionen in
  Report-, Developer-, Katalog- und Rechtstext-Diensten schreiben
  standardisierte `*_DENIED`-Audit-Einträge.
- `revokeAllDesktopInTransaction` sperrt das Benutzerkonto und invalidiert
  neben Desktop-Sitzungen/-Geräten auch offene (`PENDING`) und bereits
  freigegebene (`APPROVED`) Verknüpfungsanfragen. Der Code-Tausch prüft unter
  derselben Kontosperre zusätzlich, dass die freigebende Web-Sitzung noch
  existiert und gültig ist; ein Widerruf kann daher keine neue Desktop-Sitzung
  überholen.
