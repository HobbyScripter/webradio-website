# Gate 1: Preview-Datenbank von Production trennen

Stand: 9. Dezember 2026. **Umgesetzt:** Datenbank `webradio-preview` angelegt,
Preview-Variablen gesetzt, Trennung geprüft. **Nicht ausgeführt:** Migration,
Deployment, Production-Änderung. Details in Abschnitt 9.

## 1. Anbieter und aktuelle Architektur

- Anbieter: **Prisma Postgres**, bereitgestellt über die Vercel-Integration
  (`prisma-postgres-red-helmet`), dazu die Prisma 8 Runtime
  `@prisma/orm-postgres`.
- Production-Datenbank: die Datenbank des Stores
  `prisma-postgres-red-helmet`, verbunden für Preview und Production.
- Hosts: Anwendung nutzt `pooled.db.prisma.io`, die CLI nutzt
  `db.prisma.io`. Beide sind Endpunkte derselben Prisma-Postgres-Datenbank.

Welche Variable wofür gilt (geprüft im Code, nicht geraten):

| Variable | Gelesen von | Scope in Vercel | Wirkung |
|---|---|---|---|
| `DATABASE_URL_POOLED` | `src/lib/db.ts` (Laufzeit) | eigener Wert je Umgebung | **einzige** Laufzeitverbindung, kein Fallback |
| `DIRECT_URL` | `prisma.config.ts` / CLI | eigener Wert je Umgebung | **einzige** Migrationsverbindung, kein Fallback |
| `DATABASE_URL` | nur lokaler Fallback (Loopback) | Preview **und** Production geteilt | im Deployment ungenutzt |
| `PRISMA_DATABASE_URL` | niemand im Code | Preview und Production geteilt | ungenutzt |
| `POSTGRES_URL` | niemand im Code | Preview und Production geteilt | ungenutzt |

Wichtig: Ein Deployment ignoriert `DATABASE_URL` vollständig. In
Prisma-Modus bricht die Laufzeit ohne `DATABASE_URL_POOLED` ab, statt auf eine
andere Variable auszuweichen. Die CLI bricht ohne `DIRECT_URL` ab.

## 2. Überschneidungen Preview/Production

- `DATABASE_URL`, `PRISMA_DATABASE_URL` und `POSTGRES_URL` haben **denselben
  Wert** für Preview und Production (Scope „Preview, Production“).
- `DATABASE_URL_POOLED` und `DIRECT_URL` sind je Umgebung eigene Einträge. Ob
  ihre Werte auf dieselbe Datenbank zeigen, ist **nicht lesbar**: `vercel env
  pull` liefert `[SENSITIVE]`, die Werte sind schreibgeschützt.
- Der Store `prisma-postgres-red-helmet` ist als **eine** Ressource für Preview
  und Production verbunden. Das ist ein starkes Indiz für dieselbe Datenbank.
- Ergebnis: Die Trennung ist **nicht nachgewiesen**. Solange das so ist, gilt
  Preview als nicht isoliert. Keine Preview-Migration.

## 3. Empfohlene Lösung

Eine **zweite Prisma-Postgres-Datenbank** im bestehenden Prisma-Workspace,
nur für Preview. Kein neuer Anbieter, keine neue Infrastruktur.

Warum diese Lösung:

- Prisma Postgres Free erlaubt **50 Datenbanken** pro Workspace, 2 GB Speicher
  und 200.000 Operationen pro Monat, ohne Kreditkarte.
- Jede Datenbank hat eigene Zugangsdaten. Ein Preview-Leak öffnet Production
  nicht.
- Die App braucht **keine Codeänderung**: Preview bekommt eigene Werte für
  `DATABASE_URL_POOLED` und `DIRECT_URL`, mehr nicht.
- Die geteilten Variablen `DATABASE_URL`, `PRISMA_DATABASE_URL` und
  `POSTGRES_URL` bleiben unverändert. Sie werden vom Code nicht gelesen.

Nicht empfohlen:

- Ein zweiter Vercel-Marketplace-Store: zusätzliche Integration, eigener
  Tarif, mehr Angriffsfläche.
- Eine Datenbank im selben Store „hinzufügen“: der Marketplace-Store ist eine
  Datenbank, keine Sammlung.
- Neon/Supabase: neuer Anbieter, neue Variablen, kein Mehrwert hier.

## 4. Kosten und Grenzen

| Punkt | Wert |
|---|---|
| Preis | **0 USD** (Free-Plan, 50 Datenbanken) |
| Speicher | 2 GB im Workspace, geteilt mit Production |
| Operationen | 200.000 pro Monat im Workspace, geteilt |
| Backups | **keine** im Free-Plan; Preview-Backup per `pg_dump` |
| Verbindungen | 45 direkte und 500 gepoolte pro Datenbank |
| Lebensdauer | bleibt bestehen; kein Ablauf wie bei anonymen DBs |

Grenzen:

- Speicher und Operationen sind workspace-weit. Eine Preview-Datenbank
  verbraucht sie mit.
