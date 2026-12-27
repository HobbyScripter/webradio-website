# WebRadio Admin-Dashboard – Bestandsaufnahme und Redesign-Konzept

**Stand:** 20. Dezember 2026  
**Phase:** Vorbereitung Admin-Dashboard-Redesign (eigenständige Phase nach Abschluss von Desktop Account Linking)  
**Status:** Bestandsaufnahme und Konzept; **keine Admin-Code-Änderungen umgesetzt**.  
**Rechtshinweis:** Dieses Dokument ist keine Rechtsberatung.

**Untersuchungsgrundlage:** Arbeitsstand des Hauptprojekts `F:/Dev/webradio-website` (Next.js 16, App Router, Tailwind CSS 4, React 19, Prisma 8). Untersucht wurden alle Dateien unter `src/app/[locale]/(admin)`, `src/app/[locale]/(system-admin)`, `src/app/api/admin`, die zentralen Rollen-/Berechtigungsmodule, die gemeinsamen UI-Komponenten, das Designsystem sowie vorhandene Admin-Tests und E2E-Specs.

---

## 0. Kurzfassung

- **40 Admin-Seiten** unter `src/app/[locale]/(admin)/admin/**`, **33 Admin-API-Routen** unter `src/app/api/admin/**`, dazu ein separater Bereich `/system-admin` unter `src/app/[locale]/(system-admin)/`.
- **18 flache Navigationseinträge** im Admin-Layout. Nur zwei Einträge (`Rollen & Rechte`, `Benachrichtigungen`) werden nach Berechtigung gefiltert; alle übrigen erscheinen für jede Rolle ab `ADMIN`, auch wenn die zugehörige Seite oder API eine weitergehende Berechtigung verlangt. `Custom Links` ist überhaupt nicht in der Navigation verlinkt.
- **48 Berechtigungen in 14 Modulen** (`src/lib/permissions.ts`), davon **5 geschützte Berechtigungen**. `SYSTEM_ADMIN` hält implizit alle Rechte, `ADMIN` erhält standardmäßig alle 48, `DEVELOPER` vier, `USER` keine. Zusätzlich existieren individuelle `GRANT`/`DENY`-Overrides mit Ablaufdatum.
- **Zentrale Schwäche:** Die Berechtigungsdurchsetzung ist zwischen Layout, Seiten, Server Actions und APIs uneinheitlich. Viele Seiten prüfen nur die Rolle `ADMIN` (über das Layout), obwohl APIs und Aktionen granulare Berechtigungen verlangen. Umgekehrt nutzen mehrere APIs (`news`, `roles`, `notifications/broadcast`, `radio-stations`, `analytics/sync`) granulare Guards **ohne** `ADMIN`-Rollen-Untergrenze, während die Admin-Oberfläche `ADMIN` zwingend voraussetzt. Ein per Override erteiltes Recht kann dadurch API-Zugriff ohne UI-Zugriff erzeugen – oder umgekehrt.
- **Sicherheits-/Betriebslücken:** Mehrere schreibende Admin-APIs haben keine Same-Origin-Prüfung und/oder kein Rate-Limit (`custom-links`, `data-sources`, `radio-stations`, `downloads/sync`); `GET /api/admin/analytics/sync` startet einen Sync samt Retention (schreibender GET-Effekt). Das Übersichts-Dashboard verlinkt die Kachel „Nicht veröffentlichte News“ fälschlich auf `/admin/audit` und zeigt bei „Veröffentlichte Inhalte“ Plugin-/Theme-Zahlen, obwohl die Kachel auf `/admin/news` zeigt.
- **UI/Designsystem:** Überwiegend dunkles, an `zinc`/`violett` orientiertes Tailwind-Design mit guten Ansätzen (`Button`, `Badge`, `EmptyState`/`ErrorState`, `DashboardNav` als natives `<details>` auf Mobil, Skip-Link, Fokusringe, `prefers-reduced-motion`). Gleichzeitig viele einmalig gestylte Formulare/Tabellen, zwei parallele UI-Stile (`portal-ui.tsx` vs. rohe Tailwind-Klassen), Altbestand mit `bg-white dark:bg-gray-800` (Custom Links), hartcodierte deutsche Texte trotz 7 Locales, keine `loading.tsx`/`error.tsx` unter `admin`, keine einheitlichen Dialoge/Toasts und zahlreiche Tabellen ohne `caption`/`scope`.
- **Nächster Schritt:** In Phasen ein gemeinsames Admin-Shell- und Komponentensystem einführen, die Navigation in nachvollziehbare Gruppen ordnen, alle Routen/APIs/Aktionen auf ein einheitliches Berechtigungsmodell ziehen und die Sicherheitslücken bei schreibenden Endpunkten schließen – ohne öffentliche URLs oder bestehende APIs unnötig zu brechen.

---

## 1. Bestandsaufnahme

### 1.1 Admin-Shell, Layouts, Navigation und Einstiegspunkte

**Dateien:**
- `src/app/[locale]/(admin)/layout.tsx`
- `src/components/dashboard/DashboardNav.tsx`
- `src/components/dashboard/DashboardBreadcrumbs.tsx`
- `src/components/dashboard/AccessDenied.tsx`
- `src/app/[locale]/(system-admin)/layout.tsx`, `src/app/[locale]/(system-admin)/system-admin/page.tsx`
- `src/components/public/Header.tsx`, `src/components/public/Footer.tsx`, `src/components/public/AccountDropdown.tsx`, `src/components/public/MobileMenu.tsx`
- `src/lib/roles.ts` (`ACCOUNT_NAV_ITEMS`, `getAccountNavItems`)

**Aufbau des Admin-Layouts (`src/app/[locale]/(admin)/layout.tsx`):**
- Metadaten: `meta.adminTitle`, `robots: noindex, nofollow`; `instant = false`.
- Authentifizierung: `getServerAuthSession()`; ohne Session Redirect auf `/{locale}/auth/login?callbackUrl=/{locale}/admin`.
- Zugriff: `hasRole(session.user.role, 'ADMIN')`; andernfalls wird `AccessDenied` („403 — Keine Berechtigung“) mit öffentlichem Header/Footer gerendert. Die Rolle wird bei jeder Anfrage aus PostgreSQL gelesen (`src/lib/server-auth.ts`).
- Permission-Abfrage nur für Navigation: `getEffectivePermissions(session.user)`; davon abhängig werden `roles.view` (Eintrag „Rollen & Rechte“) und `system.notifications.manage` (Eintrag „Benachrichtigungen“) gefiltert.
- Chrome: öffentlicher `Header`, roter Admin-Hinweisbalken („Administration“, „nur autorisiert“, `SYSTEM_ADMIN`-Badge), `<main id="main-content" class="mx-auto max-w-7xl ...">`, `DashboardBreadcrumbs` (Root „Administration“ → `/admin`), danach zweispaltig `DashboardNav` (Sidebar) + Inhalt.
- `DashboardNav`: Desktop-Sidebar `lg:w-64`, `sticky top-24`; unterhalb `lg` ein natives `<details>`-Disclosure („Admin-Menü“) ohne automatisches Schließen nach Navigation; aktive Einträge über `usePathname()` und `aria-current="page"`.
- `DashboardBreadcrumbs`: erzeugt Pfadsegmente aus der URL; **hartcodierte deutsche Beschriftungen** in `SEGMENT_LABELS`, unbekannte IDs/Slugs werden pauschal zu „Detail“. Zwischensegmente werden verlinkt, auch wenn sie keine eigene Route sind (z. B. verlinkt `/admin/moderation/PLUGIN/<id>` die nicht existierende Seite `/admin/moderation/PLUGIN`). Keine Übersetzung, kein Locale-Bewusstsein, keine Entitätsnamen.
- Keine `loading.tsx`, `error.tsx` oder `not-found.tsx` im Admin-Bereich; nur der globale `src/app/[locale]/error.tsx` und `not-found.tsx` greifen. Einige Seiten nutzen lokale `<Suspense>`-Fallbacks (Übersicht, Benutzer, Moderation, News, Audit).

**Aktuelle Navigation (18 Einträge, flach, in dieser Reihenfolge):**

| # | Label (de) | Ziel | Sichtbarkeitsbedingung im Layout |
|---|---|---|---|
| 1 | Dashboard | `/admin` (exakt) | immer (Rolle ≥ ADMIN) |
| 2 | Benutzer | `/admin/users` | immer |
| 3 | Rollen & Rechte | `/admin/roles` | nur mit `roles.view` |
| 4 | Moderation | `/admin/moderation` | immer |
| 5 | Meldungen | `/admin/reports` | immer |
| 6 | Entwickleranträge | `/admin/developer-applications` | immer |
| 7 | News | `/admin/news` | immer |
| 8 | Benachrichtigungen | `/admin/notifications` | nur mit `system.notifications.manage` |
| 9 | Senderverzeichnis | `/admin/radio-stations` | immer |
| 10 | Datenquellen | `/admin/data-sources` | immer |
| 11 | Rechtliche Inhalte | `/admin/legal` | immer |
| 12 | Analytics | `/admin/analytics` | immer |
| 13 | Advertising | `/admin/advertising` | immer |
| 14 | Partner | `/admin/partners` | immer |
| 15 | Download Analytics | `/admin/downloads` | immer |
| 16 | GitHub-Integration | `/admin/settings/integrations/github` | immer |
| 17 | Übersetzungen | `/admin/translations` | immer |
| 18 | Audit-Protokoll | `/admin/audit` | immer |

**Nicht in der Admin-Navigation verlinkt:**
- `/admin/settings/custom-links` (Seite existiert, API ist geschützt, aber es gibt keinen Link im Admin-Bereich).
- Untergehende Seiten wie `/admin/analytics/*`, `/admin/advertising/*`, `/admin/news/*`, `/admin/legal/[type]`, `/admin/moderation/[type]/[id]` werden nur kontextuell aus ihren Übersichtsseiten verlinkt.
- `/system-admin` liegt außerhalb des `(admin)`-Layouts und hat eine eigene Navigation.

**Systemverwaltung:**
- `src/app/[locale]/(system-admin)/layout.tsx`: eigene Shell mit öffentlichem Header/Footer, rotem Banner, eigener `DashboardNav` (Einträge: Übersicht `/system-admin`, Administration `/admin`, Audit-Protokoll `/admin/audit`), Zugriff strikt `role === 'SYSTEM_ADMIN'`.
- `src/app/[locale]/(system-admin)/system-admin/page.tsx`: `requireRoleSession('SYSTEM_ADMIN')`; lädt alle Benutzer, Plugins, Themes, News, letzte 10 Audit-Logs, Sessions und Rate-Limit-Buckets, zeigt Kennzahlen, Betriebsstatus (DB, E-Mail-Konfiguration, letzter System-Admin-Schutz) und Audit-Ausschnitt. Bootstrap/Recovery laufen laut UI nur über CLI (`scripts/system-admin-bootstrap.mts`).
- Einstiegspunkte außerhalb: `ACCOUNT_NAV_ITEMS` in `src/lib/roles.ts` zeigt ab `ADMIN` den Link `/admin`, ab `SYSTEM_ADMIN` zusätzlich `/system-admin`; genutzt von `AccountDropdown.tsx` und `MobileMenu.tsx`.

**Layout-/Navigationsprobleme:**
1. **Flache, lange Navigation:** 18 gleichrangige Einträge ohne Gruppen; fachlich Zusammengehöriges (News/Kategorien/Medien, Analytics/Download Analytics, Sender/Partner/Datenquellen, System/Integrationen) steht verstreut.
2. **Tote Enden / falsche Sichtbarkeit:** Alle Einträge außer Rollen und Benachrichtigungen sind für jeden `ADMIN` sichtbar, unabhängig von granularen Rechten; fehlende Rechte fallen erst auf der Zielseite oder API auf.
3. **Unverlinkte Seite:** `/admin/settings/custom-links`.
4. **Breadcrumbs:** hartcodiert, deutsch, verlinken teils nicht existierende Zwischenrouten, zeigen bei Detailseiten nur „Detail“ statt Entitätsnamen.
5. **Chrome-Mix:** Öffentlicher Header/Footer im Admin-Bereich; Header lädt öffentliche Navigation, News-Sichtbarkeit, Custom Links und ungelesene Benachrichtigungen (zusätzliche DB-Abfragen pro Admin-Seite). Skip-Link ist global vorhanden.
6. **Breakpoint-Bruch:** Admin-Sidebar erscheint ab `lg` (1024 px), der öffentliche Header wechselt sein Menü aber erst ab `xl` (1280 px). Zwischen 1024 und 1279 px sind gleichzeitig Desktop-Sidebar und öffentliches Mobilmenü sichtbar.
7. **Mobile `<details>`:** bleibt nach einer Navigation geöffnet und scrollt nicht automatisch zum Inhalt; kein Fokusmanagement, kein Schließen bei Routenwechsel.
8. **Keine Admin-Suche/Schnellnavigation:** keine globale Suche, keine Favoriten/zuletzt besucht, kein Befehlspalette.
9. **Keine eigenen Lade-/Fehlerrahmen:** Seiten blockieren teils ohne Skeleton; Fehler landen im globalen Error-Boundary oder in lokalen Sonderpanels.

### 1.2 Vollständige Admin-Routen (40 Seiten)

**Legende:** „Layout“ = nur Rollenprüfung `ADMIN` im `(admin)/layout.tsx`, keine eigene Seitenprüfung. „Rolle“ = eigene Rollenprüfung, aber ohne granulare Permission. Alle Seiten liegen unter `src/app/[locale]/(admin)/admin/` (sofern nicht anders angegeben) und sind `noindex` über das Layout.

