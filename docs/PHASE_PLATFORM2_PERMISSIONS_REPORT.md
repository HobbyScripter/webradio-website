# Abschlussbericht Phase 2 – Globales Rollen- und Berechtigungssystem

Stand: 18. Dezember 2026 · Umgebung: lokale Entwicklungsumgebung (temporäre
PostgreSQL-18-Instanz auf `127.0.0.1:5434`, Test-DB `webradio_test`).
**Keine Produktionsmigration, kein Produktionsdeployment, kein Commit/Push.**

## Ergebnis

Alle zwölf Anforderungen sind in der Entwicklungsumgebung umgesetzt:

1. Rollen `USER`, `DEVELOPER`, `ADMIN`, `SYSTEM_ADMIN` und ihre Hierarchie bleiben erhalten.
2. 46 granulare Permissions in 14 Modulen (`src/lib/permissions.ts`).
3. Rollen bündeln Rechte über `RolePermission`; Standardbündel erhalten alle bisherigen Fähigkeiten.
4. Flexible Verwaltung über `/admin/roles` und API `GET/PATCH /api/admin/roles`.
5. Individuelle Benutzerberechtigungen über `UserPermissionOverride` (GRANT/DENY, optional befristet) und Nutzerdetail-UI/API.
6. Bestehende Nutzerrechte bleiben erhalten (ADMIN = alle 46, DEVELOPER = 4, SYSTEM_ADMIN implizit alle, USER = leer).
7. SYSTEM_ADMIN-Schutz und Schutz des letzten Systemadministrators unverändert aktiv.
8. Zentrale serverseitige Prüfung: `requirePermissionSession`, `requireAnyPermissionSession`, `requireAdminSession(key?)`, `requireDeveloperSession(key?)`, `assertPermission`, `assertAnyPermission`; alle Rechte live aus PostgreSQL.
9. Admin-API, Developer-API und zentrale Server Actions auf Permissions umgestellt; Seiten/Admin-Layout behalten die Rollenprüfung.
10. Audit-Logging `ROLE_PERMISSION_CHANGED` / `USER_PERMISSION_CHANGED` in derselben Transaktion, Grund Pflicht, keine Secrets.
11. Additive Migration mit Katalog- und Bündel-Seed, auf frischer DB und Rückbau getestet.
12. Unit-, Integrations- und Sicherheitstests ergänzt; bestehende Tests grün.

Zukünftige Module (News, Notifications, Discord, Store, Heartbeat u. a.) haben
bereits eigene Rechte im Katalog; neue Rechte kommen additiv über
`PERMISSION_DEFINITIONS` plus Migration hinzu.

## Geänderte und neue Dateien

### Kernlogik
- `src/lib/permissions.ts` (neu): Katalog, Module, Standardbündel, reine Auflösung, Schutzprüfung.
- `src/lib/permission-service.ts` (neu): effektive Rechte, Matrix, Overrides, Bündel-/Override-Änderungen mit Sperre, Schutzregeln und Audit.
- `src/lib/server-auth.ts`: `requirePermissionSession`, `requireAnyPermissionSession`, `sessionHasPermission`, optionale Permission-Parameter für `requireAdminSession`/`requireDeveloperSession`.
- `src/lib/admin-api.ts`, `src/lib/developer-api.ts`, `src/lib/radio-stations/api.ts`: Permission-Parameter und zentrale Prüfung.
- `prisma/contract.prisma`, `prisma/contract.json`, `prisma/contract.d.ts`: Modelle `Permission`, `RolePermission`, `UserPermissionOverride`, Enum `PermissionEffect`.

### Migration
- `migrations/app/20261218T1707_platform_permissions/` (neu): `migration.ts`, `migration.json`, `ops.json`.
- `migrations/snapshots/960ad7310baa0ed256dd01e0af1ccc9bc4bf6b697b702ce3880ba8d28d81e584/` (neu): Contract-Snapshot.

### Verwaltung, UI, Aktionen
- `src/app/api/admin/roles/route.ts` (neu)
- `src/app/api/admin/users/[id]/permissions/route.ts` (neu)
- `src/app/[locale]/(admin)/admin/roles/page.tsx` (neu)
- `src/components/admin/UserPermissionOverrides.tsx` (neu)
- `src/app/[locale]/(admin)/layout.tsx`: Nav-Eintrag „Rollen & Rechte“ nur bei `roles.view`.
- `src/app/[locale]/(admin)/admin/users/[id]/page.tsx`: Override-Verwaltung und Erfolgsmeldung.
- `src/app/[locale]/(admin)/admin/actions.ts`: 20 bestehende Aktionen mit Permission, 2 neue Aktionen für Bündel und Overrides.
- `src/i18n/messages/{de,en,es,fr,it,nl,pl}.json`: `admin.navRoles`.

