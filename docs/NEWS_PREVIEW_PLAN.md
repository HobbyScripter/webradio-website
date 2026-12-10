# News-Update: kontrolliertes Preview-Rollout

Stand: 9. Dezember 2026. Es wurde nichts gepusht, deployt oder migriert.
Dieses Dokument beschreibt die Prüfung und den Ablauf. Jeder Schritt mit
Wirkung braucht eine eigene Freigabe.

## 1. Ausgangslage

| Punkt | Stand |
|---|---|
| Branch | `release/etherpiraten-station-directory` |
| Remote-Stand | Branch ist mit `origin` gleichauf, kein lokaler Commit |
| Arbeitskopie | 52 geänderte/neue Dateien, uncommitted |
| Letzter Commit | `91aea5a Modelence-Cloud-Deployment konfigurieren` |
| Preview-Deployment mit diesem Stand | **existiert nicht**; der Code ist nicht gepusht |

Folge: Ein Preview-Deployment entsteht erst nach Commit und Push. Beides ist
nicht freigegeben. Ohne Push enthält jede Preview weiterhin den alten Code.

## 2. Preview-Konfiguration (gelesen, nicht geändert)

Variablen in Preview (Namen, Werte nicht gelesen):

- `BLOB_STORE_ID`, `BLOB_WEBHOOK_PUBLIC_KEY`, `BLOB_READ_WRITE_TOKEN`
- `DATABASE_URL`, `PRISMA_DATABASE_URL`, `POSTGRES_URL` — Scope **Preview und
  Production**
- `DATABASE_URL_POOLED`, `DIRECT_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET`,
  `DEEPL_API_KEY`, GitHub-Variablen — Scope **nur Preview**
- `VERCEL_OIDC_TOKEN` wird von Vercel zur Laufzeit gestellt
- `STORAGE_PROVIDER` fehlt
- `CRON_SECRET` fehlt; für den privaten Schedule nicht nötig

Blob: Der Store `WebRadioIMAGEBLOB` ist für Preview und Production verbunden
(OIDC + statischer Token). Development nutzt OIDC ohne statischen Token.

### Kritischer Befund: gemeinsame Datenbank

`DATABASE_URL`, `PRISMA_DATABASE_URL` und `POSTGRES_URL` gelten für **Preview
und Production**. Die Werte sind geschützt und nicht lesbar. Damit ist nicht
auszuschließen, dass Preview und Production dieselbe Datenbank benutzen.

**Konsequenz:** Eine Preview-Migration kann Produktionsdaten ändern. Bis ein
eigener Preview-Datenbankscope nachgewiesen ist, darf keine Preview-Migration
laufen. Das ist das erste Gate.

Prüfung durch den Betreiber (nur lesend, mit den Preview-Werten in der
Vercel-Konsole):

1. Datenbank-Host und Datenbankname von Preview und Production vergleichen.
2. Wenn gleich: eigene Preview-Datenbank anlegen (z. B. Prisma Postgres
   `webradio-preview`) und nur den Preview-Scope umhängen.
3. `DATABASE_URL_POOLED` und `DIRECT_URL` müssen auf dieselbe Preview-Datenbank
   zeigen. `DIRECT_URL` wird von der CLI für Migrationen benutzt.

### Weitere Konfigurationspunkte

- `STORAGE_PROVIDER=vercel-blob` in Preview setzen. Ohne die Variable greift
  zwar Blob zuerst, aber die verbindliche Zusage fehlt. Das ist eine
  Preview-Änderung und braucht Freigabe.
- `NEXTAUTH_URL` gilt nur für Preview. Bei mehreren Preview-Branches kann ein
  fester Wert die Anmeldung brechen. Nach dem Deployment prüfen; nötigenfalls
  auf die tatsächliche Preview-URL setzen.
- Keine Production-Variable wird geändert.

## 3. Datenbank: Status und Migration (nur nach Freigabe)

Aktueller Status ist **nicht ermittelbar**: Die Preview-Datenbank-URLs sind als
Secret geschützt und nicht lesbar. Sobald ein eigener Preview-Scope existiert,
führt der Betreiber aus:

```bash
export PREVIEW_DIRECT_URL='<Preview DIRECT_URL>'
# 1. Nur lesen: Schema und Marker
DATABASE_URL="$PREVIEW_DIRECT_URL" npx prisma db verify
DATABASE_URL="$PREVIEW_DIRECT_URL" npx prisma migration status

# 2. Nur lesen: geplante Migrationen
DATABASE_URL="$PREVIEW_DIRECT_URL" npx prisma db migrate --show
# Erwartet: 20261209T1503_news_media_and_scheduling
#           20261209T1709_news_media_storage_provider

# 3. Backup
pg_dump --format=custom --no-owner \
  --file=preview-before-news.dump "$PREVIEW_DIRECT_URL"
pg_restore --list preview-before-news.dump > /dev/null   # Verifikation
createdb preview_restore_check
pg_restore --dbname=preview_restore_check preview-before-news.dump
psql preview_restore_check -c 'select count(*) from "News";'
```

Erst wenn Zählung und `db verify` stimmen, folgt mit separater Freigabe:

```bash
DATABASE_URL="$PREVIEW_DIRECT_URL" npx prisma db migrate
DATABASE_URL="$PREVIEW_DIRECT_URL" npx prisma db verify
```

Erwartete Wirkung: neue Tabelle `NewsMedia`, neue `News`-Spalten mit Defaults,
Backfill `isPublished` → `status`. Bestehende `publishedAt`-Werte bleiben
gleich. Kein `DROP`, kein Datenverlust.

## 4. Scheduler (Vercel Schedules)