| Route | Datei | Aktuelle Absicherung | Zweck / Inhalt |
|---|---|---|---|
| `/admin` | `page.tsx` | `requireAdminSession()` (Rolle) | Übersicht: Kennzahlen (alle Benutzer/Plugins/Themes/News geladen), letzte Audit-Logs, neue Benutzer/Plugins/Themes, Schnellaktionen, E-Mail-Warnung |
| `/admin/users` | `users/page.tsx` | `requireAdminSession()` (Rolle) | Benutzersuche (`search`, `role`), Rollen-Tabs, Pagination (20), Liste mit Verifizierungsstatus und Plugin-/Theme-Anzahl; lädt alle Benutzer und führt pro Zeile Profil-/Plugin-/Theme-Abfragen aus |
| `/admin/users/[id]` | `users/[id]/page.tsx` | `requireAdminSession()` (Rolle) | Benutzerdetail: Stammdaten, effektive Rechte, Rolle ändern, E-Mail manuell verifizieren, Sperre/Aufhebung, individuelle Permission-Overrides, Sitzungen, letzte 20 Audit-Einträge |
| `/admin/roles` | `roles/page.tsx` | `requireAdminSession('roles.view')` | Rollenmatrix über 48 Berechtigungen in 14 Modulen; Änderungen über Formular nur mit `roles.manage`; geschützte Rechte nur für `SYSTEM_ADMIN`; `SYSTEM_ADMIN`-Spalte unveränderlich |
| `/admin/moderation` | `moderation/page.tsx` | `requireAdminSession()` (Rolle) | Offene Plugin-/Theme-Einreichungen, Filter `type`/`search`, Kennzahlen, letzte 25 Publikationsprüfungen |
| `/admin/moderation/[type]/[id]` | `moderation/[type]/[id]/page.tsx` | `requireAdminSession()` (Rolle) | Detailprüfung: Beschreibung, Versionen, bisherige Entscheidungen, Entscheidungsformular (`moderateAction`) |
| `/admin/reports` | `reports/page.tsx` | Layout (keine eigene Prüfung) | Meldungen mit Status-Tabs; Entscheidungen per `reportDecisionAction` (Verwerfen, Verwarnen, Sperren, Inhalt entfernen); `reports.view` wird nicht geprüft |
| `/admin/developer-applications` | `developer-applications/page.tsx` | Layout (keine eigene Prüfung) | Entwickleranträge mit Status-Tabs (`PENDING`/`APPROVED`/`REJECTED`/`WITHDRAWN`), Genehmigen/Ablehnen per `decideDeveloperApplicationAction`; lädt Antragsteller einzeln nach (N+1) |
| `/admin/news` | `news/page.tsx` | `requireAdminSession()` (Rolle) | News-Liste mit Suche, Status-Tabs (`draft`/`in_review`/`approved`/`scheduled`/`published`/`archived`), Kennzahlen, Pagination (10), Löschen, Links zu Kategorien/Medien/Neu |
| `/admin/news/create` | `news/create/page.tsx` | `requireAdminSession()` (Rolle) | Artikelformular (`NewsForm`): Titel, Slug, Summary, Inhalt (Markdown/Plain), Kategorie, Autor, Featured, SEO, Cover, Inline-Bilder, Veröffentlichungsmodus; Aktion `createNewsAction` prüft `news.create` |
| `/admin/news/[slug]/edit` | `news/[slug]/edit/page.tsx` | `requireAdminSession()` (Rolle) + UI-Flags | Bearbeiten, Workflow-Aktionen (Einreichen, Prüfen, Freigeben, Änderungen anfordern, Veröffentlichen, Planen, Archivieren, Wiederherstellen), Vorschau-Link, Löschen (nur Entwurf/eigene bzw. `news.edit_any`) |
| `/admin/news/[slug]/preview` | `news/[slug]/preview/page.tsx` | `requireAdminSession()` (Rolle) | Nicht öffentliche Vorschau derselben `NewsArticle`-Komponente, Hinweisbanner, `noindex`; keine `news.view`-Prüfung |
| `/admin/news/categories` | `news/categories/page.tsx` | `requireAdminSession('news.view')` | Kategorien anlegen/bearbeiten (Name, Slug, Icon, Farbe, Beschreibung, Bild, SEO, Sortierung, Aktiv); Bearbeitung nur mit `news.categories.manage`; Übersetzungs-Hinweis |
| `/admin/news/media` | `news/media/page.tsx` | `requireAdminSession()` (Rolle) | Mediathek: Speicherquote, Liste mit Verwendung in Artikeln/Kategorien, Alt-Text/Bildunterschrift ändern, Löschen nur unbenutzter Bilder; Upload erfolgt im `NewsForm`, nicht auf dieser Seite |
| `/admin/notifications` | `notifications/page.tsx` | `requireAdminSession('system.notifications.manage')` | Systemmitteilungen senden (Alle/Rolle, Priorität, Link, Deduplizierungsschlüssel), globale Statistik, Zustellstatus je Kanal, Vorlagenkatalog (nur lesend); `createServerI18n(DEFAULT_LOCALE)` statt aktiver Locale |
| `/admin/radio-stations` | `radio-stations/page.tsx` | `requireAdminSession()` (Rolle) | Senderverwaltung (`AdminStations`): Liste, Moderationsaktionen (Freigeben, Ablehnen, Nachfragen, Sperren, Aufheben, Archivieren), Detail/Historie per API |
| `/admin/radio-stations/partners` | `radio-stations/partners/page.tsx` | `requireAdminSession()` (Rolle) | Partnerstatus je Sender (`AdminPartners`: Partner werden/entziehen) |
| `/admin/data-sources` | `data-sources/page.tsx` | `requireAdminSession()` (Rolle) | Datenquellen des Senderverzeichnisses (`AdminDataSources`: Liste, Anlegen, Bearbeiten; kein Löschen in der UI) |
| `/admin/partners` | `partners/page.tsx` (`'use client'`) | Layout (keine eigene Prüfung) | Partner & Sponsoren: Kennzahlen, Partner anlegen/bearbeiten, Beziehungen anlegen/ändern, Historie anzeigen; APIs prüfen `partners.view`/`partners.manage` |
| `/admin/advertising` | `advertising/page.tsx` | Layout (keine eigene Prüfung) | Hub mit Links zu Werbepartner, Bewerbungen, Kampagnen, Werbemittel, Platzierungen |
| `/admin/advertising/advertisers` | `advertising/advertisers/page.tsx` (`'use client'`) | Layout (keine eigene Prüfung) | Werbepartner anlegen/bearbeiten, Status setzen; API `advertising.view`/`advertising.manage` |
| `/admin/advertising/applications` | `advertising/applications/page.tsx` (`'use client'`) | Layout (keine eigene Prüfung) | Bewerbungen filtern, Detailpanel, interne Notizen, Genehmigen/Ablehnen; API `advertising.view`/`advertising.manage` |
| `/admin/advertising/campaigns` | `advertising/campaigns/page.tsx` (`'use client'`) | Layout (keine eigene Prüfung) | Kampagnen anlegen/bearbeiten, Status setzen, Kampagnenstatistik abrufen; API `advertising.view`/`advertising.manage` |
| `/admin/advertising/creatives` | `advertising/creatives/page.tsx` (`'use client'`) | Layout (keine eigene Prüfung) | Werbemittel anlegen, Vorschau/Liste, Löschen; API `advertising.view`/`advertising.manage` |
| `/admin/advertising/placements` | `advertising/placements/page.tsx` (`'use client'`) | Layout (keine eigene Prüfung) | Platzierungen/Kampagnenübersicht (lesend); API `advertising.view` |
| `/admin/analytics` | `analytics/page.tsx` (+ `analytics/layout.tsx`) | Layout + `analytics/layout.tsx`: Rolle `ADMIN`, Redirect auf Login | Übersicht: GitHub-/Website-Werte getrennt, Sync-Zusammenfassung; `analytics.view` wird auf der Seite nicht geprüft |
| `/admin/analytics/traffic` | `analytics/traffic/page.tsx` | Analytics-Layout (Rolle) | GitHub-Traffic, Tageswerte, Top-Referrer/Pfade, Zeitraumfilter |
| `/admin/analytics/releases` | `analytics/releases/page.tsx` | Analytics-Layout (Rolle) | Release-KPIs, Kanäle, Plattformen, Architekturen, Asset-Tabelle |
| `/admin/analytics/downloads` | `analytics/downloads/page.tsx` | Analytics-Layout (Rolle) | Download-Anfragen (nicht bestätigte Downloads), Tagesverlauf, Kanäle/Plattformen/Länder/Referrer |
| `/admin/analytics/repository` | `analytics/repository/page.tsx` | Analytics-Layout (Rolle) | Repository-Metadaten, Commit-Wochen, Contributors, Punch Card, Code-Frequenz, Participation |
| `/admin/analytics/website` | `analytics/website/page.tsx` | Analytics-Layout (Rolle) | Anonyme Website-Aggregate (Seitenaufrufe, Pfade, Referrer, Länder, Geräte/OS) |
| `/admin/analytics/audience` | `analytics/audience/page.tsx` | Analytics-Layout (Rolle) | Zielgruppen-Aggregate getrennt nach Website-Aufrufen und Download-Anfragen |
| `/admin/analytics/sync` | `analytics/sync/page.tsx` | Analytics-Layout (Rolle) | Quellenstatus und letzte 25 Sync-Läufe |
| `/admin/downloads` | `downloads/page.tsx` | eigene Rollenprüfung, Redirect auf Login | Download-Analytics mit öffentlichem `PageHeader`/`Container`, `SyncButton` (`POST /api/admin/downloads/sync`), Verlauf, Assets, Länder; inhaltlich Überschneidung mit `/admin/analytics/downloads` |
| `/admin/legal` | `legal/page.tsx` | `requireAdminSession()` (Rolle) | Übersicht der drei Rechtsdokumente mit veröffentlichter Version, Links, Formular „Datenschutzrelevante Änderung markieren“ |
| `/admin/legal/[type]` | `legal/[type]/page.tsx` | `requireAdminSession()` (Rolle) | Je Typ (`IMPRESSUM`/`DATENSCHUTZ`/`NUTZUNGSBEDINGUNGEN`): Vorlage erzeugen, Entwurf bearbeiten, Diff gegen veröffentlichte Version, Veröffentlichen, Versionsverlauf, Wiederherstellen; Aktionen prüfen `system.legal.manage` |
| `/admin/translations` | `translations/page.tsx` | `requireAdminSession()` (Rolle) | Übersetzungsverwaltung: Abdeckung, Engine/Provider/Quota, Batch-Start, Review-Tabelle (Speichern, Status, Retranslate, Ablehnen), Historie; Aktionen in `translations/actions.ts` prüfen nur Rolle, nicht `system.translations.manage` |
| `/admin/settings/custom-links` | `settings/custom-links/page.tsx` (`'use client'`) | Layout (keine eigene Prüfung) | Custom Links (Position, URL, Typ, Labels, Sortierung, Aktiv) anlegen/bearbeiten/löschen; API prüft `system.custom_links.manage`; Legacy-Styling mit `bg-white dark:bg-gray-800` |
| `/admin/settings/integrations/github` | `settings/integrations/github/page.tsx` | eigene Rollenprüfung, Redirect auf Login | Read-only-Status der GitHub-App/PAT-Anbindung, Webhook-Infos, Verbindungstest, Installationsleitfaden; keine Mutationen |
| `/admin/audit` | `audit/page.tsx` | `requireAdminSession()` (Rolle) | Audit-Protokoll lesend, Filter (`search`, `action`, `userId`), Pagination (20); lädt alle Logs in den Speicher und filtert dort; `system.audit.view` wird auf der Seite nicht geprüft |
| `/system-admin` | `(system-admin)/system-admin/page.tsx` | `requireRoleSession('SYSTEM_ADMIN')` + eigenes Layout | Systemadministrations-Übersicht (siehe 1.1) |

**Wiederkehrende Seitenmuster und Schulden:**
- 30 der 40 Seiten haben keine eigene `metadata`/`generateMetadata`; der Seitentitel bleibt meist beim Layout-Titel. Analytics-, Download-, Radio-, Data-Source-, GitHub-, Notifications- und Preview-Seiten setzen eigene Titel.
- Kein einheitliches Muster für Zugriffsschutz: teils Layout-only, teils Rolle, teils granulare Permission, teils doppelte Prüfung mit Redirect auf `/auth/login` (ohne Locale) für bereits angemeldete Nicht-Admins (`downloads`, `github`, `analytics/layout.tsx`).
- Kein einheitliches Datenladen: serverseitige Direktabfragen, teils mit `<Suspense>`, teils blockierend; Client-Seiten laden per `fetch` in `useEffect` mit lokalem `useState`, `refreshKey` und eigenen Fehlermeldungen.
- Mehrfach-Lasten: Dashboard, Benutzerliste, Audit, Moderation, Analytics und Benachrichtigungsstatistik laden komplette Tabellen und aggregieren in JS statt per DB-Abfrage/Pagination.

### 1.3 Admin-APIs und Absicherung (33 Routen)

Alle Routen liegen unter `src/app/api/admin/**/route.ts`. Zusätzlich gelten die Service-Schichten als zweite Verteidigungslinie (z. B. `src/lib/news-service.ts`, `src/lib/permission-service.ts`, `src/lib/notifications/service.ts`, `src/lib/radio-stations/*`).

**Wichtige Guard-Bausteine:**
- `src/lib/admin-api.ts`: `authorizeAdminMutation` (Same-Origin → `requireAdminSession(permission)` → Rate-Limit), `authorizePermissionMutation`/`authorizeAnyPermissionMutation` (Same-Origin → `requireAnyPermissionSession([...])` **ohne** `ADMIN`-Rollen-Untergrenze → Rate-Limit).
- `src/lib/server-auth.ts`: `requireAdminSession(permission?)` = `requireRoleSession('ADMIN')` + optionale Permission; `requirePermissionSession(permission)`/`requireAnyPermissionSession([...])` = nur Benutzer-Session + Permission (kein Rollen-Minimum); `getServerAuthSession()` = nur Session.
- `src/lib/radio-stations/api.ts`: `requireAdminActor(permission = 'radio_stations.view')` prüft Session + `assertPermission`, **ohne** `ADMIN`-Rolle.

