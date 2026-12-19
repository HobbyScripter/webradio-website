# WebRadio Homepage Redesign – Release Readiness

Datum: 19. Dezember 2026
Branch: `feature/homepage-redesign`
Status: **Commit-Vorbereitung abgeschlossen** (kein Commit, Push, Merge oder Deployment)

## 1. Branch und Git-Status

- Branch: `feature/homepage-redesign`
- Remote: `origin` → `https://github.com/HobbyScripter/webradio-website.git`
- Letzter Commit auf dem Branch: `04540ca Lokalen Modelence-Zustand ignorieren`
- Arbeitsbaum: **182 Einträge** in `git status --porcelain` (181 vor Anlage dieses Berichts), davon überwiegend
  vorbestehende, nicht zum Homepage-Redesign gehörende Änderungen (Plattform-,
  News-, Desktop-Linking- und Theater-/Rechtstexte-Arbeit). Diese bleiben
  unverändert erhalten.
- Account-Einstellungen: `src/app/[locale]/(account)/account/settings/page.tsx`
  hat **0 Diff-Zeilen**.
- Keine temporären Prüfartefakte im Arbeitsbaum (`.qa-*`, `test-results/`,
  `e2e-results/`, Test-Datenbank-Verzeichnisse entfernt). Prüfserver und
  temporärer PostgreSQL-Cluster beendet und gelöscht.

## 2. Homepage-Änderungen und Abgrenzung

### 2.1 Reine Homepage-Dateien (vollständig stagebar)

| Datei | Art | Inhalt |
|---|---|---|
| `src/app/[locale]/(public)/page.tsx` | geändert | neuer Hero, echte Screenshots, Produktvorschau, Katalog, Trust-/Download-/FAQ-Sektionen |
| `src/components/public/Footer.tsx` | geändert | neue Footer-Struktur (Produkt/Docs/Projekt, Rechtliches, Partner/Werbung sekundär) |
| `src/components/i18n/LanguageSelector.tsx` | geändert | Flaggen entfernt (`DE · Deutsch`), kein „Speichern“-Element, Fokus-/Kontrastanpassung |
| `src/components/public/home/AppScreenshot.tsx` | neu | echte Screenshots über `next/image`, ehrlicher Platzhalter ohne `src` |
| `src/components/public/home/CatalogShowcase.tsx` | neu | Plugin-/Theme-Karten mit `imageUrl`/`safeHttpUrl`, neutraler Katalog-Fallback |
| `src/components/public/home/DownloadSection.tsx` | neu | Plattformkarten, SHA-256, Signatur-/SmartScreen-Hinweise, Vorabversionen |
| `src/components/public/home/Faq.tsx` | neu | zugängliches `<details>`-Accordion |
| `src/components/public/home/FeatureBenefits.tsx` | neu | Hörer-Vorteile |
| `src/components/public/home/GettingStarted.tsx` | neu | 3 Schritte |
| `src/components/public/home/HeroDownloadCta.tsx` | neu | OS-Erkennung, primärer Download-CTA |
| `src/components/public/home/ProductPreview.tsx` | neu | Hauptscreenshot + Theme-/Plugin-Einblicke |
| `src/components/public/home/TrustBar.tsx` | neu | Vertrauensleiste |
| `src/components/public/home/UnderTheHood.tsx` | neu | Entwickler-/Technikbereich |
| `src/components/public/home/benefit-icons.tsx` | neu | Icons |
| `src/components/public/home/trust-icons.tsx` | neu | Icons |
| `public/screenshots/01-main-de.png`, `06-main-en.png`, `02-themes-de.png`, `07-themes-en.png`, `08-plugins-en.png`, `ATTRIBUTION.md` | neu | echte App-Screenshots v1.0.7 + Herkunft/Lizenz |
| `docs/screenshots/homepage-redesign/before/**`, `after/**` | neu | Vorher-/Nachher-Aufnahmen + `check.json` (23 Dateien, ca. 18 MB) |
| `docs/WEBSITE_HOMEPAGE_REDESIGN_REPORT.md` | neu | Redesign-Abschlussbericht |
| `docs/WEBSITE_HOMEPAGE_REDESIGN_FINAL_QA.md` | neu | Final-QA-Bericht |
| `docs/WEBSITE_HOMEPAGE_REDESIGN_RELEASE_READINESS.md` | neu | dieser Bericht |

