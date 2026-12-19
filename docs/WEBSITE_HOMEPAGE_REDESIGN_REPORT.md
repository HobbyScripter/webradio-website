# Website-Homepage-Redesign – Abschlussbericht

Datum: 19. Dezember 2026 (Final-QA-Ergänzung; ursprünglicher Bericht 18. Dezember 2026)
Branch: `feature/homepage-redesign` (von `release/etherpiraten-station-directory`, ohne Commit)
Abschlussprüfung: `docs/WEBSITE_HOMEPAGE_REDESIGN_FINAL_QA.md`
Finalisierung/Commit-Vorbereitung: `docs/WEBSITE_HOMEPAGE_REDESIGN_RELEASE_READINESS.md`

## 1. Ausgangszustand

- Die Startseite unter `src/app/[locale]/(public)/page.tsx` zeigte eine lange technische
  Feature-Liste (inkl. „nicht nur geplant“), ein Release-Panel statt eines Screenshots,
  einen Katalog als einfache Textliste und eine separate Release-Vorschau.
- Es gab keine Betriebssystem-Erkennung im Hero, keine Vertrauensleiste, keine
  Schritt-für-Schritt-Anleitung und keine FAQ auf der Startseite.
- Die Sprachauswahl nutzte Flaggen-Emojis, zeigte ein sichtbares „Speichern“-Element
  im `<noscript>`-Fallback und speicherte die Sprache erst per Formular.
- Der Footer gab „Partner & Unternehmen“ gleich viel Gewicht wie Produkt und Docs.
- Vorhandene Assets: nur `public/brand/webradio-logo.png`. Kein Screenshot der
  Desktop-App, keine Plugin-/Theme-Vorschaubilder im Repository.
- Release-Daten kommen ausschließlich aus `src/lib/github.ts` (GitHub-Repository
  `YourEliteSystems/WebRadio`), Downloads über `/api/downloads/[assetId]`.

## 2. Neues Designkonzept

- Dunkles, ruhiges Produktdesign auf Basis der bestehenden Tokens (`#07070a`,
  Violett-Akzent, Zinc-Text). Keine neuen Abhängigkeiten, keine externen Schriften.
- Klare Hierarchie: Hero mit einem primären CTA, echtem App-Screenshot,
  Vertrauensleiste, danach Hörer-Vorteile, Produktvorschau mit echtem Screenshot
  und Theme-/Plugin-Einblicken, Katalog, Entwicklerbereich, erste Schritte,
  Downloads, FAQ, Partner und Abschluss-CTA.
- Technische Begriffe sind aus dem Hörerbereich in den Abschnitt „Unter der Haube“
  verschoben.
- Wiederverwendbare Komponenten unter `src/components/public/home/`.

## 3. Umgesetzte Bereiche

1. **Hero**: Headline „Deine Radiowelt. Ein Spieler.“ (bzw. lokalisierte Varianten),
   Nutzen-Satz, primärer Download-Button „Für Windows/Linux herunterladen (v…)“ mit
   OS-Erkennung (Windows/Linux; sonst Fallback auf `/releases`), sekundärer Link
   „Alle Plattformen“ (`#downloads`), Dateigröße des gewählten Pakets und
   `AppScreenshot` mit echtem WebRadio-v1.0.7-Screenshot der Desktop-App.
2. **Vertrauensleiste**: Open Source, Apache-2.0, „Keine Tracker“ (ehrlicher Zusatz:
   keine Analyse-Cookies, keine Werbe-IDs, keine Drittanbieter-Tracker), aktuelle
   Stable-Version mit Veröffentlichungsdatum aus GitHub. Der Zusatz wurde in der
   Final-QA von „keine Drittanbieter“ auf „keine Drittanbieter-Tracker“ präzisiert,
   weil Hosting, Datenbank, Speicher und GitHub als Dienstleister existieren.
3. **Hörer-Vorteile**: „Das kann WebRadio heute“ mit drei Karten (Sender weltweit,
   persönliche Radiowelt mit Favoriten/Verlauf, Player mit Themes/Plugins), ohne
   Fachbegriffe. „nicht nur geplant“ entfernt.