| API-Route | Methoden | Guard / Permission | Auffälligkeiten |
|---|---|---|---|
| `advertising/advertisers/route.ts` | GET, POST, PATCH | GET `advertising.view`; POST/PATCH `advertising.manage`; Same-Origin manuell | Kein `enforceRateLimits` sichtbar |
| `advertising/applications/route.ts` | GET, PATCH | GET `advertising.view`; PATCH `advertising.manage`; Same-Origin manuell | Kein Rate-Limit sichtbar |
| `advertising/campaigns/route.ts` | GET, POST, PATCH | GET `advertising.view`; POST/PATCH `advertising.manage`; Same-Origin manuell | Kein Rate-Limit sichtbar |
| `advertising/campaigns/[id]/stats/route.ts` | GET | `advertising.view` | – |
| `advertising/creatives/route.ts` | GET, POST, DELETE | GET `advertising.view`; POST/DELETE `advertising.manage`; Same-Origin manuell | Kein Rate-Limit sichtbar |
| `advertising/placements/route.ts` | GET | `advertising.view` | – |
| `analytics/sync/route.ts` | GET, POST | `getServerAuthSession()` + `assertPermission(user, 'analytics.view')` (401 bei Fehler) | **GET und POST führen denselben schreibenden Sync + Retention aus**; keine Same-Origin-/Rate-Limit-Prüfung; kein `ADMIN`-Rollenminimum |
| `audit-logs/route.ts` | GET | `system.audit.view` | – |
| `custom-links/route.ts` | GET, POST, PATCH, DELETE | alle `system.custom_links.manage` | **Keine Same-Origin-Prüfung, kein Rate-Limit**; GET verlangt Manage-Permission (kein separates Leserecht) |
| `data-sources/route.ts` | GET, POST, PATCH | GET `analytics.view`; POST/PATCH `system.settings.manage`; `requireAdminActor` | **Keine Same-Origin-Prüfung, kein Rate-Limit**; Permission-Zuschnitt inkonsistent (siehe Seiten/Radio) |
| `downloads/sync/route.ts` | POST | entweder `Authorization: Bearer CRON_SECRET` **oder** Session + `analytics.view` | **Keine Same-Origin-/Rate-Limit-Prüfung**; Cron-Secret-Pfad in Admin-Route; Endpoint ist idempotenzgeschützt über Service |
| `moderation/decision/route.ts` | POST | `authorizeAdminMutation('moderationDecision', 'moderation.decide')`; Service prüft Rolle/Pending erneut | Gut abgesichert |
| `moderation/route.ts` | GET | `moderation.view` | – |
| `news/route.ts` | GET, POST | GET `requirePermissionSession('news.view')`; POST `authorizePermissionMutation('news.create')` | Lesen/POST ohne ADMIN-Rollenminimum; Service prüft `news.*` erneut |
| `news/[id]/route.ts` | GET, PUT, PATCH, DELETE | GET `news.view`; PUT `news.edit_any`/`news.edit_own`; PATCH `news.submit`/`news.review`/`news.publish`/`news.archive` + Service-Mapping; DELETE `news.edit_any`/`news.edit_own` | Ohne ADMIN-Rollenminimum; Ownership/Statusprüfung im Service |
| `news/categories/route.ts` | GET, POST, PATCH | GET `news.view` oder `news.categories.manage`; POST/PATCH `news.categories.manage` | Ohne ADMIN-Rollenminimum |
| `news/media/route.ts` | GET, POST | GET `news.view`; POST `authorizeAdminMutation('news.media.manage')` | POST mit Same-Origin + Rate-Limit; Validierung der Bildbytes im Service |
| `news/media/[id]/route.ts` | GET, PATCH, DELETE | GET `news.view`; PATCH/DELETE `authorizeAdminMutation('news.media.manage')` | Löschen verwendet nur unbenutzte Bilder (409 sonst) |
| `notifications/broadcast/route.ts` | POST | `authorizePermissionMutation('notificationBroadcast', 'system.notifications.manage')`; Service prüft Permission erneut | Ohne ADMIN-Rollenminimum; API unterstützt Zielgruppe `PERMISSION`, UI nur `ALL`/`ROLE` |
| `partners/route.ts` | GET, POST, PATCH | GET `partners.view`; POST/PATCH `partners.manage`; Same-Origin manuell | Kein Rate-Limit sichtbar |
| `partners/relationships/route.ts` | POST, PATCH | `partners.manage`; Same-Origin manuell | Kein Rate-Limit sichtbar |
| `partners/[id]/history/route.ts` | GET | `partners.view` | – |
| `partners/stats/route.ts` | GET | `partners.view` | – |
| `radio-stations/route.ts` | GET, PATCH | GET `requireAdminActor()` = `radio_stations.view`; PATCH `radio_stations.moderate` | **Keine Same-Origin-/Rate-Limit-Prüfung**; kein ADMIN-Rollenminimum |
| `radio-stations/[id]/route.ts` | GET | `requireAdminActor()` = `radio_stations.view` | Historie/Detail |
| `radio-stations/partners/route.ts` | GET, PATCH | GET `radio_stations.view`; PATCH `radio_stations.moderate` | **Keine Same-Origin-/Rate-Limit-Prüfung** |
| `roles/route.ts` | GET, PATCH | GET `requirePermissionSession('roles.view')`; PATCH `requirePermissionSession('roles.manage')` + Same-Origin + Rate-Limit | **Kein ADMIN-Rollenminimum**; Service schützt geschützte Rechte/System-Admin, prüft aber nur verifizierte E-Mail + Permission |
| `users/route.ts` | GET | `users.view` | – |
| `users/[id]/route.ts` | GET | `users.view` | – |
| `users/role/route.ts` | POST | `roles.assign` + Same-Origin + Rate-Limit | – |
| `users/verify-email/route.ts` | POST | `users.verify_email` + Same-Origin + Rate-Limit | – |
| `users/[id]/verify-email/route.ts` | POST | `users.verify_email` + Same-Origin + Rate-Limit | – |
| `users/[id]/permissions/route.ts` | GET, PUT | GET `users.view` oder `roles.view`; PUT `requireAdminSession(roles.assign|roles.revoke)` + Same-Origin + Rate-Limit | GET ohne ADMIN-Rollenminimum; PUT mit Rollenminimum |

**Querschnittsbefunde zu APIs:**
1. **CSRF/Same-Origin-Lücken:** `custom-links` (POST/PATCH/DELETE), `data-sources` (POST/PATCH), `radio-stations` (PATCH), `radio-stations/partners` (PATCH), `analytics/sync` (GET/POST) und `downloads/sync` (POST) prüfen weder Same-Origin noch Rate-Limit. Advertising- und Partner-Mutationen prüfen Same-Origin manuell, aber ohne Rate-Limit.
2. **Inkonsistente Rollen-Untergrenze:** Die Mehrheit nutzt `requireAdminSession` (Rolle ≥ ADMIN), einige wenige granulare Helfer nicht. Ein `GRANT`-Override für `news.view`, `roles.manage` oder `system.notifications.manage` kann damit für `USER`/`DEVELOPER` API-Zugriff erzeugen, obwohl das Admin-Layout sie aussperrt (siehe 1.4).
3. **GET mit Schreibwirkung:** `analytics/sync` führt Sync und Retention über GET **und** POST aus; `downloads/sync` akzeptiert CRON_SECRET im Admin-Pfad ohne CSRF-Schutz.
4. **Fehlerantworten:** überwiegend `{ error, message }` über `errorResponse`; einige Routen liefern abweichende Formen (`401 UNAUTHORIZED` statt 403 bei fehlender Permission in `analytics/sync` und `downloads/sync`).
5. **Gute Muster:** News-Service, Permission-Service, Notification-Service und Radio-Service prüfen Berechtigungen/Rollen transaktional erneut; `authorizeAdminMutation` bündelt Same-Origin, Session/Permission und Rate-Limit; sensible Admin-Antworten sind überwiegend `no-store`.

### 1.4 Rollen- und Berechtigungssystem

**Kernmodule:**
- `src/lib/permissions.ts` – reiner Katalog (ohne DB/Next-Imports): 14 Module, 48 Berechtigungen, Default-Rollenbündel, `resolveEffectivePermissions`, `canActorModifyPermission`, `isProtectedPermission`.
- `src/lib/permission-service.ts` – serverseitige Auflösung aus PostgreSQL (`Permission`, `RolePermission`, `UserPermissionOverride`), `assertPermission`, `assertAnyPermission`, `getPermissionMatrix`, `listUserPermissionOverrides`, `setRolePermission`, `setUserPermissionOverride`; transaktionale Änderungen mit `lockPrivilegedUsers`, Grund-Pflicht (3–500 Zeichen), Audit (`ROLE_PERMISSION_CHANGED`, `USER_PERMISSION_CHANGED`).
- `src/lib/roles.ts` – Hierarchie `USER (0) < DEVELOPER (1) < ADMIN (2) < SYSTEM_ADMIN (3)`, `hasRole`, Rollenlabels, Suspendierungslogik, Kontonavigation.
- `src/lib/server-auth.ts` – `getServerAuthSession`, `requireUserSession`, `requireRoleSession`, `requirePermissionSession`, `requireAnyPermissionSession`, `requireAdminSession`, `requireDeveloperSession`.
- `src/components/admin/UserPermissionOverrides.tsx` – UI für GRANT/DENY/NONE je Benutzer inkl. Ablauf und Grund.
- Seed/Migration: `migrations/app/20261218T1707_platform_permissions/migration.ts` (Tabellen/Berechtigungen/Rollenbündel).

**Auflösungsregeln:**
1. `SYSTEM_ADMIN` erhält immer alle 48 Berechtigungen; nicht entziehbar („never lockout-able“), Ziel von Overrides/Rollenänderungen unzulässig.
2. Andere Rollen: Rollenbündel + aktive `GRANT`-Overrides − aktive `DENY`-Overrides; `DENY` gewinnt; abgelaufene Overrides (`expiresAt <= now`) werden ignoriert; unbekannte Keys werden ignoriert.
3. Overrides können nicht die eigenen Rechte ändern; geschützte Berechtigungen dürfen nur von `SYSTEM_ADMIN` in Rollenbündeln oder Overrides geändert werden.
4. Rollen-/Rechteänderungen erfordern eine verifizierte E-Mail-Adresse des Akteurs; der letzte `SYSTEM_ADMIN` kann nicht herabgestuft werden; Bootstrap/Recovery nur per CLI.

**Rollenbündel (Default):**

| Rolle | Standardrechte | Admin-Oberfläche |
|---|---|---|
| `USER` | keine (nur ggf. Overrides) | kein Zugriff (Layout verlangt ≥ `ADMIN`) |
| `DEVELOPER` | `developer.view`, `developer.manage`, `developer.publish`, `store.view` | kein Zugriff (Layout verlangt ≥ `ADMIN`) |
| `ADMIN` | alle 48 Berechtigungen (Spiegel der bisherigen Admin-Fähigkeiten) | Zugriff auf `/admin`; granulare Rechte schränken Funktionen ein |
| `SYSTEM_ADMIN` | implizit alle 48 | Zugriff auf `/admin` und `/system-admin`; geschützte Rechte änderbar |

**Berechtigungskatalog (48 Keys, 14 Module):**

| Modul | Berechtigungen | Standardrollen | Besonderheiten / aktuelle Durchsetzung |
|---|---|---|---|
| `users` | `users.view`, `users.manage`, `users.suspend`, `users.delete`, `users.verify_email` | ADMIN | APIs prüfen `users.view`/`users.suspend`/`users.verify_email`; Seiten nur Rolle; `users.manage`/`users.delete` ohne sichtbare Admin-UI |
| `roles` | `roles.view`, `roles.manage` (geschützt), `roles.assign`, `roles.revoke` | ADMIN | Seite/API `roles.view`; Änderungen `roles.manage`; Rollenwechsel `roles.assign`; Overrides `roles.assign`/`roles.revoke`; `roles.manage` nur SYSTEM_ADMIN |
| `news` | `news.view`, `news.create`, `news.edit_own`, `news.edit_any`, `news.submit`, `news.review`, `news.publish`, `news.archive`, `news.categories.manage`, `news.media.manage` | ADMIN | Service prüft Ownership/Status/Recht erneut; Kategorien-Seite `news.view`; übrige News-Seiten nur Rolle |
| `store` | `store.view`, `store.manage`, `store.moderate`, `store.publish` | ADMIN | Keine dedizierte Store-Admin-Seite unter `(admin)`; Moderation nutzt `moderation.*` |
| `developer` | `developer.view`, `developer.manage`, `developer.publish` | DEVELOPER, ADMIN | Entwickleranträge-Aktion nutzt `developer.manage`; Seite selbst ohne eigene Prüfung |
| `system` | `system.settings.manage` (geschützt), `system.audit.view`, `system.notifications.manage` (geschützt), `system.translations.manage`, `system.legal.manage`, `system.custom_links.manage` | ADMIN | Legal-Aktionen `system.legal.manage`; Custom-Links-API `system.custom_links.manage`; Audit-API `system.audit.view`; Übersetzungen prüfen **nicht** `system.translations.manage`; Data-Sources-Schreibpfad `system.settings.manage` |
| `heartbeat` | `heartbeat.view`, `heartbeat.manage` (geschützt) | ADMIN | Keine aktuelle Admin-Seite in `(admin)` (vorbereitetes Modul) |
| `discord` | `discord.integration.manage`, `discord.accounts.view`, `discord.bot.manage` (geschützt) | ADMIN | Keine aktuelle Admin-Seite in `(admin)` (vorbereitetes Modul) |
| `moderation` | `moderation.view`, `moderation.decide` | ADMIN | API `moderation.view`; Entscheidungen `moderation.decide`; Seiten nur Rolle |
| `reports` | `reports.view`, `reports.manage` | ADMIN | Aktionen `reports.manage`; `reports.view` wird auf Seite/API nicht durchgesetzt |
| `radio_stations` | `radio_stations.view`, `radio_stations.moderate` | ADMIN | APIs `requireAdminActor`; Seiten nur Rolle; Data-Sources nutzen stattdessen `analytics.view`/`system.settings.manage` |
| `partners` | `partners.view`, `partners.manage` | ADMIN | APIs prüfen; Seite nur Layout |
| `advertising` | `advertising.view`, `advertising.manage` | ADMIN | APIs prüfen; alle Advertising-Seiten nur Layout |
| `analytics` | `analytics.view` | ADMIN | Sync-/Download-APIs nutzen `analytics.view`; Analytics-Seiten/Layout nur Rolle |

**Geschützte Berechtigungen (nur `SYSTEM_ADMIN` darf Bündel/Overrides ändern):** `roles.manage`, `system.settings.manage`, `system.notifications.manage`, `heartbeat.manage`, `discord.bot.manage`.

**Abgleich Seite ↔ API ↔ Aktion (Lücken):**
- **Nur Layout-/Rollenprüfung, obwohl granulare Rechte existieren:** `/admin` (Übersicht), `/admin/users`, `/admin/users/[id]`, `/admin/moderation`, `/admin/moderation/[type]/[id]`, `/admin/reports`, `/admin/developer-applications`, `/admin/news`, `/admin/news/create`, `/admin/news/[slug]/edit`, `/admin/news/[slug]/preview`, `/admin/news/media`, `/admin/partners`, `/admin/advertising/**`, `/admin/radio-stations`, `/admin/radio-stations/partners`, `/admin/data-sources`, `/admin/legal`, `/admin/legal/[type]`, `/admin/translations`, `/admin/audit`, `/admin/analytics/**`, `/admin/downloads`, `/admin/settings/custom-links`, `/admin/settings/integrations/github`.
- **Folge:** Ein `ADMIN` ohne `system.audit.view` kann `/admin/audit` lesen; ohne `users.view` die Benutzerliste; ohne `advertising.view` die Advertising-Seiten (die Daten kommen dann erst beim Client-Fetch als 403, die Seite selbst rendert aber); ohne `system.translations.manage` Übersetzungen bearbeiten (Aktionen prüfen nur Rolle); ohne `reports.view` Meldungen sehen.
- **Umgekehrte Lücke:** `requirePermissionSession`, `authorizePermissionMutation`, `requireAdminActor`, `assertPermission` erzwingen kein `ADMIN`-Rollenminimum. Nicht-Administratoren mit passendem GRANT-Override können bestimmte APIs nutzen (News, Rollen-API, Notification-Broadcast, Radio-APIs, Analytics-Sync, Downloads-Sync), aber nie die Admin-UI. Das ist ein ungeklärtes Berechtigungsmodell, kein reines UI-Problem.
- **Unbenutzte/teilweise unbenutzte Rechte:** `users.manage`, `users.delete`, `store.*`, `heartbeat.*`, `discord.*`, `reports.view`, `system.translations.manage`; `system.audit.view` nur API; `roles.view` nur Seite/Nav/API.
- **Stärke:** Service-Schichten (News, Rollen, Benachrichtigungen, Radio, Legal) führen eigene Prüfungen und Audits durch; die UI-Flags in News-Edit sind nur Komfort.

