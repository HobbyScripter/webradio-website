# Gate 3: Migration der Preview-Datenbank — Bericht

Stand: 9. Dezember 2026. Ziel: `webradio-preview`
(`db_ksbnkplhzuza1gviair4h469`). Ausgeführt wurde nur die Migration und der
Restore-Test. Kein Deployment, kein Commit, kein Push, keine Production-Änderung.

## 1. Sicherheitsprüfung vor dem Lauf

| Prüfung | Ergebnis |
|---|---|
| Zielauflösung | `DIRECT_URL`, Host `db.prisma.io` |
| Fingerprint | `b3181499369e…` (SHA-256) |
| `npm run db:target` | Exit 0, „Ziel stimmt mit der Erwartung überein“ |
| Tabellen in `public` vorher | 0 |
| Marker vorher | fehlt (`CONTRACT.MARKER_MISSING`) |

Verwendet wurde ausschließlich `npm run db:migrate` (der geschützte Wrapper).
Kein direkter `npx prisma db migrate`-Aufruf.

## 2. Backup vor der Migration

| Feld | Wert |
|---|---|
| Datei | `~/.webradio-secrets/backups/webradio-preview-pre-migration-20261209T211518.dump` |
| Format | Custom (`pg_dump -Fc`), `--no-owner --no-privileges` |
| Größe | 1.484 Bytes (leere DB) |
| SHA-256 | `a8d6db9e59bdd451bcc28d55deb8277ebece90eaafad2f5e67ddd505f06a7110` |
| `pg_restore --list` | Exit 0 |

## 3. Migration

```
→ Prisma CLI connection: DIRECT_URL (db.prisma.io)
→ Ziel geprüft: db.prisma.io / postgres (b3181499369e9d268f384e39a0e5a66d)
→ lock_timeout: 3000ms (PGOPTIONS, abort instead of waiting)
✔ Applied 21 migration(s) (363 operation(s)) across 1 contract space(s)
└─ marker ca583034de34d76f2a01a5b7b01f6fc67ae4b2c4ff7c945d85baa69dec29fa9d
```

Exit-Code 0. Ein Lauf, eine Transaktion. Kein Fehler, keine Reparatur nötig.
Der tote Zweig `20261031T1732_legal_documents` wurde nicht angewendet.

## 4. Nachkontrolle

`npm run db:verify` → Exit 0, „Database marker and schema match contract“,
`storageHash ca583034…`.

| Kennzahl | Erwartet | Tatsächlich |
|---|---|---|
| Migrationen (Ledger `prisma_contract.ledger`) | 21 | **21** |
| Tabellen | 68 | **68** |
| Spalten | 639 | **639** |
| Indizes (`pg_indexes`) | 159 deklariert | **266** = 159 + 68 PK + 39 Unique |
| Foreign Keys | 40 | **40** |
| Unique-Constraints | 39 | **39** |
| Check-Constraints | 45 | **45** (plus 458 NOT-NULL-Checks) |
| Primärschlüssel | 68 | **68** |
| Marker | `ca583034…` | **`ca583034…`** |

Erklärung der zwei Abweichungen: `pg_indexes` zählt die impliziten Indizes von
Primärschlüsseln und Unique-Constraints mit. `information_schema` zählt in
PostgreSQL 18 auch NOT NULL als Check-Constraint. Beide Zahlen sind damit
vollständig erklärt; die deklarierten Werte stimmen.

News-Schema:

| Tabelle | Spalten | Indizes |
|---|---|---|
| `News` | 18 | 7 |
| `NewsMedia` | 19 | 9 (davon 1 Unique, 2 Speicher-Indizes) |

## 5. Backup nach der Migration

| Feld | Wert |
|---|---|
| Datei | `~/.webradio-secrets/backups/webradio-preview-post-migration-20261209T211728.dump` |
| Größe | 492.610 Bytes |
| SHA-256 | `9b3df6645abab310754598ce676ae2b70170c1a98b1e5bef31ec6fc9ee45a7e4` |
| `pg_restore --list` | Exit 0 |

## 6. Restore-Test

- Scratch-Datenbank `webradio-preview-restore-test`
  (`db_whl03i3ydehsgutmqvzdihle`), gleiche Region, eigene Zugangsdaten.
- `pg_restore --no-owner --no-privileges --exit-on-error` → Exit 0.
- Ergebnis: 68 Tabellen, 639 Spalten, 266 Indizes.
- Marker: `ca583034…` (identisch mit Preview).
- Ledger: 21 Einträge (identisch).
- `prisma db verify` gegen Scratch: Exit 0.
- Scratch-Datenbank danach gelöscht (`prisma postgres delete`, exakte ID als
  Bestätigung). `prisma postgres list` zeigt sie nicht mehr.
- Keine Production-Datenbank beteiligt.

## 7. Verbleibende Risiken und offene Punkte

1. **`NEXTAUTH_URL`** ist in Preview noch der alte Wert. Nach dem ersten
   Deployment auf die echte Preview-URL setzen, sonst schlägt der Login fehl.
2. **Kein automatisches Backup** im Free-Plan. Die zwei manuellen Dumps sind
   die einzige Sicherung.
3. **Marker-Ref**: `db migrate` setzt den Live-Marker, aber nicht den
   `db`-Ref. Falls der Ref gebraucht wird, ist das ein separater,
   nicht freigegebener Schritt.
4. **Scheduler**: Der News-Schedule ist in Preview inaktiv. Nicht aktiviert.
5. **Direkter CLI-Aufruf** (`npx prisma db migrate`) umgeht den Wrapper.
   Weiterhin nur `npm run db:migrate` verwenden.
6. **Free-Kontingent**: 2 GB und 200.000 Ops gelten workspace-weit, also auch
   für Production.

## 8. Bestätigung

- 21 Migrationen, 363 Operationen, Exit 0.
- `db:verify` grün, Marker `ca583034…`.
- Production nicht verbunden, nicht gelesen, nicht geändert.
- Kein Preview-Deployment, kein Commit, kein Push.
- Keine Production-Secrets geändert, Scheduler nicht aktiviert.
