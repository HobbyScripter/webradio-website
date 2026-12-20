# Architekturkonzept: WebRadio-News-System

Stand: 18. Dezember 2026 · Status: umgesetzt (Phase 3 + erweiterte Kategorienverwaltung, COMPLETED Dev) · Berichte: [`../PHASE_PLATFORM3_NEWS_REPORT.md`](../PHASE_PLATFORM3_NEWS_REPORT.md), [`../PHASE_PLATFORM4B_NEWS_CATEGORIES_REPORT.md`](../PHASE_PLATFORM4B_NEWS_CATEGORIES_REPORT.md)

## 1. Ziel und Bestand

Das News-System bleibt ausschließlich für offizielle WebRadio-Nachrichten.
Bestand und Umsetzung: Verwaltung, Status
`DRAFT | IN_REVIEW | APPROVED | SCHEDULED | PUBLISHED | ARCHIVED`, Zeitsteuerung
(Sichtbarkeit aus Zeitfenster), Cron-Statuspflege, Bilder/Medien mit Quota und
Re-Encoding, eingeschränktes Markdown ohne HTML, Vorschau, Audit-Log,
Übersetzungsanschluss für `title/summary/content/seoTitle/seoDescription`
(Einzelheiten und Abweichungen im Phase-3-Bericht).

## 2. Umgesetzte Funktionen (ursprünglich geplant)

1. Dynamische Kategorien (Datenbank, Verwaltung, Zuordnung, Filter).
2. Redaktionsworkflow mit Prüfung (Entwurf → zur Prüfung → freigegeben/abgelehnt → veröffentlicht/archiviert).
3. Hervorheben (`isFeatured`), Autorzuordnung und Autorenanzeige.
4. Öffentliche Seite: Suche, Kategorienfilter, Pagination, hervorgehobene Nachrichten.
5. Mehrsprachigkeit: sprachabhängige SEO-Metadaten, Kennzeichnung fehlender Übersetzungen, Fallback Deutsch.
6. RSS (optional).
7. Rechte über `news.*` (Phase 2).

## 3. Datenmodell (additiv)

- `NewsCategory`: `id`, `slug` (unique, neutral), `isActive`, `sortOrder`, `createdAt`, `updatedAt`; Anzeigenamen über `ContentTranslation` (entityType `NewsCategory`, field `name`) oder eigene `NewsCategoryTranslation`-Tabelle (Entscheidung AP 3.1; bevorzugt bestehende `ContentTranslation`).
- `News`: `categoryId?` (FK, onDelete SetNull), `authorId?` (FK User, onDelete SetNull), `isFeatured` (default false), `reviewRequestedAt?`, `reviewedById?`, `reviewedAt?`, `rejectionReason?`.
- Statuserweiterung: `IN_REVIEW` (und ggf. `CHANGES_REQUESTED`) im Enum `NewsStatus`; Übergänge ausschließlich in `src/lib/news/status.ts`. Bestehende Zeilen behalten ihren Status.
- Indizes: `[status, isFeatured, publishedAt]`, `[categoryId, status]`, `[authorId]`.
- Migrationen additiv, mit Backfill nur wo nötig (Standardwerte); Produktionsanwendung nur mit Freigabe.

## 4. Rollen und Redaktionsworkflow

- Redakteur (Recht `news.create`/`news.edit_own`): eigene Entwürfe anlegen/bearbeiten, zur Prüfung einreichen.
- Prüfer (`news.review`): einreichen annehmen, Änderungen anfordern oder freigeben; Ablehnung mit Begründung.
- Veröffentlicher (`news.publish`, `news.archive`): veröffentlichen, planen, archivieren, wiederherstellen.
- `news.edit_any`: fremde Artikel bearbeiten; `news.categories.manage`, `news.media.manage` separat.
- Jede Statusänderung prüft das Recht und schreibt einen Audit-Eintrag (bestehende Actions ergänzt um `NEWS_SUBMITTED_FOR_REVIEW`, `NEWS_REVIEW_APPROVED`, `NEWS_REVIEW_REJECTED`).
- Öffentliche Sichtbarkeit hängt weiterhin nur von Status + Zeitfenster ab, nicht vom Cron.

