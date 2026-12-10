# Gate 2: Migrationsprüfung für `webradio-preview`

Stand: 9. Dezember 2026. **Nur gelesen und geprüft.** Keine Migration
ausgeführt, keine Tabelle erstellt, keine Daten geändert, kein Deployment.

## 1. Ergebnis in einem Satz

Die 21 Migrationen des Pfads sind auf der leeren Preview-Datenbank
**voraussichtlich sicher ausführbar**. Die Kette ist linear, die Pakete sind
unverändert, der Vertrag passt zum letzten Snapshot. Ein Lauf ist eine
Transaktion; bei einem Fehler bleibt die Datenbank leer.

## 2. Migrationskette

- **22 Pakete** in `migrations/app/`, **21** davon auf dem Pfad.
- Ein Paket ist ein aufgegebener Zweig:
  `20261031T1732_legal_documents` (`297315b → 1a8b3a1`, 12 Ops). Es wird von
  `db migrate` nicht betreten und bleibt folgenlos.
- Genau **eine Wurzel**: `20261024T1407_init_schema` (`∅ → b0d9463`, 75 Ops).
- Genau **zwei Spitzen**: der tote Zweig und
  `20261209T1709_news_media_storage_provider` (`e6c3759 → ca58303`).
- Jede Migration außer der Wurzel hat einen Vorgänger. Keine Lücke, keine
  doppelte Kante außer dem bewussten Zweig.
- Summe aller Ops: 375. Auf dem Pfad: **363 Ops**.
- `prisma migration status` liest alle Pakete und prüft ihre Hashes: Exit 0,
  keine `MIGRATION.HASH_MISMATCH`.

Reihenfolge (Kurzform):

```
init_schema → auth_security → product_scope_v2 → system_admin_role →
catalog_draft → phase6 → plugin_repository_url → legal_documents (1811) →
download_analytics → traffic_analytics → release_asset_metadata →
github_repo_stats → website_analytics → analytics_sync_status →
advertising_partner_portal → i18n_content_translations →
i18n_translation_engine → add_custom_links → etherpiraten_station_directory →
news_media_and_scheduling → news_media_storage_provider
```

## 3. Voraussetzungen und Abhängigkeiten

- Die Kette startet bei `∅`. Es wird **keine** bereits angewendete Migration
  vorausgesetzt.
- Jedes Paket importiert Start- und Ziel-Vertrag aus
  `migrations/snapshots/<hash>/`. Alle diese Snapshots sind vorhanden (der
  Lauf liest sie fehlerfrei).
- Die Datenbank hat **keinen Marker** (`db verify` → Exit 4,
  `CONTRACT.MARKER_MISSING`). Das ist für eine leere Datenbank korrekt und
  bestätigt, dass kein früherer Lauf stattgefunden hat.
- Keine Migration verlangt eine Erweiterung außer der Prisma-eigenen
  `prisma_postgres` (vom Anbieter bereitgestellt), Rollen oder Superuser-Rechte.

## 4. Inhalt der Migrationen

- **Keine destruktiven Ops.** Kein `dropTable`, `dropColumn`, `truncate`,
  `dropSchema`, `dropEnum` in den 22 Paketen.
- **Eine** `rawSql`-Operation, in `news_media_and_scheduling`:
  `UPDATE "News" SET status='PUBLISHED' WHERE isPublished=true AND status='DRAFT'`.
  Auf einer leeren Tabelle ändert sie 0 Zeilen. Sie ist idempotent.
- Alle übrigen Ops sind `createTable`, `addColumn`, `createIndex`,
  `addUnique`, `addCheckConstraint`, `addForeignKey`.
- Neue Spalten mit `notNull` haben einen Default (`PLAIN`, `WIDE`, `DRAFT`,
  `s3`, `active`) oder die Tabelle ist leer. Deshalb schlägt kein
  `PRECHECK_FAILED` fehl.

## 5. News-Migrationen im Einzelnen

`20261209T1503_news_media_and_scheduling` (24 Ops):

- erstellt `NewsMedia` (13 Spalten, Primärschlüssel `id`); die zweite
  Migration ergänzt 6 Speicher-Spalten