### 1.5 Bestand je Fachbereich

#### A) Benutzer, Rollen und Rechte
- **Benutzerliste** (`admin/users/page.tsx`): Suche, Rollenfilter, Rollen-Kennzahlen, Tabelle (Name/ID, Rolle, E-Mail + Verifizierung, Plugins/Themes, Registrierung, Details), Pagination 20. Lädt alle Benutzer, filtert/sortiert in JS und lädt je Zeile Profil, Plugin- und Theme-Liste nach (N+1). Rollenfarbe nur als Badge-Text + Farbe.
- **Benutzerdetail** (`admin/users/[id]/page.tsx`): Kopf mit E-Mail/ID/Rolle; Kennzahlen (E-Mail-Status, Registrierung, Sitzungen, Kontostatus); Rollenwechsel-Formular; manuelle E-Mail-Verifizierung; Sperre/Aufhebung mit Begründung; individuelle Overrides (`UserPermissionOverrides`); Sitzungen; letzte 20 Audit-Logs (ohne `system.audit.view` sichtbar). UI-Flags für Rollen-/Override-Rechte vorhanden.
- **Rollenmatrix** (`admin/roles/page.tsx`): 48 Rechte × Rollen, gruppiert nach Modul; geschützte Rechte markiert; Inline-Formular mit Pflichtgrund; System-Admin-Spalte fix. Gute fachliche Basis, aber sehr breite Tabelle (`min-w-[980px]`), keine Suche/Filter, keine Erklärung der effektiven Unterschiede zwischen Rolle und Override.
- **Server Actions** (`admin/actions.ts`): `changeRoleAction` (`roles.assign`), `suspendAccountAction`/`liftSuspensionAction` (`users.suspend`), `verifyEmailManuallyAction` (`users.verify_email`), `updateRolePermissionAction` (`roles.manage`), `setUserPermissionOverrideAction` (Rolle + Serviceprüfung `roles.assign`/`roles.revoke`). Fehler werden als `?error=`-Query zurückgeleitet.
- **APIs:** `users` (GET, `users.view`), `users/[id]` (GET), `users/role` (POST), `users/verify-email` und `users/[id]/verify-email` (POST), `users/[id]/permissions` (GET/PUT), `roles` (GET/PATCH). Kein API-Endpunkt für Profilbearbeitung oder Löschen trotz `users.manage`/`users.delete`.
- **Technische Schulden:** Keine Server-Pagination, doppelte Datenladung, fehlende Rechteprüfung auf Seiten, `users/[id]` zeigt Audit-Daten ohne Audit-Recht, Formularfehler über URL-Query, keine Bestätigung für sensible Rollenwechsel (nur Formular), Detailseite sehr lang und ohne Tab-Struktur.

#### B) News, Kategorien und Medien
- **Übersicht** (`admin/news/page.tsx`): Suche, Status-Tabs, Kennzahlen, Pagination 10, Tabelle mit Status/Zeit/Autor/Kategorie, Löschen per `DangerActionForm`, Aktionen für Veröffentlichung; Service `src/lib/news-service.ts` mit granularer Rechteprüfung und Workflow-Statusmaschine (`DRAFT → IN_REVIEW → APPROVED → SCHEDULED → PUBLISHED`, `ARCHIVED`, `restore`).
- **Editor** (`components/dashboard/NewsForm.tsx`, `NewsSchedulePanel.tsx`, `admin/news/create/page.tsx`, `admin/news/[slug]/edit/page.tsx`): zweispaltiger Aufbau (Inhalt links, Metadaten/Veröffentlichung rechts), Cover-Upload und Inline-Medienpicker über `POST /api/admin/news/media`, Markdown/Plain-Text-Umschaltung, SEO-Felder, Kategorie/Autor/Featured, Zeitplanung (Europe/Berlin), Vorschau in neuem Tab, Workflow-Buttons abhängig von Fähigkeiten und Status, Löschbereich.
- **Kategorien** (`admin/news/categories/page.tsx`): Anlegen/Bearbeiten mit Name, Slug, Icon, Farbe, Beschreibung, Bild, SEO, Sortierung, Aktiv; Bearbeitung nur mit `news.categories.manage`; Übersetzungen über separaten Bereich; kein Löschen, nur Deaktivieren; Server Actions `createNewsCategoryAction`/`updateNewsCategoryAction`.
- **Medien** (`admin/news/media/page.tsx`): Speicherquote, Liste mit Verwendung, Alt-Text/Bildunterschrift, Löschen unbenutzter Bilder; Upload nur im Editor; `deleteNewsMediaAction` liefert 409 bei Verwendung.
- **Vorschau** (`admin/news/[slug]/preview/page.tsx`): nutzt öffentliche `NewsArticle`-Komponente, Banner „nicht öffentlich“, `noindex`.
- **APIs:** `news` (GET/POST), `news/[id]` (GET/PUT/PATCH/DELETE), `news/categories` (GET/POST/PATCH), `news/media` (GET/POST), `news/media/[id]` (GET/PATCH/DELETE).
- **Technische Schulden:** Seiten prüfen überwiegend nur Rolle, nicht `news.view`/`news.create`/`news.edit_*`; Kategorien-/Medien-UI nutzt viele rohe Tailwind-Formulare; `news.media` wird als `POST /api/admin/news/media` mit `authorizeAdminMutation` (ADMIN-Rolle) geschützt, während News-SchreibAPIs ohne Rollenminimum auskommen; keine Vorschau-/Editor-Tests für Barrierefreiheit; News-Liste lädt `listAdminNews` serverseitig, aber Filterzustand nur per URL.

#### C) Benachrichtigungen
- **Admin-Seite** (`admin/notifications/page.tsx`): Kennzahlen gesamt/ungelesen/archiviert/Pflicht, Formular für Systemmitteilung (Nachricht 3–2000 Zeichen, Empfänger Alle/Rolle, Priorität, optionaler interner Link, Deduplizierungsschlüssel), Zustellstatus nach Kanal (aggregiert), Vorlagenkatalog (Vorlage, Kategorie, Priorität, Pflicht). Keine Vorlagenbearbeitung, kein Versandverlauf, keine Retry-/Queue-Steuerung, keine Pagination; Seite rendert Texte mit `DEFAULT_LOCALE` statt aktiver Sprache.
- **Service/Katalog:** `src/lib/notifications/catalog.ts` (10 Kategorien, 4 Prioritäten, 5 Kanäle, zentraler Vorlagenkatalog), `channels.ts` (Adapter-Registry; `IN_APP` verfügbar, `EMAIL`/`DESKTOP`/`DISCORD`/`PUSH` sind nicht verfügbare Stubs), `service.ts` (`notify`, `notifyMany`, `sendSystemAnnouncement` mit erneuter Permission-Prüfung, Zielgruppen `ALL`/`ROLE`/`PERMISSION`, Dedupe, Audit `SYSTEM_NOTIFICATION_SENT`), `worker.ts` (durable Zustellung mit Retry/Backoff; Cron/Schedule `api/schedules/notifications`).
- **API:** `POST /api/admin/notifications/broadcast` (granularer Guard ohne ADMIN-Rollenminimum; unterstützt auch `PERMISSION`-Zielgruppe, UI nicht).
- **Technische Schulden:** `getNotificationAdminStats` lädt alle Notification-/Delivery-Zeilen; UI kennt nur Rollen-Zielgruppe; externe Kanäle sind bewusst nicht verfügbar, werden aber im UI nur indirekt erklärt; Vorlagen sind nicht editierbar, obwohl die Permission-Beschreibung „Vorlagen verwalten“ lautet.

#### D) Analytics und Statistiken
- **Struktur:** `admin/analytics/layout.tsx` (Rolle ADMIN, Redirect), `analytics-tabs.tsx` (8 Tabs: Übersicht, Traffic, Releases, Downloads, Repository, Website, Zielgruppe, Synchronisierung), `_ui.tsx` (eigene `Card`, `Stat`, `Empty`, `ErrorPanel`, `DaysFilter`, `ChannelBadge`, `CountList`, `SimpleTable`, `ReleaseMeta`; Zahlen mit `de-DE`).
- **Seiten:** Übersicht (GitHub/Website getrennt), Traffic (GitHub 14 Tage + Archiv), Releases (Kanäle/Plattformen/Assets), Downloads (Anfragen, ausdrücklich keine bestätigten Downloads), Repository (Metadaten, Commits, Contributors, Punch Card, Code-Frequenz, Participation), Website (anonyme Aggregate), Zielgruppe (Länder/OS/Geräte/Plattformen), Sync (Quellenstatus, letzte 25 Läufe). Fehler werden je Seite als `ErrorPanel` abgefangen; keine Ersatzzahlen.
- **Weitere Datenquellen:** `src/lib/analytics/queries.ts` (Direktabfragen), `src/lib/analytics/sync.ts`, `watchdog.ts`, `schedule-execution.ts`, `schedules.ts`; manueller Sync über `GET|POST /api/admin/analytics/sync` (nur `analytics.view`, GET schreibt); Download-Sync über `POST /api/admin/downloads/sync` (CRON_SECRET oder `analytics.view`); Schedules in `vercel.json` für Analytics, Translations, News, Notifications.
- **Doppelung:** `/admin/downloads` (eigene Seite mit öffentlichem `PageHeader`/`Container`, `SyncButton`, Verlauf/Assets/Länder) und `/admin/analytics/downloads` zeigen verwandte Download-Daten mit unterschiedlicher Darstellung und Guard-Logik.
- **Technische Schulden:** Keine `analytics.view`-Prüfung auf den Seiten; `analytics/layout.tsx` leitet auch angemeldete Nicht-Admins auf Login statt auf 403; `_ui.tsx` dupliziert `portal-ui`-Muster; keine echten Diagramme (nur CSS-Balken/Tabellen), keine gemeinsame Zeitraum-/Export-Komponente; Zahlenformat fest `de-DE`; Sync-Mutation über GET.

#### E) Moderation, Meldungen, Entwickleranträge, Audit
- **Katalog-Moderation:** `admin/moderation/page.tsx` (offene Plugins/Themes, Filter, Suche, letzte 25 Reviews) und `moderation/[type]/[id]/page.tsx` (Beschreibung, Versionen, Review-Historie, Entscheidungsformular). Aktionen: `moderateAction` (`moderation.decide`), `removeCatalogEntryAction` (`moderation.decide`); API `GET /api/admin/moderation` (`moderation.view`), `POST /api/admin/moderation/decision` (`moderation.decide`, Same-Origin + Rate-Limit, Service prüft Pending-Status).
- **Meldungen:** `admin/reports/page.tsx` mit Status-Tabs und Karten; Aktionen `reportDecisionAction` (`reports.manage`): verwerfen, verwarnen, Konto sperren, Inhalt entfernen. Seite prüft weder `reports.view` noch Rolle direkt (nur Layout).
- **Entwickleranträge:** `admin/developer-applications/page.tsx` mit Status-Tabs und Entscheidungsformularen; `decideDeveloperApplicationAction` (`developer.manage`); N+1-Abfrage für Antragsteller; Seite ohne eigene Prüfung.
- **Audit:** `admin/audit/page.tsx` (Filter nach Suche/Aktion/Akteur, Pagination 20, Tabelle Aktion/Akteur/Zeit/Details; `ACTION_LABELS`-Mapping teils unvollständig, sonst Rohcode). Lädt alle Logs in den Speicher; Seite nur Rolle, API `GET /api/admin/audit-logs` prüft `system.audit.view`. Keine Detailansicht/Export.

#### F) Senderverzeichnis, Partner, Werbung, Datenquellen
- **Sender:** `admin/radio-stations/page.tsx` → `components/radio-stations/AdminStations.tsx` (Liste, Status-Badges, Aktionen für Moderationsstatus, Historie per `GET /api/admin/radio-stations/[id]`, Busy-ID und Fehlermeldung); `radio-stations/partners/page.tsx` → `AdminPartners.tsx` (Partnerstatus setzen); APIs `radio-stations` (GET/PATCH) und `radio-stations/partners` (GET/PATCH) mit `requireAdminActor` (`radio_stations.view`/`radio_stations.moderate`), **ohne Same-Origin/Rate-Limit**. Seiten prüfen nur Rolle.
- **Datenquellen:** `admin/data-sources/page.tsx` → `AdminDataSources.tsx` (Liste, Anlegen, Bearbeiten; kein Löschen); API `data-sources` (GET `analytics.view`, POST/PATCH `system.settings.manage`, ohne Same-Origin/Rate-Limit). Permission-Zuordnung passt nicht zur Gruppierung „Senderverzeichnis“.
- **Partner:** `admin/partners/page.tsx` (Client): StatCards, Tabelle, Partner anlegen/bearbeiten, Beziehungen anlegen/ändern, Historie-Panel; nutzt `portal-ui`-Komponenten und `PARTNER_STATUS`/`RELATIONSHIP_*`-Labels; APIs `partners` (GET/POST/PATCH), `partners/relationships` (POST/PATCH), `partners/[id]/history` (GET), `partners/stats` (GET) mit `partners.view`/`partners.manage`, Same-Origin manuell, kein Rate-Limit sichtbar.
- **Werbung:** Hub `admin/advertising/page.tsx` plus fünf Client-Seiten (`advertisers`, `applications`, `campaigns`, `creatives`, `placements`) mit `DashboardPageHeader`, `Panel`, `TableShell`, `Field`, `Notice`, `StatusBadge`; APIs unter `api/admin/advertising/*` mit `advertising.view`/`advertising.manage` und Same-Origin. Platzierungen sind nur lesend. `src/components/AdPlacement.tsx` existiert für öffentliche Ausspielung, wird aber derzeit in keiner öffentlichen Seite eingebunden (nur Definition gefunden); das Modul ist damit derzeit Backoffice/Bewerbung. Gemeinsame Statuslabels in `src/lib/advertising/labels.ts`. Keine sichtbare Rechteprüfung in den Seiten (Layout); Fehler-/Ladezustände je Seite unterschiedlich (Notice vs. Fehlerzustand, kein Retry-Button).