- Ohne Starter-Plan (10 USD/Monat) gibt es keine automatischen Backups. Für
  Preview reicht ein manuelles `pg_dump`.
- Die Datenbank startet leer. Schema kommt aus den Migrationen, Daten kommen
  nicht aus Production.
- Prisma-CLI war lokal nicht angemeldet. Die Anmeldung erfolgte am
  9. Dezember 2026 über den Browser (Workspace
  `ramonoltmann-3017's projects`).

## 5. Einrichtungsschritte (nach Freigabe)

Alle Schritte sind Preview-only. Production wird nicht angefasst.

1. Anmelden: `npx prisma auth login` (Browser) und Workspace wählen.
2. Datenbank anlegen:
   `npx prisma postgres create webradio-preview`.
   Die Verbindungs-URL erscheint **genau einmal**. Sofort in einen
   Passwort-Manager legen, nicht in den Chat oder ins Repository.
3. Zweite Credentials für die App erzeugen (optional, empfohlen):
   `npx prisma postgres connection create webradio-preview --name preview-app`.
   Pooled- und Direct-URL notieren; getrennte Zugangsdaten von Production.
4. In Vercel **nur Preview** setzen:
   - `DATABASE_URL_POOLED` = Pooled-URL der neuen Datenbank
     (`pooled.db.prisma.io`, `sslmode=require`)
   - `DIRECT_URL` = Direct-URL derselben Datenbank
     (`db.prisma.io`, `sslmode=require`)
   - `STORAGE_PROVIDER=vercel-blob`
   - `NEXTAUTH_URL` = tatsächliche Preview-URL (oder pro Branch pflegen)
   - `NEXTAUTH_SECRET` = eigener Wert (falls noch nicht vorhanden)
   - `DATABASE_URL` **nicht** ändern; sie ist mit Production geteilt.
5. Ziel prüfen, bevor irgendetwas migriert:
   ```bash
   # zeigt Host und Datenbankname, niemals Zugangsdaten
   node -e "const u=new URL(process.env.DIRECT_URL);console.log(u.hostname, u.pathname)"
   psql "$DIRECT_URL" -c 'select current_database(), current_user;'
   ```
   Erwartet: Datenbankname der neuen Preview-DB, ein Preview-Benutzer.
6. Migrationsstatus lesen:
   `npx prisma migration status` → alle Migrationen ausstehend.
7. Backup: `pg_dump --format=custom --file=preview-empty.dump "$DIRECT_URL"`
   (leere DB, nur als Nachweis).
8. Migration erst nach separater Freigabe:
   `npx prisma db migrate --show`, dann `npx prisma db migrate`,
   dann `npx prisma db verify`.
9. Preview deployen (nach Freigabe von Commit und Push) und Testplan aus
   `docs/NEWS_PREVIEW_PLAN.md` ausführen.

## 6. Sicherheitskonzept

Schutz in vier Lagen:

1. **Getrennte Datenbank und getrennte Zugangsdaten.** Prisma-Postgres-
   Verbindungen gelten pro Datenbank. Ein Preview-Benutzer kann Production
   nicht lesen oder schreiben.
2. **Getrennte Variablen.** Laufzeit liest nur `DATABASE_URL_POOLED`, die CLI
   nur `DIRECT_URL`. Beide sind umgebungsspezifisch. Kein Fallback im Code:
   fehlt eine, bricht der Start mit klarer Meldung ab.
3. **Zielprüfung vor jeder Migration.** `scripts/check-db-target.mts` liest
   `DIRECT_URL`, gibt nur Host und Datenbankname aus und vergleicht gegen
   `DB_EXPECT_FINGERPRINT` (Pflicht), optional `DB_EXPECT_HOST`/
   `DB_EXPECT_DATABASE`. Bei Abweichung: Abbruch mit Exit-Code 1.
   `scripts/prisma-db.mts` ruft die Prüfung vor `db migrate`, `db update` und
   `db init` auf; `--show` und `--dry-run` sind ausgenommen. Der Fingerabdruck
   ist SHA-256 aus Host, Datenbankname und Benutzer, weil Prisma Postgres für
   jede Datenbank den Namen `postgres` und denselben Host verwendet. Nur so
   sind zwei Datenbanken unterscheidbar. Zusätzlich `SELECT current_database()`
   gegen die Datenbank.
4. **Kein Production-Pfad in Preview.** Production-Variablen bleiben
   unverändert. Preview hat keinen Schreibzugriff auf die Production-DB, auch
   nicht über die geteilten, ungenutzten Variablen.

Zusätzlich:

- Der Datenbankname der Preview-DB soll eindeutig sein
  (`webradio-preview`), nicht `postgres` wie in Production.
- Keine Production-Daten kopieren. Testdaten nur in Preview anlegen.
- `NEXTAUTH_URL` pro Preview-Umgebung prüfen; sonst schlägt der Login fehl,
  bevor die DB überhaupt getestet wird.

## 7. Betreiberprüfungen (erledigt)

1. Vercel-Store und Prisma-Workspace gehören zum selben Konto
   (`ramonoltmann@gmail.com`, Workspace `ramonoltmann-3017's projects`).