- ergänzt `News` um `archivedAt`, `contentFormat`, `coverAlignment`,
  `coverImageAlt`, `coverImageCaption`, `coverImageId`, `scheduledPublishAt`,
  `status`, `unpublishAt`
- 3 Check-Constraints (`contentFormat`, `coverAlignment`, `status`)
- 7 Indizes auf `News`, 3 auf `NewsMedia`
- 1 Unique auf `NewsMedia.storageKey`
- 1 Foreign Key `News.coverImageId → NewsMedia.id` (`ON DELETE RESTRICT`)
- Backfill `status` (siehe oben)

`20261209T1709_news_media_storage_provider` (8 Ops):

- ergänzt `NewsMedia` um `storageContentType`, `storageEtag`, `storagePath`,
  `storageProvider` (Default `s3`), `storageSize`, `storageStatus`
  (Default `active`)
- 2 Indizes (`storageProvider`, `storageStatus`)

Beide sind additiv. Nach dem Lauf sind 68 Tabellen, 639 Spalten, 159 Indizes,
40 Foreign Keys, 39 Unique-Constraints, 45 Check-Constraints und 68
Primärschlüssel zu erwarten. Diese Zahlen stammen aus `prisma/contract.json`,
nicht aus einer Testmigration.

## 6. Vertrag, Schema und Migrationen

- `prisma contract emit`: Exit 0, keine Fehler.
- `prisma/contract.json` hat `storageHash
  ca583034de34d76f2a01a5b7b01f6fc67ae4b2c4ff7c945d85baa69dec29fa9d`.
  Das ist exakt der Ziel-Snapshot der letzten Migration.
- Einziger Unterschied zum Snapshot: das Feld `_generated` (Metadaten des
  Generators). Der Inhalt ist gleich.
- `roots` enthält 68 Modelle, darunter `News` und `NewsMedia`.
- Der Vertrag ist damit der Kopf der Kette. Es gibt keine Migration, die über
  den Vertrag hinausgeht, und keine Vertragsänderung ohne Migration.

Hinweis: `contract.prisma`, `contract.json` und `contract.d.ts` sind im
Arbeitsbaum geändert, aber nicht committet. Der Vertrag im letzten Commit ist
älter und enthält die News-Modelle noch nicht. Das ist bestehende, nicht
committete Arbeit, keine Änderung aus dieser Prüfung.

## 7. Datenbankzustand

| Prüfung | Ergebnis |
|---|---|
| Tabellen in `public` | 0 |
| Spalten in `public` | 0 |
| Relationen in `public` (`pg_class`) | 0 |
| Schema `ppg` | vorhanden, nur `ppg.query_stats` (Prisma-Infrastruktur) |
| Marker | fehlt (`CONTRACT.MARKER_MISSING`, Exit 4) |
| Migrationen angewendet | 0 |
| Production-Daten kopiert | nein, keine Datenquelle verbunden |

Die Datenbank ist leer. Sie enthält nur die Anbieter-Infrastruktur.

## 8. Migrationsschutz: alle Wege

| Weg | Schutz | Ergebnis |
|---|---|---|
| `npm run db:migrate` | Wrapper prüft Fingerprint, dann CLI | geschützt |
| `npm run prisma:db:migrate` | derselbe Wrapper | geschützt |
| `npm run prisma:db:update` | Wrapper, schreibend | geschützt |
| `npm run prisma:db:init` | Wrapper, schreibend | geschützt |
| `db sign` | Wrapper, schreibend | geschützt |
| `npm run db:verify` | liest nur | kein Schutz nötig |
| `npm run db:status` | liest nur | kein Schutz nötig |
| `--db <url>` am Wrapper | wird abgelehnt | geschützt |
| `--show` / `--dry-run` | ändert nichts | bewusst ohne Prüfung |
| CI (`ci.yml`) | Schritt `Pin the CI database target` setzt den Fingerprint der CI-DB | geschützt |
| Vercel Build | kein Migrationsaufruf in `build`/`prebuild` | kein Weg |
| Docker/Compose | ruft denselben Wrapper | geschützt |
| Direkt `npx prisma db migrate` | umgeht den Wrapper | **Restrisiko**, siehe unten |

Getestete Fälle (alle ohne Datenbankverbindung, nur Zielauflösung):

