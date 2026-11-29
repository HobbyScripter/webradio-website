# Etherpiraten-Senderverzeichnis – Produktions- und Release-Prüfbericht

Stand: 29. November 2026 (Ausgangszustand)

> **Nachtrag (29.11.2026, 17:38 UTC):** Freigabe erteilt, Migration und Deployment ausgeführt. Produktionsmarker steht auf `3b0153f89753…`, Ledger bei 19, `db verify --strict` grün. Die Abschnitte 2–6 beschreiben den Zustand *vor* dem Release; Ablauf und Einschränkungen stehen im Abschnitt „Nachtrag: Release am 29.11.2026“ am Ende des Dokuments.
Gegenstand: abschließende Datenbank- und Release-Prüfung des Etherpiraten-Senderverzeichnisses
Produktionsprojekt: `webradio` (Vercel), Produktions-URL `https://webradio-weld.vercel.app`
Datenbank: Prisma Postgres, PostgreSQL 17.2

---

## 1. Auftrag und Grenzen

Freigegeben waren ausschließlich:

- Prüfung der vorbereiteten Migration,
- lesende Prüfung der Produktionsdatenbank und ihrer Migrationshistorie,
- Prüfung auf Schema-Konflikte und fehlende Vorgängermigrationen,
- Erstellung und Prüfung eines Produktionsbackups,
- Prüfung der Wiederherstellbarkeit,
- Sicherheits- und Release-Prüfung,
- Dokumentation von Risiken und nächsten Schritten.

**Nicht durchgeführt:** Produktionsmigration, Änderung von Produktionsdaten, Commit, Push, Merge, Deployment, Änderungen am WebRadio-Programm.

Alle Schreibvorgänge fanden ausschließlich auf lokalen, wegwerfbaren Kopien statt. Gegen die Produktionsdatenbank wurden nur `SELECT`-Abfragen, `pg_dump` und Prisma-Statusabfragen ausgeführt.

---

## 2. Ergebnis in einem Satz

Die ursprünglich vorbereitete Migration war **nicht anwendbar** und wurde im Rahmen dieser Prüfung korrekt neu aufgebaut; die korrigierte Migration ist auf einer Produktionskopie und auf einer leeren Datenbank erfolgreich getestet. Die **Datenbankmigration ist freigabefähig**, die **öffentliche Veröffentlichung ist es noch nicht**, weil SMTP, die Auth-Origin und mehrere High-Severity-Abhängigkeiten vor einem Launch geklärt werden müssen.

---

## 3. Produktionsumgebung (lesend erhoben)

| Merkmal | Wert |
| --- | --- |
| Produktions-URL | `https://webradio-weld.vercel.app` |
| Health | `GET /api/health` → 200 |
| Readiness | `GET /api/ready` → 200, `{"status":"ready","checks":{"database":"ok"}}` |
| Datenbank | Prisma Postgres, PostgreSQL **17.2** |
| Datenbankgröße | 14 MB |
| Öffentliche Tabellen | 61 |
| Indizes / Fremdschlüssel | 220 / 31 |
| Migrationshistorie | `prisma_contract.ledger`, 18 Einträge |
| Produktions-Marker | `app = 763e3b57bc99fa207bbd840d3b44199daed778109dc6e7ae6ee2f2c103ff70d6` |
| Profil-Hash | `3916f444a8a17ad749191acf9e08dad97d1a327b88c2f1d45d12f240296aa8b2` |
| Letzte Migration | `20261125T1957_add_custom_links` (angewendet) |
| Senderverzeichnis-Routen | `/de/radio-stations` und Detailseite → **404** (noch nicht deployt) |
| HSTS | vorhanden (`max-age=63072000; includeSubDomains; preload`) |

Die Produktion enthält `CustomLink` und `CustomLinkLabel`; Senderverzeichnis-Tabellen existieren noch nicht.

---

## 4. Migrationsprüfung

### 4.1 Ausgangsbefund: Migration nicht anwendbar

Die zuvor erzeugte Migration `20261129T1215_etherpiraten_station_directory` hatte:

- Vorgänger `e8dc07735da9f571e94ee9b1a8321f53913db3a2f1a8b8b18da97882efda7245`,
- Ziel `3b0153f89753853e2818fd5122b95bd7202426ad147dcd9e5a67b908e2de5aa5`,
- 52 Operationen, darunter die **zehn Operationen der bereits angewendeten `CustomLink`-Migration** (`CREATE TABLE "CustomLink"`, `CustomLinkLabel`, Indizes, Fremdschlüssel).

Produktion steht jedoch auf `763e3b57bc99…`, dem Ziel von `20261125T1957_add_custom_links`. Damit existierten zwei Migrationen mit demselben Vorgänger, und die Produktionsspitze war für die neue Migration nicht erreichbar.

Reproduktion auf einer Kopie des Produktions-Restores:

```
✘ [MIGRATION.PATH_UNREACHABLE] Current contract has no planned migration path
  why: No migration edge connects the current state "763e3b57bc99…"
       to the target "3b0153f89753…"
```

Eine Anwendung hätte spätestens beim erneuten Anlegen von `CustomLink` abgebrochen. Die Migration wurde deshalb verworfen (Kopie unter `.acceptance/backups/broken-migration/`, nicht versioniert).

### 4.2 Korrigierte Migration

```
migrations/app/20261129T1306_etherpiraten_station_directory/
```

| Merkmal | Wert |
| --- | --- |
| Vorgänger | `763e3b57bc99fa207bbd840d3b44199daed778109dc6e7ae6ee2f2c103ff70d6` (Produktionsstand) |
| Ziel | `3b0153f89753853e2818fd5122b95bd7202426ad147dcd9e5a67b908e2de5aa5` |
| Operationen | **42**, ausschließlich `operationClass: additive` |
| `CustomLink`-Operationen | **0** |
| Neue Tabellen | `DataSource`, `RadioStation`, `RadioStationMessage`, `RadioStationModeration`, `RadioStationPartnerHistory`, `RadioStationStream`, `RadioStationSubmission`, `RadioStationSuspension` |
| Graphprüfung | `prisma migration check` → „All checks passed“ |
| Produktionsstatus | 1 pending, Pfad `763e3b57 → 3b0153` vorhanden |

Erzeugt mit:

```bash
npx prisma migration plan \
  --from 20261125T1957_add_custom_links \
  --name etherpiraten_station_directory
```

### 4.3 Tests der korrigierten Migration

| Test | Ergebnis |
| --- | --- |
| Anwendung auf Kopie des Produktions-Restores | erfolgreich, 42 Operationen |
| `db verify --strict` auf der Kopie | „Database marker and schema match contract“ |
| Vollständige Kette auf leerer Datenbank | erfolgreich |
| `db verify --strict` auf leerer Datenbank | erfolgreich |
| Neue Tabellen nach Migration | 8 Tabellen, jeweils 0 Zeilen |
| Bestehende 60 Tabellen mit `id` | Zeilenzahlen **und** UTC-Prüfsummen unverändert gegenüber Produktion |
| Bestehende Tabellen insgesamt | 61/61 gleiche Zeilenzahlen |

Die Migration ist damit additiv, datenerhaltend und auf dem realen Produktionsschema lauffähig.

### 4.4 Sperr- und Laufzeitrisiko

- Es werden ausschließlich neue Tabellen, Indizes und Fremdschlüssel angelegt; bestehende Tabellen werden nicht umgebaut.
- Die Fremdschlüssel referenzieren `User`, nehmen dort aber nur kurzfristig `ACCESS SHARE`.
- Datenbankgröße 14 MB, neue Tabellen leer: Laufzeit im Sekundenbereich zu erwarten.
- `npm run db:migrate` setzt `lock_timeout=3000 ms`; ein blockierter Lauf bricht ab, statt die Datenbank zu blockieren.

---

## 5. Backup und Wiederherstellbarkeit

### 5.1 Backup