2. Free-Plan: keine kostenpflichtige Ressource aktiviert. Die neue Datenbank
   liegt im Free-Kontingent.
3. Preview zeigt jetzt auf eine eigene Datenbank; der Nachweis steht in
   Abschnitt 9.

## 8. Bestätigung

- Production-Datenbank: nicht verbunden, nicht gelesen, nicht geändert.
- Production-Umgebungsvariablen: nicht geändert.
- Keine Migration, kein Deployment, kein Commit, kein Push.
- Keine Secrets gelesen oder ausgegeben. Die Verbindungs-URL liegt nur in
  `~/.webradio-secrets/` (Rechte 600), nicht im Repository.

## 9. Umsetzungsstand 9. Dezember 2026

### Datenbank

| Feld | Wert |
|---|---|
| Name | `webradio-preview` |
| ID | `db_ksbnkplhzuza1gviair4h469` |
| Projekt | `prisma-postgres-charcoal-horizon` |
| Region | `eu-central-1` (wie Production) |
| Branch | `main` (einziger Branch) |
| Status | `ready` |
| Kosten | 0 USD, keine Zusatzressource |

Production-Datenbank bleibt `prisma-postgres-red-helmet`
(`db_b9magldc7xq03rr09bpksy3y`). Getrennte Datenbank-ID, getrennte
Zugangsdaten.

### Verbindungstest

```sql
select current_database(), length(current_user), inet_server_addr() is not null;
-- postgres | 16 | t   (Direct-URL, db.prisma.io)
select current_database();
-- postgres            (Pooled-URL, pooled.db.prisma.io)
```

Der Datenbankname ist bei Prisma Postgres immer `postgres`. Deshalb prüft der
Fingerabdruck zusätzlich den Benutzer. Der Preview-Benutzer hat 16 Zeichen, ist
also ein anderer als der Production-Benutzer.

### Preview-Variablen (nur Scope Preview)

| Variable | Typ | Wert |
|---|---|---|
| `DATABASE_URL_POOLED` | Secret | Pooled-URL der neuen DB |
| `DIRECT_URL` | Secret | Direct-URL derselben DB |
| `STORAGE_PROVIDER` | Config | `vercel-blob` |
| `DB_EXPECT_FINGERPRINT` | Config | 64-stelliger SHA-256 |
| `DB_EXPECT_HOST` | Config | `db.prisma.io` |
| `NEXTAUTH_SECRET` | Secret | neu erzeugt, eigener Wert |
| `NEXTAUTH_URL` | Secret | **unverändert offen**, siehe unten |

`NEXTAUTH_URL` bleibt vorerst auf dem alten Wert. Der richtige Wert ist die
spätere Preview-URL und existiert erst nach dem ersten Deployment. Ein
geratener Wert würde den Login brechen.

### Backup und Schema

- Backup: `~/.webradio-secrets/backups/webradio-preview-20261209T204227.dump`,
  Custom-Format, 1.484 Bytes (leere Datenbank).
- `pg_restore --list`: TOC lesbar, Exit 0. `pg_restore --file /dev/null`:
  Format vollständig lesbar, Exit 0.
- Voller Restore in den lokalen Cluster (Port 5434) schlug fehl, weil dort die
  Prisma-eigene Extension `prisma_postgres` fehlt. Das ist eine Grenze der
  lokalen Umgebung, kein Fehler des Dumps.
- Migrationsstatus: **21 ausstehend**, 0 angewendet. Die Datenbank ist leer.
  (22 Pakete auf der Platte; `20261031T1732_legal_documents` ist ein
  aufgegebener Zweig und nicht Teil des Pfads. Details:
  `docs/PREVIEW_MIGRATION_REVIEW.md`.)
- News-Migrationen vorhanden und ausstehend:
  - `20261209T1503_news_media_and_scheduling`
    (`dbb08f1b…`, from `3b0153f8…` to `e6c37598…`)
  - `20261209T1709_news_media_storage_provider`
    (`4bd45a4b…`, from `e6c37598…` to `ca583034…`)

### Prüfung des Migrationsschutzes

- Falscher Fingerabdruck: Exit 1, Meldung „Es wurde nichts migriert“.
- Richtiger Fingerabdruck plus `DB_EXPECT_HOST=db.prisma.io`: Exit 0.
- Unit-Tests: 5/5 grün. `tsc --noEmit`: grün. ESLint auf den neuen Dateien:
  keine Meldung.

### Verbleibende Schritte

1. `NEXTAUTH_URL` nach dem ersten Preview-Deployment auf die echte URL setzen.
2. ~~Migration~~ erledigt am 9. Dezember 2026: 21 Migrationen, 363 Ops,
   `db:verify` grün. Bericht: `docs/PREVIEW_MIGRATION_REPORT.md`.
3. Danach Backup erneut ziehen und den Restore in einer Scratch-Datenbank
   prüfen, sobald das Schema steht.
4. Preview deployen, Testplan aus `docs/NEWS_PREVIEW_PLAN.md` ausführen.
