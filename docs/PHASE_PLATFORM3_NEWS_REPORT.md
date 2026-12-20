# Abschlussbericht Phase 3 – WebRadio-News-System

Stand: 18. Dezember 2026 · Umgebung: lokale Entwicklungsumgebung (temporäre
PostgreSQL-18-Instanz auf `127.0.0.1:5434`, Test-DB `webradio_test`).
**Keine Produktionsmigration, kein Produktionsdeployment, kein Commit/Push.**

## Ergebnis

Phase 3 ist in der Entwicklungsumgebung vollständig umgesetzt und getestet.
Das News-System bleibt ausschließlich für offizielle WebRadio-Nachrichten.

1. **Dynamische Kategorien** (`NewsCategory`) mit Admin-Verwaltung,
   Übersetzungsanschluss (`ContentTranslation`, `entityType NewsCategory`, Feld
   `name`), Aktiv/Deaktiviert und Sortierung. Deaktivieren blendet den Filter
   aus, löscht aber keine Artikel.
2. **Mehrsprachige Nachrichten** über die bestehende Übersetzungsinfrastruktur:
   `title`, `summary`, `content`, `seoTitle`, `seoDescription`; fehlende
   Übersetzungen fallen auf Deutsch zurück und werden öffentlich dezent
   („Übersetzung fehlt – deutscher Originaltext.“) sowie in der Redaktion
   deutlich gekennzeichnet (`translationFallback`).
3. **Redaktionsworkflow**:
   `ENTWURF (DRAFT) → PRÜFUNG (IN_REVIEW) → FREIGEGEBEN (APPROVED) →
   VERÖFFENTLICHT (PUBLISHED) / GEPLANT (SCHEDULED) → ARCHIVIERT (ARCHIVED)`.
   Neue Artikel starten immer als Entwurf.
4. **Prüfung und Freigabe**: Einreichen, Zurückziehen, Freigeben,
   Änderungen anfordern (Pflichtgrund, protokolliert) und erneutes Einreichen.
   Inhaltliche Änderungen an einem freigegebenen Artikel setzen ihn automatisch
   in den Entwurf zurück.
5. **Veröffentlichung mit optionalem Zeitpunkt**: Planen, Verschieben,
   Planung abbrechen, Sofortveröffentlichung, optionales Ende; Sichtbarkeit
   hängt weiterhin nur von Status und Zeitfenster ab, nicht vom Cron.
6. **Archivierung** und Wiederherstellung; `publishedAt` bleibt als Historie
   erhalten.
7. **Hervorgehobene Nachrichten** (`isFeatured`) erscheinen zuerst und tragen
   ein Badge.
8. **Beitragsbilder** unverändert über die bestehende Medienbibliothek mit
   Quota, Re-Encoding und Alt-Text-Pflicht (Regressionstests grün).
9. **Autorenzuordnung** (`authorId`, Anzeigename öffentlich, niemals E-Mail);
   Zuordnung zu anderen Autoren erfordert `news.edit_any`.
10. **Suche und Kategorienfilter** serverseitig (Titel, Zusammenfassung,
    Inhalt, deutsche Quelle; validierte Parameter; Kapazitätsschutz per Zod).
11. **Pagination** mit fester Seitengröße und stabiler Sortierung
    (hervorgehoben zuerst, dann `publishedAt DESC, id DESC`).
12. **SEO-Metadaten** `seoTitle`/`seoDescription` übersetzbar, Detailseite mit
    Fallback auf Titel/Zusammenfassung, Open Graph/Twitter, `hreflang`,
    dynamische Sitemap-Einträge je Sprache nur für sichtbare Artikel.
13. **RSS** bewusst zurückgestellt (siehe offene Punkte).

Zusätzlich: Admin-API und öffentliche API sind abwärtskompatibel erweitert,
das Audit-Log schreibt je Statuswechsel einen Eintrag, und die zentrale
Notification-Architektur ist als künftiger Empfänger der News-Ereignisse
vorgesehen (Phase 4), ohne eine eigene Benachrichtigungslösung einzuführen.

