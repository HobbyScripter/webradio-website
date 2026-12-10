# News: Bilder und zeitgesteuerte Veröffentlichung

Stand: 9. Dezember 2026 · Branch `release/etherpiraten-station-directory`

Dieses Dokument beschreibt die Erweiterung des News-Systems um Titelbilder,
Bilder im Artikel, eine Medienverwaltung und zeitgesteuerte
Veröffentlichungen. Es ergänzt [`ARCHITECTURE.md`](ARCHITECTURE.md),
[`SECURITY.md`](SECURITY.md) und [`DEPLOYMENT.md`](DEPLOYMENT.md); deren
bestehende Aussagen bleiben gültig, sofern sie hier nicht ausdrücklich
aktualisiert werden.

---

## 1. Entscheidungen und Begründung

### 1.1 Content-Format: eingeschränktes Markdown statt HTML oder Blöcken

Das bisherige Feld `News.content` ist reiner Text; Zeilenumbrüche wurden über
`whitespace-pre-line` dargestellt, HTML wurde nie ausgeführt. Diese Regel bleibt
bestehen.

Gewählt wurde ein **eingeschränkter Markdown-Teil** in `content`, ergänzt um
`contentFormat`:

| Wert | Bedeutung |
|---|---|
| `PLAIN` | Altformat. Der Text wird unverändert als Text mit harten Zeilenumbrüchen gerendert. **Alle bestehenden Artikel** behalten diesen Wert. |
| `MARKDOWN` | Neue Artikel. Parser in `src/lib/news/content.ts`. |

Begründung:

- **Kein HTML:** Der Parser erzeugt einen typisierten Baum
  (`NewsBlock`/`NewsInline`), den `src/components/news/NewsArticle.tsx` als
  React-Elemente rendert. Es gibt im gesamten Lesepfad **kein**
  `dangerouslySetInnerHTML`; React maskiert jeden Textknoten.
- **Keine Datenmigration:** Bestehende Artikel werden nicht umgeschrieben. Ein
  Artikel wechselt nur dann auf `MARKDOWN`, wenn ein Redakteur ihn bewusst neu
  speichert (das Formular sendet `contentFormat=MARKDOWN`).
- **Kein Rich-Text-Editor als Abhängigkeit:** Das Projekt hat keinen
  Editor-Baustein; ein Textfeld mit Einfügefunktion erfüllt die Anforderung
  ohne neue Bibliothek.
- **Positionstreue Bilder:** Ein Bild ist eine eigene Zeile und erscheint genau
  an dieser Stelle.

Unterstützt werden ausschließlich:

| Element | Syntax |
|---|---|
| Absatz | Leerzeile trennt Absätze; ein Zeilenumbruch bleibt ein Umbruch |
| Überschrift | `## Titel`, `### Titel` |
| Liste | `- Punkt` bzw. `1. Punkt` |
| Zitat | `> Text` |
| Fett / kursiv | `**fett**`, `*kursiv*`, `_kursiv_` |
| Code | `` `code` `` |
| Link | `[Text](https://…)` — nur `http:`/`https:` |
| Bild | `![Alternativtext](media:<id> "Bildunterschrift")` |

Nicht unterstützte Konstrukte bleiben **wörtlicher Text**. Sie werden nicht
entfernt und nicht interpretiert.

### 1.2 Bilder nur über verwaltete Medien

Ein Bildziel ist ausschließlich `media:<id>` mit einer ID aus `NewsMedia`.
`![Alt](https://…/x.png)`, `data:`-URLs und Pfadangaben werden **nicht** als
Bild erkannt, sondern als Text ausgegeben. Damit ist die Upload-Verarbeitung
nicht umgehbar. Eine unbekannte oder gelöschte ID rendert nichts (kein kaputtes
Bild, kein externer Abruf).

### 1.3 Speicherung: Objekt-Storage, kein Dateisystem auf Vercel

Die Datenbank speichert nur Metadaten und einen Speicher-Schlüssel. Bildbytes
liegen im Objekt-Storage; Base64 in der Datenbank ist ausgeschlossen.

Es existierte **keine** Upload-Abstraktion und kein Storage-Provider im Code.
Die bereits reservierten Variablen `STORAGE_*` (siehe `src/lib/env.ts`,
`scripts/setup-env.sh`) werden jetzt tatsächlich genutzt:

| Treiber | Wann | Verhalten |
|---|---|---|
| `vercel-blob` | `BLOB_READ_WRITE_TOKEN` gesetzt, oder `VERCEL_OIDC_TOKEN` + `BLOB_STORE_ID` in Preview/Production | Vercel Blob Private Storage über `@vercel/blob`. Objekte sind privat; die Route antwortet mit einer signierten URL (5 Minuten gültig) statt mit den Bytes. Vor jedem Upload wird das interne Speicherlimit hart geprüft (`src/lib/news/quota.ts`). |
| `s3` | `STORAGE_ENDPOINT`, `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY`, `STORAGE_BUCKET` gesetzt | Signiert eigene Requests (AWS Signature Version 4). Kompatibel mit AWS S3, Cloudflare R2 und MinIO. Kein SDK, keine zusätzliche Abhängigkeit. |
| `local` | nur außerhalb von Produktion (`NODE_ENV !== production` und kein `VERCEL`) | Verzeichnis `NEWS_MEDIA_DIR` (Default `.local-db/news-media`). |
| – | Produktion ohne Blob- und ohne `STORAGE_*`-Variablen | Upload antwortet **503 `STORAGE_NOT_CONFIGURED`**. Es wird bewusst nichts in das flüchtige Funktionsverzeichnis geschrieben. |