4. **Sprachauswahl**: Flaggen entfernt, Label `DE · Deutsch` usw.; Wechsel wird
   sofort per `requestSubmit()` angewendet; kein „Speichern“-Button mehr.
5. **Produktvorschau**: echter Hauptfenster-Screenshot plus echte Einblicke in
   Theme-Auswahl und Plugin-Verwaltung.
6. **Plugin-/Theme-Karten**: einheitliches 16:9-Vorschaubild mit sauberem Fallback,
   Name, Autor, auf zwei Zeilen begrenzte Beschreibung, Link zur Detailseite; plus
   Hinweiskarte „Eigene Erweiterung entwickeln“ mit Link auf `/plugin-einreichen`.
   Die Listenabfrage liefert jetzt `imageUrl` (erstes Katalog-Screenshot, falls
   vorhanden); die Karte nutzt es über `safeHttpUrl` und fällt sonst auf das
   neutrale Platzhalterbild zurück.
7. **Katalog-Fallback**: Bei fehlender Datenbank oder fehlgeschlagenem Abruf zeigt
   die Sektion keine rote Fehlermeldung mehr, sondern eine ruhige, neutrale Karte
   mit direktem Einstieg zu `/plugins` und `/themes` („Erweiterungen im Katalog“).
8. **Download-Bereich**: je Plattform Format, Voraussetzungen, Installationshinweis;
   „Arch Linux (AUR/Paket)“; Dateigröße, SHA-256 (wenn in den Asset-Daten), Hinweis
   zu SmartScreen, digitaler Signatur (ehrlich: keine Angabe in den Release-Daten)
   und Prüfsummenprüfung; Beta/Alpha gekennzeichnet.
9. **„So startest du“** (3 Schritte) und **FAQ** (8 Fragen) als zugängliche
   `<details>`/`<summary>`-Accordion; portable Frage ehrlich formuliert (Installer
   für Windows; ob eine portable Datei enthalten ist, steht im jeweiligen Release).
10. **Footer**: Produkt, Dokumentation und Projekt im Hauptbereich; Rechtliches bleibt
    vollständig und sichtbar; Partner/Werbung als kleinere Sekundärlinks.
11. **Barrierefreiheit**: semantische Überschriftenhierarchie, Alt-Texte/`aria-label`,
    Fokusringe, `prefers-reduced-motion` bereits in `globals.css`, Skip-Link
    unverändert, Kontrast bei Textfarben auf `zinc-300/400` erhöht.
12. **Header/Tablet**: Desktop-Navigation und Sprach-/Auth-Bereich wechseln erst ab
    `xl` (1280 px) sichtbar; darunter greift das mobile Menü. Behebt horizontalen
    Überlauf bei 768–1024 px.

## 4. Echte Bilder und ihre Herkunft

Quelle: Desktop-Repository `YourEliteSystems/WebRadio`, Verzeichnis `screenshots/`
(Stand `main`, Apache-2.0, eigene Projekt-Assets). Die Dateien sind unverändert
übernommen und unter `public/screenshots/` abgelegt; Herkunft und Lizenz stehen in
`public/screenshots/ATTRIBUTION.md`.

| Datei | Inhalt | Auflösung | Verwendung |
|---|---|---|---|
| `01-main-de.png` | Hauptfenster, deutsche UI (v1.0.7) | 1100×700 | Hero + Produktvorschau für `de` |
| `06-main-en.png` | Hauptfenster, englische UI (v1.0.7) | 1100×700 | Hero + Produktvorschau für `en`, `nl`, `fr`, `es`, `it`, `pl` |
| `02-themes-de.png` | Theme-Auswahl, deutsche UI | 800×600 | Produktvorschau (`de`) |
| `07-themes-en.png` | Theme-Auswahl, englische UI | 800×600 | Produktvorschau (übrige 6 Sprachen) |
| `08-plugins-en.png` | Plugin-Verwaltung, englische UI | 800×600 | Produktvorschau (alle 7 Sprachen) |

- Es wurden **keine** KI-generierten oder erfundenen Screenshots und keine
  Stockbilder verwendet.