## Berechtigungen

Katalog in `src/lib/permissions.ts` additiv um `news.submit` und `news.review`
erweitert (46 → 48 Permissions). ADMIN erhält beide über das Standardbündel
per Migration; SYSTEM_ADMIN implizit alle. Bereits vorhandene `news.*`-Rechte
werden granular genutzt:

| Aktion | Permission |
|---|---|
| Nachrichten ansehen (Admin-Liste/API) | `news.view` |
| Nachrichten erstellen | `news.create` |
| Eigene Nachrichten bearbeiten | `news.edit_own` (zusätzlich Eigentümerprüfung) |
| Fremde Nachrichten bearbeiten | `news.edit_any` |
| Zur Prüfung einreichen / zurückziehen | `news.submit` |
| Freigeben / Änderungen anfordern | `news.review` |
| Veröffentlichen / planen / abbrechen / wiederherstellen | `news.publish` |
| Archivieren | `news.archive` |
| Kategorien verwalten | `news.categories.manage` |
| Medien verwalten (unverändert) | `news.media.manage` |

Alle Prüfungen laufen serverseitig und live gegen PostgreSQL (Service,
Transaktion mit Zeilensperre). Die Admin-API nutzt dafür
`authorizePermissionMutation`/`authorizeAnyPermissionMutation` (Same-Origin,
Rate-Limit, keine feste ADMIN-Rollenprüfung), sodass Redakteure mit passenden
Rechten die API nutzen können. Die Admin-Oberflächenseiten bleiben wie bisher
rollenbasiert (`ADMIN`), blenden Aktionen aber zusätzlich nach effektiven
Rechten aus.

## Datenbankmigration

- Migration: `migrations/app/20261218T1736_platform_news_workflow/`
- Contract: `960ad731…` → `a4c81a81ea2a688c1c0a9a28963f29e657306d7e1e0d9328754e4292d550d500`
- Inhalt: 21 Schema-Operationen (neue Tabelle `NewsCategory`, additive Spalten
  `categoryId`, `authorId`, `isFeatured`, `reviewRequestedAt`, `reviewedById`,
  `reviewedAt`, `rejectionReason`, `seoTitle`, `seoDescription`; Indizes und
  FKs; Status-Check um `IN_REVIEW`/`APPROVED` erweitert) plus 2 `rawSql`-Seeds
  (`news.submit`, `news.review` für ADMIN).
- **Migrationstest auf Bestandsdatenbank**: Test-DB mit 46 Permissions und einer
  Legacy-News-Zeile (`legacy-news-upgrade`, Titel „Bestandsartikel“, Status
  `DRAFT`, `PLAIN`) vor der Migration angelegt; danach Migration angewendet,
  `db verify --strict` grün, Legacy-Zeile unverändert erhalten (Status `DRAFT`,
  `isFeatured=false`, `contentFormat=PLAIN`, `authorId=null`), 48 Permissions,
  ADMIN 48 Rechte.
- Keine Produktionsmigration durchgeführt.

## Geänderte und neue Dateien (Auszug)

### Kernlogik und API
- `prisma/contract.prisma`, `contract.json`, `contract.d.ts` (Contract-Update)
- `src/lib/permissions.ts`, `src/lib/permission-service.ts`
  (`getEffectivePermissionsWithOrm`)
- `src/lib/news/status.ts` (Status, Übergänge, Aktionsrechte, Labels, Sichtbarkeit)
- `src/lib/news-service.ts` (Rechteprüfung, Workflow, Autoren, Kategorien,
  Hervorhebung, SEO, Audit, Kompatibilitätshelfer)
- `src/lib/news/categories.ts` (Kategorie-CRUD, Slug-Konflikt, Audit)
- `src/lib/validations.ts` (News-Felder, Workflow-Aktionen inkl. Grund,
  Kategorieschema)
- `src/lib/catalog.ts` (öffentliche Liste mit Suche/Filter/Pagination,
  Kategorie-/Autor-/SEO-/Fallback-Daten)