Verbundener Store: **`WebRadioIMAGEBLOB`** (`store_VBev7LrarsvPab4O`), Zugriff
**privat**. Der Store wird nicht neu angelegt und nicht umgestellt.

| Umgebung | Verbindung | Anmeldung | Variablen |
|---|---|---|---|
| Development | seit 9. Dezember 2026 | **OIDC**, kein statischer Token | `BLOB_STORE_ID`, `BLOB_WEBHOOK_PUBLIC_KEY`, `VERCEL_OIDC_TOKEN` |
| Preview | bestand | OIDC + statischer Read-Write-Token | `BLOB_READ_WRITE_TOKEN`, `BLOB_STORE_ID`, `BLOB_WEBHOOK_PUBLIC_KEY` |
| Production | bestand | OIDC + statischer Read-Write-Token | wie Preview |

`STORAGE_PROVIDER` ist verbindlich: `vercel-blob` nutzt ausschließlich Blob und
bricht mit einem klaren Fehler ab, wenn Anmeldung oder Store-ID fehlen. Ein
Wechsel auf S3 oder lokal findet dann nicht statt. Ohne `STORAGE_PROVIDER`
gilt weiter Blob, dann S3, dann lokal.

Der OIDC-Token aus `vercel env pull` gilt etwa 12 Stunden. Nach Ablauf erneut
pullen; der Token wird nicht im Code erneuert.

Lokaler Verbindungstest (schreibt nur unter `news-test/`, löscht die eigene
Datei wieder):

```bash
npx vercel env pull .env.dev.tmp --environment development --yes
# nur VERCEL_OIDC_TOKEN und BLOB_STORE_ID aus .env.dev.tmp übernehmen
npm run blob:check
```

### Speicherlimit (verbindlich)

`src/lib/news/quota.ts` setzt eine **harte** interne Speichergrenze durch:

- Standard **700 MB**, Obergrenze **1 GB** (Hobby-Tarif).
- `NEWS_MEDIA_STORAGE_LIMIT_BYTES` (exakt) oder
  `NEWS_MEDIA_STORAGE_LIMIT_MB` (Megabyte); Bytes haben Vorrang.
- Ungültige Werte fallen auf 700 MB zurück. Ein Wert über 1 GB wird auf 1 GB
  gekappt, damit ein Tippfehler das Limit nicht über den Tarif hebt.
- `0` sperrt alle Uploads.
- Die Nutzung ist die Summe von `NewsMedia.byteSize` in der Datenbank, keine
  Schätzung.
- Prüfung und Einfügen laufen in **einer Transaktion mit Advisory Lock**. Zwei
  parallele Uploads können daher nicht beide dieselbe freie Fläche belegen.
- Bei Überschreitung antwortet der Upload mit **507** und
  `MEDIA_STORAGE_QUOTA_EXCEEDED`. Es wird nichts geschrieben und **nichts
  gelöscht**. Der Adminbereich zeigt Belegung und Grenze an.
- Schlägt das Schreiben in den Speicher fehl, wird die Reservierung wieder
  entfernt.

Ein Upload über 8 MB wird schon vorher abgelehnt. Ein Wechsel auf einen anderen
Speicheranbieter findet nie statt.

Operationen und Transfer werden **nicht** blockiert: Ein Limit auf Lesezugriffe
würde veröffentlichte Artikel offline nehmen. Die Referenzwerte (7.000
einfache, 1.400 erweiterte Operationen, 7 GB Transfer pro Monat) stehen als
`QUOTA_REFERENCE` im Code und im Betriebslog. Die Abrechnung von Vercel bleibt
maßgeblich.

Ein kostenpflichtiger Dienst wurde nicht eingeführt. R2 und S3 haben
kostenlose Kontingente; die Wahl des Kontos trifft der Betreiber.

### 1.4 Zeitsteuerung: Zeitfenster entscheidet, Cron pflegt nur den Status

Die öffentliche Sichtbarkeit hängt **nicht** von einem Cron-Lauf ab. Die
Abfragen vergleichen die Zeitstempel selbst:

```
isPublished = true
AND status IN ('SCHEDULED','PUBLISHED')
AND ( (status='PUBLISHED' AND publishedAt   <= now)
   OR (status='SCHEDULED' AND scheduledPublishAt <= now) )
AND (unpublishAt IS NULL OR unpublishAt > now)
```

Damit wird ein fälliger Artikel sichtbar, sobald seine Zeit erreicht ist, auch
wenn der Status-Job später läuft. Umgekehrt verschwindet ein abgelaufener
Artikel sofort, auch wenn die Archivierung noch nicht gespeichert ist.