- Für Sprachen ohne eigenen App-Screenshot (`nl`, `fr`, `es`, `it`, `pl`) wird der
  englische echte Screenshot gezeigt; die Bildunterschrift ist lokalisiert.
- Es wurden keine eigenen Screenshots der Desktop-App erstellt (keine lokale
  Desktop-Entwicklungsumgebung gestartet); die Screenshots stammen aus dem
  offiziellen Desktop-Repository und zeigen v1.0.7, passend zur aktuellen
  Stable-Version.
- Darstellung: `next/image` mit intrinsischer Größe, `sizes`-Angabe, `priority` nur
  im Hero (LCP), ansonsten lazy; keine Beschnitt-/Verzerrungsprobleme.
- Katalog: Die öffentliche Produktions-API liefert aktuell einen veröffentlichten
  Plugin-Eintrag (`mediahub`) und einen Theme-Eintrag (`snip3r-carbon`), beide ohne
  Screenshots/Vorschaubilder. Im Katalog vorhandene Vorschaubilder werden über
  `imageUrl` automatisch angezeigt; da derzeit keine existieren und lokal keine
  Datenbank erreichbar war, zeigt die Katalog-Sektion den neutralen Fallback.
  Weitere echte Projektbilder außer den genannten Screenshots und dem Logo waren
  nicht verfügbar bzw. passend.

## 5. Account-Einstellungen

Die Änderung an `src/app/[locale]/(account)/account/settings/page.tsx`
(Flagge → Sprachkürzel) war nicht unmittelbar für das Startseiten-Redesign
erforderlich und wurde vollständig zurückgenommen. Die Datei hat keinen Diff mehr
zum Ausgangsstand.

## 6. Release- und Sicherheitsangaben

Abgleich mit der GitHub-API (`YourEliteSystems/WebRadio`) am 18. Dezember 2026:

- Neuestes Stable: `v1.0.7` (veröffentlicht 10. November 2026). Assets:
  `WebRadio-1.0.7-win-x64.exe` (136.730.932 Bytes),
  `WebRadio-1.0.7-linux-x86_64.AppImage` (161.096.137 Bytes),
  `webradio-1.0.7-1-x86_64.pkg.tar.zst` (149.441.107 Bytes) – jeweils mit
  SHA-256-Digest; kein `.deb` und kein portables Windows-Paket im Stable.
- `v1.0.8-rc.1` (Prerelease, 12. November 2026) enthält u. a. ein portables
  Windows-Paket (`WebRadio-1.0.8-rc.1-win-x64-portable.exe`), ebenfalls kein `.deb`.
- Die Release-Daten enthalten keine Signaturangabe; die Formulierung „Digitale
  Signatur: keine Angabe in den Release-Daten“ ist damit belegt. Es werden keine
  Aussagen zu SmartScreen-Reputation oder einer vorhandenen Signatur erfunden.
- Die frühere Aussage „keine Cookies“ in der Vertrauensleiste war ungenau (Locale-/
  Auth-Cookies existieren); sie wurde in allen 7 Sprachen auf „keine
  Analyse-Cookies, keine Werbe-IDs, keine Drittanbieter-Tracker“ präzisiert
  (Final-QA: zuvor „keine Drittanbieter“, was Hosting/DB/Storage/GitHub als
  Dienstleister außer Acht ließ). Die FAQ-Antwort zu gesammelten Daten nennt das
  entsprechend.
- Der Seiten-Code lädt keine Drittanbieter-Skripte; die CSP erlaubt Skripte und
  Schriften nur von der eigenen Origin, Geist wird über `next/font/google` im Build
  heruntergeladen und selbst ausgeliefert. `AnalyticsBeacon` sendet einen anonymen
  Pageview ohne Cookies/Kennungen an `/api/analytics/pageview` (DNT/GPC beachten);
  die Datenschutzerklärung Abschnitt 9 beschreibt das. Das Desktop-Programm sendet
  laut `docs/PRIVACY.md` keine Telemetrie.
- Die portable-FAQ-Antwort wurde in allen 7 Sprachen auf die tatsächliche
  Release-Lage angepasst.
- Download-APIs und URL-Routen wurden nicht verändert.