Konfiguration in `vercel.json`:

- Name `news-publish`, Ausdruck `5 0 * * *`, Zeitzone UTC.
- Ziel `api/schedules/news` mit Trigger `schedule/v1beta`.
- Die Funktion ist **privat**: kein öffentlicher Pfad, nur der Scheduler ruft
  sie auf.
- Hobby: ein Lauf pro Tag, irgendwann in der Stunde 00:00–01:00 UTC.
- **Neue statische Schedules in Preview starten inaktiv.** Der Lauf muss im
  Dashboard einmal aktiviert werden; bis dahin läuft nichts.
- Function-Ziel hat **keine automatischen Retries**. Ein später oder
  ausgefallener Lauf ist unkritisch: Die öffentliche Sichtbarkeit prüft die
  Zeitstempel selbst.
- Idempotenz: `executeNewsSchedule` setzt Status nur mit Status- und
  Zeitbedingung in der `WHERE`-Klausel, sperrt die Zeile und schreibt nur bei
  Änderung ein Audit. Ein zweiter Lauf ändert nichts.
- Protokoll: `news.schedule` mit `executionId`, `source`, `published`,
  `archived`, `durationMs`; Fehler mit `level=error`.
- Der portable Endpunkt `/api/cron/news/publish` ist zusätzlich vorhanden,
  braucht `CRON_SECRET` und antwortet ohne Secret mit 503.

Production-Scheduler wird nicht angefasst.

## 5. Blob und Speicherlimit in Preview

- Preview nutzt denselben privaten Store wie Production. Objekte sind privat;
  Auslieferung nur über `/api/news/media/[id]` mit Session oder signierter URL.
- Limit: Standard 700 MB, hart durchgesetzt. Überschreitung → 507
  `MEDIA_STORAGE_QUOTA_EXCEEDED`, nichts wird geschrieben oder gelöscht.
- Parallele Uploads: Advisory Lock in einer Transaktion; geprüft mit zwei
  gleichzeitigen Uploads (genau einer wird angenommen).
- Fehlgeschlagener Speicher-Schreibvorgang entfernt die Reservierung wieder.
- Keine automatische Umschaltung auf S3 oder lokal; `STORAGE_PROVIDER` ist
  bindend.
- Für einen Quota-Test in Preview: `NEWS_MEDIA_STORAGE_LIMIT_BYTES` kurzzeitig
  klein setzen (z. B. 2048), Testupload, danach zurück. Das ist eine
  Preview-Variablenänderung und braucht Freigabe.

## 6. Testplan nach Preview-Deployment

Voraussetzung: eigener Preview-DB-Scope, Migration freigegeben und ausgeführt,
Preview-Deployment vorhanden, `STORAGE_PROVIDER` gesetzt.

1. Login als Admin auf der Preview-URL; Dashboard öffnet.
2. Neuen Beitrag anlegen (Markdown), speichern, wieder öffnen.
3. Titelbild hochladen; Alt-Text und Bildunterschrift speichern.
4. Inline-Bild einfügen; Vorschau zeigt beide Bilder.
5. Bild-URL ohne Session aufrufen → 404; als Admin → 200.
6. Format auf Plain Text wechseln; HTML und `**fett**` bleiben Text.
7. Entwurf speichern; öffentliche URL → 404; Vorschau als Admin → 200.
8. Veröffentlichung in 2 Minuten planen; vorher 404, nachher 200 ohne
   Scheduler-Lauf.
9. Ablaufdatum in 2 Minuten setzen; vorher 200, nachher 404.
10. Scheduler im Dashboard einmal manuell ausführen; Log `news.schedule` prüfen.
    Zweiter Lauf: `published=0`, `archived=0`.
11. Quota: Limit klein setzen, Upload → 507 mit Klartext, danach Limit zurück.
12. Bestehende Beiträge: Liste, Detailseite, Datum und Inhalt unverändert.
13. Aufräumen: Testbeiträge und Testbilder löschen; Store prüfen.

Nach jedem Schritt: Screenshot oder Logzeile für den Bericht.

## 7. Rollback (Preview)

- Deployment: vorherige Preview-Deployment-ID promoten oder neu deployen.
- Datenbank: Restore aus `preview-before-news.dump`, nur mit Freigabe. Ein
  Code-Rollback macht die Migration nicht rückgängig.
- Blob: Testobjekte einzeln löschen. Kein `empty-store`.

## 8. Freigabe-Gates

| Gate | Inhalt | Status |
|---|---|---|
| G1 | Preview-Datenbank ist nachweislich von Production getrennt (Nachweis: `docs/PREVIEW_DATABASE_SEPARATION.md`, Abschnitt 9) | **erledigt** |
| G2 | `STORAGE_PROVIDER=vercel-blob` in Preview gesetzt | **erledigt** |
| G3 | Commit und Push des Stands (Preview-Deployment) | **offen** |
| G4 | Backup der Preview-DB erstellt und geprüft | **erledigt** (vor und nach der Migration, Restore-Test) |
| G5 | Migration nach `--show` freigegeben und ausgeführt | **erledigt** (21 Migrationen, 363 Ops, `db:verify` grün) |
| G6 | Scheduler in Preview aktiviert | **offen** |
| G7 | Testplan Abschnitt 6 bestanden | **offen** |

Ohne G1 darf keine Migration laufen, auch nicht in Preview.

Stand 9. Dezember 2026: G1, G2, G4 und G5 sind erledigt. G3 (Commit/Push),
G6 (Scheduler) und G7 (Testplan in Preview) bleiben offen. Lokale
Qualitätsprüfung und E2E: siehe `docs/NEWS_ACCEPTANCE_REPORT.md` §13.
