# Abnahmebericht: News-Bilder und zeitgesteuerte Veröffentlichung

Stand: 9. Dezember 2026 · alles lokal, **nichts committet oder deployt**

Dieser Bericht belegt den geprüften Stand des News-Systems. Die technische
Beschreibung steht in [`NEWS_MEDIA_AND_SCHEDULING.md`](NEWS_MEDIA_AND_SCHEDULING.md).

## 1. Vercel-Konfiguration und Cron

- `vercel.json` nutzt die **Vercel Schedules** (`schedules` +
  `experimentalTriggers`) für `news-publish` (`5 0 * * *` UTC).
- Der Schedule ruft `POST /api/schedules/news` auf. Dieser Endpunkt ist nicht
  öffentlich (`function`-Target).
- `GET /api/cron/news/publish` antwortet mit **405**. Das ist beabsichtigt: Der
  portable Endpunkt nimmt nur POST mit `Authorization: Bearer $CRON_SECRET` an.
  Kein Fehler, sondern die Zugriffskontrolle.
- Die Veröffentlichungszeitpunkte stehen in der Datenbank. Der Job pflegt nur
  Status und Audit-Log.

## 2. Testumgebung

- Eigener PostgreSQL-18-Cluster auf **Port 5434** (nicht der Cluster des
  Nutzers auf 5432): `webradio_test`, `webradio_migration_test`,
  `webradio_e2e_test`.
- `s3rver` auf `127.0.0.1:9123` als S3-Emulator.
- Playwright gegen `next dev` auf `127.0.0.1:3000`.
- Keine Produktivdatenbank und kein Produktiv-Bucket wurden benutzt.
- `VERCEL_OIDC_TOKEN` wird für E2E leer gesetzt, damit der Upload nicht in den
  echten Blob-Store schreibt.

## 3. Migration mit vorhandenen Daten

Getestet auf `webradio_migration_test`:

1. Drei Alt-Artikel angelegt (veröffentlicht, Entwurf, zurückgezogen).
2. Migration bis `20261129T1306_etherpiraten_station_directory`.
3. Migration `20261209T1503_news_media_and_scheduling` angewendet.

Ergebnis:

- Inhalts-MD5 aller drei Artikel **unverändert**
  (`3d2ff7f9…`, `6067b46a…`, `f8bcd087…`).
- Veröffentlichter Artikel: `status = PUBLISHED`, `contentFormat = PLAIN`,
  `publishedAt` unverändert (10:00Z).
- Entwurf und zurückgezogener Artikel: `status = DRAFT`.
- `prisma db verify`: „Database marker and schema match contract“.

Beim Abgleich fiel auf, dass der parallel ergänzte Blob-Umbau sechs neue
`NewsMedia`-Spalten im Contract hatte, aber **keine Migration**. Deshalb wurde
`migrations/app/20261209T1709_news_media_storage_provider/` geplant
(`--from e6c3759…`) und auf beiden Testdatenbanken angewendet. Die Migration ist
rein additiv.

## 4. S3-Rundlauf

`src/lib/__tests__/news-media-s3.integration.test.ts` gegen `s3rver`
(Bucket legt der Test selbst an): **6/6 grün**

- Upload → WebP, EXIF entfernt, Abruf liefert die Bytes.
- SVG, Text, defekte Datei und leere Datei werden abgelehnt.
- Bild eines Entwurfs ist nicht öffentlich.
- Bild eines archivierten Artikels ist nicht öffentlich.
- Löschen eines verwendeten Bildes → `MEDIA_IN_USE`; nach dem Löschen des
  Artikels ist das Objekt im Bucket weg.

Grenze: `s3rver` prüft Signature Version 4 nicht. Der Signaturbeleg bleibt der
Unit-Test gegen das AWS-Beispiel. Ein echter Bucket stand nicht zur Verfügung.

## 5. Playwright-E2E

`e2e/news.spec.ts`, 8 Tests, **8/8 grün** (2,2 min):

1. Admin-Panel erreichbar.
2. Artikel mit Titelbild und Inline-Bild anlegen, auf die nächste Minute planen.
3. Vorschau vor der Veröffentlichung (Banner, Bilder, Text).
4. Detailseite und Bild vor dem Termin → 404.
5. Nach dem Termin → 200 ohne Cron-Lauf, Text und beide Bilder sichtbar.
6. Öffentliche News-Liste zeigt den Artikel mit Titelbild.
7. Entwurf bleibt öffentlich 404 und ist nur im Admin/Vorschau erreichbar.
8. Veröffentlichen und Archivieren; danach öffentlich wieder 404.