| Merkmal | Wert |
| --- | --- |
| Werkzeug | `pg_dump` 17.6 (kompatibel zu Server 17.2), Custom-Format, Kompression 9 |
| Datei | `.acceptance/backups/webradio-production-20261129.dump.enc` (AES-256-CBC, PBKDF2) |
| Größe | 474.371 Bytes |
| SHA-256 | `a27dbf0f28598fa44627b739dce1538a16634bc2dd357188847e270865828634` |
| TOC-Einträge | 402 |
| Integrität | `pg_restore -l` erfolgreich |
| Inhalt | alle 61 Anwendungstabellen, `prisma_contract` (Marker, Ledger, Contract), Indizes, Constraints |

Das Backup wurde ohne Schreibzugriff auf Produktion erstellt.

### 5.2 Wiederherstellungstest

- Ziel: lokale PostgreSQL-17-Instanz, frische Datenbank.
- Erster Versuch scheiterte an der Prisma-Postgres-Extension `prisma_postgres`, die in einer Standard-PostgreSQL-Installation nicht vorhanden ist.
- Zweiter Versuch ohne die beiden Extension-Einträge: `pg_restore --no-owner --no-privileges --exit-on-error` erfolgreich.
- Ergebnis:

| Prüfung | Ergebnis |
| --- | --- |
| Tabellen | 61/61 |
| Indizes | 220/220 |
| Fremdschlüssel | 31/31 |
| Zeilenzahlen aller Tabellen | identisch |
| Prüfsummen aller 60 Tabellen mit `id` (UTC) | identisch |
| Migrationsmarker | `763e3b57bc99…` wiederhergestellt |
| Ledger | 18 Einträge wiederhergestellt |

**Einschränkung:** Die plattformspezifische Extension `prisma_postgres` (u. a. Schema `ppg`, Statistikfunktionen) lässt sich mit einer Standard-PostgreSQL-Installation nicht wiederherstellen. Anwendungsdaten, Geschäftsschema und Migrationshistorie sind vollständig wiederherstellbar; ein vollständiger Plattform-Restore muss über den Prisma-Postgres-Backup-Mechanismus erfolgen.

### 5.3 Plattform-Backups

Prisma nimmt automatisch Backups auf und bietet `prisma postgres backup list|restore`. Beide Befehle verlangen eine Anmeldung am Prisma-Workspace; die CLI ist in dieser Umgebung nicht angemeldet. Eine Auflistung oder ein Plattform-Restore wurde daher **nicht** durchgeführt. Vor der Migration muss der Betreiber den Zugriff auf diese Backups prüfen.

### 5.4 Aufbewahrung

Das erstellte Backup liegt verschlüsselt in `.acceptance/backups/` (git-ignoriert) mit separater Schlüsseldatei. Es ist ein Prüf-Backup, kein Ersatz für die tägliche, offsite gesicherte Produktionssicherung. Schlüssel und Archiv müssen getrennt aufbewahrt werden. Die Dateirechte wurden auf Windows gesetzt, `chmod 600` ist dort jedoch nicht wirksam; die Zugriffsrechte sind über die Windows-ACLs zu prüfen.

---

## 6. Sicherheits- und Release-Prüfung

### 6.1 Bereits abgeschlossen (Entwicklungsstand)

| Prüfung | Ergebnis |
| --- | --- |
| Unit-/API-Tests | 196 Tests, 10 Suites, alle bestanden |
| Typecheck | erfolgreich |
| ESLint der neuen/geänderten Bereiche | 0 Fehler, 0 Warnungen |
| Produktions-Build | erfolgreich |
| SSRF | IPv4/IPv6, DNS-Rebinding, Redirects, DNS-Fehler getestet |
| Rechte | Admin- und Eigentümerprüfung serverseitig |
| Öffentliche DTOs | keine internen Notizen, Einreicher-IDs oder Sperrdetails |
| Nicht veröffentlichte Sender | öffentlich 404 |
| Historie | Moderation append-only, Sperren werden geschlossen statt gelöscht |

### 6.2 Live-Prüfung Produktion

| Prüfung | Ergebnis |
| --- | --- |
| `/api/health` | 200 |
| `/api/ready` | 200, Datenbank ok |
| `/de` | 200 |
| Senderverzeichnis-Routen | 404 (nicht deployt) |
| HSTS | vorhanden |
| CSP / X-Frame-Options / Referrer-Policy / Permissions-Policy | im lokalen Produktions-Build konfiguriert und auf Redirect-, API- und statischen Antworten verifiziert; Live-Deployment noch nicht aktualisiert |