## 5. Öffentliche Seite und API

- `/news` mit Suchfeld (`q`), Kategoriefilter (`category`), Seite (`page`, begrenzt), hervorgehobene Artikel oben, Karten mit Datum/Autor/Kategorie.
- Suchfunktion serverseitig (PostgreSQL `ILIKE`/Volltext auf Titel, Zusammenfassung, Inhalt; nur sichtbare Artikel); Eingaben mit Zod begrenzt, keine SQL-Interpolation.
- Pagination mit stabiler Sortierung (`publishedAt DESC, id DESC`), Seitengröße fest, Seitenzahl begrenzt.
- API `/api/news` erweitert um Filter/Pagination (abwärtskompatibel), weiterhin `no-store`, whitelisted DTOs.
- Detailseite zeigt Autor (Anzeigename/Name, nie E-Mail), Kategorie, Datum, Hervorhebung.
- SEO: `hreflang`-Alternates je Sprache, Open Graph/Twitter je Sprache aus übersetzten Feldern, Sitemap je Sprache (nur sichtbare Artikel), Kanonische URL.
- RSS optional: `/news/rss.xml` je Sprache, XML escaped, nur sichtbare Artikel, `no-store` oder kurze Cache-Zeit.

## 6. Mehrsprachigkeit

- Titel, Zusammenfassung, Inhalt und SEO-Felder (`seoTitle`, `seoDescription` als Übersetzungsfelder) über `ContentTranslation`; bestehende Übersetzungsverwaltung und Status (`MISSING`, `MACHINE_TRANSLATED`, `REVIEW_REQUIRED`, `APPROVED`, `REJECTED`) bleiben maßgeblich.
- Nur `APPROVED` (für Text ggf. dokumentierte Regel) Übersetzungen werden öffentlich verwendet; fehlt eine Übersetzung, erscheint der deutsche Text mit Kennzeichnung „Übersetzung fehlt" (in der öffentlichen Ansicht dezent, in der Redaktion deutlich).
- `outdated`-Markierung bleibt: geänderter Quelltext macht Übersetzung ungültig.
- Bildreferenzen werden aus dem Quelltext übernommen; eigene Bilder je Übersetzung sind nicht Teil dieser Phase.

## 7. Sicherheit und Datenschutz

- Rechte serverseitig, Same-Origin für Mutationen, Rate-Limits (Schreiben, Suche).
- Kein HTML, kein `dangerouslySetInnerHTML`; Suche liefert nur whitelisted DTOs.
- Autor öffentlich nur Anzeigename; keine E-Mail, keine internen Rollen.
- Audit-Log ohne sensible Inhalte; Ablehnungsgründe intern/öffentlich trennen.

## 8. Tests und Abnahme

- Unit: Übergangsmatrix inkl. Prüfung, Sichtbarkeitsregel, Such-/Filtervalidierung.
- Integration: Migration, Kategorien-CRUD, Rechte je Rolle, Übersetzungs-Fallback, Pagination, Zeitfenster.
- API/E2E: öffentliche Liste mit Suche/Filter/Pagination, Hervorhebung, Autor, fehlende Übersetzung, SEO/hreflang, RSS falls umgesetzt.
- Regression: bestehende News-Tests (Medien, Planung, Quota) bleiben grün.

## 9. Entscheidungen und offene Punkte

- **Kategorien-Übersetzung:** über bestehendes `ContentTranslation`
  (`entityType NewsCategory`, Feld `name`), keine separate Tabelle.
- **Status:** `IN_REVIEW` und `APPROVED` ergänzt; `CHANGES_REQUESTED` ist kein
  eigener Status, sondern `DRAFT` mit `rejectionReason` und Prüfzeitpunkt.