#### G) Rechtstexte, Übersetzungen, Custom Links, GitHub-Integration
- **Rechtstexte:** `admin/legal/page.tsx` (Dokumentübersicht, Privacy-Impact-Notizen), `admin/legal/[type]/page.tsx` (Vorlage aus Code, Entwurf, Diff, Veröffentlichen, Versionsverlauf, Wiederherstellen); Aktionen prüfen `system.legal.manage`, Seiten nur Rolle. Editor ist ein großes Textarea-Formular ohne Vorschau im Admin (öffentliche Seite verlinkt).
- **Übersetzungen:** `admin/translations/page.tsx` (670 Zeilen) + `translations/actions.ts`: Abdeckung, Engine/Provider-Konfiguration, Quota/Usage, Batch-Start, Review-Tabelle mit Bearbeiten/Status/Retranslate/Ablehnen, Historie, Datenschutzhinweis. **Alle Aktionen prüfen nur `requireAdminSession()` (Rolle), nicht `system.translations.manage`.** Seite sehr dicht, teils i18n, teils deutsch; keine Pagination.
- **Custom Links:** `admin/settings/custom-links/page.tsx` (Client): Liste und Formular (Position, URL, Typ, Labels, Sortierung, Aktiv), Löschen mit `window.confirm`; nicht in der Navigation; API `custom-links` mit `system.custom_links.manage`, aber ohne Same-Origin/Rate-Limit; Styling nutzt helles `bg-white`/`text-gray-*` mit `dark:`-Varianten und weicht vom dunklen Admin-Design ab.
- **GitHub-Integration:** `admin/settings/integrations/github/page.tsx` (Read-only): Status (Modus, App-ID, Installation, Webhook-Zeit/Ereignis, Secret-Status), Verbindungstest, Rechteübersicht, Sicherheitsleitfaden; eigene Rollenprüfung mit Redirect auf Login; keine Mutationen/Secret-Anzeige. Keine `system.settings.manage`-Prüfung.
- **System-Admin:** siehe 1.1; getrennte Shell und eigene Datenabfragen.

### 1.6 Designsystem, Responsive Verhalten, Barrierefreiheit und Tests

**Designsystem und Tokens (aktuell):**
- `src/app/globals.css`: Tailwind 4, `@theme inline` mit `--color-background: #07070a`, `--color-foreground: #ededf0`, Geist Sans/Mono; `:root { color-scheme: dark; }`; globale Fokusringe (`#a78bfa`), `prefers-reduced-motion`-Regel, `::selection`, `.bg-grid`. **Es gibt derzeit kein Light-Theme und keinen Theme-Umschalter**; die App ist dunkel gestaltet.
- Schrift: `next/font/google` Geist + Geist Mono in `src/app/[locale]/layout.tsx`; Überschriften `text-wrap: balance`, Absätze `text-wrap: pretty`.
- Layoutbreiten: öffentlich und Admin `max-w-7xl` (1280 px), Padding `px-4 sm:px-6 lg:px-8`; Admin-Sidebar `lg:w-64`; Header sticky, 64 px hoch.
- Farbskala: Hintergründe `zinc-950`/`zinc-900/60`/`zinc-800`, Text `white`/`zinc-100..500`, Primärfarbe `violet-500/600`, Admin-/Destruktivakzent `rose`, Status `emerald` (Erfolg), `amber` (Warnung), `rose` (Fehler), `sky`/`blue` (Info/Beta), `teal`/`purple` (weitere Status in News). Analytics nutzt zusätzlich `#0b0b10` und feste Kanal-Akzentfarben aus `src/lib/analytics/channel.ts`.
- Wiederverwendbare UI-Bausteine:
  - `src/components/ui/button.tsx`: `Button`, `ButtonLink`, `buttonStyles` mit Varianten `primary`/`secondary`/`ghost`/`destructive`, Größen `sm`/`md`/`lg`, Fokusring, Disabled-Opacity.
  - `src/components/ui/badge.tsx`: `Badge` mit Tönen `neutral`/`accent`/`success`/`warning`/`danger`/`beta`.
  - `src/components/ui/states.tsx`: `EmptyState`, `ErrorState`, `CatalogueSkeleton` (überwiegend öffentlich; im Admin nicht genutzt).
  - `src/components/ui/icons.tsx`: eigenes Icon-Set; `lucide-react` ist als Dependency vorhanden.
  - `src/components/ui/layout.tsx`: `Container`, `PageHeader`, `SectionHeading` (öffentliches Layout; teils im Admin verwendet).
  - `src/components/dashboard/*`: `DashboardPageHeader`, `DashboardBreadcrumbs`, `DashboardNav`, `AccessDenied`, `DangerActionForm`, `RoleChangeForm`, `ManualEmailVerificationForm`, `NewsForm`, `NewsSchedulePanel`, `ModerationDecisionForm`, `CatalogStatusBadge` u. a.
  - `src/components/admin/portal-ui.tsx`: `fieldClass`, `Panel`, `StatCard`, `TableShell`, `TableHead`, `Th`, `Td`, `EmptyRow`, `StatusBadge`, `Field`, `Notice`, `FormGrid`, `smallButtonClass` – wird in 15 Admin-Dateien genutzt, aber nicht durchgängig.
- Verbreitung: `DashboardPageHeader` in 7 Dateien, `TableShell` in 5, `Button` in 16, `Badge` in 13, `EmptyState`/`ErrorState` in 0 Admin-Dateien. Gleichzeitig 53 rohe `rounded-lg border`-Vorkommen, 46 `bg-zinc-900/60`-Vorkommen und 12 Tabellen mit `min-w-[...]`; 9 Client-Komponenten/Seiten unter `(admin)`.

**Responsive Verhalten (aktuell):**
- Sidebar ab `lg` (1024 px), Mobilmenü als `<details>` darunter; Inhalt einspaltig, Tabellen in `overflow-x-auto`-Containern mit Mindestbreiten (z. B. Rollenmatrix 980 px, Benutzer/Kampagnen 44–58 rem); Formulare nutzen `grid sm:grid-cols-2` / `lg:grid-cols-4`; Kartenraster `sm:grid-cols-2 lg:grid-cols-4`.
- Client-Seiten (Advertising, Partner, Custom Links) laden nach Mount und zeigen einfachen Lade-Text; Fehler werden meist als `Notice` oben angezeigt, teils ohne Retry. `window.confirm()` wird in Custom Links genutzt; für destruktive Aktionen im News-Bereich wird `DangerActionForm` mit nativem `<dialog>` (`showModal()`, Escape/Backdrop, `aria-labelledby`/`aria-describedby`) verwendet. Ein einheitlicher Dialog für alle Bestätigungen fehlt.
- Positiv: Tabellen sind horizontal scrollbar statt abgeschnitten; `TableShell` erzwingt `caption` (sr-only); Fokusringe und `aria-current` in Navigation/Tabs; `ChannelBadge` nutzt Farbe **und** Text; globale Reduced-Motion-Regel; Skip-Link im Root-Layout.
- Negativ: Breakpoint-Mix 1024 vs. 1280; `<details>`-Mobile-Nav bleibt offen; keine Sticky-Spalten bei breiten Tabellen; Touch-Ziele teils klein (`px-2 py-1`, `text-[10px]`); viele kleine Textfarben (`zinc-500` auf `zinc-900`) kritisch für Kontrast; 12 von 51 `<label>`-Elementen im Admin ohne `htmlFor`; mehrere rohe Tabellen ohne `caption`/`scope`; Status teils nur farblich (z. B. Rollen-Strings in Dashboard „Rolle: ADMIN“, Verifiziert-Häkchen mit Text meist vorhanden); Fehlermeldungen über URL-Query (`?error=...`) statt feldbezogener Live-Region; `createServerI18n(DEFAULT_LOCALE)` in Benachrichtigungen; feste `de-DE`-Formatierung in Analytics.

**Internationalisierung:** 7 Locales (`de`, `en`, `nl`, `fr`, `es`, `it`, `pl`) in `src/i18n/config.ts`; `useI18n()` liefert `t`, `locale`, `format`; `src/lib/format.ts` akzeptiert Locale, Standard bleibt Deutsch. Admin-Navigation nutzt i18n-Keys, die meisten Admin-Seiteninhalte sind jedoch hartcodiert deutsch; Breadcrumbs sind deutsch; Datumsangaben nutzen überwiegend den Default (`de`).

**Tests (Bestand):**
- Unit/Component: `src/app/[locale]/(admin)/__tests__/analytics-pages.test.tsx` (Übersicht, Traffic, Downloads, Website, Fehlerzustände), `download-analytics-page.test.tsx`, `src/components/admin/__tests__/IconSelector.test.tsx`; API-/Service-Tests u. a. `permissions.test.ts`, `permissions.integration.test.ts`, `news-workflow-routes.test.ts`, `news-media-routes.test.ts`, `notification-routes.test.ts`, `manual-verification-routes.test.ts`, `custom-links-routes.test.ts`, `analytics-*-route.test.ts`, `roles` über E2E.
- E2E (`e2e/`): `dashboard.spec.ts` (Laden, fehlende Daten), `analytics.spec.ts` (Übersicht, leere Daten), `roles.spec.ts` (USER abgewiesen, ADMIN darf), `news.spec.ts` und `news-guards.spec.ts` (Workflow, Zeitplanung, Medien, XSS/Plaintext, Guards), `github-failure.spec.ts` (503-Toleranz); weitere E2E-Dateien betreffen öffentliche Seiten/Desktop.
- Abdeckungslücken: keine dedizierten Tests für die meisten Admin-Seiten (Benutzerdetail, Rollenmatrix-Interaktion, Moderation, Reports, Developer Applications, Partner, Radio Stations, Advertising, Legal, Translations, Custom Links, System-Admin, GitHub-Status), keine systematische Rechte-Matrix über alle Routen, keine Barrierefreiheitstests für Admin-Komponenten, keine Responsive-/Viewport-Tests, keine Tests für Audit-Filter/Pagination.

---

## 2. Redesign-Konzept (Zielbild)

### 2.1 Leitprinzipien und Ziele

1. **Aufgaben statt flacher Liste:** Navigation nach Arbeitsabläufen gruppieren; häufige Aufgaben in ≤ 2 Klicks; selten genutzte Werkzeuge in Gruppen statt Hauptebene.
2. **Berechtigungen sichtbar und ehrlich:** Ein Eintrag erscheint nur, wenn die Zielroute tatsächlich zugänglich ist. Jede Route, API und Server Action nutzt dieselbe Permission-Definition; UI ist Hinweis, Server bleibt Quelle der Wahrheit.
3. **Ein Shell- und Komponentensystem:** Bestehende Bausteine (`Button`, `Badge`, `portal-ui`, `DashboardPageHeader`, `EmptyState`/`ErrorState`) zu einem verbindlichen Admin-UI ausbauen statt paralleler Einzelstile.
4. **Konsistente Zustände:** Laden (Skeleton), Leer, Fehler mit Wiederholung, Pending/Disabled, Erfolg/Fehler mit klarer, zugänglicher Rückmeldung – überall gleich.
5. **Barrierefreiheit und Mehrsprachigkeit ab Start:** Semantische Tabellen, fokussierte Dialoge, Tastaturbedienung, Live-Regionen, Locale-Formatierung; Admin-Texte über i18n-Keys (Deutsch als Quelle, weitere Sprachen nachziehen).
6. **Stabile URLs und inkrementelle Migration:** Bestehende Routen/APIs bleiben erreichbar; Zusammenführungen nur mit Redirects/Aliassen; öffentliche Seiten und APIs werden nicht versehentlich verändert.
7. **Sicherheits- und Betriebsschulden zuerst:** Bevor Oberflächen umgebaut werden, müssen Guard-Inkonsistenzen, CSRF-/Rate-Limit-Lücken und der schreibende GET-Sync bereinigt werden; sonst zementiert das Redesign die Fehler.

### 2.2 Informationsarchitektur und Ziel-Seitenstruktur

**Vorschlag für die Hauptnavigation (7 Gruppen, Seiten bleiben unter ihren bestehenden URLs erreichbar):**

| Gruppe | Eintrag / Untereinträge | Route(n) | Mindestberechtigung (Ziel) |
|---|---|---|---|
| **Übersicht** | Dashboard | `/admin` | ADMIN-Rolle; Inhalte nach Rechten gefiltert |
| **Redaktion** | News (Liste, Neu, Bearbeiten, Vorschau) · Kategorien · Mediathek · Moderation · Meldungen | `/admin/news`, `/admin/news/create`, `/admin/news/[slug]/edit`, `/admin/news/[slug]/preview`, `/admin/news/categories`, `/admin/news/media`, `/admin/moderation`, `/admin/moderation/[type]/[id]`, `/admin/reports` | News: `news.view`; Moderation: `moderation.view`; Meldungen: `reports.view` (jeweils Schreibrechte separat) |
| **Benutzer & Zugriff** | Benutzer · Rollen & Rechte · Entwickleranträge | `/admin/users`, `/admin/users/[id]`, `/admin/roles`, `/admin/developer-applications` | `users.view` · `roles.view` · `developer.manage` (Entscheidung siehe 2.9) |
| **Sender, Partner & Werbung** | Senderverzeichnis · Partner · Werbung (Partner, Bewerbungen, Kampagnen, Werbemittel, Platzierungen) | `/admin/radio-stations`, `/admin/radio-stations/partners`, `/admin/partners`, `/admin/advertising`, `/admin/advertising/advertisers`, `/admin/advertising/applications`, `/admin/advertising/campaigns`, `/admin/advertising/creatives`, `/admin/advertising/placements` | `radio_stations.view` · `partners.view` · `advertising.view` |
| **Analytics** | Analytics (Tabs: Übersicht, Traffic, Releases, Downloads, Repository, Website, Zielgruppe, Synchronisierung) · Download-Statistik (zusammengeführt) | `/admin/analytics`, `/admin/analytics/*`, `/admin/downloads` (Redirect/Alias auf `/admin/analytics/downloads`) | `analytics.view`; manueller Sync: siehe Entscheidung `analytics.sync` |
| **Inhalte & Kommunikation** | Benachrichtigungen · Rechtstexte · Übersetzungen · Custom Links | `/admin/notifications`, `/admin/legal`, `/admin/legal/[type]`, `/admin/translations`, `/admin/settings/custom-links` | `system.notifications.manage` · `system.legal.manage` · `system.translations.manage` · `system.custom_links.manage` |
| **System** | Datenquellen · GitHub-Integration · Audit-Protokoll · Systemadministration (nur `SYSTEM_ADMIN`) | `/admin/data-sources`, `/admin/settings/integrations/github`, `/admin/audit`, `/system-admin` | Datenquellen: `system.settings.manage` (oder `radio_stations.*`, Entscheidung) · `system.settings.manage` · `system.audit.view` · `SYSTEM_ADMIN` |