### 6.3 Abhängigkeiten

`npm audit --omit=dev` (nach den Updates):

- **0 Vulnerabilities** im Produktionsbaum.
- `nodemailer` von `7.0.13` auf `10.6.1` aktualisiert; ein npm-Override erzwingt dieselbe Version auch für die optionale NextAuth-Mailabhängigkeit.
- `next-auth` `4.24.15` und `zod` `4.6.7` waren bereits die jeweils aktuellen Versionen. Die verbleibenden Findings im Dev-Baum (31, davon 12 High) betreffen u. a. Prisma/Valibot und würden einen Breaking-Change auf Prisma 7 erfordern; sie sind nicht Teil des Produktionsbündels und wurden nicht erzwungen.
- Typecheck, der vollständige Testlauf und der Produktions-Build wurden nach dem Upgrade ausgeführt.

### 6.4 Konfiguration der Produktion

Geprüft wurden nur Variablennamen, keine Werte.

| Variable | Befund |
| --- | --- |
| `DATABASE_URL_POOLED`, `DIRECT_URL`, `NEXTAUTH_SECRET` | vorhanden |
| `EMAIL_DELIVERY_ENABLED`, `EMAIL_SERVER_HOST`, `EMAIL_SERVER_PORT`, `EMAIL_SERVER_USER`, `EMAIL_SERVER_PASSWORD`, `EMAIL_FROM` | **fehlen vollständig** (Versand ist pausiert) |
| `NEXT_PUBLIC_SITE_URL` | fehlt (Canonical/OG/Sitemap unvollständig) |
| `TRUST_PROXY` | fehlt (auf Vercel über `VERCEL=1` abgedeckt) |
| `NEXTAUTH_URL` | vorhanden; die lokale Produktions-Env-Datei nennt die **tote** Domain `webradio-website.vercel.app` (HTTP 404), während die Live-Auth-Endpunkte die aktive Domain `webradio-weld.vercel.app` zurückgeben |

**Folgen:**

- Ohne SMTP und ohne `EMAIL_DELIVERY_ENABLED="true"` werden Einreichungs-, Status-, Rückfrage-, Ablehnungs- und Sperrbenachrichtigungen nicht zugestellt. Die Konfiguration ist in `docs/EMAIL_SETUP.md` vorbereitet, aber ohne Zugangsdaten nicht verifiziert.
- Die Live-Auth-Endpunkte bestätigen die aktive Origin: `/api/auth/providers` liefert `webradio-weld.vercel.app`, das Callback-Cookie zeigt ebenfalls diese Origin. Der in der lokalen Env-Kopie gespeicherte Wert ist jedoch nachweislich veraltet; die Vercel-Variable muss vor dem Launch bestätigt bzw. auf die aktive Domain gesetzt und mit einem echten Login geprüft werden.

---

## 7. Risiken

| Risiko | Schwere | Bewertung / Maßnahme |
| --- | --- | --- |
| Falsche/veraltete `NEXTAUTH_URL` | **hoch** | Vor Launch auf `https://webradio-weld.vercel.app` setzen bzw. bestätigen; Login, Session, Reset-Link testen |
| Keine SMTP-Konfiguration | **hoch** (fachlich) | SMTP-Zugang hinterlegen, Zustellung und Fehlerpfad testen; bis dahin Benachrichtigungen als „nicht verfügbar“ behandeln |
| Produktionsabhängigkeiten | **behoben** | `nodemailer@10.6.1`, Override für NextAuth; `npm audit --omit=dev` → 0; Tests/Build grün |
| Security-Header | **behoben (Deployment offen)** | CSP, X-Frame-Options, Referrer-Policy, Permissions-Policy in `next.config.ts`; nach Deployment Header auf einer echten Seite prüfen |
| Plattform-Extension nicht lokal wiederherstellbar | mittel | Plattform-Backup/Restore über Prisma-Zugang verifizieren; lokales Backup nur für Anwendungsdaten |
| Kein Offsite-Backup des Prüf-Backups | mittel | Archiv und Schlüssel getrennt/offsite ablegen |
| Migration ohne Rückwärtsmigration | niedrig | Neue Tabellen sind leer; Rollback = App-Rollback + Restore; kein Datenverlust bestehender Tabellen |
| Anonyme Einreichungen ohne IP-Limit außerhalb Vercel | niedrig | Auf Vercel greift `VERCEL=1`; Moderation bleibt erforderlich |
| PII in Kontakt-E-Mails | niedrig–mittel | Aufbewahrungsfrist festlegen |