- `src/lib/content-translations.ts`, `src/lib/translation/source.ts`
  (SEO-Felder, `NewsCategory`)
- `src/lib/admin-api.ts` (permission-basierte Mutations-Guards)
- `src/app/api/admin/news/route.ts`, `src/app/api/admin/news/[id]/route.ts`
- `src/app/api/admin/news/categories/route.ts` (neu)
- `src/app/api/news/route.ts` (Query-Parameter, Meta, additive DTO-Felder)
- `src/app/sitemap.ts` (dynamische News-URLs je Sprache)

### Öffentliche Oberfläche
- `src/app/[locale]/(public)/news/page.tsx` (Suche, Kategorie-Chips/Select,
  Pagination, Hervorhebung, Autor/Datum, Fallback-Hinweis)
- `src/app/[locale]/(public)/news/[slug]/page.tsx` (SEO aus `seoTitle`/
  `seoDescription`, `connection()` für Cache Components)
- `src/components/news/NewsArticle.tsx` (Kategorie, Autor, Hervorhebung, Hinweis)

### Administration
- `src/app/[locale]/(admin)/admin/news/page.tsx` (Status-Tabs inkl. Prüfung und
  Freigabe, Zähler, Kategorie/Autor/Hervorhebung, Kategorien-Link)
- `src/app/[locale]/(admin)/admin/news/[slug]/edit/page.tsx` (Workflow-Aktionen
  nach Status und Recht, Prüfbereich mit Pflichtgrund, Metadaten,
  Ablehnungsgrund sichtbar)
- `src/app/[locale]/(admin)/admin/news/create/page.tsx`
- `src/app/[locale]/(admin)/admin/news/categories/page.tsx` (neu)
- `src/app/[locale]/(admin)/admin/actions.ts` (Workflow-/Kategorie-Aktionen,
  locale-erhaltende Redirects für News-Aktionen)
- `src/components/dashboard/NewsForm.tsx` (Kategorie, Autor, Hervorhebung,
  SEO; Hinweis zum Entwurfsstart)
- `src/components/dashboard/NewsSchedulePanel.tsx` (Planung erst ab Freigabe)

### Tests
- `src/lib/news/__tests__/status.test.ts` (Workflowmatrix, neue Status)
- `src/components/__tests__/news-schedule-panel.test.tsx`
- `src/app/api/__tests__/news-workflow-routes.test.ts` (neu: Admin-News- und
  Kategorie-API, Rechte, Same-Origin, Aktion)
- `src/app/api/__tests__/public-api-routes.test.ts`, `phase5-routes.test.ts`
- `src/lib/__tests__/news-workflow.integration.test.ts` (neu: 13 Tests zu
  Rechten, Eigentum, Workflow, Audit, Ablehnungsgrund, Kategorien, Suche,
  Filter, Pagination, Hervorhebung, SEO, Übersetzungs-Fallback)
- `src/lib/__tests__/news-scheduling.integration.test.ts` (an Workflow angepasst)
- `src/lib/__tests__/news-media-s3.integration.test.ts`,
  `phase5.integration.test.ts`, `phase51.browser-fixtures.integration.test.ts`
  (Workflow-kompatible Vorbereitung)

### Dokumentation
- `docs/architecture/NEWS.md`, `ROADMAP.md`,
  `docs/roadmap/WORK_PACKAGES.md`, `docs/roadmap/webradio-cloud-platform-roadmap.md`,
  dieser Bericht.

## Prüfungen