Der letzte Schritt war zuerst rot: Nach dem Termin ist der gespeicherte Status
noch `SCHEDULED`, und „Archivieren“ ist nur ab `PUBLISHED` erlaubt. Der Test
veröffentlicht deshalb zuerst explizit. Das ist Testlogik, kein Produktfehler.

## 6. Sichtbarkeitsfenster

`news-scheduling.integration.test.ts` mit echter Uhr: 17 Tests grün
(veröffentlicht, zukünftig, abgelaufen, Entwurf, fällig, geplant, archiviert).
Die Regel ist in `catalog.ts` und `proxy.ts` identisch; ein fälliger Artikel wird
ohne Cron sichtbar, ein abgelaufener sofort unsichtbar.

## 7. Cache, SEO, Entwürfe

- Öffentliche Abfragen sind `no-store`; nach Änderungen revalidiert der Service
  `/news`, die Detailseite und `/`.
- Negative Antworten (404 für Entwurf/Zukunft) sind ungecacht.
- Sitemap enthält `/news`, aber **keine einzelnen Artikel-URLs**. Bestehendes
  Verhalten, nicht geändert; als Beobachtung notiert.
- Entwürfe: Detailseite 404, Vorschau nur mit Admin-Session, `noindex`, nie
  vorgerendert. Bilder von Entwürfen nur mit Admin-Session.

## 8. Übersetzungen

`ContentTranslation` bleibt reiner Text (`contentFormat` gilt nur für den
deutschen Quelltext). Bildreferenzen werden aus dem deutschen Quelltext
übernommen und beim Rendern der Übersetzung aufgelöst. Eine Übersetzung mit
eigenen Bildern ist nicht Teil dieses Stands. Entscheidung dokumentiert in
`NEWS_MEDIA_AND_SCHEDULING.md` §11.

## 9. Gefundene und behobene Fehler

| Fehler | Behebung |
|---|---|
| Audit-Aktion hieß `NEWS_PUBLISH` statt historisch `NEWS_PUBLISHED` | `NEWS_AUDIT_ACTIONS`-Map und Labels im Audit-Log |
| Zwei Integration-Fixtures setzten nur `isPublished`, nicht `status` → Artikel unsichtbar | `status` ergänzt |
| Öffentliche Seite zeigte den Alt-Text des Titelbilds nicht (`toCoverView` las nur `NewsMedia.altText`) | Signatur erweitert, Artikel-Alt-Text hat Vorrang |
| Route-Test der Bildroute las die echte Datenbank → 500 | `@/lib/db` im Test gemockt |
| Sechs Typfehler im Blob-Umbau (`quota`, `storage`, `signed-urls`) | behoben; `Uint8Array` → `Buffer`, `stream`-Null-Fall, Mock-Typen |
| Migration für die sechs neuen `NewsMedia`-Spalten fehlte | neue Migration geplant und angewendet |

## 10. Vercel Blob (verbundener Store)

Ausgeführte Änderung: `vercel storage connect WebRadioIMAGEBLOB --project
webradio --environment development --yes`, nach einem Dry-Run mit genau dieser
Wirkung. Der Store ist derselbe (`store_VBev7LrarsvPab4O`), Zugriff bleibt
privat. Es wurde kein Store angelegt und nichts auf Public Storage umgestellt.

| Umgebung | Anmeldung | Variablen |
|---|---|---|
| Development | **OIDC**, kein statischer Token | `BLOB_STORE_ID`, `BLOB_WEBHOOK_PUBLIC_KEY`, `VERCEL_OIDC_TOKEN` |
| Preview | unverändert: OIDC + statischer Read-Write-Token | `BLOB_READ_WRITE_TOKEN`, `BLOB_STORE_ID`, `BLOB_WEBHOOK_PUBLIC_KEY` |
| Production | unverändert: OIDC + statischer Read-Write-Token | wie Preview |

Geprüft mit `vercel storage status` vor und nach der Änderung. Keine
Secret-Werte wurden gelesen, ausgegeben oder dokumentiert.

Lokale Umgebung:

- Sicherung: `.env.local.bak` (gitignoriert).
- `vercel env pull --environment development` in eine temporäre Datei.
- Übernommen wurden nur `VERCEL_OIDC_TOKEN`, `BLOB_STORE_ID` und
  `BLOB_WEBHOOK_PUBLIC_KEY`. Platzhalter (`[SENSITIVE]`) und abgelaufene Tokens
  werden abgelehnt. Lokale Datenbankvariablen blieben unverändert.
- `.env.local` enthält jetzt zusätzlich `STORAGE_PROVIDER=vercel-blob`.

Live gegen den echten Store (`npm run blob:check`): **7/7 grün**.

| Prüfung | Ergebnis |
|---|---|
| Privater Upload unter `news-test/` | 200 |
| Abruf ohne Anmeldung | 403 |
| Privater Abruf über das SDK | Bytes stimmen |
| Signed GET URL | 200 |
| Ablauf der Signed URL | 200 → 403 (Karenz etwa 15–20 s) |
| Löschen der eigenen Testdatei | Objekt danach weg |
| Ungültige Zugangsdaten | klarer Fehler |

`vercel blob list --prefix news-test/` zeigt danach keine Datei. Vorhandene
News-Bilder wurden nicht berührt. Tarif bleibt **Hobby** (1 GB, 10.000 / 2.000
Operationen, 10 GB Transfer); die internen Grenzen liegen darunter.

Browser-E2E gegen denselben privaten Store: `e2e/news.spec.ts` lud Titelbild und
Inline-Bild hoch. Die Datenbank führte beide als `vercel-blob` mit Pfaden unter
`news/2026/12/`, Abruf ohne Anmeldung war 403. Nach dem Lauf wurden genau diese
zwei Testobjekte gelöscht; `vercel blob list` zeigt den Store wieder leer.

Provider-Regel: `STORAGE_PROVIDER=vercel-blob` ist verbindlich. Fehlt die
Anmeldung, gibt es einen klaren Fehler und keinen Wechsel zu S3 oder lokal.
Entwicklungs-OIDC wird nicht mehr ausgeschlossen; nötig ist das Paar
`VERCEL_OIDC_TOKEN` + `BLOB_STORE_ID`.

## 11. Prüfstand

| Prüfung | Ergebnis |
|---|---|
| `npx tsc --noEmit` | grün |
| `npm run lint` | 0 Fehler, 12 bestehende Warnungen in fremden Dateien |
| `npm test` | 95 Suiten, 1.104 Tests grün |
| `npm run build` | grün |
| `npm run test:integration` | 12 Suiten, 190 Tests grün, 6 übersprungen (S3 opt-in) |
| Playwright `e2e/news.spec.ts` (echte Blobs) | 8/8 grün |
| Playwright `e2e/news-guards.spec.ts` | 6/6 grün |
| `prisma db verify` auf der Testdatenbank | grün |
| `npm run blob:check` gegen den echten Store | 7/7 grün |
| Migration mit zwei Altbeiträgen, danach Wiederholung | Status und Datum erhalten, zweiter Lauf ohne Änderung |
| Speicherlimit: Unit-Tests | 15/15 grün (Konfiguration, Grenzfall, Status, Log) |
| Speicherlimit: Integrationstests | 3/3 grün (blockiert, gibt frei, zwei parallele Uploads) |

Die Security-Prüfung fand keinen Fehler. `dangerouslySetInnerHTML` kommt im
Projekt nicht vor; HTML in Markdown bleibt Text. Anonymer Upload ist 401,
`/de/admin/news/media` leitet zum Login, unbekannte Medien-IDs sind 404 mit
`no-store`. Ein Ende-Datum in der Vergangenheit lehnt der Server mit einer
klaren Meldung ab; ein Ende in der Zukunft blendet den Beitrag ohne Cron-Lauf
aus.

## Offene Einschränkungen

- Kein echter S3-/R2-Bucket getestet.
- Der Development-OIDC-Token gilt etwa 12 Stunden. Nach Ablauf muss neu gepullt
  werden; der Code erneuert ihn nicht selbst.
- Vercel prüft den Ablauf einer Signed URL mit etwa 15–20 s Karenz.
- `s3rver` prüft die Signatur nicht; nur das AWS-Beispiel belegt SigV4.
- Das Speicherlimit ist hart durchgesetzt (Datenbank-Summe, Advisory Lock,
  507). Operationen und Transfer werden nur protokolliert, nicht blockiert.