### 2.2 Gemischte Dateien (nur Homepage-Hunks stagen!)

Diese Dateien enthalten zusätzlich vorbestehende Änderungen aus anderen
Aufgaben. Ein vollständiges `git add` würde fremde Änderungen mitnehmen.

| Datei | Homepage-Anteil (stage) | Fremdanteil (nicht stage) |
|---|---|---|
| `src/components/public/Header.tsx` | Hunk `MainNav` `md:flex` → `xl:flex`; Hunk Suspense-Fallback `md:block` → `xl:block`; Hunk rechte Desktop-Seite `md:flex` → `xl:flex` | Import/Verwendung `NotificationBell`, `getUnreadNotificationCount`, unread-Prop in `AuthControls`/`AuthMobileMenu` |
| `src/components/public/MobileMenu.tsx` | im Hunk `@ -108 +114 @@` nur `md:hidden` → `flex items-center gap-1 xl:hidden` | `BellIcon`/`NotificationBell`-Imports, `unreadNotificationCount`-Prop/Destrukturierung, `case 'bell'`, `<NotificationBell …>`-JSX im selben Hunk wie die Breakpoint-Änderung |
| `src/lib/catalog.ts` | Hunks: `imageUrl` in `PluginSummary` und `ThemeSummary`; `include('screenshots', …)` in `fetchPluginList`/`fetchThemeList`; `imageUrl` in `toPluginSummary`/`toThemeSummary` | `NewsCategoryView`, `PublicNewsCategory`/`PublicNewsPage`, `listPublishedNews`/`queryPublishedNewsBySlug`-Umbau (News-Kategorien/-Workflow) |
| `src/i18n/messages/{de,en,nl,fr,es,it,pl}.json` | nur Hunks innerhalb des Objekts `"home": { … }` (neue/geänderte `home.*`-Schlüssel, 107 neue Schlüssel in `de`) | Hunks für `notifications.*`, `desktop.*`, `admin.navRoles`/`admin.navNotifications`, `account.navNotifications` sowie Komma-Anpassungen an `nav.navRadioStations`/`admin.navDataSources` |

Hinweis: Alle von der Homepage verwendeten Schlüssel außerhalb von `home.*`
(`nav.radioStations`, `footer.contributing`, `footer.releaseSource` usw.)
existieren bereits in `HEAD`; die Homepage benötigt dort keine neuen
Übersetzungen.

### 2.3 Nicht stagen

- Alle übrigen 100+ geänderten/untracked Dateien (Plattform, News, Desktop-
  Linking, Rechtstext-Arbeit, `prisma/contract.*`, `docs/ARCHITECTURE.md` usw.).
- `.env*`, `.env.vercel.production`, `.vercel/` (lokal, ignoriert, keine Secrets
  im Commit).
- `prisma/contract.json|d.ts|prisma`: bereits vorher geändert; der Build führt
  `prisma contract emit` aus, aber diese Dateien gehören nicht zum Homepage-Scope.

## 3. Finale Testübersicht

Ausgeführt am 19. Dezember 2026 auf dem aktuellen Arbeitsstand (Code seit der
letzten QA unverändert, nur Berichte kamen hinzu).

