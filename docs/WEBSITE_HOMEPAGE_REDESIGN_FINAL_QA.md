# WebRadio Homepage Redesign – Final QA

Datum: 19. Dezember 2026
Branch: `feature/homepage-redesign` (uncommitted, kein Commit/Push/Merge/Deploy)
Grundlage: `docs/WEBSITE_HOMEPAGE_REDESIGN_REPORT.md`

## 1. Einschätzung

**Weitere Prüfungen erforderlich.**

Der Homepage-Redesign-Scope selbst ist technisch grün: alle 122 automatisierten
Homepage-Prüfungen bestanden, echte Screenshots, responsive Darstellung,
Rechtstexte und Datenschutzangaben geprüft. Die verbleibenden Punkte liegen
außerhalb des Redesigns: ein vorbestehender Integrationstest-Fehlschlag aus der
Desktop-Account-Linking-Änderung, mehrere veraltete E2E-Specs und die fehlende
`NEXT_PUBLIC_SITE_URL` in der Live-Umgebung (dadurch dort kein Canonical/Hreflang
und leere Sitemap). Vor Commit/Merge sollten diese Punkte entschieden werden.

## 2. Geprüfte Bereiche

| Bereich | Ergebnis |
|---|---|
| Branch und Git-Status | `feature/homepage-redesign`, viele vorbestehende uncommittete Änderungen; Homepage-Dateien vorhanden; keine fremden Dateien verändert |
| Abgleich Code ↔ Redesign-Bericht | alle beschriebenen Änderungen vorhanden |
| Account-Einstellungen | `src/app/[locale]/(account)/account/settings/page.tsx`: **0 Diff-Zeilen** (zurückgenommen) |
| Screenshots | 5 PNGs unter `public/screenshots/`, SHA-256 identisch mit Upstream `YourEliteSystems/WebRadio@main/screenshots`; Maße 1100×700 bzw. 800×600 |
| Bildherkunft/Lizenz | `public/screenshots/ATTRIBUTION.md` nennt Quelle, Apache-2.0, unveränderte Übernahme; keine KI-/Stockbilder |
| 7 Sprachen | `de, en, nl, fr, es, it, pl`: HTTP 200, lokalisierte Titel/Description, `lang`, keine Seitenfehler |
| Echte Screenshots | 4 Vorkommen pro Startseite (Hero, Vorschau-Hauptbild, Themes, Plugins), alle geladen; `de` = 3 deutsche + 1 englisches Plugin-Bild, übrige 6 Sprachen = 4 englische Bilder |
| Bilder gesamt | 0 defekte Bilder auf allen 7 Sprachen und allen Viewports |
| Responsive | 390 px (7 Sprachen), 768 px (7), 1024 px (de/en), 1280 px (de/en), 1440 px (7): kein horizontaler Überlauf; Navigation wechselt ab 1280 px korrekt zwischen Mobilmenü und Desktop-Navigation |
| Links/Buttons | 108 eindeutige interne Links von der Startseite (alle Sprachen): alle erreichbar, kein 4xx/5xx |
| Katalog-Fallback | Links auf `/de/plugins` und `/de/themes` vorhanden und erreichbar; neutrale Karte ohne rote Fehlermeldung |
| Legal-Routen | `/de/impressum`, `/de/datenschutz`, `/de/nutzungsbedingungen` HTTP 200 |
| Sitemap/Robots | je HTTP 200; mit `NEXT_PUBLIC_SITE_URL` enthält die Sitemap alle 7 Sprachen, Robots enthält Sitemap-Verweis |
| Canonical/Hreflang/OG | mit `NEXT_PUBLIC_SITE_URL`: Canonical pro Sprache, 8 Hreflang-Einträge (7 + `x-default`), OG/Twitter vorhanden |
| Download-Route | Live `GET /api/downloads/732786369` → 307 auf `https://github.com/YourEliteSystems/WebRadio/releases/download/v1.0.7/WebRadio-1.0.7-win-x64.exe`; frische Test-DB ohne synchronisierte Assets → kontrolliertes 404; Unit-Tests `download-security.test.ts` grün |