---

## 8. Eindeutige Empfehlung

> **GO für die Datenbankmigration – NO-GO für die öffentliche Veröffentlichung, bis B1 (Vercel-Origin + Login) und B2 (echte SMTP-Zustellung) abgeschlossen sind. B3 und B4 sind erledigt.**

### B1–B4 (vor Veröffentlichung)

1. **B1 Auth-Origin – Laufzeit bestätigt, Env-Aktion offen:** Live-Endpunkte und Callback-Cookie nennen `https://webradio-weld.vercel.app`. Die Vercel-Variable `NEXTAUTH_URL` muss dennoch auf diesen Wert geprüft/gesetzt und mit einem vollständigen Login-/Logout-/Session-Test bestätigt werden; die lokale Env-Kopie ist veraltet.
2. **B2 SMTP – vorbereitet, nicht verifiziert:** Variablen, TLS-Anforderungen, Aktivierungsschalter und Testablauf stehen in `docs/EMAIL_SETUP.md`. Ohne echte Zugangsdaten wurde keine Zustellung geprüft; `EMAIL_DELIVERY_ENABLED` bleibt bis dahin wirkungslos.
3. **B3 Abhängigkeiten – erledigt:** `nodemailer` 10.6.1 mit NextAuth-Override; `next-auth` und `zod` waren bereits aktuell; `npm audit --omit=dev` → 0; Typecheck, Tests und Build grün.
4. **B4 Security-Header – erledigt, Deployment offen:** CSP, `X-Frame-Options`, `Referrer-Policy` und `Permissions-Policy` sind global in `next.config.ts` gesetzt und im lokalen Produktions-Build auf Redirect-, API- und statischen Antworten geprüft.

### Freigabe der Migration (nach ausdrücklicher Zustimmung)

1. Plattform-Backup in Prisma Postgres prüfen (Liste und Restore-Zugriff), zusätzlich das verifizierte Prüf-Backup bereithalten.
2. Wartungsfenster mit geringem Traffic wählen.
3. Migration mit der Produktions-`DIRECT_URL` ausführen:
   ```bash
   npm run prisma:contract:emit
   npm run db:migrate
   npm run db:verify -- --strict
   ```
4. Erst danach die Anwendung deployen; die neuen Routen sind derzeit noch 404.
5. Smoke-Test: `/api/health`, `/api/ready`, `/de/radio-stations`, Detailseite, Login, Adminbereich, eine Testeinreichung.
6. Bei Fehlern: Anwendung zurückrollen und Datenbank aus dem Plattform-Backup wiederherstellen. Die neuen Tabellen sind leer; ein Rückbau ist ohne Datenverlust möglich.

**Bis zu dieser Freigabe bleibt die Produktionsdatenbank unverändert.**

---

## 9. Nachweise und Artefakte

| Artefakt | Ort |
| --- | --- |
| Backup (verschlüsselt) | `.acceptance/backups/webradio-production-20261129.dump.enc` |
| Backup-Schlüssel | `.acceptance/backups/webradio-production-20261129.key` (separat/offsite aufbewahren; Windows-ACL prüfen) |
| Backup-Prüfliste | `.acceptance/backups/restore-list.txt` |
| Restore-Protokoll | `.acceptance/backups/restore4.log` |
| Zeilenzahl-/Prüfsummenvergleich | `.acceptance/backups/*-counts*.txt`, `*-checksums*.txt` |
| Migrationsstatus Produktion | `.acceptance/backups/` bzw. `npm run db:status` mit Produktions-`DIRECT_URL` |
| Fehlerbeleg alte Migration | `.acceptance/backups/migrate-broken.log` |
| Erfolgsbeleg korrigierte Migration | `.acceptance/backups/migrate-fixed.log`, `verify-fixed.log` |
| Frische-Datenbank-Test | `.acceptance/backups/migrate-fresh.log`, `verify-fresh.log` |
| Sicherheitsaudit | `.acceptance/backups/audit-prod.json` |