| Prüfung | Status | Ergebnis / Details |
|---|---|---|
| Type-Check (`npm run type-check`) | **Erfolgreich** | Exit 0 |
| Lint (`npm run lint`) | **Erfolgreich** | Exit 0, 0 Fehler, 13 Warnungen (vorbestehend; 1 `no-img-element` in `CatalogShowcase` für optionale Remote-Vorschaubilder) |
| Build (`npm run build`) | **Erfolgreich** | Exit 0 inkl. `prebuild` (`prisma contract emit`) |
| Unit-Tests (`npm test -- --runInBand`) | **Erfolgreich** | 107 Suiten / 1227 Tests, 85 s; umfasst u. a. `i18n`, `site.test.ts`, `download-security.test.ts`, `a11y` |
| Homepage-Checks (Playwright-Skript) | **Erfolgreich** | 122/122 Checks: 7 Sprachen, echte Screenshots, 0 defekte Bilder, kein Überlauf bei 390/768/1024/1280/1440 px, 108 interne Links, Sitemap/Robots/Canonical/Hreflang mit `NEXT_PUBLIC_SITE_URL`, Katalog-Fallback. Lauf aus der Final-QA; seither keine Codeänderung |
| Integrationstests (`npm run test:integration`) | **Fehlgeschlagen (außerhalb Homepage-Scope)** | 15 Suiten / 247 Tests bestanden, 1 Suite (S3 opt-in) übersprungen (6 Tests), 1 Test fehlgeschlagen: `src/lib/__tests__/db.integration.test.ts:1343`. Umgebung: frischer PG-18.4-Cluster in `%TEMP%`, Port 55433, DB `webradio_test` |
| E2E `news-guards.spec.ts` | **Fehlgeschlagen / teilweise** | 4 bestanden, 1 fehlgeschlagen (Test 5, Zeile 136: `publishMode=now` existiert nicht mehr), 1 nicht gelaufen (serial). Test 1–4 (anonyme Guards) bestanden |
| E2E `desktop-account-linking.spec.ts` | **Erfolgreich** | 2/2 bestanden (frische DB `webradio_e2e_test`, `E2E_BASE_URL=http://localhost:3000`) |
| E2E `downloads`, `empty-data`, `github-failure`, `releases` | **Erfolgreich** | im Sammellauf bestanden |
| E2E `auth`, `dashboard`, `roles`, `analytics` | **Fehlgeschlagen (vorbestehende Alt-Specs)** | 6 Tests fehlgeschlagen: fest verdrahtete Testkonten/Passwörter existieren nicht in der Test-DB, alte UI-Texte (`Administrations-Dashboard`) |
| E2E `news.spec.ts` | **Nicht ausgeführt** | veraltete Selektoren (`input[name="publishMode"][value="schedule"]`, „Jetzt veröffentlichen“ auf der Erstellseite); neuer News-Workflow |
| Desktop-Linking-Integration | **Erfolgreich** | Suite `desktop-account-linking.integration.test.ts` bestanden; E2E 2/2 grün |
| SEO-Prüfung | **Erfolgreich mit Konfiguration / Fehlkonfiguration in Produktion** | Mit `NEXT_PUBLIC_SITE_URL=https://webradio-weld.vercel.app` lokal: Canonical, 8 Hreflang-Einträge, Sitemap mit allen 7 Sprachen, Robots mit Sitemap-Verweis. Live: kein Canonical/Hreflang, leere Sitemap (Variable nicht gesetzt) |
| Screenshot-Prüfung | **Erfolgreich** | 5 PNGs, SHA-256 identisch mit Upstream `YourEliteSystems/WebRadio@main/screenshots`; Maße 1100×700 bzw. 800×600; `ATTRIBUTION.md` nennt Quelle/Apache-2.0/unveränderte Übernahme |

Trennung:

- **Homepage-Scope:** alle Prüfungen erfolgreich (122/122, Unit-Tests, Type-Check,
  Lint, Build, Screenshots, 7 Sprachen, Responsive, Links, SEO mit Konfiguration).
- **Außerhalb des Homepage-Scopes:** Integrationstest-Fehlschlag (Desktop-
  Account-Linking), veraltete E2E-Specs (News-Workflow, Alt-Konten), Testisolation
  der Admin-Bootstraps, E2E-Tooling nicht in `package.json` deklariert.
- **Produktionskonfiguration:** `NEXT_PUBLIC_SITE_URL` fehlt in Vercel → SEO-Tags
  und Sitemap-Einträge fehlen live.