## 3. Geänderte Dateien dieser Final-QA

Nur Text und Berichte; keine Anwendungslogik geändert:

- `src/i18n/messages/de.json`
- `src/i18n/messages/en.json`
- `src/i18n/messages/nl.json`
- `src/i18n/messages/fr.json`
- `src/i18n/messages/es.json`
- `src/i18n/messages/it.json`
- `src/i18n/messages/pl.json`
  – Schlüssel `home.trust.noTrackersDetail`: „… keine Drittanbieter“ →
  „… keine Drittanbieter-Tracker“ (lokalisierte Entsprechung).
- `docs/WEBSITE_HOMEPAGE_REDESIGN_REPORT.md` – aktualisiert
- `docs/WEBSITE_HOMEPAGE_REDESIGN_FINAL_QA.md` – neu

Vorbestehende Änderungen des Redesigns (Hero, Komponenten, Header/Footer,
Katalog, Screenshots, Übersetzungen) bleiben unverändert erhalten. Keine
Rechtstexte, Auth-, Cloud-, Phase-6-, Produktions- oder Download-API-Dateien
geändert.

## 4. Tests und Ergebnisse

### 4.1 Vorherige Runde (weiterhin gültig)

- `npm run type-check`: erfolgreich
- `npm run lint`: 0 Fehler, 13 Warnungen
- `npm test -- --runInBand`: 107 Suiten / 1227 Tests bestanden
- `npm run build`: erfolgreich
- `npm run i18n:audit`: keine neuen fehlenden Schlüssel im Redesign-Bereich

### 4.2 Final-QA: fokussierter Unit-Lauf nach Textänderung

`npm test -- --runInBand src/i18n src/app/api/__tests__/download-security.test.ts`

- 4 Suiten / 81 Tests bestanden (`i18n.test.ts`, `translation-keys.test.ts`,
  `radio-station-keys.test.ts`, `download-security.test.ts`)
- `npm run i18n:audit`: unverändert, nur vorbestehende nicht migrierte Dateien

### 4.3 Integrationstests (nachgeholt)

Umgebung: isolierter PostgreSQL-18.4-Cluster mit den System-Binaries
(`D:\Program Files\PostgreSQL\18\bin`) in `%TEMP%`, Port 55433, `trust`-Auth,
Datenbank `webradio_test` (Name endet auf `_test`, loopback), Migrationen mit
`DB_EXPECT_FINGERPRINT` angewendet. Keine Produktionsdatenbank berührt.

Befehl: `TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:55433/webradio_test npm run test:integration`

Ergebnis: **15 Suiten bestanden, 1 Suite übersprungen (S3 opt-in), 1 Suite
fehlgeschlagen; 247 Tests bestanden, 1 fehlgeschlagen, 6 übersprungen**, 61 s.

| Suite | Status |
|---|---|
| `db.integration.test.ts` | **FAIL** (1 Test) |
| `news-media-s3.integration.test.ts` | übersprungen (S3-Test nur mit `S3_TEST_*`) |
| `advertising-partner`, `custom-links`, `desktop-account-linking`, `github-submissions`, `legal-lifecycle`, `manual-email-verification`, `news-quota`, `news-scheduling`, `news-workflow`, `notifications`, `permissions`, `phase5`, `phase51.browser-fixtures`, `phase6`, `translation/public-delivery` | bestanden |

Fehlgeschlagener Test:
`db.integration.test.ts` › „10. Password reset and e-mail verification (real PostgreSQL) › stores only a token hash and resets the password exactly once“, Zeile 1343.