## 7. Datenquellen für Releases und Downloads

- `getGitHubSnapshot()` aus `src/lib/github.ts` (GitHub REST API, Repository
  `YourEliteSystems/WebRadio`, gecachte Antworten, validierte Asset-URLs).
- Download-Links: unverändert `/api/downloads/{assetId}` bzw. direkte validierte
  GitHub-Asset-URLs. Die Download-API wurde nicht verändert.
- Dateigrößen und SHA-256-Digests stammen ausschließlich aus den GitHub-Asset-Daten.
- Version in der Vertrauensleiste und im Hero kommt aus `latestStable.tagName`.

## 8. Übersetzungsstatus der sieben Sprachen

| Sprache | Status |
|---|---|
| de | vollständig (Quelle) |
| en | vollständig |
| nl | vollständig |
| fr | vollständig |
| es | vollständig |
| it | vollständig |
| pl | vollständig |

Alle neuen Schlüssel sind in allen sieben Dateien vorhanden; Platzhalter sind
identisch (`i18n.test.ts` grün). Geprüfte Seiten: alle sieben Startseiten liefern
HTTP 200, lokalisierte Titel und Inhalte, keine fehlenden Schlüssel.

## 9. SEO-Änderungen

- Keine Änderung an `generateMetadata`, Canonical, Hreflang, Open Graph, Twitter
  Cards, Sitemap oder Robots. Title/Description werden weiter aus `meta.*`
  lokalisiert geladen.
- Geprüft: `/sitemap.xml` und `/robots.txt` liefern HTTP 200; die Startseiten in
  allen 7 Sprachen haben lokalisierte Titel.
- Final-QA-Befund: Canonical, Hreflang und Sitemap-Einträge entstehen nur, wenn
  `NEXT_PUBLIC_SITE_URL` gesetzt ist. Mit gesetzter Variable sind in allen 7
  Sprachen Canonical, 8 Hreflang-Alternates (7 Sprachen + `x-default`) und die
  vollständige Sitemap vorhanden. Auf der Live-Instanz `webradio-weld.vercel.app`
  fehlt die Variable derzeit: kein Canonical/Hreflang, `/sitemap.xml` ist leer.
  Das ist ein vorbestehendes Konfigurationsthema, keine Änderung des Redesigns.

## 10. Accessibility-Prüfung

- Skip-Link im Root-Layout unverändert.
- Überschriftenhierarchie: ein `<h1>` im Hero, `<h2>` je Abschnitt, `<h3>` in Karten.
- FAQ als natives Accordion, mit `aria-hidden`-Plus-Icon und Fokusring.
- Fokus-Stile: `:focus-visible` global plus `focus-visible:ring-*` an Buttons/Links.
- Kontrast: Texte von `zinc-500` auf `zinc-300/400` angehoben, wo sie kleine Fließtexte
  sind; violette Buttons mit weißem Text.
- Animationen/Konik: `motion-reduce` + bestehende `prefers-reduced-motion`-Regel.
- `axe-core`-Komponententest (`a11y.test.tsx`) grün.

## 11. Responsive-Prüfung

- Layouts: Hero zweispaltig ab `lg`, sonst gestapelt; Kartenraster
  `sm:grid-cols-2`/`lg:grid-cols-3`; Download-Karten `lg:grid-cols-3`.
- Geprüft mit Playwright: 1440×900 (alle 7 Sprachen), 768×1024 (de, Tablet),
  390×844 (de/en, Mobil) sowie Überlaufmessungen bei 1024, 1280 und 1440 px:
  kein horizontaler Überlauf (`scrollWidth <= innerWidth`), 0 fehlende Bilder,
  0 Seiten-/Konsolenfehler (nur Dev-HMR-WebSocket-Meldungen, keine App-Fehler).
- Header/Navigation wurde für 768–1024 px auf das mobile Menü umgestellt (siehe 3.12).

## 12. Testergebnisse

- `npm run type-check`: erfolgreich.
- `npm run lint`: 0 Fehler, 13 Warnungen (vorbestehend; 1 `no-img-element`-Warnung
  in `CatalogShowcase` für optionale Remote-Vorschauen).