- **Rechtlich/Datenschutz:** Aussage „Es gibt keine Werbedienste“ im Rechtstext
  vs. vorhandenes Werbemodul; Klärung durch Rechtstext-Verantwortliche offen.

## 4. Commit-Vorschlag (nicht ausgeführt)

**Titel:**

```
Startseite mit echten App-Screenshots und klarerem Aufbau überarbeiten
```

**Beschreibung:**

```
Homepage-Redesign für alle sieben Sprachen: neuer Hero mit echtem
WebRadio-v1.0.7-Screenshot, Produktvorschau mit Theme- und
Plugin-Einblicken, neutrale Vertrauensleiste, überarbeitete Katalog-,
Download-, Erste-Schritte- und FAQ-Bereiche sowie schlankerer Footer.

Enthält außerdem die Language-Selector-Überarbeitung (Sprachkürzel statt
Flaggen), die Tablet-Navigation ab xl, den Katalog-Fallback ohne
Fehlermeldung samt optionalem imageUrl aus Katalog-Screenshots, die
Präzisierung der Datenschutz-/Sicherheitsangaben sowie die geprüften
Screenshots (Apache-2.0, unverändert aus dem Desktop-Repository) und die
QA-Berichte.

Keine Änderungen an Authentifizierung, Berechtigungen, News-System,
Desktop-Account-Linking, Rechtstexten oder Download-API.
```

**Staging-Reihenfolge (nach ausdrücklicher Freigabe):**

1. Reine Homepage-Dateien aus 2.1 vollständig stagen.
2. Gemischte Dateien aus 2.2 per Hunk-Auswahl stagen (`git add -p` bzw.
   äquivalenter Patch); bei `MobileMenu.tsx` die Breakpoint-Zeile manuell aus
   dem gemischten Hunk übernehmen.
3. `git diff --cached --stat` und `git diff --cached` prüfen: keine
   `NotificationBell`-/`unreadNotificationCount`-Zeilen, keine
   `notifications.*`/`desktop.*`/`admin.nav*`/`account.nav*`-JSON-Hunks, keine
   News-Kategorie-/Workflow-Hunks in `catalog.ts`, keine `prisma/contract.*`,
   keine `.env*`.
4. Erst danach committen; kein Push/Merge/Deploy ohne separate Freigabe.

## 5. Screenshots und Lizenz

- `public/screenshots/01-main-de.png` (1100×700), `06-main-en.png` (1100×700),
  `02-themes-de.png` (800×600), `07-themes-en.png` (800×600),
  `08-plugins-en.png` (800×600).
- Alle fünf Dateien stimmen per SHA-256 mit
  `raw.githubusercontent.com/YourEliteSystems/WebRadio/main/screenshots/` überein.
- Lizenz: Apache-2.0 (Projekt-Repository `YourEliteSystems/WebRadio`), Herkunft
  und Auflösungen in `public/screenshots/ATTRIBUTION.md`.
- Deutsche Screenshots nur im `de`-Zweig; englische Screenshots in den übrigen
  sechs Sprachen mit lokalisierten Bildunterschriften.
- Keine KI-/Stockbilder, keine erfundenen UI-Elemente, keine externen Bild-URLs
  im Homepage-Markup. Katalog `mediahub`/`snip3r-carbon` ohne Screenshots →
  neutraler Fallback.

## 6. Produktions-SEO-Befund und Lösungsvorschlag

**Verwendung im Code:** `src/lib/site.ts` (`getSiteUrl()`, `absoluteUrl()`) liest
`NEXT_PUBLIC_SITE_URL`; darauf setzen `src/lib/seo.ts` (Canonical, Hreflang,
Open Graph, Twitter), `src/app/layout.tsx`/`src/app/[locale]/layout.tsx`
(`metadataBase`, Social-Image), `src/app/sitemap.ts`, `src/app/robots.ts`
(Sitemap-Verweis) sowie Detailseiten für News, Plugins und Themes auf. Ohne
Variable werden diese Angaben bewusst weggelassen (Unit-Test `site.test.ts`
prüft dieses Verhalten).