**Unterstrukturen statt neuer Top-Level-Punkte:**
- **News-Hub:** Kopf mit Tabs „Artikel“, „Kategorien“, „Mediathek“; Liste/Editor/Vorschau bleiben eigene Routen (Deep-Links, E2E-Stabilität).
- **Benutzerdetail:** Tabs „Übersicht“, „Rollen & Rechte“ (Rollenwechsel, Overrides, effektive Rechte), „Sicherheit“ (Verifizierung, Sperre, Sitzungen), „Aktivität“ (Audit, nur mit `system.audit.view`).
- **Werbung:** Ein Hub mit Tabs für Partner, Bewerbungen, Kampagnen, Werbemittel, Platzierungen; bestehende Unterseiten bleiben.
- **Analytics:** bestehende Tab-Navigation beibehalten, `DaysFilter` als gemeinsame Toolbar; `/admin/downloads` als Alias/Redirect, damit alte Links funktionieren.
- **Einstellungen/System:** `/admin/settings` als optionale Übersichtsseite (nur falls benötigt) mit Karten für Custom Links, GitHub-Integration, Datenquellen; keine erfundenen neuen Einstellungen.
- **System-Admin:** `/system-admin` bleibt als klar abgegrenzter Bereich für `SYSTEM_ADMIN`; optional gleiche Shell/Komponenten, aber eigenständige Navigation und rote Kennzeichnung. Die Zusammenführung der Shell ist eine Design-Entscheidung, keine Pflicht.

**Routing-Regeln:**
- Bestehende URLs nicht ohne Redirect entfernen. Für Konsolidierungen (z. B. `/admin/downloads` → `/admin/analytics/downloads`) serverseitige Redirects mit erhaltenen Query-Parametern einplanen.
- Jede Route deklariert in einer zentralen Konfiguration (`src/lib/admin-navigation.ts`, neu): Pfad, Label-Key, Icon, Gruppe, `requiredPermission`/`anyOf`, `systemAdminOnly`, Breadcrumb-Schlüssel. Navigation, Breadcrumbs und Route-Guard-Mapping nutzen dieselbe Datei.
- Detailrouten mit Entitätsnamen im Breadcrumb (z. B. Benutzername, Artikeltitel) statt „Detail“; keine Links auf nicht existierende Zwischenrouten.

### 2.3 Navigation

**Desktop-Shell:**
- Eigene Admin-Shell statt öffentlichem `Header`/`Footer`: schmale Topbar (56–64 px) mit Brand/„Zur Website“, Breadcrumbs, globaler Suche/Befehlspalette (`Strg/Cmd+K`), Benachrichtigungsglocke (bestehende `NotificationBell`), Sprachwahl und Benutzerkonto-Menü; darunter Sidebar (x) und Inhalt. Dadurch entfallen öffentliche Navigationsablenkung und unnötige Header-Datenabfragen im Admin.
- Sidebar 256–272 px, sticky, einklappbar (nur Icons/Expander, Zustand pro Benutzer in `localStorage`); Gruppen als aufklappbare Sektionen mit Persistenz des Aufklappzustands; innerhalb der Gruppe max. 5–7 Einträge. Aktive Gruppe automatisch öffnen; `aria-current="page"`; Fokusringe; Badge für offene Aufgaben (nur wenn günstig/permission-geprüft verfügbar, sonst weglassen).
- **Favoriten/zuletzt besucht:** optional „Angeheftet“-Bereich oben (max. 5 Einträge), gespeichert als UI-Präferenz; beim Laden gegen aktuelle Berechtigungen filtern. Keine neue DB-Tabelle nötig, falls lokal pro Browser gewünscht; sonst spätere Erweiterung.
- **Befehlspalette:** Eingabe öffnet Dialog mit Seiten, Aktionen und optional Benutzer-/News-/Geräte-Suche. Alle Treffer serverseitig oder gegen die bereits geladene, serverseitig gefilterte Navigationskonfiguration prüfen; keine Treffer aus unberechtigten Bereichen, keine sensiblen Daten im Client-Cache. Tastaturbedienung (Pfeile, Enter, Escape), `aria-modal`, Fokusfalle.
- **Breadcrumbs:** aus Route-Konfiguration + Seitentitel; Root „Administration“ → Gruppe → Seite → Entität; lokalisierte Labels; letzte Stufe `aria-current="page"`; Zwischenstufen nur verlinken, wenn eine Route existiert.
- **Mobile/Tablet:** Unter `lg` (oder einheitlich unter `xl`, siehe Designsystem) eine Off-Canvas-Navigation (Drawer) statt `<details>`: Burger in der Topbar, Fokusfalle, Escape/Backdrop schließt, Schließen bei Routenwechsel, Body-Scroll-Sperre, sichtbarer Close-Button; keine dauerhaft offene Liste. Topbar auf Mobil kompakt (Titel/Breadcrumb gekürzt, Aktionen in Overflow-Menü).
- **Rollen-/Rechte-Verhalten:** Navigation wird serverseitig aus Session + effektiven Rechten + `admin-navigation.ts` gebaut und als gefilterte Struktur an die Client-Navigation übergeben. Kein Eintrag für Seiten ohne Zugriff; keine leeren Gruppen. Bei direktem Aufruf einer unberechtigten Route: gestaltete 403-Seite mit Bereich, benötigter Berechtigung und Rücklink (keine Daten, kein Redirect auf Login für angemeldete Nutzer).
- **System-Admin:** In der Sidebar unter „System“ als hervorgehobener Eintrag nur für `SYSTEM_ADMIN`; `/system-admin` behält eigene Shell oder nutzt dieselbe Shell mit eigener Navigation (Entscheidung 2.9).

### 2.4 Komponenten-System

**Vorgehen:** Bestehende Primitives weiterverwenden und in ein verbindliches Admin-Set überführen; keine parallele zweite Button-/Badge-Welt. `portal-ui.tsx`-Komponenten nach `src/components/ui/admin/` (oder `src/components/admin/ui/`) verschieben/exportieren und `portal-ui.tsx` als Kompatibilitäts-Re-Export erhalten, damit bestehende Importe nicht brechen.

| Komponente | Aufgabe | Basis / Wiederwendung | Pflichtanforderungen |
|---|---|---|---|
| `AdminShell` / `AdminTopbar` / `AdminSidebar` / `MobileDrawer` | Rahmen, Navigation, Topbar | `DashboardNav`-Logik, `LanguageSelector`, `NotificationBell`, `AccountDropdown`-Muster | Skip-Link vorhanden; Landmarks; Fokusfalle im Drawer; aktive Zustände; responsive Breakpoints |
| `CommandPalette` / `AdminSearch` | Schnellzugriff und Suche | neue Client-Komponente + serverseitige Suchroute je Datenart | `Strg/Cmd+K`, Escape, Fokusfalle, Rechtefilter, Lade-/Leerzustand |
| `Breadcrumbs` | Pfadnavigation | `DashboardBreadcrumbs` ersetzen | konfigurationsbasiert, lokalisiert, keine toten Links, Entitätsnamen |
| `PageHeader` | Titel, Beschreibung, Aktionen, Zurück-Link | `DashboardPageHeader` + `Button`/`ButtonLink` | ein `<h1>`, Actions umbrechen auf Mobil, optionale Metadaten |
| `Toolbar` / `FilterBar` / `Tabs` | Suche, Filter, Status-Tabs, Zeitraum | `DaysFilter`, bestehende Tab-Stile, URL-Suchparameter | URL als Zustandsquelle (teilbare Links), Reset, `aria-current`, mobil einklappbar |
| `DataTable` / `Pagination` | Listen, Sortierung, Auswahl | `TableShell`/`TableHead`/`Th`/`Td`, `EmptyRow` | `<caption>`/`scope`, `aria-sort`, horizontaler Scroll oder Karten-Fallback, Server-Pagination, Lade-Skeleton, Fehler mit Retry, Tastatur |
| `Field` + Eingaben (`Input`, `Select`, `Textarea`, `Checkbox`, `DateTimeField`) | Formulare | `portal-ui.Field`, `fieldClass`, `FormGrid` | Label-Verknüpfung, `aria-describedby`, Fehler mit `role="alert"`, Required-Kennzeichnung, konsistente Fokuszustände |
| `FormSection` / `StickyFormActions` | Gruppierte Formulare, Speichern/Abbrechen | `Panel`, News-Editor-Layout | Fehlerzusammenfassung oben, Pending/Disabled, ungespeicherte Änderungen warnen (wo sinnvoll) |
| `ConfirmDialog` / `DangerAction` | Bestätigung destruktiver Aktionen | `DangerActionForm` (natives `<dialog>`) verallgemeinern | Fokusfalle/-rückgabe, Escape, klare Konsequenz, optional Bestätigungstext, Pending-Zustand; ersetzt `window.confirm` und Einzelformulare |
| `ToastProvider` + `useToast` | Transiente Erfolgs-/Fehlermeldungen | neue Komponente, `aria-live="polite"`/`assertive` | nicht für Formularfehler als einzige Anzeige; Auto-Dismiss pausiert bei Fokus/Hover; Screenreader-Ansage |
| `StatusBadge` / `RoleBadge` | Status, Rollen, Prioritäten | `ui/badge.tsx` + zentrale Label-Maps (`advertising/labels.ts`, News-, Radio-, Report-Status) | immer Text + Farbe, konsistente Töne, keine Farbe allein |
| `StatCard` / `KpiGrid` | Kennzahlen | `portal-ui.StatCard` | Wert/Label/Hinweis, `–` statt Ersatzzahlen, klickbar nur wenn Ziel berechtigt |
| `ChartCard` / `BarList` / `Sparkline` / `TimeSeries` | Analytics-Visualisierung | `_ui.Card`, `CountList` | semantische Tokens, Zahlen mit Locale, Tabellen-/Textalternative, keine Farbe allein, Reduced Motion |
| `EmptyState` / `ErrorState` / `Skeleton` | Zustände | `ui/states.tsx` | `ErrorState` mit Retry-Aktion und optional Referenz-ID; Skeleton `aria-hidden`; konsistente Abstände |
| `DetailDrawer` / `DetailPanel` | Seitliche Details (z. B. Bewerbung, Historie) | `Panel` | fokussierbar, schließbar, auf Mobil Vollbild-Sheet |
| `PermissionGate` / `usePermissions` | UI-Hinweise | serverseitig gelieferte effektive Rechte | nur Komfort; niemals Sicherheitsgrenze; versteckt oder deaktiviert mit Erklärung |
| `NewsEditor`, `MediaPicker`, `SchedulePanel`, `LegalEditor` | Fachkomponenten | bestehende `NewsForm`, `NewsSchedulePanel` | in neues Form-/Panel-System einbetten, Tests erhalten |

**Einheitliche Daten- und Fehlerverträge:**
- API-Antworten bleiben kompatibel, werden aber langfristig auf `{ error: string, message: string, fields?: Record<string,string[]> }` vereinheitlicht; HTTP-Status konsistent (401 nicht angemeldet, 403 angemeldet ohne Recht, 404 nicht gefunden, 409 Konflikt, 429 Limit, 503 nicht konfiguriert).
- Client-Mutationen: Button während Anfrage deaktiviert + Spinner/Text; Erfolg → Toast/Inline-Notice + gezielte Aktualisierung; Fehler → feldbezogen oder Formular-Notice; kein stilles Verschlucken.
- Listen: serverseitige Pagination/Sortierung/Filtersuche als Standard für Benutzer, Audit, News, Partner, Werbepartner, Sender, Übersetzungen; Kennzahlen per `count`/Aggregation statt Laden aller Zeilen.
- Kein `window.confirm()` in neuem Code; bestehende Vorkommen schrittweise ersetzen.

### 2.5 Designsystem-Vorgaben

**Semantische Tokens (Vorschlag, in `src/app/globals.css` / Tailwind `@theme` zu definieren):**
- Flächen: `--admin-bg` (`#07070a`), `--surface-1` (`#0b0b10`/`zinc-900/60`), `--surface-2` (`zinc-900`), `--surface-3` (`zinc-800/60`), `--surface-hover` (`zinc-800/40`).
- Rahmen: `--border-subtle` (`rgb(255 255 255 / 0.08)`), `--border-strong` (`zinc-700`), `--border-focus` (`violet-400`).
- Text: `--text-primary` (`#f4f4f5`), `--text-secondary` (`zinc-300`), `--text-muted` (`zinc-400`), `--text-faint` (`zinc-500`, nur für große/sekundäre Meta-Texte mit geprüftem Kontrast).
- Marke/Aktionen: `--brand` (`violet-500/600`), `--brand-soft` (`violet-500/10`), `--brand-text` (`violet-300`).
- Admin/System: `--admin-accent` (`rose-400/500`) ausschließlich für Admin-Kennzeichnung, destruktive Aktionen und Systemwarnungen; nicht als allgemeine Primärfarbe.
- Status: `success` (emerald), `warning` (amber), `danger` (rose), `info` (sky), `neutral` (zinc) – als Badge-/Notice-Varianten mit geprüftem Kontrast.
- Fokus: einheitlicher 2-px-Ring `violet-400` mit Offset; `:focus-visible` global bleibt.

**Typografie:** Geist Sans für UI, Geist Mono für IDs, Codes, Zahlen in Tabellen; Skala: Seiten-Titel 24–28 px (`text-2xl`/`text-3xl`), Abschnitt 16–18 px, Fließtext 14 px, Meta 12 px, Tabellen-Header 11–12 px uppercase mit Tracking; `font-variant-numeric: tabular-nums` für Zahlen/KPIs; Zeilenlänge in Beschreibungen auf `max-w-2xl`/`max-w-3xl` begrenzen.

**Abstände, Radien, Dichte:** 4-px-Raster; Seitenabschnitte 24/32 px; Karten-Padding 16/24 px; Tabellenzellen 12 px vertikal/16 px horizontal; Radien 8 px (Controls), 12 px (Karten/Buttons), 16–24 px (Panels/Hero); Schatten sparsam; Sidebar 256–272 px; Topbar 56–64 px; Content `max-w-7xl` beibehalten oder für Datentabellen kontrolliert auf `max-w-[90rem]` erweitern (Entscheidung).

**Dark/Light:** Aktuell existiert nur ein dunkles Theme (`color-scheme: dark`, keine Theme-Umschaltung). Das Redesign führt semantische Tokens ein, damit ein späteres Light-Theme ohne Neuschreiben möglich wäre. **Ein Light-Theme oder Theme-Umschalter ist nicht Teil dieses Konzepts** und benötigt eine eigene Entscheidung (Kontrast, öffentliche Seiten, Systemeinstellungen). Die Legacy-Klassen `bg-white dark:bg-gray-800` in Custom Links/AdPlacement werden durch semantische Tokens ersetzt.