- `npm test -- --runInBand`: 107 Suites, 1227 Tests, alle bestanden.
- `npm run build`: erfolgreich.
- `npm run i18n:audit`: keine neuen fehlenden Übersetzungen im Redesign-Bereich
  (verbleibende Hinweise betreffen vorbestehende, nicht migrierte Dateien).
- Playwright-Sichtprüfung Startseite: 10 Aufnahmen (7 Sprachen Desktop, de/en Mobil,
  de Tablet), 0 fehlende Bilder, 3 echte Screenshots je Seite geladen
  (`de`: 01-main-de, 02-themes-de, 08-plugins-en; übrige Sprachen: 06-main-en,
  07-themes-en, 08-plugins-en), Katalog-Fallback auf allen Seiten sichtbar.
- Routen-Smoke-Test (Dev-Server, ohne DB): `/de`, `/en`, `/de/plugins`, `/de/themes`,
  `/de/releases`, `/de/docs`, `/de/impressum`, `/de/datenschutz`,
  `/de/nutzungsbedingungen`, `/sitemap.xml`, `/robots.txt` – alle HTTP 200.
  Download-Route `/downloads/test-asset-id` wurde per E2E geprüft (keine
  Seitenfehler; Download-APIs unverändert).
- Playwright-E2E (Teilmenge ohne Datenbank): `e2e/empty-data.spec.ts` (2 Tests) und
  `e2e/downloads.spec.ts` (1 Test) – 3/3 bestanden. Zusätzlich Lauf mit
  `github-failure`, `releases`, `news-guards`: 3 bestanden, 1 fehlgeschlagen
  (`news-guards`: anonymer Medien-Upload/Admin-Zugriff erfordert DB/Auth), 5 nicht
  gelaufen. Die vollständige E2E-Suite sowie `auth`, `dashboard`, `roles`,
  `analytics`, `news`, `desktop-account-linking` benötigen eine Testdatenbank und
  wurden nicht ausgeführt.
- Integrationstests (`npm run test:integration`): in der Final-QA gegen eine
  isolierte, frisch initialisierte PostgreSQL-18.4-Testdatenbank (`webradio_test`,
  Port 55433, Temp-Verzeichnis, `trust`-Auth, Migrationen angewendet) ausgeführt:
  **15 Suiten bestanden, 1 Suite übersprungen (S3 opt-in), 1 Suite fehlgeschlagen;
  247 Tests bestanden, 1 fehlgeschlagen, 6 übersprungen**. Der Fehlschlag ist
  `src/lib/__tests__/db.integration.test.ts:1343` (Passwort-Reset erwartet leere
  Audit-Details, erhält `{"desktopSessionsRevoked":0,"desktopDevicesRevoked":0}`)
  und stammt aus der vorbestehenden, nicht zum Redesign gehörenden
  Desktop-Account-Linking-Änderung. Details im Final-QA-Bericht.
- E2E in der Final-QA mit Testdatenbank und lokalem Speicher:
  `e2e/news-guards.spec.ts` 4 bestanden, 1 fehlgeschlagen, 1 nicht gelaufen
  (Fehlschlag: veraltetes Formularfeld `publishMode=now`, das der vorbestehende neue
  News-Workflow nicht mehr anbietet); `e2e/desktop-account-linking.spec.ts` 2/2
  bestanden (frische DB, `E2E_BASE_URL=http://localhost:3000`); ältere Specs
  (`auth`, `dashboard`, `roles`, `analytics`) scheitern an veralteten
  Testkonten/UI-Texten, nicht am Homepage-Redesign. Details im Final-QA-Bericht.

## 13. Vorher-/Nachher-Screenshots

Ablage: `docs/screenshots/homepage-redesign/`

- `before/`: Live-Stand `https://webradio-weld.vercel.app` (de-desktop, de-mobile,
  en/nl/fr/es/it/pl-desktop, en-mobile, pl-mobile)
- `after/`: lokaler Dev-Server mit den Änderungen:
  - `de-desktop.png`, `en-desktop.png`, `nl-desktop.png`, `fr-desktop.png`,
    `es-desktop.png`, `it-desktop.png`, `pl-desktop.png`
  - `de-mobile.png`, `en-mobile.png`
  - `de-tablet.png` (768×1024)