**Korrekte Produktionsdomain:** `https://webradio-weld.vercel.app`.
Belege: Live-Seite liefert HTTP 200; `webradio-website.vercel.app` liefert 404;
`docs/ETHERPIRATEN_PRODUCTION_READINESS_REPORT.md` bestätigt die aktive
Vercel-Origin und den Alias; `docs/EMAIL_SETUP.md` nennt die aktive Domain und
die veraltete lokale Env-Kopie. Eine eigene Custom-Domain ist nicht belegt.
Die lokale Datei `.env.vercel.production` enthält noch die tote Domain
`webradio-website.vercel.app` (nicht versioniert, nicht geändert).

**Vorgeschlagene Konfiguration (nicht ausgeführt):**

1. In den Vercel-Projekteinstellungen (Project → Settings → Environment
   Variables) für **Production** setzen:
   `NEXT_PUBLIC_SITE_URL=https://webradio-weld.vercel.app` (ohne Pfad, ohne
   Trailing Slash). Alternativ mit verknüpftem Projekt:
   `vercel env add NEXT_PUBLIC_SITE_URL production`.
2. Danach neu deployen: `NEXT_PUBLIC_*` wird beim Build in Client-Bundles und
   Metadaten eingebettet; eine reine Runtime-Änderung wirkt nicht.
3. Verifizieren: `/de` enthält Canonical + 8 Hreflang-Einträge, `/sitemap.xml`
   listet alle 7 Sprachen, `/robots.txt` enthält `Sitemap: https://webradio-weld.vercel.app/sitemap.xml`.
4. Preview: Variable optional. Ohne Wert bleiben Canonical/Hreflang/Sitemap auf
   Preview-Seiten leer (kein falscher Canonical auf die Produktionsdomain). Falls
   Preview-Login/SEO-Tests nötig sind, einen stabilen Branch-Alias als eigene
   Preview-Variable verwenden.
5. Entwicklung: lokal nicht setzen (Standard in `.env.example` ist leer); für
   lokale SEO-Tests optional temporär setzen, nie als fester Wert in versionierte
   Dateien.

**Empfehlung zu Fallback / Build-Fehler:**

- Keinen Fallback aus dem Request-Host ableiten (Cache-/Host-Header-Risiko).
- Entwicklungs- und Preview-Verhalten (Tags weglassen) beibehalten.
- Für Vercel-Production einen Fail-Fast-Guard ergänzen, z. B. in
  `next.config.ts` während des Builds bei `VERCEL_ENV === 'production'` ohne
  gültige `NEXT_PUBLIC_SITE_URL` abbrechen, und/oder im
  `scripts/release-preflight.mjs` Canonical, Hreflang, Sitemap und Robots auf
  der Ziel-Origin prüfen. CI-Build (`ci.yml`, `NODE_ENV=production`, kein
  `VERCEL_ENV`) dürfte dadurch nicht brechen, weil der Guard nur auf
  `VERCEL_ENV=production` reagiert; alternativ dort einen Platzhalter setzen.
- Ein serverseitiger Fallback auf Vercels Systemvariable
  `VERCEL_PROJECT_PRODUCTION_URL` wäre möglich, ist aber nicht empfohlen, solange
  `NEXTAUTH_URL` und Domain bestätigt werden müssen; explizite Konfiguration ist
  klarer.

**Betroffene Dateien für die spätere Umsetzung:** `next.config.ts` (optionaler
Build-Guard), `scripts/release-preflight.mjs` (SEO-Checks), `docs/DEPLOYMENT.md`
und `docs/VERCEL_DEPLOYMENT_REPORT.md` (Domain/Status aktualisieren),
`docs/ETHERPIRATEN_PRODUCTION_READINESS_REPORT.md` (Befund nachziehen),
`.env.example` (bereits dokumentiert). Lokale `.env.vercel.production` nur
manuell durch Betreiber aktualisieren; nie committen.

## 7. Integrationstest-Befund und Fix-Vorschlag