- Erwartet: `audit[0].details === null`
- Tatsächlich: `{"desktopSessionsRevoked":0,"desktopDevicesRevoked":0}`
- Ursache: Die vorbestehende, nicht zum Redesign gehörende Änderung an
  `src/lib/account-service.ts` (Desktop-Account-Linking) schreibt Zähler in die
  Audit-Details; der Test wurde dafür nicht angepasst. Kein Redesign-Fehler; nicht
  angefasst, weil außerhalb des Scopes.

Hinweis: PG-17-Binaries (`.local-db/pg`) und der alte PG-18-Datenordner scheitern
weiterhin mit Windows-Ausnahme `0xC0000142` in Client-Backends; der bestehende
Dienst auf 5432 verlangt ein unbekanntes Passwort. Der frische PG-18-Cluster in
`%TEMP%` funktionierte.

### 4.4 E2E-Tests

Umgebung: Dev-Server gegen Test-DB, `STORAGE_PROVIDER=local`, `NEWS_MEDIA_DIR` in
`%TEMP%`, leere Blob-Tokens (kein Upload in externen Speicher), `NEXTAUTH_URL=http://localhost:3000`.

| Spec | Ergebnis | Bewertung |
|---|---|---|
| `e2e/news-guards.spec.ts` | 4 bestanden, 1 fehlgeschlagen, 1 nicht gelaufen | Test 1–4 grün (u. a. anonymer Upload 401, Admin-Seite → Login, Text/gefälschter Typ/9 MB abgelehnt, unbekannte ID 404). Test 5 (`renders Markdown …`, Zeile 126) scheitert in Zeile 136: `input[name="publishMode"][value="now"]` existiert nicht mehr. Ursache: vorbestehender neuer News-Workflow (Artikel starten immer als Entwurf, danach Prüfung/Freigabe/Veröffentlichung); der Test ist veraltet, außerhalb des Homepage-Scopes. Test 6 lief wegen `serial` nicht. |
| `e2e/desktop-account-linking.spec.ts` | 2/2 bestanden | In frischer DB `webradio_e2e_test`, `E2E_BASE_URL=http://localhost:3000`. Vorher Fehlschlag durch Testisolation (bootstrap verweigert zweiten Admin) und Dev-Hydration auf `127.0.0.1`; beides Umgebung, nicht Implementierung. |
| `e2e/downloads.spec.ts`, `e2e/empty-data.spec.ts`, `e2e/github-failure.spec.ts`, `e2e/releases.spec.ts` | bestanden | im Sammellauf grün (9 bestanden insgesamt) |
| `e2e/auth.spec.ts`, `e2e/dashboard.spec.ts`, `e2e/roles.spec.ts`, `e2e/analytics.spec.ts` | 6 Tests fehlgeschlagen (Sammellauf) | Veraltete Alt-Specs: fest verdrahtete Testkonten (`test@webradio.test`, `user@webradio.test`, `admin@webradio.test`) mit Passwörtern, die in der Test-DB nicht existieren, sowie alte UI-Texte (`Administrations-Dashboard`). Kein Homepage-Zusammenhang. |
| `e2e/news.spec.ts` | nicht ausgeführt | Statische Prüfung zeigt veraltete Selektoren (`input[name="publishMode"][value="schedule"]`, Button „Jetzt veröffentlichen“), die der neue Draft-/Review-Workflow nicht mehr anbietet. |

Ursache des ursprünglich gemeldeten Fehlschlags ohne DB (`news-guards.spec.ts:67`):
Der `beforeAll`-Hook (Admin-Bootstrap + Login) benötigt die Datenbank und lief in
den 30-s-Timeout. Mit DB sind die anonymen Guards grün; der verbleibende
Fehlschlag ist die veraltete Workflow-Erwartung in Test 5.

## 5. Datenschutz- und Sicherheitsaussagen – Prüfergebnis