| Prüfung | Ergebnis |
|---|---|
| `npx tsc --noEmit` | grün |
| `npm run lint` | 0 Fehler, 12 Warnungen (bestehende; keine neuen durch Phase 3) |
| `npm test` | 102 Suites, 1174 Tests grün |
| Integration `news-workflow.integration.test.ts` | 13/13 grün |
| Integration `news-scheduling.integration.test.ts` | 17/17 grün |
| Integration `permissions.integration.test.ts` | 13/13 grün (48 Permissions, ADMIN vollständig) |
| Integration `phase5.integration.test.ts` | 27/27 grün |
| Integration Übersetzungen `public-delivery.integration.test.ts` | 12/12 grün |
| Integration `news-quota.integration.test.ts` | 3 grün, 6 übersprungen (externe Speicher-Voraussetzung) |
| Integration `news-media-s3.integration.test.ts` | übersprungen (6, externe S3-Testkonfiguration nicht gesetzt) |
| Routentests `news-workflow-routes.test.ts` | 7/7 grün |
| Migration Bestands-DB + `db verify --strict` | grün, Legacy-Artikel erhalten |
| Browserprüfung (Playwright, lokale Test-DB, Dev-Server) | grün: Login, News-Liste mit Workflow-Tabs, Kategorie anlegen, Artikel als Entwurf anlegen (Kategorie, Hervorhebung, SEO), Einreichen, Freigeben, Veröffentlichen, öffentliche Suche mit Hervorhebungs-Badge/Kategorie und Detailseite. Screenshots nur temporär erzeugt, nicht im Projekt. |

Hinweis Browserprüfung: Die öffentliche Detailseite warf vor der abschließenden
Korrektur (`await connection()` in Seite und `generateMetadata`) im Dev-Log
einen Cache-Components-Hinweis zu `crypto.randomUUID()`; nach der Korrektur
wurde die Detailseite erneut im Browser geladen (Titel sichtbar, keine
Konsolenfehler außer der bestehenden Hydration-Warnung). Diese
Hydration-Warnung im Admin-Layout betrifft die bestehende Sprachauswahl und
trat unabhängig von den News-Änderungen auf.

## Offene Punkte und Einschränkungen

1. **RSS nicht umgesetzt (bewusst zurückgestellt).** Eine Route
   `/news/rss.xml` kollidiert mit dem bestehenden Slug-Muster/Proxy und es gibt
   keine RSS-Infrastruktur; XML-Feed wird in einer späteren Phase gesondert
   entschieden.
2. **Suche per `ILIKE`** auf Titel/Zusammenfassung/Inhalt mit escapten
   Wildcards. Für große Bestände später Volltext/GIN-Index prüfen.
3. **Kategorie-Slugs** sind bei verwendeten Kategorien nicht änderbar, damit
   öffentliche Filter-URLs stabil bleiben; Alternative: neue Kategorie anlegen
   oder deaktivieren.
4. **Redakteurszugang zur Admin-UI**: Die UI-Seiten bleiben rollenbasiert
   (`ADMIN`); feingranulare Rechte wirken in Service/API und auf die
   Sichtbarkeit von Aktionen. Eigene Redaktionsrollen ohne ADMIN-Rolle können
   die API nutzen, erhalten aber noch keinen eigenen UI-Bereich.
5. **Legacy-Status `SCHEDULED`**: Bestehende geplante/veröffentlichte Zeilen
   bleiben kompatibel nutzbar; neue Veröffentlichungen erfordern den
   Prüfpfad. Vor einer Produktionsmigration sollten vorhandene Datensätze
   geprüft werden.
6. **Benachrichtigungen**: Zum Zeitpunkt dieses Berichts noch nicht angebunden.
   Inzwischen erledigt: Phase 4/4B meldet veröffentlichte Artikel über das
   zentrale Notification-System (`announceNewsPublished`, inklusive
   Kategorie-Opt-outs; siehe `PHASE_PLATFORM4_NOTIFICATIONS_REPORT.md` und
   `PHASE_PLATFORM4B_NEWS_CATEGORIES_REPORT.md`).
7. **Produktion**: Keine Produktionsmigration, kein Deployment, kein Commit/Push
   ohne ausdrückliche Freigabe.

## Status Phase 3

**COMPLETED (Entwicklungsumgebung)** – alle Pflichtanforderungen umgesetzt und
getestet; optionale RSS bewusst zurückgestellt und dokumentiert.
Phase 4 wurde **nicht** begonnen.