- **Bestätigt:** Der Fehlschlag `db.integration.test.ts:1343` stammt aus der
  vorbestehenden Desktop-Account-Linking-Arbeit. `src/lib/auth-tokens.ts` ruft
  in `consumePasswordResetToken` jetzt `revokeAllDesktopInTransaction(...)` auf
  und schreibt in `PASSWORD_RESET_COMPLETED` die Details
  `{"desktopSessionsRevoked":0,"desktopDevicesRevoked":0}` statt `null`.
  Dieselbe Änderung existiert in `src/lib/account-service.ts`,
  `src/lib/account-suspension.ts`, `src/app/api/account/password/route.ts` und
  `src/app/api/account/sessions/route.ts` (alles außerhalb des Homepage-Scopes).
- **Unabhängig vom Homepage-Redesign:** Die Homepage-Dateien importieren keine
  Auth-/Desktop-/News-Dienste; die geänderten Dateien sind nicht Teil des
  Homepage-Diffs. Der Test ist nicht branchenübergreifend vom Redesign
  verursacht.
- **Bewertung:** Die neue Audit-Information ist schlüssig und nützlich (Anzahl
  widerrufener Desktop-Sitzungen/-Geräte). Die Testerwartung ist veraltet.
- **Vorschlag (separater Fix, nicht angewendet):** In
  `src/lib/__tests__/db.integration.test.ts` Zeile 1343 `details` als JSON
  parsen und `{ desktopSessionsRevoked: 0, desktopDevicesRevoked: 0 }`
  erwarten; zusätzlich einen Fall mit aktiver Desktop-Verknüpfung ergänzen, der
  die Widerrufszahlen prüft. Keine Änderung an Desktop-Account-Linking.

## 8. News-E2E-Befund und Änderungsvorschlag

- **Aktueller Workflow bestätigt:** `createNewsAction` speichert neue Artikel
  immer als Entwurf (`publish: { publishMode: 'draft' }`). Das Formular zeigt
  auf der Erstellseite keine `publishMode`-Radiofelder mehr, sondern nur den
  Hinweis „Neue Artikel starten immer als Entwurf. Danach: Zur Prüfung
  einreichen → Freigeben → Veröffentlichen oder planen.“ Auf der Bearbeitungsseite
  erscheinen statusabhängige Aktionen: „Zur Prüfung einreichen“ (`submit`),
  „Freigeben“ (`approve`), „Jetzt veröffentlichen“ (`publish`) sowie
  „Änderungen anfordern“ (`request_changes`); Status: DRAFT → IN_REVIEW →
  APPROVED → PUBLISHED/SCHEDULED → ARCHIVED.
- **Veraltete Erwartung:** `e2e/news-guards.spec.ts` Test 5 (Zeile 126 ff.)
  nutzt `input[name="publishMode"][value="now"]` (Zeile 136) und erwartet nach
  dem Anlegen sofort eine öffentliche Seite. Test 6 (Zeile 168 ff.) geht
  ebenfalls davon aus, dass ein neu angelegter Artikel sofort öffentlich ist,
  bevor er die Ende-Zeit setzt.
- **Übrige Guards:** Tests 1–4 (anonymer Upload → 401/403, Admin-Seite →
  Login-Redirect, Text/gefälschter Typ/9 MB abgelehnt, unbekannte Medien-ID →
  404 mit `no-store`) sind mit Test-DB grün. Test 5/6 scheitern an der
  Workflow-Änderung, nicht an den Guards.