- `before/check.json`, `after/check.json`: Messwerte (Status, Überlauf, defekte
  Bilder, geladene Screenshots, Katalog-Fallback, Konsolenfehler).
- Hinweis: Die Nachher-Screenshots zeigen die Startseite mit realen App-Screenshots
  und dem neutralen Katalog-Fallback (keine lokale DB verfügbar). Echte
  Katalog-Vorschaubilder sind nicht sichtbar, weil die aktuellen Katalogeinträge
  keine Screenshots haben.

## 14. Bekannte Einschränkungen

- Für `nl`, `fr`, `es`, `it`, `pl` existiert kein lokalisierter App-Screenshot;
  dort wird der englische Screenshot gezeigt.
- Katalog-Vorschaubilder: Im aktuellen öffentlichen Katalog (`mediahub`,
  `snip3r-carbon`) sind keine Screenshots hinterlegt; die Karten zeigen daher den
  neutralen Fallback. Die Anbindung (`imageUrl`) ist umgesetzt, sobald ein Eintrag
  ein Vorschaubild hat.
- Katalogkarten mit echten Produktionsdaten (Vorschaubilder) konnten nicht
  gesichtet werden, weil die aktuellen Einträge keine Screenshots haben; die
  Datenbank-Anbindung und der Fallback wurden mit Testdatenbank geprüft.
- Beta-/Alpha-Builds werden im Download-Bereich nur mit Kennzeichnung, Datum und
  Link zum GitHub-Release gezeigt, nicht mit vollständiger Asset-Liste.
- Die Vorher-Screenshots stammen vom produktiven Live-Stand, nicht aus einem
  lokalen Build des Branch-Basisstands.

## 15. Offene Punkte

- Vorbestehender Integrationstest-Fehlschlag `db.integration.test.ts:1343`
  (Desktop-Account-Linking-Audit-Details) klären; außerhalb des Redesign-Scopes.
- Veraltete E2E-Specs aktualisieren (`news-guards`, `news`, `auth`, `dashboard`,
  `roles`, `analytics`); Testisolation der Admin-Bootstraps pro Suite verbessern.
- `NEXT_PUBLIC_SITE_URL` in der Live-Umgebung setzen, damit Canonical, Hreflang und
  Sitemap-Einträge ausgeliefert werden.
- Sobald Katalogeinträge echte Vorschaubilder besitzen, Sichtprüfung der
  Katalogkarten mit Daten wiederholen.
- Änderungen prüfen und erst nach ausdrücklicher Freigabe committen/pushen.
- Gesamteinschätzung der Final-QA: **Weitere Prüfungen erforderlich** (Homepage-
  Scope selbst grün; offene Punkte betreffen vorbestehende Tests und
  Produktionskonfiguration).

## 16. Finalisierung und Commit-Vorbereitung (19. Dezember 2026)

- Erneute Prüfung am 19. Dezember 2026 auf demselben Code-Stand: `npm run
type-check` erfolgreich, `npm run lint` 0 Fehler / 13 Warnungen, `npm test --
--runInBand` 107 Suiten / 1227 Tests erfolgreich, `npm run build` erfolgreich.
Seit den 122/122 Homepage-Checks wurde kein Anwendungscode geändert.
- Account-Einstellungen weiterhin ohne Diff; Screenshot-Hashes identisch mit dem
  Upstream-Repository.
- **Gemischte Dateien identifiziert:** `Header.tsx` und `MobileMenu.tsx`
  enthalten zusätzlich Notification-Bell-Änderungen, `src/lib/catalog.ts`
  zusätzlich News-Kategorie-/Workflow-Änderungen, und die sieben Message-JSONs
  enthalten zusätzlich `notifications.*`, `desktop.*`, `admin.nav*` und
  `account.navNotifications`. Für einen Commit müssen nur die Homepage-Hunks
  gestaged werden (Details in der Release-Readiness-Datei).
