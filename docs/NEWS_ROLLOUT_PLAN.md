# News-System: Empfehlung für den Live-Rollout

Stand: 9. Dezember 2026. Alle Änderungen liegen lokal und uncommitted vor.
Dieses Dokument beschreibt nur den Ablauf. Es wurde nichts deployt und keine
Live-Migration ausgeführt.

Zwischenstand: Die separate Preview-Datenbank `webradio-preview` ist migriert
(21 Migrationen, 363 Ops, `db:verify` grün, Restore getestet). Die lokale
Abschlussprüfung ist grün: 1.109 Unit-Tests, 190 Integrationstests, 14/14
News-E2E, Build und Contract. Production ist unverändert. Details:
`docs/NEWS_ACCEPTANCE_REPORT.md` §13 und `docs/PREVIEW_MIGRATION_REPORT.md`.

## 1. Änderungen im Überblick

Datenbank:

- `migrations/app/20261209T1503_news_media_and_scheduling` – neue Tabelle
  `NewsMedia`, neue Spalten an `News` (`status`, `contentFormat`,
  `coverImageId`, `coverImageAlt`, `coverImageCaption`, `coverAlignment`,
  `scheduledPublishAt`, `unpublishAt`, `archivedAt`), Indizes und Constraints.
- `migrations/app/20261209T1709_news_media_storage_provider` – additive
  Speicher-Metadaten an `NewsMedia` (`storageProvider`, `storagePath`,
  `storageStatus`, `storageEtag`, `storageSize`, `storageContentType`).
- `prisma/contract.prisma`, `contract.json`, `contract.d.ts` – Vertrag.

Anwendung:

- `src/lib/news/` – Inhaltsparser (`content.ts`), Bildvalidierung
  (`media-validation.ts`), Medien-Service, Speicher-Treiber (`storage.ts`),
  Signed URLs, Quota, Status- und Zeitzonenlogik.
- `src/lib/news-service.ts`, `news-scheduler.ts`, `catalog.ts`, `validations.ts`,
  `env.ts`, `revalidate.ts`, `proxy.ts`.
- Neue Routen: `GET/POST /api/admin/news/media`, `GET /api/news/media/[id]`,
  `POST /api/cron/news/publish`, `GET /api/schedules/news`.
- Admin: News-Liste, Anlegen, Bearbeiten, Vorschau, Medienbibliothek.
- Öffentlich: News-Liste und Detailseite mit Titelbild und Inline-Bildern.
- `vercel.json` – Vercel Schedule `news-publish` (`5 0 * * *`).
- `scripts/blob-connection-check.mjs`, `package.json` (`blob:check`).
- Tests: `e2e/news.spec.ts`, `e2e/news-guards.spec.ts`, Integrationstests für
  Scheduling und S3, Unit-Tests für Inhalt, Status, Zeitzone, Medien, Quota.
- Dokumentation: `docs/NEWS_MEDIA_AND_SCHEDULING.md`,
  `docs/NEWS_ACCEPTANCE_REPORT.md`, `docs/DEPLOYMENT.md`, `README.md`.

## 2. Testergebnisse und Grenzen

| Prüfung | Ergebnis |
|---|---|
| `npx tsc --noEmit` | grün |
| `npm run lint` | 0 Fehler, 12 bestehende Warnungen |
| `npm test` | 95 Suiten, 1.104 Tests grün |
| `npm run test:integration` | 12 Suiten, 190 Tests grün, 6 übersprungen (S3 opt-in) |
| `npm run build` | grün |
| Playwright `e2e/news.spec.ts` | 8/8 grün gegen echte private Blobs |
| Playwright `e2e/news-guards.spec.ts` | 6/6 grün (Zugriff, Upload, Markdown, Ablauf) |
| Speicherlimit (Unit + Integration) | 15 + 3 Tests grün, inkl. zwei paralleler Uploads |
| `npm run blob:check` | 7/7 grün (Upload, 403, Signed GET, Ablauf, Löschen) |
| Migration auf frischer Testdatenbank | grün, Backfill geprüft, Wiederholung ohne Änderung |

Grenzen:

- Kein echter S3-/R2-Bucket getestet; nur der Emulator und das AWS-Beispiel.
- Der Development-OIDC-Token gilt etwa 12 Stunden. Production nutzt weiter den
  statischen Read-Write-Token.
- Signierte URLs gelten laut Vercel etwa 15–20 s länger als angefordert.
- Kein Lasttest. Die Speichergrenze ist hart durchgesetzt; Operationen und
  Transfer werden nur protokolliert.

## 3. Datenbankmigration und Wirkung

Die Migration ist additiv.

- Neue Spalten haben Defaults (`status='DRAFT'`, `contentFormat='PLAIN'`,
  `coverAlignment='WIDE'`), neue Spalten sind nullable.
- Backfill: `status` folgt `isPublished` (`true` → `PUBLISHED`, `false` →
  `DRAFT`). `publishedAt` bleibt unverändert. Auf einer Testdatenbank mit zwei
  Altbeiträgen geprüft: Veröffentlichungsdatum und Sichtbarkeit bleiben gleich.
- `NewsMedia` ist neu und leer. Bestehende Zeilen sind nicht betroffen.
- Fremdschlüssel `News.coverImageId → NewsMedia.id` mit `ON DELETE RESTRICT`.
- Ein zweiter Lauf von `prisma db migrate` ändert nichts.
- Das Speicherlimit braucht **keine** Migration. Es liest die Summe von
  `NewsMedia.byteSize`; die Advisory-Lock-Prüfung nutzt nur PostgreSQL-Funktionen.

Erwartete Laufzeit: unter einer Sekunde bei der aktuellen Datenmenge. Die
Migration sperrt die `News`-Tabelle kurz (`ALTER TABLE`).

## 4. Production-Umgebungsvariablen

Bereits vorhanden (nicht ändern):

- `BLOB_READ_WRITE_TOKEN` (Secret des Stores `WebRadioIMAGEBLOB`)
- `BLOB_STORE_ID`, `BLOB_WEBHOOK_PUBLIC_KEY`
- `DATABASE_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET`

Zusätzlich setzen:

- `STORAGE_PROVIDER=vercel-blob` – macht Blob verbindlich; ohne Anmeldung bricht
  der Upload mit einem klaren Fehler ab, statt auf S3 oder lokal zu wechseln.
- `NEWS_MEDIA_STORAGE_LIMIT_MB` (optional, Standard 700, Maximum 1024) oder
  `NEWS_MEDIA_STORAGE_LIMIT_BYTES` (exakt). Ohne die Variablen gilt 700 MB.
  Bei Erreichen antwortet der Upload mit 507; nichts wird gelöscht.
- `CRON_SECRET` – nur wenn der Publish-Endpunkt von außen erreichbar sein soll.
  Vercel Schedules senden den Header `Authorization: Bearer <CRON_SECRET>`.
  Ohne die Variable antwortet `POST /api/cron/news/publish` mit 503.

Development nutzt OIDC und braucht keinen statischen Token. Preview und
Production behalten ihren bestehenden Token.

Stand der Production-Prüfung (nur gelesen, 9. Dezember 2026):

- `BLOB_STORE_ID`, `BLOB_WEBHOOK_PUBLIC_KEY` und `BLOB_READ_WRITE_TOKEN` sind
  für Preview und Production gesetzt; der Store ist für beide verbunden (OIDC
  und statischer Token).
- `STORAGE_PROVIDER` fehlt noch. Ohne sie greift die Reihenfolge Blob → S3 →
  lokal; Blob gewinnt, aber die verbindliche Zusage fehlt. Vor dem Rollout
  setzen.
- `CRON_SECRET` fehlt. Für den Vercel-Schedule `/api/schedules/news` ist es
  nicht nötig: der Endpunkt ist privat und wird nur vom Scheduler aufgerufen.
  Nur für den portablen Endpunkt `/api/cron/news/publish` ist es Pflicht.