- **Änderungsvorschlag (nur Tests, nicht angewendet):**
  1. Test 5: Artikel als Entwurf anlegen, auf der Bearbeitungsseite
     „Zur Prüfung einreichen“ → „Freigeben“ → „Jetzt veröffentlichen“ klicken
     (jeweils auf Statuswechsel warten), danach die öffentliche Seite prüfen.
     Den Markdown-/Plain-Wechsel wie bisher anwenden; beachte, dass das Speichern
     eines veröffentlichten Artikels ggf. erneut eine Freigabe erfordert.
  2. Test 6: Vor dem Setzen von `#unpublish-at` denselben Freigabe-/Publish-Pfad
     durchlaufen.
  3. `e2e/news.spec.ts` analog anpassen (`publishMode=schedule` und
     „Jetzt veröffentlichen“ auf der Erstellseite existieren nicht mehr; Planung
     erfolgt über die Bearbeitungsseite/`NewsSchedulePanel`).
  4. Testisolation: Admin-Bootstrap je Spec idempotent machen (z. B. per
     `E2E_ADMIN_EMAIL` und stillem Login, wenn Konto existiert) oder für jede
     Spec eine frische `_test`-Datenbank verwenden.

## 9. Werbemodul und Rechtstexte – Befund und Klärungsvorschlag

**Tatsächlicher Zustand des Werbemoduls:**

- **Aktiv:** Öffentliche Seite `/advertising` mit Bewerbungsformular
  (`src/app/[locale]/(public)/advertising/page.tsx`, `AdvertisingForm.tsx`);
  `POST /api/advertising/application` speichert Bewerbungen in
  `AdvertisingApplication` (Status `PENDING`, Same-Origin-Prüfung,
  IP-Ratenlimit). Adminbereich `/admin/advertising` mit Bewerbungen, Werbepartnern,
  Kampagnen, Werbemitteln, Platzierungen; Admin-APIs sind durch
  `advertising.view`/`advertising.manage` geschützt. Öffentliche API-Routen
  `GET /api/advertising/campaigns` sowie `POST /api/advertising/impression` und
  `POST /api/advertising/click` sind vorhanden. Footer und Sitemap verlinken
  `/advertising`.
- **Vorbereitet, aber nicht ausgeliefert:** Die Komponente
  `src/components/AdPlacement.tsx` wird in keiner öffentlichen Seite
  importiert/eingebunden. Derzeit werden also keine Werbeanzeigen ausgeliefert
  und keine Impressionen/Klicks durch einen Seitenaufruf erzeugt.
- **Gespeicherte Daten:** Bewerbung: Firma, Ansprechperson, E-Mail, optional
  Website/Telefon, Werbeformat/-platzierung, Wunschzeitraum, Budget,
  Beschreibung, Nachricht, Status, interne Notizen/Ablehnungsgrund. Werbepartner
  und Kampagnen/Werbemittel: Firmen-/Kontakt-/Kampagnendaten, Ziel-URL, Bild-URLs.
  Messdaten: `AdImpression`/`AdClick` speichern nur `campaignId`, `placement`,
  UTC-Tag und Zähler (keine IP, keine Cookies, keine Nutzerkennung; Aggregation
  pro Tag). Das Bewerbungs-Ratenlimit nutzt einen nicht umkehrbaren Schlüssel
  (wie in der Datenschutzerklärung §6 beschrieben).

**Widerspruch zu den Rechtstexten (`src/lib/legal.ts`, nicht geändert):**

- Abschnitt 1 („Kurzfassung“) sagt: „Es gibt keine Werbedienste, keine Profile
  und keine Weitergabe zu Werbezwecken.“ Die Datentabelle enthält keine
  Verarbeitung für Werbebewerbungen, Werbepartner/Kampagnen oder
  Reichweitenmessung von Anzeigen.
- Tatsächlich werden über das öffentliche Bewerbungsformular personenbezogene
  Daten (Firma, Kontakt, E-Mail, ggf. Telefon) erhoben und gespeichert; das
  System kann Anzeigen ausliefern und aggregierte Impressionen/Klicks zählen.
  Die öffentliche Werbeseite selbst beschreibt diese Verarbeitung („Ihre
  Bewerbungsdaten werden ausschließlich zur Bearbeitung Ihrer Anfrage
  verwendet“, „aggregierte Impressionen und Klicks pro Tag — ohne Profile und
  ohne Cookies“). Auch die Datenschutzerklärung §10 nennt Werbeempfänger nicht.

**Vorgeschlagene Klärung (keine eigenständige Änderung):**