| Aussage | Beleg | Ergebnis |
|---|---|---|
| Open Source / Quellcode auf GitHub | Link auf `YourEliteSystems/WebRadio`; Upstream-README nennt Open Source | belegt |
| Apache-2.0 | Upstream-README: „WebRadio selbst steht unter der Apache License 2.0“; Footer-Lizenztext | belegt |
| „Keine Tracker“ | Kein Analyse-/Tracking-Paket in `package.json`; CSP erlaubt Skripte/Schriften nur von eigener Origin; `AnalyticsBeacon` sendet anonymen Pageview ohne Cookies/Storage/Kennung an eigene Route, DNT/GPC beachten | belegt (erste Partei, anonym, ohne Kennungen) |
| „Keine Analyse-Cookies, keine Werbe-IDs“ | Privacy-Text §4/§9, Code `analytics-beacon.tsx`, `analytics/website.ts`; einzige Cookies: NextAuth-Session und Locale | belegt |
| „… keine Drittanbieter“ (alt) | Hosting, Datenbank, Objektspeicher (Vercel Blob/S3), GitHub-API, Resend/SMTP, DeepL (Admin) existieren; Geist wird im Build von Google geladen, aber selbst ausgeliefert; Partner-/Katalogbilder können remote sein | **zu pauschal → geändert in „keine Drittanbieter-Tracker“** |
| Portable-Versionen | Stable v1.0.7: kein portables Paket; Prerelease v1.0.8-rc.1: `WebRadio-1.0.8-rc.1-win-x64-portable.exe`; FAQ a4 sagt, ob eine portable Datei enthalten ist, steht im Release | belegt, ehrlich formuliert |
| Release-Signaturen | GitHub-Release-Daten enthalten keine Signaturangabe; UI: „Digitale Signatur: keine Angabe in den Release-Daten“ | belegt |
| SHA-256-Prüfsummen | v1.0.7-Assets exe/AppImage/Arch-Paket haben `sha256:`-Digests; zusätzlich `SHA256SUMS.txt` | belegt; Anzeige aus Asset-Digest |
| Downloadquellen | Alle Links aus validierten GitHub-Assets; Live-Route 307 auf GitHub v1.0.7 exe | belegt |
| Datenschutz/Tracking Website | `src/lib/legal.ts` §9 beschreibt anonyme Reichweitenmessung (Tag, Pfad, Referrer-Host, Land, Geräte-/OS-Klasse, Zähler), 90 Tage; keine Cookies/IP in Analytics | belegt |
| Desktop „keine Telemetrie“ | Upstream `docs/PRIVACY.md`: keine Telemetrie/Tracking, Logs nur lokal; externe Flüsse: Radio Browser, Streams, GitHub, Discord (opt-in), Google OAuth (opt-in) | belegt |
| Unter der Haube (FFmpeg, PCM, AudioWorklet, Capabilities, Electron/React, Plugin-System) | Upstream-README und Plugin-SDK/Capability-Doku | belegt |
| YouTube-Integration | Upstream: MediaHub-Plugin bindet YouTube über Unified Player ein; FAQ nennt optionale Plugins | belegt |
| Raspberry/„keine Drittanbieter“ im Browser | CSP `default-src 'self'`, `font-src 'self' data:`, kein externes Skript; `img-src https:` für Nutzerinhalte | eingeschränkt belegt (Remote-Bilder möglich) |

Rechtstexte wurden **nicht** geändert. Hinweise für die spätere Freigabe:

1. Kopfkommentar in `src/lib/legal.ts` ist veraltet („There is no analytics, no
   tracking, no consent banner“), während Abschnitt 9 die anonyme
   Reichweitenmessung korrekt beschreibt. Nur Kommentar, nicht sichtbar.
2. Datenschutzerklärung Abschnitt 1 sagt „Es gibt keine Werbedienste“, obwohl das
   Projekt ein Werbe-/Partner-Modul (Admin, öffentliche Werbeseite) besitzt. Zu
   klären, ob darunter nur Werbenetzwerke/Ad-Tracking gemeint sind; ggf. durch
   Rechtstext-Verantwortliche präzisieren.