- **OIDC ohne statischen Token funktioniert in Production.** Laut
  Vercel-Dokumentation ist OIDC die Standardanmeldung; Functions erhalten
  `VERCEL_OIDC_TOKEN` automatisch, das SDK erneuert ihn und OIDC hat Vorrang
  vor `BLOB_READ_WRITE_TOKEN`. Der Store ist für Production verbunden, und
  `BLOB_STORE_ID` ist gesetzt. Der statische Token bleibt als Rückfall dokumentiert,
  ist aber nicht erforderlich.

## 5. Vercel Blob

- Store: `WebRadioIMAGEBLOB`, privat, `store_VBev7LrarsvPab4O`.
- Production und Preview bleiben mit OIDC + statischem Read-Write-Token
  verbunden; Development wurde am 9. Dezember 2026 auf OIDC umgestellt.
- Keine Änderung an der Store-Konfiguration, kein neuer Store, kein Public
  Access.
- Tarif Hobby: 1 GB, 10.000 einfache und 2.000 erweiterte Operationen, 10 GB
  Transfer. Interne Schwellen liegen darunter.
- Bilder werden serverseitig neu kodiert (WebP, max. 2560 px) und nur über
  `/api/news/media/[id]` ausgeliefert. Anonyme Zugriffe erhalten 403/404.

## 6. Backup und Wiederherstellung

1. Verbindung prüfen: `psql "$DIRECT_URL" -c 'select version()'`. Nur lesend.
2. Vollbackup:
   `pg_dump --format=custom --no-owner --file=news-before-rollout.dump "$DIRECT_URL"`.
3. Zusätzlich `News` und `NewsMedia` als CSV sichern.
4. **Verifikation** (nicht nur Dateigröße):
   - `pg_restore --list news-before-rollout.dump > /dev/null` muss ohne Fehler enden.
   - In eine Wegwerf-Datenbank zurückspielen
     (`createdb restore_check && pg_restore --dbname=restore_check ...`) und
     `SELECT count(*) FROM "News";` mit der Produktion vergleichen.
   - SHA-256 der Dump-Datei notieren.
5. Backup außerhalb des Projekts und außerhalb von Vercel ablegen.
6. Vercel-Deployment-ID des aktuellen Stands notieren (`vercel ls --prod`).

## 7. Reihenfolge von Deployment und Migration

Vorher läuft das kontrollierte Preview-Rollout nach
`docs/NEWS_PREVIEW_PLAN.md`. Es hat eigene Gates; ohne getrennte
Preview-Datenbank startet keine Preview-Migration.

Die Migration ist rückwärtskompatibel: Der alte Code ignoriert die neuen
Spalten und die neue Tabelle. Deshalb diese Reihenfolge:

1. Backup erstellen und verifizieren (Abschnitt 6).
2. `STORAGE_PROVIDER=vercel-blob`, das Speicherlimit (optional) und ggf.
   `CRON_SECRET` in Production setzen.
3. **Production-Schema lesen** (nur lesend):
   `DATABASE_URL="$DIRECT_URL" npx prisma db verify` und
   `npx prisma migration status` (bzw. `npx prisma db status`).
4. **Ausstehende Migrationen anzeigen** (nur lesend):
   `DATABASE_URL="$DIRECT_URL" npx prisma db migrate --show`.
   Erwartet: genau `20261209T1503_news_media_and_scheduling` und
   `20261209T1709_news_media_storage_provider`.
5. Migration ausführen: `DATABASE_URL="$DIRECT_URL" npx prisma db migrate`.
6. Danach erneut `npx prisma db verify`; es muss „Database marker and schema
   match contract“ melden.
7. Deployment des neuen Codes (Vercel, Production).
8. `vercel.json`-Schedule wird mit dem Deployment aktiv.
9. Smoke-Tests nach Abschnitt 8, danach Beobachtung nach Abschnitt 9.

Ein Deployment vor der Migration ist riskant: Der neue Code schreibt Spalten,
die noch fehlen. Nicht empfohlen.

## 8. Smoke-Tests nach dem Deployment

1. `/de/news` antwortet 200, bestehende Beiträge sind sichtbar.
2. Ein bestehender Beitrag öffnet sich, Datum und Inhalt unverändert.
3. Admin-Login, News-Liste und Medienbibliothek öffnen.
4. Ein Testentwurf mit Bild: Upload, Vorschau, Bild über `/api/news/media/[id]`
   als Admin sichtbar, anonym 404.