Der Job (`/api/schedules/news` bzw. `/api/cron/news/publish`) hält den
gespeicherten Status konsistent und schreibt das Audit-Log. Er ist idempotent
(siehe §6).

---

## 2. Datenmodell und Migration

Neue Objekte im Contract (`prisma/contract.prisma`):

```prisma
enum NewsStatus        { DRAFT SCHEDULED PUBLISHED ARCHIVED }
enum NewsContentFormat { PLAIN MARKDOWN }
enum NewsCoverAlignment{ WIDE SQUARE PORTRAIT FULL }

model NewsMedia {
  id, storageKey @unique, fileName, mimeType, byteSize, width, height,
  checksum, altText?, caption?, createdById?, createdAt, updatedAt
  storageProvider? String @default("s3")   // s3 | local | vercel-blob
  storagePath? String
  storageContentType? String
  storageSize? Int
  storageEtag? String
  storageStatus? String @default("active")
  covers News[] @relation("NewsCover")
}

model News {
  … bestehende Felder …
  contentFormat NewsContentFormat @default(PLAIN)
  status        NewsStatus        @default(DRAFT)
  scheduledPublishAt DateTime?
  unpublishAt        DateTime?
  archivedAt         DateTime?
  coverImageId       String?
  coverImageAlt      String?
  coverImageCaption  String?
  coverAlignment     NewsCoverAlignment @default(WIDE)
  coverMedia NewsMedia? @relation("NewsCover", fields:[coverImageId], references:[id], onDelete: Restrict)
}
```

Indizes für die Veröffentlichungsabfragen: `[status]`, `[status, publishedAt]`,
`[status, scheduledPublishAt]`, `[status, unpublishAt]`, `[coverImageId]`,
`[createdAt]`/`[checksum]`/`[createdById]` auf `NewsMedia`.

`isPublished` bleibt bestehen und ist ein **Spiegel** von
`status IN (SCHEDULED, PUBLISHED)`. Jeder Schreibvorgang setzt beides über
`mirrorIsPublished()`; ältere Leser bleiben damit korrekt.

### Migrationen

`migrations/app/20261209T1503_news_media_and_scheduling/`

- erzeugt mit `prisma migration plan --from 3b0153f…` (offline, ohne Datenbank),
- enthält zusätzlich einen **Daten-Backfill** (`rawSql`, Klasse `data`):
  `UPDATE "News" SET status='PUBLISHED' WHERE isPublished = true AND status='DRAFT'`.
  Ohne ihn würden bereits veröffentlichte Artikel durch den Default `DRAFT`
  unsichtbar. Der Schritt ist wiederholbar.
- Bestehende Zeilen behalten `content`, `publishedAt`, `isPublished` und
  erhalten `contentFormat='PLAIN'`.

`migrations/app/20261209T1709_news_media_storage_provider/`

- erzeugt mit `prisma migration plan --from e6c3759…` (Ende der ersten
  Migration),
- ergänzt `NewsMedia` um `storageProvider` (Default `s3`), `storagePath`,
  `storageContentType`, `storageSize`, `storageEtag`, `storageStatus`
  (Default `active`) und zwei Indizes,
- ist rein additiv; bestehende Bildzeilen bleiben gültig, weil alle neuen
  Spalten nullable sind oder einen Default haben.

Anwenden (nur mit Freigabe, nie automatisch im Build):

```bash
npm run prisma:contract:emit
npm run db:migrate        # wendet das Paket an
npm run db:verify         # Marker + Schema gegen den Contract
```

`migrations/app/refs/db.json` bleibt unverändert; der Ref wird erst nach einer
tatsächlich angewendeten Migration fortgeschrieben (`prisma db migrate
--advance-ref db`).

---

## 3. Upload-Verarbeitung

`src/lib/news/media-service.ts`

1. **Authentifizierung** vor dem ersten Byte: `authorizeAdminMutation`
   (Same-Origin-Prüfung, Datenbank-Session, Rolle ADMIN/SYSTEM_ADMIN,
   Rate-Limit).
2. **Größe:** `Content-Length` wird vorab geprüft, danach die Datei selbst;
   Limit 8 MB (`MAX_UPLOAD_BYTES`).
3. **Typ am Inhalt:** Magic Bytes (JPEG `FF D8 FF`, PNG-Signatur,
   `RIFF….WEBP`). Dateiname und `Content-Type` des Clients werden ignoriert.
4. **Dekodierung:** `sharp` mit `limitInputPixels` (40 MP) und `failOn:'error'`.
   Format muss zur Signatur passen. Animierte Bilder (`pages > 1`) werden
   abgelehnt. Mindestmaß 32 × 32.
5. **Neu-Kodierung:** EXIF-Orientierung anwenden, auf maximal 2560 px Breite
   skalieren, als WebP (Qualität 82) neu schreiben. Dadurch entfallen EXIF,
   GPS, ICC und Kommentare. SHA-256 über die gespeicherten Bytes.
6. **Schlüssel:** `news/<JJJJ>/<MM>/<uuid>.webp`, serverseitig erzeugt.
   `isValidStorageKey()` prüft das Muster bei jedem Zugriff erneut; der lokale
   Treiber prüft zusätzlich, dass der aufgelöste Pfad im Medienverzeichnis
   bleibt.