- Dev-Server zeigt beim Vorab-Rendern von `/news/[slug]` die Meldung
  „unstable value `crypto.randomUUID()`“. Sie kommt aus dem Prisma-Lauf während
  des Prerenders, der Build ist grün und die Seiten antworten 200. Nicht
  geändert, weil es außerhalb dieser Erweiterung liegt.
- Übersetzte Artikel haben keine eigenen Bilder (siehe §8).

## 12. Rollout

Die Empfehlung für den Live-Rollout steht in `docs/NEWS_ROLLOUT_PLAN.md`:
Änderungsliste, Reihenfolge, Umgebungsvariablen, Backup, Smoke-Tests, Rollback
und Risiken für bestehende Beiträge. Das kontrollierte Preview-Rollout mit
Gates und Testplan steht in `docs/NEWS_PREVIEW_PLAN.md`.

**Nichts davon ist committet, gepusht oder deployt. Alle Änderungen liegen
lokal und uncommitted vor.**

## 13. Abschlussprüfung vor Preview (9. Dezember 2026)

Diese Prüfung lief auf dem lokalen Stand nach der Migration der separaten
Preview-Datenbank. Sie ersetzt die Zahlen aus §11 für den aktuellen Stand.

| Prüfung | Ergebnis |
|---|---|
| `npm run type-check` | Exit 0 |
| `npm run lint` | Exit 0, 0 Fehler, 12 bestehende Warnungen (9× `no-unused-vars`, 3× `no-img-element`), keine in News-Dateien |
| `npm test` | 96 Suiten, 1.109 Tests grün |
| `npm run test:integration` | 12 Suiten grün, 190 Tests grün, 6 übersprungen (S3 opt-in), 1 Suite übersprungen |
| Playwright `e2e/news.spec.ts` | 8/8 grün |
| Playwright `e2e/news-guards.spec.ts` | 6/6 grün |
| `npm run build` | Exit 0 |
| `npm run prisma:contract:emit` | Exit 0, `storageHash ca583034…` |
| `npm run db:verify` gegen `webradio-preview` | Exit 0, Marker und Schema passen |

E2E-Umgebung: lokale PostgreSQL 18 auf Port 5434 (`webradio_e2e_test`), lokaler
S3-Emulator `s3rver` auf Port 9123, `STORAGE_PROVIDER=s3`, Dev-Server auf
`http://localhost:3000`. Die Tests liefen mit einem Worker, damit sich die
beiden `beforeAll`-Hooks nicht überholen. Die Datenbank und die Testartefakte
wurden danach entfernt.

Abgedeckt: Anlegen und Bearbeiten, Plain/Markdown, Titelbild und Inline-Bild,
Private-Ablage, signierte Auslieferung, Upload-Ablehnung (Text, gefälschter
Typ, 9 MB), 404 für unbekannte IDs mit `no-store`, Pflichtfelder,
XSS-Schutz, Sichtbarkeit vor/nach dem geplanten Zeitpunkt ohne Cron, Ende der
Veröffentlichung, Entwurf nicht öffentlich, Veröffentlichen und Archivieren.

Nicht in diesem Lauf: echter Vercel-Blob-Store (die E2E liefen gegen S3 lokal),
echter S3-/R2-Bucket, Preview-Deployment, Preview-Scheduler.

### Geänderte und neue Dateien

- Branch: `release/etherpiraten-station-directory`.
- 30 geänderte, 31 neue Dateien; 0 gestaged.
- Die News-Änderungen liegen auf denselben Dateien wie die ältere
  Etherpiraten-Arbeit (`catalog.ts`, `proxy.ts`, `env.ts`, `revalidate.ts`,
  `validations.ts`, `vercel.json`). Die älteren Änderungen sind erhalten; es
  wurde nichts zurückgesetzt.
- Die Signaturprüfung fand keine echten Secrets. Treffer waren Platzhalter in
  CI, Tests und Dokumentation (`postgres:postgres` lokal, `vercel_blob_rw_invalid…`,
  `ghp_…` als Testwert, leere `VERCEL_OIDC_TOKEN=`-Zeilen).
- `.modelence/project.json` ist ein lokales Werkzeug-Artefakt und nicht Teil des
  News-Features.

### Offene Punkte

- `NEXTAUTH_URL` in Preview zeigt noch nicht auf die spätere Preview-URL.
- Preview-Scheduler bleibt aus.
- Kein Commit, kein Push, kein Deployment.