5. Testbeitrag veröffentlichen, öffentlich prüfen, danach archivieren.
6. `POST /api/cron/news/publish` mit `CRON_SECRET` → 200 und Zähler; ohne
   Secret → 401/403; `GET` → 405.
7. `npm run blob:check` gegen den Production-Store, wenn der Token lokal
   verfügbar ist. Die Testdatei liegt unter `news-test/` und wird gelöscht.

## 9. Überwachung nach dem Deployment

- Vercel-Logs auf `news.schedule`, `news.media.upload` und
  `MEDIA_STORAGE_QUOTA_EXCEEDED` prüfen.
- Admin `/de/admin/news/media`: Belegung, Grenze, Warnfarbe.
- Erster Schedule-Lauf um 00:05 UTC: `published`/`archived` im Log, kein Fehler.
- Blob-Konsole: keine unerwarteten Objekte, Speicher unter 700 MB.
- Nach 24 h: `News`-Zeilen mit `status='PUBLISHED'` und abgelaufenem
  `unpublishAt` müssen archiviert sein.

## 10. Rollback

Anwendung:

- Vercel-Deployment auf die vorherige Deployment-ID zurückrollen. Der alte Code
  läuft mit dem neuen Schema weiter, weil die Migration nur ergänzt.

Datenbank:

- **Ein Code-Rollback macht die Migration nicht rückgängig.** Die neuen Spalten
  und `NewsMedia` bleiben, und Bilder sowie Zeitpläne bleiben gespeichert.
  Der alte Code ignoriert sie. Das ist der sichere Normalfall.
- Wenn die Datenbank selbst zurück muss: Restore aus dem Dump. Das ist ein
  Datenverlust für alles, was nach dem Backup geschrieben wurde (Bilder,
  Zeitpläne, Status). Nur bei echten Datenfehlern und mit Freigabe.
- Manuelles Zurückbauen (nur wenn nötig): erst `News.coverImageId`-Verweise
  entfernen, dann Spalten und Tabelle löschen. Reihenfolge wegen des
  Fremdschlüssels. Vorher Backup, danach `prisma db verify`.
- Die Migration hat keine `DOWN`-Datei. Ein Rückbau ist manuelles SQL.
- Blob-Objekte werden beim DB-Rollback **nicht** gelöscht. Sie bleiben und
  können später aufgeräumt werden.

## 11. Speicherlimit im Betrieb

- Belegung: Summe von `NewsMedia.byteSize`. Sie sinkt nur, wenn ein Bild
  gelöscht wird, das kein Artikel verwendet.
- Ab 85 % zeigt die Medienseite eine Warnung; bei 100 % werden Uploads mit 507
  abgelehnt. Artikel, Bilder und Lesevorgänge bleiben unverändert.
- Ein Upload schreibt erst nach der Reservierung. Zwei parallele Uploads werden
  über `pg_advisory_xact_lock` nacheinander geprüft.
- Den Grenzwert nur bewusst ändern. `0` sperrt alle Uploads.

## 12. Risiken für bestehende News-Beiträge

- Gering: Der Backfill setzt nur `status`, `contentFormat` und
  `coverAlignment`; `publishedAt`, `createdAt`, `updatedAt` bleiben gleich.
- Bestehende Beiträge haben kein Titelbild (`coverImageId = NULL`). Die Seite
  rendert dann wie bisher.
- Bestehende Inhalte gelten als `PLAIN`. HTML-Tags werden als Text angezeigt.
  Beiträge, die früher rohes HTML nutzten, sehen dadurch anders aus. Das ist
  beabsichtigt und in der Doku beschrieben.
- Bilder sind privat. Wer eine Bild-URL direkt aufruft, braucht eine
  Admin-Session oder eine signierte URL mit kurzer Laufzeit.
- Der Scheduler archiviert abgelaufene Beiträge. Ohne `CRON_SECRET` bleibt der
  Endpunkt gesperrt; die öffentliche Sichtbarkeit hängt nicht davon ab, weil
  die Seite die Zeitfenster selbst prüft.