7. **Reihenfolge:** erst Bytes speichern, dann Metadaten. Schlägt der
   Datenbank-Insert fehl, wird das Objekt wieder entfernt.

SVG wird nicht angenommen (keine SVG-Verarbeitung, kein Skript-Risiko).

### Auslieferung

`GET /api/news/media/[id]`

- Öffentlich **nur**, wenn das Bild von einem Artikel verwendet wird, der
  gerade sichtbar ist (Titelbild oder `media:<id>` im Inhalt).
- Sonst nur mit Administrator-Session; ohne Session **404** (keine Bestätigung,
  dass die ID existiert).
- Bei `vercel-blob`: `307` auf eine signierte URL; öffentliche Bilder dürfen
  5 Minuten zwischengespeichert werden (`public, max-age=300, s-maxage=300`),
  Entwurfsbilder nicht (`private, no-store`).
- Bei `s3`/`local`: Bytes direkt. Öffentlich:
  `Cache-Control: public, max-age=31536000, immutable`.
  Admin-Vorschau: `private, no-store`.
- Negative Antworten sind `no-store`, damit eine spätere Veröffentlichung nicht
  hinter einem gecachten 404 verschwindet.
- `X-Content-Type-Options: nosniff`, `Content-Disposition: inline`.

### Medienverwaltung

`/admin/news/media` listet alle Bilder mit Verwendung und erlaubt das Ändern von
Alternativtext und Bildunterschrift. Löschen ist gesperrt, solange ein Artikel
das Bild als Titelbild oder im Inhalt referenziert (409 `MEDIA_IN_USE`).
Zusätzlich verhindert `onDelete: Restrict` auf `News.coverImageId` das Löschen
auf Datenbankebene.

---

## 4. Status und Übergänge

`src/lib/news/status.ts` ist die einzige Quelle der Übergangsregeln; der Service
prüft sie in einer Transaktion mit `SELECT … FOR UPDATE`.

| Aktion | von | nach | Bedeutung |
|---|---|---|---|
| `publish` | `DRAFT`, `SCHEDULED`, `ARCHIVED` | `PUBLISHED` | Sofort veröffentlichen / vorziehen / wieder veröffentlichen |
| `schedule` | `DRAFT`, `SCHEDULED` | `SCHEDULED` | Planen oder verschieben |
| `cancel_schedule` | `SCHEDULED` | `DRAFT` | Planung abbrechen |
| `archive` | `PUBLISHED` | `ARCHIVED` | Aus der öffentlichen Ansicht nehmen |
| `restore` | `ARCHIVED` | `PUBLISHED` | Kontrolliert wieder veröffentlichen |

Nicht erlaubte Übergänge antworten mit `RuleError` → HTTP 400 und einer
deutschen Meldung. `publishedAt` wird **nie überschrieben**, sobald es gesetzt
ist; es ist die Historie. `archivedAt` dokumentiert das Ende der Sichtbarkeit.

Wiederholte identische Aktionen sind idempotent: Ist der Zielstatus bereits
erreicht und wurde keine neue Zeit übergeben, antwortet der Service mit
`changed: false` und schreibt keinen zweiten Audit-Eintrag.

---

## 5. Zeitzone

`src/lib/news/timezone.ts` rechnet deutsche Wandzeit (`YYYY-MM-DDTHH:mm` aus
`<input type="datetime-local">`) über `Temporal` und `Europe/Berlin` in einen
UTC-Zeitpunkt um. Gespeichert wird `timestamptz` (UTC).

- **Sommerzeit** (CEST, UTC+2) und **Winterzeit** (CET, UTC+1) kommen aus der
  Zeitzonendatenbank, nie aus einem festen Offset.
- **Nicht existierende Zeit** (Frühjahrs-Umstellung, z. B. 29.03.2026 02:30)
  wird mit einer Meldung abgelehnt, nicht still verschoben.
- **Doppelte Zeit** (Herbst-Umstellung, z. B. 25.10.2026 02:30) wird mit der
  ersten Ausprägung angenommen und als mehrdeutig markiert.
- Ungültige Kalendertage (30.02.) und Uhrzeiten (24:00) werden abgelehnt
  (`overflow: 'reject'`).

Die Anzeige im Adminbereich nutzt dieselbe Umrechnung
(`instantToBerlinLocalInput`), damit Hin- und Rückweg verlustfrei sind.

---

## 6. Zeitsteuerung und Cron

### Endpunkte

| Endpunkt | Auth | Zweck |
|---|---|---|
| `POST /api/cron/news/publish` | `Authorization: Bearer $CRON_SECRET` | Portabler Trigger für Self-Hosting (cron/systemd). Fail-closed: ohne Secret 503, falsches Token 401. |
| `POST /api/schedules/news` | Vercel-Schedule (`schedule/v1beta`, nicht öffentlich) | Vercel-Zeitplan `news-publish` aus `vercel.json`. |

Beide rufen `executeNewsSchedule()` → `runDueNewsTransitions()` auf.

### Ablauf