1. Betreiberentscheidung: Wird Werbung/Sponsoring angeboten (dann Rechtstexte
   ergänzen) oder wird das Modul bis auf Weiteres deaktiviert (dann Formular,
   Footer-/Sitemap-Link und ggf. Admin-Funktionen ausblenden)?
2. Bei Weiternutzung: In der Datenschutzerklärung eine Verarbeitungskategorie
   „Werbebewerbung und Kampagnenabwicklung“ mit Datenarten, Zweck,
   Rechtsgrundlage (Art. 6 Abs. 1 lit. b DSGVO für Bewerbung/Vertrag, lit. f für
   Missbrauchsschutz), Speicherdauer und Empfängern (Hosting, Datenbank)
   ergänzen; die Aussage „keine Werbedienste“ präzisieren (z. B. „keine
   Werbenetzwerke, kein Ad-Tracking mit Cookies oder Profilen“); §10 um den
   Empfänger/Datenfluss ergänzen. Formulierung muss rechtlich freigegeben werden.
3. Die öffentliche Werbeseite sollte auf die ergänzte Datenschutzerklärung
   verweisen und die Einwilligungs-/Informationspflichten prüfen lassen.

## 10. Verbleibende Risiken

1. **Gemischte Dateien (hohes Risiko beim Commit):** Header, MobileMenu,
   catalog.ts und sieben Message-JSONs enthalten fremde Änderungen. Ohne
   Hunk-Auswahl würden Plattform-/News-/Desktop-Änderungen mitcommittet.
2. **CI-Integrationstest:** Der vorbestehende Fehlschlag `db.integration.test.ts`
   dürfte den Integration-Job im CI rot machen, bis Test oder Implementierung
   angepasst sind (außerhalb des Scopes).
3. **Produktions-SEO:** Ohne `NEXT_PUBLIC_SITE_URL` bleiben Canonical/Hreflang
   und Sitemap live leer; Fix erfordert Vercel-Konfiguration und Redeploy.
4. **E2E-Suite:** Mehrere Specs sind veraltet (News-Workflow, Alt-Konten); die
   Suite ist nicht vollständig grün und @playwright/test ist nicht in
   `package.json` deklariert.
5. **Rechtstext/Werbemodul:** Widerspruch „keine Werbedienste“ vs. aktives
   Bewerbungsformular und vorbereitete Anzeigenauslieferung; rechtliche Klärung
   vor Launch nötig. Keine Rechtstexte geändert.
6. **Katalogbilder:** Aktuelle Einträge (`mediahub`, `snip3r-carbon`) haben keine
   echten Vorschaubilder; Karte zeigt neutralen Fallback.
7. **Screenshot-Sprachen:** Für `nl`, `fr`, `es`, `it`, `pl` werden englische
   Screenshots gezeigt (dokumentiert).
8. **Repo-Größe:** `docs/screenshots/homepage-redesign` umfasst ca. 18 MB
   Bildnachweise; bei Bedarf separat committen oder komprimieren, aber Inhalt
   bleibt nachvollziehbar.

## 11. Empfehlung zur Commit-Freigabe

**Commit-Vorbereitung abgeschlossen.**

Der Homepage-Scope ist geprüft und technisch grün (Type-Check, Lint, Build,
107/1227 Unit-Tests, 122/122 Homepage-Checks, Screenshots, 7 Sprachen,
Responsive, Links, SEO mit gesetzter Konfiguration). Die Staging-Liste steht
fest; die gemischten Dateien müssen per Hunk-Auswahl gestaged werden. Nach
ausdrücklicher Freigabe kann der Commit des Homepage-Scopes erstellt werden.
**Kein Merge, Push oder Deployment**, solange die außerhalb des Scopes liegenden
Punkte (Integrationstest, veraltete E2E-Specs, fehlende Produktions-SEO-Variable,
Rechtstext-Klärung Werbemodul) nicht separat entschieden/behoben sind.

Kein Commit, Push, Merge oder Deployment durchgeführt. Bestehende uncommittete
Änderungen bleiben unverändert erhalten.