- **Produktions-SEO:** Korrekte aktive Domain ist `https://webradio-weld.vercel.app`
  (live 200; `webradio-website.vercel.app` 404). `NEXT_PUBLIC_SITE_URL` fehlt in
  Vercel; ohne Wert werden Canonical/Hreflang/Sitemap weggelassen. Lösungs-
  vorschlag (Vercel-Env Production setzen, neu deployen, optional Build-Guard
  für Vercel-Production) in der Release-Readiness-Datei dokumentiert; keine
  Umgebungsvariable geändert.
- **Integrationstest bestätigt:** Ursache ist `src/lib/auth-tokens.ts`
  (`consumePasswordResetToken` schreibt Desktop-Widerrufszahlen in
  `PASSWORD_RESET_COMPLETED`-Details) aus dem Desktop-Account-Linking; Fix-
  Vorschlag: Testerwartung anpassen (separat, außerhalb des Scopes).
- **News-E2E bestätigt:** Neuer Workflow erstellt Artikel nur als Entwurf;
  `publishMode`-Feld existiert auf der Erstellseite nicht mehr. Tests 1–4 der
  Guards sind grün; Anpassungsvorschlag für Tests 5/6 und `news.spec.ts`
  dokumentiert (keine Änderung an News-System oder Tests).
- **Werbemodul/Rechtstexte:** Öffentliches Bewerbungsformular und Admin-Modul
  sind aktiv, `AdPlacement` ist auf keiner öffentlichen Seite eingebunden
  (keine Anzeigenauslieferung), `AdImpression`/`AdClick` speichern nur
  aggregierte Tageszähler. Aussage „Es gibt keine Werbedienste“ und fehlende
  Verarbeitungskategorie in der Datenschutzerklärung stehen dazu im Widerspruch;
  Klärungsvorschlag dokumentiert, Rechtstexte unverändert.
- Ergebnis und Empfehlung: **Commit-Vorbereitung abgeschlossen**; Staging-Liste,
  Commit-Vorschlag und offene Punkte in
  `docs/WEBSITE_HOMEPAGE_REDESIGN_RELEASE_READINESS.md`. Kein Commit/Push/Merge/
  Deployment.

## Kompakte Liste der geänderten/neuen Dateien

Geändert:
- `src/app/[locale]/(public)/page.tsx`
- `src/components/public/Footer.tsx`
- `src/components/public/Header.tsx`
- `src/components/public/MobileMenu.tsx`
- `src/components/i18n/LanguageSelector.tsx`
- `src/lib/catalog.ts`
- `src/i18n/messages/de.json`
- `src/i18n/messages/en.json`
- `src/i18n/messages/es.json`
- `src/i18n/messages/fr.json`
- `src/i18n/messages/it.json`
- `src/i18n/messages/nl.json`
- `src/i18n/messages/pl.json`

Zurückgenommen (kein Diff):
- `src/app/[locale]/(account)/account/settings/page.tsx`

Neu:
- `src/components/public/home/AppScreenshot.tsx`
- `src/components/public/home/HeroDownloadCta.tsx`
- `src/components/public/home/TrustBar.tsx`
- `src/components/public/home/trust-icons.tsx`
- `src/components/public/home/FeatureBenefits.tsx`
- `src/components/public/home/benefit-icons.tsx`
- `src/components/public/home/ProductPreview.tsx`
- `src/components/public/home/CatalogShowcase.tsx`
- `src/components/public/home/UnderTheHood.tsx`
- `src/components/public/home/GettingStarted.tsx`
- `src/components/public/home/DownloadSection.tsx`
- `src/components/public/home/Faq.tsx`
- `public/screenshots/01-main-de.png`
- `public/screenshots/06-main-en.png`
- `public/screenshots/02-themes-de.png`
- `public/screenshots/07-themes-en.png`
- `public/screenshots/08-plugins-en.png`
- `public/screenshots/ATTRIBUTION.md`
- `docs/WEBSITE_HOMEPAGE_REDESIGN_REPORT.md`
- `docs/WEBSITE_HOMEPAGE_REDESIGN_FINAL_QA.md`
- `docs/WEBSITE_HOMEPAGE_REDESIGN_RELEASE_READINESS.md`
- `docs/screenshots/homepage-redesign/**`