3. Formulierung „keine Drittanbieter“ ist auf der Startseite durch
   „keine Drittanbieter-Tracker“ ersetzt; eine analoge Präzisierung in Rechtstexten
   ist nicht nötig, da §10 die Empfänger (Hosting, Datenbank, ggf. Mail) nennt.

## 6. Screenshot- und Lizenzprüfung

- `01-main-de.png` (1100×700), `06-main-en.png` (1100×700),
  `02-themes-de.png` (800×600), `07-themes-en.png` (800×600),
  `08-plugins-en.png` (800×600).
- SHA-256 aller fünf Dateien stimmen exakt mit den Dateien aus
  `raw.githubusercontent.com/YourEliteSystems/WebRadio/main/screenshots/` überein.
- `public/screenshots/ATTRIBUTION.md`: Quelle, Apache-2.0, unveränderte Übernahme,
  Auflösungen dokumentiert.
- Deutsch wird nur im `de`-Zweig verwendet (3 Bilder); die übrigen Sprachen zeigen
  englische Screenshots (4 Bilder), Bildunterschriften lokalisiert.
- Keine KI-Bilder, keine Stockbilder, keine erfundenen UI-Elemente; keine externen
  Bild-URLs im Homepage-Markup.
- Katalog `mediahub` und `snip3r-carbon`: weiterhin keine echten Vorschaubilder →
  neutraler Fallback; keine künstlichen Bilder.

## 7. Responsive-Prüfung

- 390×844: alle 7 Sprachen – kein Überlauf, 0 defekte Bilder, Mobilmenü sichtbar,
  Desktop-Navigation ausgeblendet, Download-CTA vorhanden.
- 768×1024: alle 7 Sprachen – wie Mobil, kein Überlauf.
- 1024×768: `de`, `en` – Mobilmenü, kein Überlauf.
- 1280×800: `de`, `en` – Desktop-Navigation sichtbar, Mobilmenü ausgeblendet, kein
  Überlauf.
- 1440×900: alle 7 Sprachen – kein Überlauf, alle Screenshots geladen.
- Geprüfte Sektionen: Header/Navigation, Hero, Produktvorschau, Katalog,
  „Unter der Haube“, Erste Schritte, Downloads, FAQ, Footer; Details siehe
  `after/check.json` und die Abschnitte 2/5 des Redesign-Berichts.

## 8. SEO-Befund (vorbestehend)

`src/lib/seo.ts` und `src/app/sitemap.ts` erzeugen Canonical, Hreflang und
Sitemap-Einträge nur mit gesetztem `NEXT_PUBLIC_SITE_URL`. Mit
`NEXT_PUBLIC_SITE_URL=https://webradio-weld.vercel.app` lokal geprüft: Canonical,
8 Hreflang-Einträge und Sitemap mit allen 7 Sprachen vorhanden. Die Live-Instanz
liefert derzeit kein Canonical/Hreflang; `/sitemap.xml` ist leer. Empfehlung:
`NEXT_PUBLIC_SITE_URL` in der Produktionsumgebung setzen und erneut prüfen. Keine
Codeänderung im Redesign nötig.

## 9. Offene Punkte

1. Integrationstest `db.integration.test.ts:1343` an die Desktop-Account-Linking-
   Audit-Details anpassen oder Details-Format ändern (außerhalb Redesign-Scope).
2. E2E-Specs an den neuen News-Workflow und aktuelle Login-/UI-Selektoren anpassen
   (`news-guards`, `news`, `auth`, `dashboard`, `roles`, `analytics`); Admin-Bootstrap
   pro Spec idempotent machen oder je Spec eine eigene DB verwenden.