- **Suchverfahren:** PostgreSQL `ILIKE` auf Titel/Zusammenfassung/Inhalt mit
  escapten Wildcards; Volltext/GIN-Index bei großem Bestand prüfen.
- **RSS:** bewusst zurückgestellt (Route-/Slug-Konflikt, keine bestehende
  RSS-Infrastruktur).
- **Redaktionsrollen:** feingranulare Rechte wirken in Service/API; Admin-UI
  bleibt rollenbasiert (`ADMIN`). Eigener UI-Bereich für reine Redakteure offen.
- **Benachrichtigungen:** Veröffentlichen, Wiederherstellen und der Scheduler
  melden neue Artikel über das zentrale Notification-System (Phase 4, siehe
  Abschnitt 10 und `NOTIFICATIONS.md`); Kategorie-Opt-outs und die globale
  `NEWS`-Präferenz werden beachtet.


## 10. Erweiterte dynamische Kategorienverwaltung

Stand 18. Dezember 2026, additiv auf Phase 3/4 aufgesetzt (Details im
Phase-4B-Bericht):

- **Datenmodell `NewsCategory`**: zusaetzlich `description`, `icon` (Allowlist),
  `color` (`#RRGGBB`), `imageId?` (FK `NewsMedia`, `onDelete SetNull`),
  `seoTitle`, `seoDescription`. Name, Beschreibung und SEO-Felder sind ueber
  `ContentTranslation` (`NewsCategory`) mehrsprachig uebersetzbar.
- **Migration** `20261218T1901_news_category_management`: rein additiv; legt die
  12 vorgeschlagenen Startkategorien idempotent per `INSERT ... ON CONFLICT
  (slug) DO NOTHING` an. Bestehende Kategorien und Artikel bleiben unveraendert.
- **Admin**: `/admin/news/categories` verwaltet Name, Slug, Beschreibung, Icon,
  Farbe, Sortierung, Aktiv-Status, optionales Bild aus der News-Mediathek sowie
  SEO-Titel/-Beschreibung. Slug einer verwendeten Kategorie bleibt geschuetzt;
  Deaktivieren erhaelt Artikel. Verwendete Kategoriebilder sind vor dem Loeschen
  geschuetzt (Mediathek zeigt Kategorie-Nutzung).
- **Oeffentlich**: `/news` zeigt eine responsive Kategorienuebersicht (Icon,
  Farbe, optionales Bild, Beschreibung), Chips und Select-Filter und hebt die
  aktive Kategorie optisch und per `aria-current` hervor. SEO-freundliche
  Kategorie-URL `/news/category/<slug>` mit lokalisierter Kategorie-Seite,
  SEO-Metadaten (`seoTitle`/`seoDescription` mit Fallbacks), Canonical/hreflang
  und OpenGraph-Bild. Inaktive oder unbekannte Kategorien liefern `404`.
- **Detailseite**: Kategorie-Chip verlinkt auf die Kategorie-URL (bei inaktiver
  Kategorie auf den Filter-Fallback) und zeigt einen Kategorieinfo-Block mit
  Icon, Farbe, Beschreibung und optionalem Bild.
- **Benachrichtigungen**: globale `NEWS`-Praefrenz bleibt Hauptschalter.
  Zusaetzlich koennen Nutzer je aktiver News-Kategorie in den
  Benachrichtigungseinstellungen abwaehlen; `announceNewsPublished` filtert
  Empfaenger mit deaktivierter Kategorie. Fehlende Zeile in
  `NewsCategoryNotificationPreference` bedeutet „aktiviert“.
- **Tests**: bestehende News-/Notifications-Tests bleiben gruen; neue Integrations-
  und API-/UI-Tests decken Metadaten, Bilder, Uebersetzungen, oeffentliche
  Kategorie-URLs und Kategorie-Opt-outs ab.