**Icons & Motion:** Bestehendes `src/components/ui/icons.tsx` (oder `lucide-react`, bereits Dependency) konsistent nutzen; Emojis nicht als Funktionsicons. Übergänge 150 ms, `prefers-reduced-motion` bleibt global aktiv; Lade-Spinner nur bei echter Pending-Aktion.

**Umsetzungsregel:** Neue Admin-Seiten verwenden ausschließlich Admin-Komponenten; bei Bestandsseiten werden rohe Styles schrittweise ersetzt. `DashboardPageHeader`, `panel-ui`-Komponenten und `ui/states` werden zuerst zusammengeführt; öffentliche Komponenten bleiben unverändert.

### 2.6 Berechtigungslogik (Zielmodell)

**Grundregeln:**
1. **Server ist Quelle der Wahrheit:** Jede Admin-Seite (nicht nur das Layout), jede API und jede Server Action löst Session + effektive Rechte aus PostgreSQL auf und prüft die konkrete Berechtigung. UI-Verstecken/Deaktivieren ist nur Komfort.
2. **Ein Guard-Modell:** Empfehlung: Admin-Bereich bleibt rollenbasiert ab `ADMIN` (Layout + Seiten), granulare Rechte schränken innerhalb des Bereichs ein und sind zusätzlich erforderlich. Damit verschwindet die aktuelle Inkonsistenz, dass granulare APIs ohne Rollenminimum erreichbar sind. Falls bewusst delegierte Nicht-Admin-Redakteure gewünscht sind, muss stattdessen eine explizite `admin.access`-Berechtigung eingeführt und das Layout permission-basiert gemacht werden – nicht beides mischen (Entscheidung 2.9).
3. **Kritische Aktionen doppelt prüfen:** Wie heute in News-/Rollen-/Notification-/Radio-Services: Route/Action prüft Permission, Service prüft im Transaktionskontext erneut (inkl. Ownership, Zielstatus, letzter System-Admin-Schutz).
4. **Mutationen:** Jede schreibende Admin-Route nutzt denselben Baustein (Same-Origin → Session + Rolle + Permission → Rate-Limit → Service), d. h. `authorizeAdminMutation` bzw. eine Erweiterung für granulare Admin-Fälle. Keine schreibenden GET-Anfragen. `downloads/sync` als Cron-Endpunkt klar trennen (eigene Route oder dokumentierter Header-Pfad mit denselben Schutzregeln).
5. **Konsistente Fehler:** 403 mit stabiler Fehlerform, keine Datenleckage; keine Redirects auf Login für angemeldete Nutzer; 401 nur ohne Session.
6. **Audit:** Jede administrative Mutation schreibt einen Audit-Eintrag mit Akteur, Ziel, Ergebnis und – wo verlangt – Grund; keine Tokens/Secrets/Passwörter. Audit-Einsicht nur mit `system.audit.view`.
7. **Navigation aus Rechten:** `src/lib/admin-navigation.ts` definiert pro Eintrag `requiredPermission`/`anyOf`; serverseitig gefilterte Navigation. Bei Rechteentzug verschwinden Einträge sofort (Session wird pro Anfrage neu validiert).

**Ziel-Matrix je Route (Lesen / Schreiben):**

| Bereich / Route | Lesen | Schreiben / Aktionen | Anmerkung |
|---|---|---|---|
| `/admin` Übersicht | ADMIN-Rolle; Kacheln nach Rechten gefiltert | – | Kacheln nur verlinken, wenn Zielberechtigung vorhanden; korrekte Zuordnung (News-Kachel → News) |
| `/admin/users`, `/admin/users/[id]` | `users.view` | Rolle: `roles.assign`/`roles.revoke`; Sperre: `users.suspend`; Verifizierung: `users.verify_email`; Overrides: `roles.assign`/`roles.revoke` | Audit-Tab zusätzlich `system.audit.view`; `users.manage`/`users.delete` nur falls Funktionen ergänzt werden |
| `/admin/roles` | `roles.view` | `roles.manage` (geschützt, nur `SYSTEM_ADMIN` für geschützte Rechte) | Matrix bleibt; System-Admin-Spalte unveränderlich |
| `/admin/developer-applications` | `developer.manage` (oder neue Berechtigung, Entscheidung) | `developer.manage` | Aktuelle Aktion nutzt `developer.manage` |
| `/admin/news`, `/admin/news/create`, `/admin/news/[slug]/edit`, `/preview` | `news.view` | Erstellen `news.create`; Bearbeiten `news.edit_own`/`news.edit_any`; Workflow gemäß `NEWS_ACTION_PERMISSIONS`; Löschen `news.edit_own` (eigener Entwurf) oder `news.edit_any` | Vorschau ebenfalls `news.view`; Service prüft erneut |
| `/admin/news/categories` | `news.view` | `news.categories.manage` | Bestehende Logik |
| `/admin/news/media` | `news.view` | `news.media.manage` (Upload/Ändern/Löschen) | Upload im Editor und Mediathek einheitlich |
| `/admin/moderation`, `/[type]/[id]` | `moderation.view` | `moderation.decide` | Entscheidung und Entfernung |
| `/admin/reports` | `reports.view` | `reports.manage` | Bisher nicht durchgesetzt |
| `/admin/radio-stations`, `/[partners]` | `radio_stations.view` | `radio_stations.moderate` | Seiten auf gleiche Permission ziehen |
| `/admin/partners` | `partners.view` | `partners.manage` | – |
| `/admin/advertising/**` | `advertising.view` | `advertising.manage` | Seite und API angleichen |
| `/admin/analytics/**`, `/admin/analytics/sync` | `analytics.view` | Sync nur mit separater Berechtigung (z. B. neue `analytics.sync`, Entscheidung) oder mindestens `analytics.view` + Same-Origin/Rate-Limit | GET darf nicht schreiben; `/admin/downloads` als Alias |
| `/admin/notifications` | `system.notifications.manage` | `system.notifications.manage` (Broadcast) | Vorlagenpflege langfristig explizit |
| `/admin/legal`, `/[type]` | `system.legal.manage` (oder separates Leserecht, Entscheidung) | `system.legal.manage` | Veröffentlichen/Wiederherstellen nur mit Schutz |
| `/admin/translations` | `system.translations.manage` | `system.translations.manage` | Aktionen müssen die Permission endlich prüfen |
| `/admin/settings/custom-links` | `system.custom_links.manage` | `system.custom_links.manage` | In Navigation aufnehmen |
| `/admin/data-sources` | `system.settings.manage` oder `radio_stations.*` (Entscheidung) | `system.settings.manage` | Aktuell GET `analytics.view`, POST/PATCH `system.settings.manage` – inkonsistent |
| `/admin/settings/integrations/github` | `system.settings.manage` | keine Mutationen | Read-only-Status; Secrets nie anzeigen |
| `/admin/audit` | `system.audit.view` | – | Nur lesend, kein Löschen/Ändern in der UI |
| `/system-admin` | `SYSTEM_ADMIN` | – (nur CLI für Bootstrap/Recovery) | Bleibt oberste Ebene |

**Rollenverhalten im Zielbild:**
- **SYSTEM_ADMIN:** alle Bereiche inklusive Systemverwaltung; darf geschützte Rechte und Rollenbündel ändern; Zielschutz (letzter System-Admin, kein Selbst-Entzug) bleibt serverseitig.
- **ADMIN (Vollbundle):** nutzt alle Module; geschützte Rechte nur lesen (Änderung nur SYSTEM_ADMIN).
- **ADMIN mit Einschränkungen (DENY-Override oder angepasstes Rollenbundle):** sieht nur erlaubte Gruppen/Einträge, darf nur erlaubte Lese-/Schreibaktionen ausführen; verbotene Direkt-URLs ergeben eine gestaltete 403-Seite ohne Daten; Dashboard blendet nicht erlaubte Kacheln aus.
- **DEVELOPER/USER:** kein Zugriff auf `/admin` und `/system-admin` (sofern nicht Entscheidung für delegierte Admin-Rechte getroffen wird); Rollen-/Override-GRANTs, die aktuelle APIs erreichen, werden durch die einheitliche Rollen-Untergrenze geschlossen.
- **Overrides:** GRANT/DENY mit Ablauf bleiben; DENY gewinnt; abgelaufene ignoriert; UI zeigt effektive Rechte und Herkunft (Rolle/Override) im Benutzerdetail.

**Erforderliche Vorarbeiten vor dem UI-Redesign (Phase 0):**
1. Seiten-Guards auf die Ziel-Matrix anheben (insbesondere Audit, Translations, Reports, Moderation, Advertising, Partners, Radio, Data Sources, Analytics, Downloads, GitHub, Benutzer, News, Legal, Custom Links).
2. API-Guards vereinheitlichen (Rollen-Untergrenze gemäß Entscheidung; `system.translations.manage`, `reports.view` tatsächlich nutzen; `requireAdminActor`/granulare Helfer angleichen).
3. Same-Origin + Rate-Limit für `custom-links`, `data-sources`, `radio-stations`, `downloads/sync`, `analytics/sync`, Advertising- und Partner-Mutationen ergänzen.
4. `GET /api/admin/analytics/sync` abschaffen oder auf reines Status-Lesen umstellen; schreibenden Sync nur per POST mit Schutz.
5. Fehlervertrag und 401/403-Semantik vereinheitlichen; Query-Error-Leaks durch strukturierte Rückmeldungen ersetzen.

### 2.7 Responsive- und Barrierefreiheits-Konzept

**Breakpoints und Verhalten:**

| Breite | Shell | Inhalt / Tabellen | Formulare / Dialoge |
|---|---|---|---|
| ≥ 1280 px (`xl`) | Volle Sidebar (256–272 px), Topbar mit Suche, Breadcrumbs, Benutzer | Mehrspaltige Raster; Tabellen vollständig, ggf. sticky Header | Zweispaltige Formulare; Dialoge zentriert |
| 1024–1279 px (`lg`) | Kompakte/einklappbare Sidebar oder Icon-Leiste; **einheitlicher** Admin-Breakpoint (nicht öffentlicher `xl`-Header) | Raster 2-spaltig; Tabellen horizontal scrollbar | Formulare 1–2-spaltig; Dialoge zentriert |
| 768–1023 px (`md`) | Off-Canvas-Drawer mit Burger; Topbar kompakt | 1-spaltige Karten; Tabellen scrollbar oder Karten-Fallback für Kernlisten | Formulare 1-spaltig; Dialoge als Drawer/Sheet |
| < 768 px | Drawer; Topbar mit Titel + Overflow-Menü; Aktionen als Bottom-Sheet/Sticky-Bar | Einspaltig; keine abgeschnittenen Aktionen; Touch-Ziele ≥ 44 px | Vollbreite Felder; Dialoge/Sheet fast vollflächig; Sticky-Save-Leiste |

- **Tabellen-Strategie:** Standard ist horizontaler Scroll mit sichtbarer Scrollaffordanz und `min-width` nur für wirklich tabellarische Daten. Für Kernlisten (Benutzer, News, Meldungen, Sender, Partner) zusätzlich kompakte Karten-/Zeilenansicht unter `md`, damit Aktionen ohne seitliches Scrollen erreichbar sind. Erste Spalte bei breiten Tabellen optional sticky.
- **Formulare:** Einspaltig auf Mobil, `FormGrid` ab `sm`; Aktionen am Formularende, bei langen Editoren (News, Legal) sticky Action-Bar; Fehlerzusammenfassung oben mit Sprungmarken zu Feldern; `inputmode`/`autocomplete` sinnvoll setzen.
- **Dialoge/Toasts:** Fokusfalle, Fokusrückgabe zum Auslöser, Escape schließt (außer bei Pflichtbestätigung), `aria-modal`, Scroll-Sperre; Toasts nicht als einzige Fehleranzeige.

**Barrierefreiheit (Ziel WCAG 2.2 AA, soweit anwendbar):**
- **Semantik/Landmarks:** `<header>`, `<nav aria-label>`, `<main id="main-content">`, `<aside>`, genau ein `<h1>` pro Seite, saubere Heading-Hierarchie; Skip-Link bleibt; `lang` aus Locale.
- **Tastatur/Fokus:** Alle Funktionen ohne Maus erreichbar; sichtbarer Fokusring (global vorhanden); Drawer/Dialog/Command-Palette mit Fokusmanagement; keine Fokusfallen in normalen Formularen; `:focus-visible` nicht entfernen.
- **Tabellen:** `caption` (auch sr-only), `scope="col"`/`scope="row"`, `aria-sort` bei Sortierung, klickbare Zeilen nur mit echtem Link/Button, ausreichende Kontraste.
- **Status/Fehler:** Nie nur Farbe; Status-Badges mit Text; Fehler mit `role="alert"` und Feldbezug (`aria-describedby`, `aria-invalid`); Erfolg/Status mit `role="status"`/Live-Region; Ladezustände mit Text/Skeleton und `aria-busy`; `prefers-reduced-motion` respektieren.
- **Formulare:** Jedes Feld mit sichtbarem Label und `htmlFor`; Pflichtfelder textlich kennzeichnen; Fehlermeldungen konkret und nicht nur über URL-Query; `window.confirm` durch zugängliche Dialoge ersetzen.
- **Kontrast:** `zinc-500` auf dunklen Flächen für kleine Texte vermeiden; semantische Tokens mit geprüften Kontrastwerten (mind. 4,5:1 für Fließtext, 3:1 für große Texte/Icons); Fokusringe deutlich sichtbar.
- **Sprache/Formatierung:** Alle Admin-Texte über i18n-Keys (deutsche Quelle, weitere Locales nachziehen); Breadcrumbs, Fehlermeldungen, Statuslabels, Datums-/Zahlenformate mit aktiver Locale (`formatDate`/`formatDateTime`/`formatNumber` mit Locale), Zeitzone wie bisher dokumentieren (Datumsangaben UTC bzw. Europe/Berlin bei redaktionellen Terminen).
- **Prüfung:** Automatisierte a11y-Tests (z. B. axe) für AdminShell, DataTable, Dialog, Formular, Command-Palette; manuelle Tastatur- und Screenreader-Stichproben; Zoom 200 % und 320-px-Viewport.

### 2.8 Umsetzungsplan (Phasen, Tests, Risiken)