3. `NEXT_PUBLIC_SITE_URL` in Produktion setzen (Canonical/Hreflang/Sitemap).
4. Sichtprüfung der Katalogkarten, sobald Einträge echte Vorschaubilder haben.
5. Optional: veralteten Kommentar in `src/lib/legal.ts` und Werbe-Modul-Formulierung
   im Rechtstext durch Verantwortliche prüfen lassen.
6. Vor Commit/Push: nur die Dateien dieses Tasks stagen; fremde uncommittete
   Änderungen nicht mitnehmen.

## 10. Release-Empfehlung

**Weitere Prüfungen erforderlich** für einen Release/Merge. Der
Homepage-Redesign-Scope ist technisch grün; die drei offenen Punkte
(vorbestehender Integrationstest, veraltete E2E-Specs, Produktions-SEO-
Konfiguration) liegen außerhalb bzw. in der Umgebung. Die separate
Commit-Vorbereitung ist abgeschlossen, siehe Abschnitt 11.

## 11. Finalisierung und Commit-Vorbereitung (19. Dezember 2026)

- **Erneute Checks auf aktuellem Stand:** `npm run type-check` erfolgreich;
  `npm run lint` 0 Fehler / 13 Warnungen; `npm test -- --runInBand` 107 Suiten /
  1227 Tests erfolgreich; `npm run build` erfolgreich. Seit dem 122/122
  Homepage-Lauf keine Codeänderung.
- **Abgrenzung:** Account-Einstellungen 0 Diff; Screenshots weiterhin
  SHA-256-identisch mit dem Upstream. Gemischte Dateien mit Fremdänderungen:
  `Header.tsx`/`MobileMenu.tsx` (Notification Bell), `src/lib/catalog.ts`
  (News-Kategorien/-Workflow), sieben Message-JSONs (`notifications`, `desktop`,
  `admin.nav*`, `account.navNotifications`). Nur Homepage-Hunks dürfen in einen
  Commit.
- **Produktions-SEO:** Aktive Produktionsdomain ist `https://webradio-weld.vercel.app`
  (live 200; `webradio-website.vercel.app` 404). `NEXT_PUBLIC_SITE_URL` fehlt in
  Vercel; Vorschlag: in Vercel Production setzen, neu deployen, optional
  Fail-Fast-Guard für Vercel-Production und Preflight-SEO-Checks. Preview ohne
  Wert lassen oder stabilen Alias verwenden; Entwicklung unverändert. Keine
  produktive Variable geändert.
- **Integrationstest:** Ursache bestätigt in `src/lib/auth-tokens.ts`
  (`consumePasswordResetToken` schreibt `desktopSessionsRevoked`/
  `desktopDevicesRevoked` in die Audit-Details) aus dem Desktop-Account-Linking;
  unabhängig vom Redesign. Fix-Vorschlag: Testerwartung anpassen (separat).
- **News-E2E:** Workflow bestätigt (neue Artikel nur als Entwurf; „Zur Prüfung
  einreichen“ → „Freigeben“ → „Jetzt veröffentlichen“ bzw. Planung auf der
  Bearbeitungsseite). Tests 5/6 und `news.spec.ts` sind veraltet; Tests 1–4 der
  Guards sind grün. Anpassungsvorschlag dokumentiert, keine Änderung umgesetzt.
- **Werbemodul:** Bewerbungsformular und Admin-Modul aktiv; `AdPlacement` nicht
  eingebunden (keine Auslieferung); `AdImpression`/`AdClick` nur aggregierte
  Tageszähler. Widerspruch zu „Es gibt keine Werbedienste“ und fehlender
  Verarbeitungskategorie in der Datenschutzerklärung; Klärungsvorschlag
  dokumentiert, Rechtstexte unverändert.
- **Empfehlung:** Commit-Vorbereitung abgeschlossen; Details, Staging-Liste und
  Commit-Vorschlag in `docs/WEBSITE_HOMEPAGE_REDESIGN_RELEASE_READINESS.md`.
  Kein Commit, Push, Merge oder Deployment durchgeführt.