1. Fällige `SCHEDULED`-Artikel (`scheduledPublishAt <= now`) werden je Zeile
   gesperrt, erneut geprüft und auf `PUBLISHED` gesetzt;
   `publishedAt = COALESCE(publishedAt, scheduledPublishAt)`.
2. `PUBLISHED`/`SCHEDULED` mit `unpublishAt <= now` werden auf `ARCHIVED`
   gesetzt; `archivedAt = unpublishAt`.
3. Jede Änderung schreibt `NEWS_AUTO_PUBLISHED` bzw. `NEWS_AUTO_ARCHIVED` mit
   `userId = null` (Systemvorgang).
4. Nur wenn sich etwas geändert hat, werden `/news`, die betroffenen
   Detailseiten und `/` neu validiert.

### Idempotenz

- Jede Statusänderung wiederholt Status **und** Zeitbedingung in der
  `WHERE`-Klausel; ein zweiter Lauf findet nichts.
- Zeilen werden mit `FOR UPDATE` gelesen, bevor sie geändert werden.
- Ein Lauf ist eine Transaktion; ein Fehler rollt alles zurück.
- Doppelte Benachrichtigungen entstehen nicht, weil nur bei tatsächlicher
  Änderung ein Audit-Eintrag geschrieben wird.

### Vercel-Plan

`vercel.json` nutzt die **Vercel Schedules** (`schedules` +
`experimentalTriggers`) mit `news-publish` um `5 0 * * *` (UTC). Schedules sind
der Nachfolger der klassischen Cron Jobs: sie rufen eine Funktion per POST auf,
sind nicht öffentlich erreichbar und erlauben auf Hobby 15-Minuten-Läufe (Cron
Jobs nur täglich). Für minutengenaue Statuspflege: `*/15 * * * *`; die
**Sichtbarkeit** ist davon unabhängig (§1.4).

Ein `GET` auf `/api/cron/news/publish` antwortet mit **405**. Das ist Absicht:
der portable Endpunkt nimmt nur POST mit `Authorization: Bearer $CRON_SECRET`
an, und der Vercel-Trigger ruft `/api/schedules/news` auf. Der 405 ist also kein
Fehler, sondern die Zugriffskontrolle des Endpunkts.

---

## 7. Admin-Bedienung

`/admin/news/create` und `/admin/news/[slug]/edit`

- **Allgemein:** Titel, Slug, Zusammenfassung, Inhalt.
- **Medien:** Titelbild hochladen/austauschen/entfernen, Alternativtext
  (Pflicht, sobald ein Titelbild gesetzt ist), Bildunterschrift,
  Darstellung (breit, quadrat, hoch, Panorama).
- **Inhalt:** Textfeld mit „Bild einfügen“ (vorhandenes Bild) und „Neues Bild“
  (Upload). Das Bild wird an der Cursorposition als
  `![Alt](media:ID "Unterschrift")` eingefügt.
- **Veröffentlichung (nur beim Anlegen):** Entwurf, sofort, geplant; Datum,
  Uhrzeit und optionales Ende in deutscher Ortszeit.
- **Veröffentlichung (Bearbeiten):** Statusanzeige, Sichtbarkeitshinweis,
  Termin planen/verschieben, Planung abbrechen, sofort veröffentlichen,
  archivieren, wieder veröffentlichen, Ende ändern.
- **Vorschau:** `/admin/news/[slug]/preview` rendert dieselbe Komponente wie die
  öffentliche Seite, mit Hinweisbanner. Die Seite ist serverseitig auf
  ADMIN/SYSTEM_ADMIN beschränkt, `noindex` und wird nie vorgerendert.

---

## 8. Öffentliche Seiten

- `/news`: Karte mit Titelbild (falls vorhanden), Titel, Zusammenfassung,
  Datum. Artikel ohne Bild behalten das bisherige Layout.
- `/news/[slug]`: Titelbild mit Unterschrift, Titel, Zusammenfassung, Datum,
  Inhalt, Inline-Bilder mit Unterschrift und Alternativtext.
- Open Graph nutzt das Titelbild, sonst das Standardbild.
- Sitemap, Suche und Metadaten enthalten nur sichtbare Artikel; der Proxy
  beantwortet unbekannte, zukünftige und abgelaufene Slugs mit einem
  ungecachten 404.
- `/api/news` liefert zusätzlich `contentFormat` und `coverImage`.

---

## 9. Sicherheitsgrenzen