| Fall | Exit | Meldung |
|---|---|---|
| fehlender Fingerprint | 1 | „DB_EXPECT_FINGERPRINT fehlt“ |
| falscher Fingerprint | 1 | „passt nicht zur Erwartung (Fingerabdruck)“ |
| falscher Benutzer | 1 | „Fingerabdruck, Host“ |
| falscher Host | 1 | „Fingerabdruck, Host“ |
| korrekte Preview-Verbindung | 0 | „Ziel stimmt mit der Erwartung überein“ |

Der Fingerabdruck ist SHA-256 aus Host, Datenbankname und Benutzer. Host und
Datenbankname allein reichen nicht, weil Prisma Postgres für jede Datenbank
`postgres` und denselben Host verwendet.

**Restrisiko:** Ein direkter Aufruf `npx prisma db migrate` (oder `db update`,
`db init`, `db sign`) geht am Wrapper vorbei. Das lässt sich im Repository
nicht verhindern, weil die Prisma-CLI die Aktion selbst ausführt. Gegenmittel:
nur `npm run db:migrate` verwenden, `DIRECT_URL` in der Shell nicht dauerhaft
auf Production setzen, und vor jedem Lauf `npm run db:target` ausführen.

## 9. Erwartete Ergebnisse nach der Migration

| Kennzahl | Erwartet |
|---|---|
| Migrationen im Pfad | 21 |
| Ops im Pfad | 363 |
| Tabellen in `public` | 68 |
| Spalten | 639 |
| Indizes | 159 |
| Foreign Keys | 40 |
| Unique-Constraints | 39 |
| Check-Constraints | 45 |
| Primärschlüssel | 68 |
| Marker | `ca583034…` |
| `db verify` | Exit 0 |

Prüfbefehle nach der Migration:

```sql
select count(*) from information_schema.tables where table_schema='public';
select count(*) from pg_indexes where schemaname='public';
select count(*) from information_schema.table_constraints where constraint_schema='public';
select count(*) from information_schema.columns where table_schema='public';
```

## 10. Risiken

1. **Ein Lauf, eine Transaktion.** 21 Migrationen und 363 Ops laufen in einer
   Transaktion. Ein Fehler rollt alles zurück; die Datenbank bleibt leer. Das
   ist sicher, kann aber lange dauern.
2. **`lock_timeout`.** Der Wrapper setzt `lock_timeout` (Standard 3000 ms).
   Auf einer leeren Datenbank gibt es keinen Konkurrenten; der Wert greift
   nicht.
3. **Speicher und Ops im Free-Plan.** 68 Tabellen und 159 Indizes
   verbrauchen wenig. Das Kontingent von 2 GB und 200.000 Ops pro Monat gilt
   workspace-weit, also auch für Production.
4. **Toter Zweig.** `20261031T1732_legal_documents` bleibt unangewendet. Das
   ist gewollt; er darf nicht nachträglich angewendet werden.
5. **Direkter CLI-Aufruf.** Siehe Restrisiko in Abschnitt 8.
6. **Kein automatisches Backup.** Vor dem Lauf ein `pg_dump` ziehen. Nach dem
   Lauf erneut, dann ist der Restore-Test aussagekräftig.
7. **`NEXTAUTH_URL`.** Noch nicht auf die Preview-URL gesetzt. Das betrifft
   den Login, nicht die Migration.

## 11. Empfehlung

Die Migration ist freigabefähig. Empfohlene Reihenfolge nach der Freigabe:

1. Backup der leeren Datenbank (bereits vorhanden).
2. `npm run db:target` → Exit 0.
3. `npm run db:migrate` (ein Lauf, Transaktion).
4. `npm run db:verify`.
5. Kennzahlen aus Abschnitt 9 prüfen.
6. Neues Backup ziehen und den Restore in einer Scratch-Datenbank testen.

## 12. Bestätigung

- Production-Datenbank: nicht verbunden, nicht gelesen, nicht geändert.
- Preview-Datenbank: nur gelesen (`information_schema`, `pg_class`), keine
  Schreiboperation.
- Keine Migration, kein Deployment, kein Commit, kein Push.
- Keine Secrets ausgegeben.