**Phase 0 – Sicherheits- und Berechtigungsfundament (vor UI-Umbau):**
- Seiten-Guards gemäß Ziel-Matrix; API-Guards/Rollen-Untergrenze gemäß Entscheidung; `system.translations.manage` und `reports.view` durchsetzen.
- Same-Origin + Rate-Limit für alle schreibenden Admin-Routen; `analytics/sync` GET entkoppeln; `downloads/sync` als Cron-Pfad schärfen; einheitliche 401/403-Antworten.
- **Tests:** Route-Tests je Guard (401/403/CSRF/Rate-Limit), Integrationstests für Rollen/Overrides, Regressionstests für News-Workflow, Rollenmatrix, Benachrichtigungen, Audit.
- **Exit:** Keine Admin-Route/API ohne passende Prüfung; keine schreibenden GETs; bestehende E2E-Tests bleiben grün.

**Phase 1 – Designsystem und Admin-Shell:**
- Semantische Tokens in `src/app/globals.css`; `portal-ui`-Bausteine nach `components/ui/admin` überführen (Kompatibilitäts-Re-Exports); Basis-Komponenten `Button`/`Badge`/`Field`/`Notice`/`Panel`/`StatCard`/`StatusBadge`/`EmptyState`/`ErrorState`/`Skeleton`/`ConfirmDialog`/`Toast`.
- `admin-navigation.ts` als Single Source of Truth; serverseitig gefilterte Navigation; `AdminShell` mit Topbar/Sidebar/MobileDrawer/Breadcrumbs; Admin-Chrome vom öffentlichen Header/Footer lösen; Mobile-Drawer mit Fokusfalle.
- **Tests:** Komponenten-Tests (Navigation/Fokus/Dialog/Toast/Field), Unit-Tests für Permission-Filterung, axe-Tests, Viewport-Tests 360/768/1024/1440 px; Screenshots als Abnahmehilfe.
- **Exit:** Ein konsistenter Shell für alle Admin-Seiten; keine sichtbaren toten Navigationsziele; alte URLs funktionieren weiter.

**Phase 2 – Informationsarchitektur und Übersicht:**
- Gruppierte Navigation (7 Gruppen), Badges/Zähler nur mit Recht; Übersicht permission-aware neu aufbauen (Kacheln korrekt verlinken, nur erlaubte Daten laden, keine All-Table-Scans); Redirects für konsolidierte Routen (`/admin/downloads` → `/admin/analytics/downloads`); `Custom Links` in Navigation; Breadcrumbs mit Entitätsnamen.
- **Tests:** E2E-Rollenmatrix (SYSTEM_ADMIN, ADMIN voll, ADMIN eingeschränkt, DEVELOPER, USER), Redirect-Tests, Übersicht mit fehlenden Tabellen/Rechten, bestehende `dashboard.spec.ts`/`roles.spec.ts` anpassen.
- **Exit:** Jede Rolle sieht nur erreichbare Bereiche; Dashboard zeigt korrekte Daten und Links.

**Phase 3 – Kernbereiche (Benutzer/Rechte, News, Moderation/Meldungen):**
- Benutzerliste mit Server-Pagination/Suche; Benutzerdetail mit Tabs; Rollenmatrix mit Filter/Suche und Erklärung effektiver Rechte; Bestätigungsdialoge.
- News-Liste/Editor/Kategorien/Mediathek auf gemeinsame Komponenten und Rechteprüfung; Moderation/Meldungen mit konsistenten Status-Badges, Filtern und Detailpanels.
- **Tests:** Unit-/Komponenten-Tests für Formulare/Tabellen, Integrationstests für Rollen-/Override-/News-Workflows, E2E `news*.spec.ts`, neue E2E für eingeschränkten ADMIN (z. B. ohne `news.review`), Barrierefreiheitstests.
- **Exit:** Alle Kernworkflows mit eingeschränkten Rechten korrekt; keine N+1-/All-Table-Ladepfade in Kernlisten.

**Phase 4 – Weitere Module:**
- Sender/Partner/Datenquellen, Advertising-Hub mit Tabs, Analytics (gemeinsame Chart-/Tabellenbausteine, Download-Konsolidierung, Sync-Schutz), Benachrichtigungen (Zielgruppe PERMISSION optional, Vorlagenpflege klären), Legal, Übersetzungen, Custom Links, GitHub-Integration, System-Admin-Shell.
- **Tests:** Modul-Route-Tests, E2E für zentrale Aktionen (Partner, Advertising, Sender, Legal, Translations), Rechte-Matrix, Daten-/Leer-/Fehlerzustände, Screenshots.
- **Exit:** Alle 40 Seiten nutzen das gemeinsame System; Legacy-Styles nur noch in öffentlichen Komponenten.

**Phase 5 – Härtung und Abschluss:**
- Performance (Abfragen/Aggregationen, Caching-Regeln, Bundle), i18n-Vervollständigung, Entfernen toter Styles/Komponenten, Dokumentation, Monitoring für Fehler/Job-Status, Restrisiko-Review.
- **Tests:** Vollständige Unit-/Integrations-/E2E-Suite, axe-Scan, manuelle Abnahme (Tastatur, Screenreader-Stichprobe, 200 % Zoom, 320–1440 px), Regressionslauf öffentliche Seiten.
- **Exit:** Abnahmekriterien erfüllt, offene Entscheidungen dokumentiert.

**Risiken und Gegenmaßnahmen:**

| Risiko | Auswirkung | Gegenmaßnahme |
|---|---|---|
| Rechteverschärfung sperrt bisherige ADMIN-Workflows aus | Admin kann Aufgabe nicht mehr erledigen | Standard-ADMIN-Bundle enthält weiterhin alle 48 Rechte; nur eingeschränkte Rollen/Overrides ändern sich; Rollout mit Feature-freiem Guard-Fix + Tests; Kommunikation |
| Unterschiedliche Guard-Semantik (Rolle vs. Permission) | Unerwartete 403 oder API-Zugriff für Nicht-Admins | Entscheidung 2.9 früh treffen; zentrale Helper; Route-Matrix-Tests |
| URL-Konsolidierung bricht Links/E2E | 404 oder fehlgeschlagene Tests | Bestehende URLs behalten, Redirects mit Query-Erhalt, E2E-Links prüfen |
| Große Bestandsseiten (News, Translations, Analytics) | Hoher Migrationsaufwand, Regressionen | Inkrementell pro Modul; Fachlogik und API-Verträge nicht ändern; Tests vor/nach |
| i18n-Umfang | Viele neue Keys in 7 Sprachen | Admin-Texte zuerst deutsch zentralisieren, Locale-Fallback DE; Übersetzungs-Workflow nutzen; keine hartcodierten Texte in neuen Komponenten |
| Dark-only-Design vs. Light-Wunsch | Nacharbeit bei Tokens | Semantische Tokens jetzt einführen; Light-Theme als separate Entscheidung |
| Datenlast/Performance | Langsame Listen, viele Abfragen | Server-Pagination/Counts in Phase 3/4; N+1 beseitigen; Messung statt Annahme |
| Fehlende Tests im Bestand | Regressionen unbemerkt | Testpyramide pro Phase; zuerst Guard-/Rollenmatrix-Tests, dann Komponenten/E2E |

### 2.9 Offene Entscheidungen

1. **Admin-Zugriffsmodell:** Bleibt der Admin-Bereich strikt an die Rolle `ADMIN`/`SYSTEM_ADMIN` gebunden (empfohlen, minimaler Bruch), oder sollen granulare Rechte auch `DEVELOPER`/`USER` über eine neue `admin.access`-Berechtigung Zugang geben? Davon hängt ab, ob alle APIs eine ADMIN-Untergrenze erhalten oder das Layout permission-basiert wird.
2. **Neue Berechtigungen:** Werden zusätzliche Keys benötigt (z. B. `admin.access`, `analytics.sync` zum Trennen von Lesen und manuellem Sync, `developer.applications.review`, `radio_stations.datasources.manage`)? Jede neue Berechtigung benötigt Katalog, Migration/Seed, ADMIN-Bundle und Tests.
3. **Datenquellen-Zuordnung:** Gehören `/admin/data-sources` fachlich zum Senderverzeichnis (`radio_stations.*`) oder zur Systemverwaltung (`system.settings.manage`)? Aktuell ist Lesen `analytics.view`, Schreiben `system.settings.manage`.
4. **Analytics-Sync:** Eigene Berechtigung für manuellen Sync oder weiterhin `analytics.view`? Empfehlung: separate Mutationsberechtigung, da Sync externe Aufrufe/Retention auslöst.
5. **Konsolidierung `/admin/downloads`:** Redirect auf `/admin/analytics/downloads` (empfohlen) oder beide Seiten mit klarer Abgrenzung behalten?
6. **Admin-Chrome:** Öffentlichen Header/Footer vollständig aus dem Admin entfernen (empfohlen) oder einen reduzierten öffentlichen Footer behalten?
7. **System-Admin:** Eigene Shell beibehalten oder in dieselbe Shell mit eigener Navigation integrieren?
8. **Befehlspalette/Suche:** Nur Seitennavigation + lokale Filter oder zusätzlich serverseitige Suche über Benutzer/News/Sender (mit Rechteprüfung und Audit)?
9. **Favoriten/zuletzt besucht:** Nur lokal im Browser speichern oder benutzerbezogen in der Datenbank?
10. **Diagramm-Bibliothek:** Eigene SVG/CSS-Diagramme (keine neue Dependency) oder eine Chart-Bibliothek einführen? Empfehlung: zunächst bestehende CSS-Balken/Tabellen semantisch ausbauen.
11. **Light-Theme:** Dark-only beibehalten oder späteres Light-Theme mit separater Token-/Kontrastprüfung planen?
12. **Übersetzungen im Admin:** Admin-Oberfläche vollständig über i18n in alle 7 Sprachen oder Deutsch als Quelle mit schrittweiser Übersetzung? Mindestens alle sichtbaren Texte über Keys führen.
13. **Vorlagenverwaltung Benachrichtigungen:** Sollen Vorlagen im Admin editierbar werden (Permission-Beschreibung nennt es), oder bleibt der Katalog codebasiert und der Text der Beschreibung wird angepasst?
14. **Tabellen auf Mobil:** Horizontaler Scroll mit Karten-Fallback nur für Kernlisten oder Karten-Fallback für alle Tabellen?
15. **Audit-Umfang:** Detailansicht/Export/Suche serverseitig; Aufbewahrung und Zugriffsprotokollierung für Audit-Einsicht gesondert festlegen.
16. **Benutzerverwaltung:** Sollen `users.manage` (Profil) und `users.delete` (Konto löschen) eine UI/API erhalten oder aus dem Katalog entfernt/als reserviert markiert werden?

---

## 3. Referenzen (wichtigste Dateien)

- Admin-Shell/Navigation: `src/app/[locale]/(admin)/layout.tsx`, `src/components/dashboard/DashboardNav.tsx`, `src/components/dashboard/DashboardBreadcrumbs.tsx`, `src/components/dashboard/DashboardPageHeader.tsx`, `src/components/admin/portal-ui.tsx`, `src/app/[locale]/(system-admin)/layout.tsx`, `src/app/[locale]/(system-admin)/system-admin/page.tsx`
- Rollen/Rechte: `src/lib/permissions.ts`, `src/lib/permission-service.ts`, `src/lib/roles.ts`, `src/lib/server-auth.ts`, `src/lib/admin-api.ts`, `src/components/admin/UserPermissionOverrides.tsx`, `migrations/app/20261218T1707_platform_permissions/migration.ts`
- Admin-Aktionen/Seiten: `src/app/[locale]/(admin)/admin/actions.ts`, `src/app/[locale]/(admin)/admin/translations/actions.ts`, `src/app/[locale]/(admin)/admin/**/page.tsx`
- Admin-APIs: `src/app/api/admin/**/route.ts`, `src/lib/radio-stations/api.ts`, `src/lib/notifications/service.ts`, `src/lib/news-service.ts`
- Designsystem: `src/app/globals.css`, `src/components/ui/*`, `src/components/dashboard/*`, `src/components/admin/*`, `src/components/public/Header.tsx`, `src/components/public/MobileMenu.tsx`, `src/components/i18n/LanguageSelector.tsx`, `src/i18n/config.ts`, `src/lib/format.ts`
- Tests: `src/app/[locale]/(admin)/__tests__/*`, `src/lib/__tests__/permissions*.test.ts`, `src/app/api/__tests__/*`, `e2e/{dashboard,analytics,roles,news,news-guards,github-failure}.spec.ts`

---

## 4. Nachtrag: Parallel im Arbeitsbaum aufgetretene Änderungen

Während der Desktop-Abschlussphase sind im selben Arbeitsbaum außerhalb dieses
Dokumentationsauftrags weitere Änderungen an angrenzenden Dashboard-Bereichen
aufgetreten (Stand 20.12.2026, 23:55 Uhr). Sie wurden nicht von diesem
Arbeitspaket verursacht, nicht zurückgesetzt und in der Bestandsaufnahme oben
nicht vollständig bewertet:

- **System-Admin:** sechs zusätzliche Seiten unter
  `src/app/[locale]/(system-admin)/system-admin/` (`audit`, `configuration`,
  `infrastructure`, `permissions`, `roles`, `security`); insgesamt 7 Seiten in
  diesem Bereich. Geänderte Dateien: `(system-admin)/layout.tsx`,
  `system-admin/page.tsx`.
- **Developer:** vier zusätzliche Seiten unter
  `src/app/[locale]/(developer)/developer/` (`api`, `diagnostics`, `releases`,
  `system-info`); insgesamt 19 Seiten in diesem Bereich. Geänderte Datei:
  `(developer)/layout.tsx`.
- **Rollen/Navigation:** `src/lib/roles.ts` (`hasExactRole`,
  `isDeveloperOrSystemAdmin`, `canAccessDashboard`, `allowedRoles` für
  Developer-Navigation), `src/lib/server-auth.ts`
  (`requireDeveloperOrSystemAdminSession`), `src/components/ui/icons.tsx`,
  `src/components/dashboard/DashboardNav.tsx`,
  `src/lib/developer-catalog-service.ts`, `src/lib/__tests__/roles.test.ts` und
  neu `src/lib/__tests__/dashboard-security.test.ts`.
- **Übersetzungen:** 19 zusätzliche Schlüssel (`admin.navSystemAdmin`,
  `developer.nav*`, `systemAdmin.*`) in allen sieben Message-Katalogen.

Die Kernzahlen für `(admin)/admin` (40 Seiten, 33 Admin-APIs) und die
48 Berechtigungsschlüssel bleiben unverändert. Vor dem Beginn der eigentlichen
Redesign-Phase muss die Bestandsaufnahme um die oben genannten parallelen
Seiten, Rollenregeln und Navigationspunkte ergänzt und gegen den dann
gültigen Arbeitsstand abgeglichen werden.

*Ende der Bestandsaufnahme und des Redesign-Konzepts. Es wurden durch dieses
Arbeitspaket keine Admin-Code-Änderungen vorgenommen.*