| Risiko | Maßnahme |
|---|---|
| Unberechtigter Upload | Same-Origin + Datenbank-Session + Rolle ADMIN/SYSTEM_ADMIN + Rate-Limit, vor dem Lesen der Datei |
| Gefälschter Dateityp | Magic Bytes **und** erfolgreiche Dekodierung; Format muss übereinstimmen |
| SVG / Skripte | SVG wird abgelehnt; keine HTML-Ausführung im Lesepfad |
| Metadaten-Leak | Neu-Kodierung entfernt EXIF/GPS/ICC |
| Pfadmanipulation | Schlüssel werden serverseitig erzeugt und bei jedem Zugriff gegen ein festes Muster geprüft; lokaler Treiber prüft den aufgelösten Pfad |
| Externe Bildquelle | Bildziele nur `media:<id>`; alles andere bleibt Text |
| XSS | Kein `dangerouslySetInnerHTML`; Links nur `http(s)` mit `rel="noopener noreferrer nofollow"` |
| Entwurf über URL | Detailseiten filtern in der Datenbank; Vorschau nur mit Admin-Session; Bilder von Entwürfen nur mit Session |
| Mass Assignment | Zod-Objekte mit fester Feldliste; Statusänderungen nur über `transitionNews` |
| Doppelveröffentlichung | Zeilensperre + Status in der `WHERE`-Klausel + Idempotenz |
| Cron-Missbrauch | `CRON_SECRET` (konstantzeit-Vergleich, fail-closed); Vercel-Schedule ohne öffentliche URL |
| Zeitzonen-Manipulation | Umrechnung ausschließlich serverseitig; der Client sendet Wandzeit, nie einen Offset |
| Cache verbirgt Veröffentlichung | Öffentliche Abfragen sind `no-store`; Revalidierung nach jeder Änderung; negative Antworten ungecacht |

---

## 10. Umgebungsvariablen

Blob-Store: **`WebRadioIMAGEBLOB`** (privat), verbunden für Preview und
Production. `vercel env pull` schreibt nicht lesbare Secrets als `[SENSITIVE]`;
dieser Platzhalter wird als „nicht gesetzt“ behandelt.

| Variable | Pflicht | Zweck |
|---|---|---|
| `STORAGE_PROVIDER` | empfohlen | Verbindlicher Treiber: `vercel-blob`, `s3` oder `local`. Fehlt sie, gilt Blob, dann S3, dann lokal. |
| `BLOB_READ_WRITE_TOKEN` | optional | Vercel Blob, Read-Write-Token des Stores. Hat Vorrang vor `STORAGE_*`. |
| `VERCEL_OIDC_TOKEN` | optional | Alternative zu `BLOB_READ_WRITE_TOKEN`; zusammen mit `BLOB_STORE_ID`. Auf Vercel automatisch gesetzt. |
| `BLOB_STORE_ID` | optional | Store-ID, wenn nur der OIDC-Token vorhanden ist. |
| `STORAGE_ENDPOINT` | Produktion (für Uploads) | S3-kompatibler Endpunkt, z. B. `https://<account>.r2.cloudflarestorage.com` |
| `STORAGE_ACCESS_KEY` | Produktion | Access Key ID |
| `STORAGE_SECRET_KEY` | Produktion | Secret Access Key (nur als Secret) |
| `STORAGE_BUCKET` | Produktion | Bucket-Name |
| `STORAGE_REGION` | optional | Default `auto` (R2); bei AWS die Region |
| `CRON_SECRET` | Self-Hosting | Bearer-Token für `/api/cron/news/publish` |
| `NEWS_MEDIA_DIR` | optional, nur lokal | Verzeichnis des lokalen Treibers (Default `.local-db/news-media`) |

Ohne Blob-Token und ohne `STORAGE_*` startet die Anwendung normal; nur Uploads
antworten mit 503. `CRON_SECRET` gehört nie in den Client;
`STORAGE_SECRET_KEY`, `BLOB_READ_WRITE_TOKEN` und `VERCEL_OIDC_TOKEN` ebenfalls
nicht.

---

## 11. Tests

### Ausgeführt (lokal, 9. Dezember 2026)

Eigene Testumgebung: PostgreSQL 18 auf Port 5434 (Datenbanken `webradio_test`,
`webradio_migration_test`, `webradio_e2e_test`), `s3rver` als S3-Emulator auf
Port 9123, Playwright gegen `next dev` auf Port 3000. Keine Produktivdatenbank
wurde benutzt.

| Prüfung | Ergebnis |
|---|---|
| `npx tsc --noEmit` | erfolgreich |
| `npm run lint` | 0 Fehler, 12 bestehende Warnungen in fremden Dateien |
| `npm test` | 95 Suiten, 1.104 Tests grün |
| `npm run build` | erfolgreich |
| `npm run test:integration` | 12 Suiten, 190 Tests grün, 6 übersprungen (S3-Test nur mit `S3_TEST_*`) |
| Playwright `e2e/news.spec.ts` | 8/8 grün (2,2 min): Admin-Panel, Upload, Inline-Bild, Planung, Vorschau, 404 vor Termin, 200 danach, Liste, Entwurf, Veröffentlichen und Archivieren |
| Playwright `e2e/news-guards.spec.ts` | 6/6 grün: anonymer Upload 401, Login-Umleitung, Text/gefälschter Typ/9 MB abgelehnt, unbekannte ID 404, Pflichtfelder, Markdown/Plain ohne HTML, Ablaufzeit 200→404 |
| Speicherlimit | 15 Unit-Tests + 3 Integrationstests grün; zwei parallele Uploads: genau einer wird angenommen |
| Migrationstest | 3 Alt-Artikel migriert: Inhalts-MD5 unverändert, `publishedAt` unverändert, veröffentlicht → `PUBLISHED`, Entwurf/archiviert → `DRAFT`; `db verify` grün |
| S3-Rundlauf gegen `s3rver` | 6/6: Upload→WebP, EXIF entfernt, Abruf, SVG/Text/Defekt/leer abgelehnt, Entwurfsbild privat, `MEDIA_IN_USE` |
| Sichtbarkeitsfenster (echte Uhr) | 17 Tests: veröffentlicht, zukünftig, abgelaufen, Entwurf, fällig, geplant, archiviert |