Alle genannten Dateien liegen in einem git-ignorierten Verzeichnis und sind nicht Teil des Repository-Inhalts.

---

## 10. Status

- Produktionsdatenbank: **unverändert**, Stand `763e3b57…`.
- Vorbereitete Migration: **korrigiert, geprüft, 1 pending**.
- Produktions-Backup: **erstellt und erfolgreich wiederhergestellt** (Anwendungsdaten und Historie vollständig; Plattform-Extension ausgenommen).
- Deployment: **nicht durchgeführt**.
- Commits/Push/Merge: **nicht durchgeführt**.
- Nächster Schritt: ausdrückliche Freigabe für Migration und Veröffentlichung; vor dem Launch B1 in Vercel bestätigen und B2 mit einer echten Testmail abschließen.

---

## Nachtrag: Release am 29.11.2026

Die zuvor offenen Blocker sind wie folgt abgeschlossen:

| Blocker | Status |
| --- | --- |
| B1 Auth-Origin | **bestätigt.** `/api/auth/providers` meldet `signinUrl`/`callbackUrl` auf `https://webradio-weld.vercel.app`; CSRF-Endpunkt 200; Anmeldung mit ungültigen Daten 401 `CredentialsSignin` ohne Session. Ein *erfolgreicher* Login wurde mangels Zugangsdaten nicht getestet. |
| B2 SMTP | **offen.** Keine `EMAIL_*`-Variablen in Produktion, `EMAIL_DELIVERY_ENABLED` nicht gesetzt; Zustellung bleibt pausiert. Keine Testmail. |
| B3 Abhängigkeiten | **erledigt.** `npm audit --omit=dev`: 0 Schwachstellen; `nodemailer ^10.6.1` mit Override; Lockfile unverändert konsistent. |
| B4 Security-Header | **erledigt und live bestätigt.** CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` auf HTML- und API-Antworten; HSTS `max-age=63072000; includeSubDomains; preload`. |

### Durchführung

| Schritt | Ergebnis |
| --- | --- |
| Migration `20261129T1306_etherpiraten_station_directory` | angewendet, 42 additive Operationen |
| Marker | `763e3b57bc99…` → `3b0153f89753…` |
| Ledger | 18 → 19 Einträge |
| `db verify --strict` | „Database marker and schema match contract“ |
| Backup vor Migration | `.acceptance/backups/webradio-production-20261129.dump.enc`, entschlüsselt SHA-256 `a27dbf0f…` (deckungsgleich mit dem dokumentierten Wert) |
| Deployment | `webradio-qybvwpcmp-ramonoltmann-3017s-projects.vercel.app`, Alias `https://webradio-weld.vercel.app` |
| Preflight | 26/26 Checks, Exit 0 |
| Datenintegrität | keine Tabelle verloren; 8 neue Tabellen leer; keine `CustomLink`-Duplikate; nur `RateLimitBucket` durch eigene Requests von 64 auf 65 |

### Verbleibende Einschränkungen

- Keine SMTP-Zugangsdaten, kein echter Mailversand.
- Kein erfolgreicher Login getestet (keine Produktions-Zugangsdaten).
- Unbekannter Sender-Slug: HTTP 200 mit 404-Oberfläche und `noindex` (Soft-404).
- Integrationssuite lokal nicht ausführbar (kein PostgreSQL auf `127.0.0.1:5432`).
- Der Release-Branch ist nicht gepusht; produziert wurde per Vercel-CLI aus dem lokalen Commit `9f60a66`.

**Gesamtstatus:** RELEASE TEILWEISE ERFOLGREICH – Deployment, Migration, Header und öffentliche Abnahme sind grün; Mailversand und ein echter Login bleiben unverifiziert.