### Umgestellte API-Routen
- Admin: `advertising/**` (6), `analytics/sync`, `audit-logs`, `custom-links`, `data-sources`, `downloads/sync`, `moderation` und `moderation/decision`, `news` (4), `partners` (4), `radio-stations` (3), `users` (5).
- Developer: `github/releases`, `plugins` (4), `profile`, `status`, `themes` (4).

### Tests
- `src/lib/__tests__/permissions.test.ts` (neu)
- `src/lib/__tests__/permissions.integration.test.ts` (neu)
- `src/app/api/__tests__/permissions-routes.test.ts` (neu)
- Angepasste Mocks: `src/app/api/__tests__/custom-links-routes.test.ts`, `analytics-sync-route.test.ts`, `analytics-security.test.ts`, `src/app/api/admin/radio-stations/__tests__/admin-api.test.ts`.

### Dokumentation
- `docs/architecture/PERMISSIONS.md` (auf umgesetzten Stand aktualisiert)
- `docs/PHASE_PLATFORM2_PERMISSIONS_REPORT.md` (neu, dieser Bericht)
- `ROADMAP.md`, `docs/roadmap/WORK_PACKAGES.md`, `docs/roadmap/webradio-cloud-platform-roadmap.md`, `docs/SECURITY.md` (Status ergänzt).
- Aus Phase 1 unverändert im Arbeitsbaum: `docs/PLATFORM_INVENTORY.md`, weitere Konzepte unter `docs/architecture/`.

## Migration und Kompatibilitätsprüfung

- Planung gegen alten Contract `ca583034…`, neuer Contract `960ad731…`.
- `db migrate --show`: 23 Migrationen, davon die neue `20261218T1707_platform_permissions` mit 17 Operationen (alle additiv bis auf die zwei idempotenten Daten-Seeds; keine Änderung an bestehenden Tabellen).
- Anwendung auf frischer DB `webradio_test` erfolgreich; `db verify --strict`: „Database marker and schema match contract“.
- Datenkontrolle: 46 `Permission`, `RolePermission`: ADMIN 46, DEVELOPER 4, USER 0.
- Rückbau-Test in Wegwerf-DB `webradio_rollback_test`: 71 → 68 Tabellen, Bestandskonto mit Rolle `ADMIN` blieb erhalten, neue Tabellen entfernt.
- Hinweis: Ein Upgrade-Test auf einer DB mit echten Alt-Daten wurde über die Reinheit der additiven Operationen plus Bestandskonto-Erhalt beim Rückbau abgesichert; die Produktionsmigration selbst ist offen.

## Prüfergebnisse

| Prüfung | Ergebnis |
|---|---|
| `npx tsc --noEmit` | erfolgreich, keine Fehler |
| `npm run lint` | 0 Fehler, 12 bestehende Warnungen |
| `npm test` | 101 Suites, 1159 Tests, alle grün |
| `npm run test:integration -- permissions.integration.test.ts` | 13/13 Tests grün |
| `db verify --strict` (Test-DB) | grün |
| Rollback-Test | grün |
| UI-Sichtprüfung `/admin/roles` und Nutzerdetail | nicht im Browser geprüft (nur Typprüfung/Lint/Tests) |

## Sicherheitsprüfung (Kurzfassung)

- Rechte werden ausschließlich serverseitig aus PostgreSQL gelesen; keine Client-/JWT-Rechte.
- Neue Endpunkte: `roles.view`/`roles.manage` bzw. `users.view`/`roles.assign`/`roles.revoke`, Same-Origin-Schutz, Rate-Limit `adminUserWrite`.
- SYSTEM_ADMIN-Bündel unveränderlich, SYSTEM_ADMIN-Konten nicht per Override änderbar, Selbständerung gesperrt, geschützte Rechte nur für SYSTEM_ADMIN, verifizierte E-Mail nötig.
- Transaktionen mit `lockPrivilegedUsers`; Audit genau einmal pro tatsächlicher Änderung; JSON-Details ohne Secrets.
- Bestehender Schutz des letzten Systemadministrators nicht angetastet.
- Verbleibende Risiken: Seiten/Admin-Layout rollenbasiert; der `PATCH`-Endpunkt für News bündelt Veröffentlichung/Archivierung unter `news.publish`; benutzerdefinierte Rollen noch nicht umgesetzt.

## Offene Punkte

1. Produktionsmigration und Produktionsdeployment (ausdrücklich ausstehend, nur nach Freigabe).
2. Benutzerdefinierte Rollen (nur die vier bestehenden Rollen; Erweiterung additiv möglich).
3. Feinere Rechte für einzelne News-Übergänge und Seitenebene.
4. Phase 3 (News-System) erst nach Prüfung durch den Nutzer beginnen.