Neue Unit-Tests:

- `src/lib/news/__tests__/timezone.test.ts` — Sommer-/Winterzeit,
  Zeitumstellung (Lücke und Doppelstunde), ungültige Werte, Rundreise.
- `src/lib/news/__tests__/status.test.ts` — Übergangsmatrix,
  Sichtbarkeitsregel, Spiegel-Flag.
- `src/lib/news/__tests__/content.test.ts` — Altformat-Kompatibilität,
  Blöcke, Inline-Formatierung, Bildreferenzen, Ablehnung externer Quellen.
- `src/lib/news/__tests__/storage.test.ts` — SigV4 gegen das
  AWS-Dokumentationsbeispiel, Schlüsselprüfung, lokaler Treiber.
- `src/lib/news/__tests__/media-validation.test.ts` — echte Bilder über
  `sharp`, Metadaten-Entfernung, Größen-/Maßgrenzen, SVG/Text/Defekt.
- `src/app/api/__tests__/news-media-routes.test.ts` — Zugriffsregel der
  Bildroute, Upload-Guards, 503 ohne Storage.

### Reproduktion

```bash
# Integrationstests gegen eine eigene Datenbank (nie die Produktivdatenbank)
TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5434/webradio_test npm run test:integration

# S3-Emulator (s3rver prüft Signature Version 4 nicht); der Test legt den
# Bucket selbst an, Zugang S3RVER/S3RVER
npx s3rver -a 127.0.0.1 -p 9123 -d "$TEMP/s3rver-data" --no-vhost-buckets

# E2E: eigener Dev-Server mit eigener Datenbank und eigenem Storage
VERCEL_OIDC_TOKEN= BLOB_READ_WRITE_TOKEN= \
DATABASE_URL=postgresql://postgres@127.0.0.1:5434/webradio_e2e_test \
NEXTAUTH_URL=http://localhost:3000 NEXTAUTH_SECRET=e2e-news-secret-2026-local-only \
STORAGE_ENDPOINT=http://127.0.0.1:9123 STORAGE_ACCESS_KEY=S3RVER \
STORAGE_SECRET_KEY=S3RVER STORAGE_BUCKET=news-media-test npm run dev
node node_modules/@playwright/test/cli.js test e2e/news.spec.ts --timeout=300000
```

Der leere `VERCEL_OIDC_TOKEN` ist wichtig, wenn `.env.local` einen echten
Token enthält: Sonst schreibt der Upload in den echten Blob-Store.

### Vercel Blob (verbundener Store)

Live gegen den echten Store geprüft (`npm run blob:check`): **7/7 grün**.

| Prüfung | Ergebnis |
|---|---|
| Privater Upload unter `news-test/` | 200, `.blob.vercel-storage.com` |
| Abruf ohne Anmeldung | 403 |
| Privater Abruf über das SDK | Bytes stimmen (SHA-256) |
| Signed GET URL | 200, Bytes stimmen |
| Ablauf der Signed URL | 200 → 403 (Karenz etwa 15–20 s) |
| Eigene Testdatei löschen | Objekt danach nicht mehr vorhanden |
| Ungültige Zugangsdaten | klarer Fehler (`BlobStoreNotFoundError`) |

`vercel blob list --prefix news-test/` zeigt danach keine Datei. Bestehende
News-Bilder wurden nicht gelesen, geändert oder gelöscht.

- Development: OIDC ohne statischen Token (geprüft mit
  `vercel storage status`). Preview/Production unverändert.
- Tarif: **Hobby**. Enthalten: 1 GB Speicher, 10.000 einfache und 2.000
  erweiterte Operationen, 10 GB Transfer pro Monat. Die harte Grenze liegt bei
  700 MB (maximal 1 GB einstellbar); Betriebs- und Transferwerte werden nur
  beobachtet.

### Nicht oder nur eingeschränkt geprüft

- **Signatur gegen einen prüfenden Server:** `s3rver` prüft Signature Version 4
  nicht. Der einzige Beleg für die Signatur bleibt der Unit-Test gegen das
  veröffentlichte AWS-Beispiel.
- **Echter S3-Bucket:** Es gibt keine Zugangsdaten für AWS S3 oder R2. S3-Uploads
  liefen nur gegen `s3rver`.
- **Vercel Blob:** Der echte private Store wurde live geprüft (7/7). Treiber,
  Speicherlimit und signierte URLs sind zusätzlich unit-getestet,
  aber nicht gegen einen echten Store ausgeführt.
- **`GET /api/cron/news/publish`:** antwortet absichtlich 405; geprüft ist der
  POST-Weg über `Authorization: Bearer`.
- **Sitemap:** enthält nur `/news`, keine einzelnen Artikel-URLs. Bestehendes
  Verhalten, nicht geändert.
- **Übersetzungen:** `ContentTranslation` bleibt reiner Text; Bildreferenzen
  werden nur im deutschen Quelltext ausgewertet und beim Rendern der Übersetzung
  übernommen. Eine Markdown-Übersetzung mit eigenen Bildern ist nicht Teil
  dieses Stands.

---

## 12. Patch-Schritte

1. Branch aktuell halten; `npm ci`.
2. `npm run prisma:contract:emit` (erzeugt `contract.json`/`contract.d.ts`).
3. Migrationen prüfen: `migrations/app/20261209T1503_news_media_and_scheduling/`
   und `migrations/app/20261209T1709_news_media_storage_provider/` (in dieser
   Reihenfolge).
4. In der Zielumgebung entweder `BLOB_READ_WRITE_TOKEN` (oder
   `VERCEL_OIDC_TOKEN` + `BLOB_STORE_ID`) **oder** `STORAGE_*` setzen; bei
   Self-Hosting zusätzlich `CRON_SECRET`.
5. `npm run db:migrate` gegen die Ziel-Datenbank, danach `npm run db:verify`.
6. `npm run build`, dann deployen.
7. Nach dem Deploy prüfen:
   - `/news` zeigt bestehende Artikel unverändert,
   - ein bestehender Artikel öffnet sich mit gleichem Text,
   - Upload eines Testbildes im Adminbereich,
   - Vorschau eines Entwurfs,
   - Planung auf +5 Minuten, Sichtbarkeit nach Ablauf der Zeit.
8. Vercel-Schedule `news-publish` im Projekt prüfen (Deployments → Cron/Schedules).

## 13. Rollback

1. **Code:** vorherigen Deploy wiederherstellen. Die neuen Spalten stören den
   alten Code nicht (alle sind nullable oder haben Defaults).
2. **Datenbank:** Die Migration ist additiv. Ein Rollback ist nur nötig, wenn
   die Spalten stören:
   ```sql
   ALTER TABLE "public"."News" DROP CONSTRAINT IF EXISTS "News_coverImageId_fkey";
   DROP INDEX IF EXISTS "public"."News_status_idx_e98638ab";
   -- weitere Indizes analog
   -- zweite Migration (nur falls nötig):
   ALTER TABLE "public"."NewsMedia"
     DROP COLUMN IF EXISTS "storageProvider",
     DROP COLUMN IF EXISTS "storagePath",
     DROP COLUMN IF EXISTS "storageContentType",
     DROP COLUMN IF EXISTS "storageSize",
     DROP COLUMN IF EXISTS "storageEtag",
     DROP COLUMN IF EXISTS "storageStatus";
   ALTER TABLE "public"."News"
     DROP COLUMN IF EXISTS "coverImageId",
     DROP COLUMN IF EXISTS "coverImageAlt",
     DROP COLUMN IF EXISTS "coverImageCaption",
     DROP COLUMN IF EXISTS "coverAlignment",
     DROP COLUMN IF EXISTS "scheduledPublishAt",
     DROP COLUMN IF EXISTS "unpublishAt",
     DROP COLUMN IF EXISTS "archivedAt",
     DROP COLUMN IF EXISTS "contentFormat",
     DROP COLUMN IF EXISTS "status";
   DROP TABLE IF EXISTS "public"."NewsMedia";
   ```
   Vorher ein Backup ziehen. `content`, `publishedAt` und `isPublished` bleiben
   unverändert, bestehende Artikel bleiben also lesbar.
3. **Storage:** Objekte unter `news/` können gelöscht werden, wenn die
   Bildfunktion zurückgenommen wird; die Datenbank enthält dann keine
   Referenzen mehr.

## 14. Bekannte Einschränkungen

- Der S3-Treiber ist gegen das AWS-Signaturbeispiel und gegen `s3rver`
  getestet, aber **nicht** gegen einen echten Bucket. `s3rver` prüft die
  Signatur nicht; vor dem Produktivbetrieb einen Testupload durchführen.
- Der Vercel-Blob-Treiber ist gegen den echten privaten Store geprüft
  (`npm run blob:check`, 7/7); ein Lasttest fehlt.
- Das Speicherlimit ist hart durchgesetzt (Datenbank-Summe, Advisory Lock,
  507). Operationen und Transfer werden nicht blockiert, nur protokolliert;
  die Vercel-Abrechnung bleibt maßgeblich.
- Der Vercel-Hobby-Plan erlaubt nur einen Schedule-Lauf pro Tag. Die
  Sichtbarkeit ist davon unabhängig; nur der gespeicherte Status und das
  Audit-Log werden später aktualisiert.
- Bilder werden immer als WebP gespeichert. Originaldateien werden nicht
  aufbewahrt.
- Ein Bild kann nicht gelöscht werden, solange irgendein Artikel es verwendet –
  auch ein alter archivierter. Das ist Absicht, erfordert aber eventuell das
  Entfernen aus dem Artikel.
- Übersetzte News-Inhalte (`ContentTranslation`) werden weiterhin als Text
  behandelt; Bildreferenzen werden nur im deutschen Quelltext ausgewertet.
- Der Jahreswechsel-Artikel wird im Adminbereich angelegt; ein fester Termin
  ist bewusst nicht im Code hinterlegt.
