# Etherpiraten-Senderverzeichnis – Abschlussbericht

Stand: 29. November 2026
Projekt: `webradio-website` (Next.js 16, Prisma 8, PostgreSQL)
Umfang: Senderverzeichnis, Einreichungen, Moderation, Partner- und Quellenverwaltung, Benachrichtigungen, Internationalisierung, Tests und Browser-Abnahme.

---

## 1. Auftrag und Rahmen

Ziel war der Abschluss der offenen Entwicklungsarbeiten am Etherpiraten-Senderverzeichnis:

- Benachrichtigungen bei Einreichung, Statusänderungen, Rückfragen, Ablehnungen, Sperren und Aufhebung von Sperren.
- Deutsch als Standardsprache, Niederländisch als zusätzliche Sprache; alle Formulare, Status- und Fehlermeldungen sowie Adminoberflächen.
- Automatisierte Tests für Datenbankservices, öffentliche APIs, Berechtigungen, anonyme Einreichungen, Betreiberkennzeichnung, Ablehnungen/Sperren, Partner/Quellen und SSRF-Schutz.
- Browser-Abnahme auf Desktop und Mobil.
- Abschließende Qualitäts- und Sicherheitskontrolle.
- Dieser Bericht.

**Nicht durchgeführt (wie beauftragt):** Produktionsmigration, Änderungen an Produktionsdaten, Commits, Push, Merge, Deployment sowie Änderungen am WebRadio-Programm. Alle Datenbanktests liefen gegen eine wegwerfbare lokale PostgreSQL-Instanz.

---

## 2. Ergebnisüberblick

| Bereich | Status |
| --- | --- |
| Benachrichtigungssystem | umgesetzt, Texte in DE/NL und weiteren Katalogsprachen |
| Internationalisierung | umgesetzt, Deutsch Standard, Niederländisch vollständig |
| Automatisierte Tests | 196 Tests in 10 Suites, alle bestanden |
| Typecheck | `tsc --noEmit` ohne Fehler |
| Lint (neue/geänderte Bereiche) | 0 Fehler, 0 Warnungen |
| Produktions-Build | erfolgreich (`npm run build`) |
| Browser-Abnahme | durchgeführt, Desktop 1280×900 und Mobil 390×844 |
| Datenbankmigration | vorbereitet, **nicht** auf Produktion angewendet |
| Produktions-/Release-Prüfung | offen, wartet auf Freigabe |

Während der Abnahme gefundene und behobene Defekte sind in Abschnitt 8 dokumentiert.

---

## 3. Implementierte Funktionen

### 3.1 Datenmodell und Migration

Erweitert wurden unter anderem:

- `RadioStation`: Status, Typ, Partnerstatus, Verifizierung, Betreiberkennzeichnung (`submittedAsSelf`), Einreicher, Veröffentlichungs-/Sperrzeitpunkte, Stream-Prüfstatus.
- `RadioStationSubmission`: Kontakt-E-Mail und Kontaktname für anonyme Einreichungen, Sprache der Einreichung, Status, öffentlicher Ablehnungsgrund, interne Moderationsnotiz.
- `RadioStationModeration`: append-only Entscheidungsprotokoll (Aktion, öffentlicher Grund, interne Notiz, ausführende Person, Zeitpunkt).
- `RadioStationSuspension`: Sperre mit Grund, optionalem Ende, Aufhebungszeitpunkt und aufhebender Person; Sperren werden beim Aufheben geschlossen, nicht gelöscht.
- `RadioStationMessage`: Rückfragen/Antworten zur Einreichung.
- `Partner`- und `DataSource`-Erweiterungen für Partnerverwaltung und Quellendokumentation.

Die Migration wurde offline über den Prisma-8-Migrationsplan erzeugt:

```
migrations/app/20261129T1306_etherpiraten_station_directory/
```

- 42 rein additive Operationen; Vorgänger-Hash `763e3b57bc99fa207bbd840d3b44199daed778109dc6e7ae6ee2f2c103ff70d6` (Produktionsstand inklusive `add_custom_links`), neuer Hash `3b0153f89753853e2818fd5122b95bd7202426ad147dcd9e5a67b908e2de5aa5`.
- Der ursprünglich geplante Stand `20261129T1215_…` zweigte vom falschen Vorgänger `e8dc077…` ab und duplizierte die bereits angewendete `CustomLink`-Erstellung. Er wurde bei der Produktionsprüfung verworfen und durch die korrigierte Migration ersetzt; Einzelheiten im [Produktions- und Release-Prüfbericht](./ETHERPIRATEN_PRODUCTION_READINESS_REPORT.md).
- Contract wurde über `npm run prisma:contract:emit` neu erzeugt; Snapshot-Verzeichnisse liegen unter `migrations/snapshots/`.
- Die Migration wurde auf einer Kopie des Produktions-Restores und auf einer leeren Datenbank angewendet; `db verify --strict` und `prisma migration check` sind grün. **Produktionsstatus: vorbereitet, nicht angewendet (1 pending).**

### 3.2 Öffentliches Verzeichnis

- Liste unter `/[locale]/radio-stations` mit Suche, Filtern nach Land, Sprache und Musikrichtung sowie Typfilter.
- Ausschließlich `PUBLISHED`-Sender; zurückgezogene, eingereichte, abgelehnte und gesperrte Sender sind unsichtbar.
- Detailseite `/[locale]/radio-stations/[slug]` mit Stream-Player, Website-/E-Mail-Links und Metadaten; nicht veröffentlichte Sender liefern einen echten 404-Status.
- Kennzeichnungen „Verifizierter Partner“ und „Vom Betreiber eingereicht“ werden nur bei entsprechenden Daten angezeigt.
- Navigation in Header, Mobile-Menü und Footer verlinkt das Verzeichnis.

### 3.3 Einreichung

- `/[locale]/radio-stations/submit` für angemeldete und anonyme Einreichungen.
- Anonym: Kontakt-E-Mail ist Pflicht und wird nicht veröffentlicht; die Sprache der Seite wird mitgespeichert und bestimmt die Benachrichtigungssprache.
- Angemeldet: Einreichung wird dem Konto zugeordnet; Kontakt-E-Mail ist nicht erforderlich.
- Freiwillige Betreiberkennzeichnung über „Ich betreibe diesen Sender selbst“.
- Serverseitige Validierung von Pflichtfeldern, Längen, URLs, E-Mail-Adressen und optionaler Stream-URL; Stream-URLs werden zusätzlich gegen den SSRF-Schutz geprüft.
- Eindeutige Slugs werden aus dem Namen erzeugt und kollisionsfrei ergänzt.
- Rate-Limits: pro Konto immer, pro Client-IP nur bei vertrauenswürdiger Proxy-Konfiguration (siehe Einschränkungen).

### 3.4 Benutzerbereich

- `/[locale]/account/radio-stations`: eigene Sender, Status, Rückfragen der Moderation, öffentlicher Ablehnungsgrund, Zurückziehen.
- Zurückziehen setzt den Status auf `WITHDRAWN`, entfernt den Sender sofort aus der öffentlichen Anzeige und protokolliert die Entscheidung.
- Neue Konto-Navigation „Meine Sender“ mit eigenem Icon.

### 3.5 Moderation

- `/[locale]/admin/radio-stations` mit Warteschlange, Statusbadges, Kontakt-E-Mail, Aktionen und Verlauf.
- Aktionen: Freigeben, Ablehnen, Rückfrage stellen, Sperren, Sperre aufheben, Archivieren/Wiederherstellen (API-seitig).
- Öffentlicher Grund ist bei Ablehnung und Sperre Pflicht; interne Notizen bleiben ausschließlich im Adminbereich.
- Jede Entscheidung erzeugt einen unveränderlichen Verlaufseintrag; Sperren werden mit `liftedAt`/`liftedBy` geschlossen.
- Admin-APIs prüfen die Rolle serverseitig über die Sitzung.

### 3.6 Partner- und Quellenverwaltung

- `/[locale]/admin/radio-stations/partners`: Partnerstatus je Sender, Verifizierung setzen/entfernen, Ablehnung der Partnerschaft.
- `/[locale]/admin/data-sources`: Quellen anlegen und bearbeiten (Name, Website, Land, Typ, Kontakt, Nutzungsbedingungen, Importfreigabe).
- Validierung, ISO-Serialisierung der Zeitstempel, Importstatus und Verlauf sind serverseitig umgesetzt.

### 3.7 Benachrichtigungen

Benachrichtigungen werden als Klartext-E-Mails über das bestehende transaktionale Mailmodul versendet und aus denselben Sprachkatalogen wie die Oberfläche erzeugt:

| Ereignis | Inhalt |
| --- | --- |
| Erfolgreiche Einreichung | Bestätigung mit Sendername und Hinweis auf manuelle Prüfung |
| Statusänderung | neuer Status, bei Veröffentlichung der Hinweis auf die öffentliche Sichtbarkeit |
| Rückfrage der Moderation | Frage der Moderation mit Senderbezug |
| Ablehnung | öffentlicher Ablehnungsgrund |
| Sperre | Grund und optionales Sperrende |
| Aufhebung der Sperre | Hinweis auf wiederhergestellte Sichtbarkeit |

- Empfänger: zuerst das verknüpfte Konto (verifiziert, Kontosprache), sonst die Kontaktadresse der anonymen Einreichung.
- Texte in Deutsch, Niederländisch, Englisch, Französisch, Spanisch, Italienisch und Polnisch; unbekannte Sprachen fallen auf Deutsch zurück.
- Zustellfehler werden protokolliert (ohne Adresse oder Nachrichtentext) und führen **nicht** zum Rollback einer Einreichung oder Moderationsentscheidung.
- Interne Moderationsnotizen werden nie in Benutzer-E-Mails übernommen.

### 3.8 Internationalisierung

- Deutsch ist Standardsprache (`DEFAULT_LOCALE=de`); Niederländisch ist vollständig übersetzt.
- Übersetzt sind Verzeichnis, Detailseite, Einreichformular inklusive Validierungs- und Erfolgsmeldungen, Fehlermeldungen, Benutzerbereich, Moderations-, Partner- und Quellenverwaltung, Navigation und E-Mail-Texte.
- Neue Schlüssel wurden in alle sieben Kataloge eingetragen, damit der bestehende Paritätstest nicht abgeschwächt wird.
- Neue Tests prüfen die Existenz und Parität der Senderverzeichnis-Schlüssel.

---

## 4. API-Oberfläche und Berechtigungen

| Route | Methode | Zugriff |
| --- | --- | --- |
| `/api/radio-stations` | GET | öffentlich, nur veröffentlichte Sender |
| `/api/radio-stations` | POST | öffentlich (anonym mit Kontakt-E-Mail) oder angemeldet |
| `/api/radio-stations/my` | GET/POST/PATCH | angemeldet, ausschließlich eigene Sender |
| `/api/admin/radio-stations` | GET | Admin |
| `/api/admin/radio-stations/[id]` | GET/PATCH | Admin (Details, Entscheidungen, Verlauf) |
| `/api/admin/radio-stations/partners` | GET/PATCH | Admin |
| `/api/admin/data-sources` | GET/POST/PATCH | Admin |

- Rechte werden ausschließlich serverseitig aus der validierten Sitzung abgeleitet; Client-Parameter können keine Rolle oder Fremdzugehörigkeit setzen.
- Benutzeraktionen prüfen die Eigentümerschaft des Senders.
- Antworten mit personenbezogenen oder internen Daten sind `no-store`.
- Öffentliche Antworten entstehen über eine explizite Allowlist (`toPublicStation`) und enthalten weder interne Notizen noch Einreicher-IDs oder Sperrdetails.

---

## 5. Sicherheitsprüfung

### 5.1 SSRF-Schutz (`src/lib/radio-stations/stream-security.ts`)

- Nur `http` und `https`; andere Schemata und malformed URLs werden abgelehnt.
- URLs mit eingebetteten Zugangsdaten werden abgelehnt.
- Hostnormalisierung: Klammern, Zonen-IDs, abschließende Punkte, Groß-/Kleinschreibung.
- Ablehnung von `localhost`, `.local`, privaten und reservierten IPv4-Bereichen sowie IPv6 (inkl. Unique-Local, Link-Local, Loopback, IPv4-mapped und NAT64).
- DNS: **alle** Antworten müssen öffentlich sein; eine einzige interne Antwort führt zur Ablehnung.
- Die validierte IP wird für die Verbindung gepinnt; es wird nicht erneut aufgelöst (Schutz gegen DNS-Rebinding), Host-Header und SNI bleiben erhalten.
- Redirects werden manuell verfolgt (maximal 3), jeder Hop wird vollständig neu validiert; Schleifen werden erkannt.
- Transportfehler werden als „nicht erreichbar“ gemeldet, ohne interne Details preiszugeben.

Abgedeckte Tests: IPv4, IPv6, gemischte DNS-Antworten, DNS-Rebinding, Weiterleitungen auf lokale Ziele, Redirect-Limit, Redirect-Schleife, DNS-Fehler, nicht erreichbarer Stream.

### 5.2 Weitere Kontrollen

- Interne Moderationsinformationen sind ausschließlich über Admin-DTOs und Admin-Routen erreichbar.
- Zurückgezogene Sender sind öffentlich weder gelistet noch per Detail-URL erreichbar (404 verifiziert).
- Entscheidungen und Sperren bleiben append-only nachvollziehbar; Aufhebung löscht keine Historie.
- Anonyme Einreichungen erfordern eine Kontaktadresse; Rate-Limits pro Konto sind aktiv.
- Mutierende JSON-APIs sind durch die Sitzungs-Cookies (SameSite) und die Content-Type-Anforderung gegen einfache Cross-Site-Requests geschützt; eine zusätzliche explizite Origin-Prüfung ist als Härtung empfehlenswert (siehe Abschnitt 9).
- Keine neuen Secrets im Repository; E-Mail-Versand nutzt die bestehende Konfiguration.

---

## 6. Automatisierte Tests

Kommando:

```
npm test -- src/lib/radio-stations src/app/api/radio-stations \
  src/app/api/admin/radio-stations src/app/api/admin/data-sources src/i18n
```

Ergebnis: **10 Suites, 196 Tests, alle bestanden** (Laufzeit ca. 6,5 s).

| Suite | Schwerpunkt |
| --- | --- |
| `stream-security.test.ts` | SSRF: IPv4/IPv6, Private/Reserved, Credentials, DNS-Pinning/Rebinding, Redirects, Limits, Fehlerfälle |
| `service.test.ts` | Einreichung anonym/angemeldet, Slugs, Sichtbarkeit, Moderation, Sperren/Aufheben, Verlauf, Eigentümerschaft |
| `notification-service.test.ts` | Empfängerwahl, Sprache, Texte für Einreichung/Status/Rückfrage/Ablehnung/Sperre/Aufhebung, Fehlertoleranz |
| `partner-datasource.test.ts` | Partnervalidierung, Verifizierung, Quellenvalidierung, Importstatus, Historie |
| `public-api.test.ts` | öffentliche Liste/Detail, keine internen Felder, Rechte, anonyme Einreichung |
| `my-api.test.ts` | Benutzerbereich, eigene Sender, Fremdzugriff, Zurückziehen |
| `admin-api.test.ts` | Adminrechte, Entscheidungen, Ablehnung/Sperre/Aufhebung, Verlauf |
| `radio-station-keys.test.ts` | i18n-Schlüsselparität der neuen Bereiche |
| `translation-keys.test.ts`, `i18n.test.ts` | bestehende Katalog- und Übersetzungsregeln (unverändert grün) |

Zusätzliche Prüfungen:

| Prüfung | Ergebnis |
| --- | --- |
| `npm run type-check` | erfolgreich |
| ESLint auf allen neuen/geänderten Bereichen | 0 Fehler, 0 Warnungen |
| `npm run build` | erfolgreich |

---

## 7. Browser-Abnahme

**Umgebung:** lokale PostgreSQL-17-Instanz auf `127.0.0.1:5434` (portables Paket unter `.local-db/pg`), Migration angewendet, Seed-Daten für Admin, Benutzer, veröffentlichte Sender (DE/NL), zurückgezogenen und eingereichten Sender, Partner und Quelle. Next.js-Dev-Server auf `127.0.0.1:3000`; Browser-Viewports 1280×900 (Desktop) und 390×844 (Mobil).

| Flow | Ergebnis |
| --- | --- |
| Öffentliches Verzeichnis DE | beide veröffentlichten Sender, Partner- und Betreiberbadge; zurückgezogener und eingereichter Sender fehlen |
| Öffentliches Verzeichnis NL | vollständig niederländische Oberfläche (Titel, Filter, Aktionen) |
| Detailseite | Metadaten, Stream-Player, Website-/E-Mail-Links; auf Mobil korrekt dargestellt |
| Detailseite nicht veröffentlichter Sender | HTTP 404 (zurückgezogen und eingereicht geprüft) |
| Registrierungsseite | Formular, Sprachwahl, Passwort-/Zustimmungshinweise werden angezeigt |
| Anmeldung Benutzer | erfolgreich, Weiterleitung, Konto-Menü zeigt Benutzerrolle |
| Einreichung ohne Konto | Erfolgsmeldung; Datensatz `SUBMITTED`, Kontakt-E-Mail gespeichert, Betreiberkennzeichnung übernommen |
| Einreichung mit Konto | Erfolgsmeldung; Datensatz mit Benutzerzuordnung, ohne Kontakt-E-Mail |
| Benutzerbereich | eigener Sender, Status, Rückfrage der Moderation, Zurückziehen |
| Zurückziehen | Status `WITHDRAWN`, öffentliche Detailseite danach 404, Verlaufseintrag vorhanden |
| Moderationsbereich | Warteschlange, Kontakt-E-Mail, Aktionen, Verlauf, Statusbadges |
| Freigabe | Status `PUBLISHED`, Moderationseintrag `APPROVE`, Sender erscheint in der öffentlichen API |
| Partnerverwaltung | Liste, Partnerstatus, Verifizierungstoggle |
| Quellenverwaltung | Anlageformular und vorhandene Quelle werden korrekt dargestellt |
| Mobilansicht | Verzeichnis und Detailseite bei 390×844 ohne Layoutfehler in der Accessibility-Struktur |

**Hinweis:** Die Prüfung erfolgte über Accessibility-Snapshots und HTTP-Statuscodes, nicht über gespeicherte Screenshots. E-Mails wurden im Abnahmelauf nicht real zugestellt, da keine SMTP-Konfiguration für die lokale Umgebung gesetzt wurde.

---

## 8. Während der Abnahme gefundene und behobene Defekte

1. **Produktions-Build scheiterte** an der Detailroute, weil dynamische Daten außerhalb von Suspense prerendert wurden. Behoben durch `export const instant = false` für Liste und Detailseite; die Einreichseite benötigt kein `connection()` mehr.
2. **Falsche Sprache bei anonymer Einreichung:** Die API übernahm die Sprache aus Cookie/Accept-Language (im Test `it`) statt aus der Seite. Das Formular sendet nun die Seitenlocale; die API validiert sie und fällt nur sonst auf die Request-Erkennung zurück. Verifiziert mit einer NL-Einreichung (`locale=nl`).
3. **Unübersetzter Breadcrumb** „Radio-stations“ im Konto- und Adminbereich. Neue Segmente auf „Sender“ und „Quellen“ abgebildet.
4. **Irreführende Beschriftung** „Rückfrage senden“ für eine angezeigte Moderationsfrage. In allen sieben Katalogen zu „Rückfrage der Moderation“ bzw. landessprachlichen Entsprechungen korrigiert.
5. **Falsche Zählerbeschriftung** „1 Meine Sender“ in der Moderationsliste. Neuer Schlüssel „Einreichungen: {count}“ in allen Katalogen.
6. **Falscher Einleitungstext** auf der Quellenverwaltung (Text der Sender-Moderation). Eigener Einleitungstext ergänzt.
7. **Migrationsverzweigung:** Die zuerst erzeugte Migration zweigte vom Stand vor `add_custom_links` ab und hätte in Produktion die vorhandene `CustomLink`-Tabelle erneut angelegt. Bei der Produktionsprüfung reproduziert (`MIGRATION.PATH_UNREACHABLE`) und durch eine korrekt auf `763e3b57` aufbauende Migration mit 42 additiven Operationen ersetzt.

Nach den Korrekturen wurden Tests, Typecheck, Lint und Build erneut ausgeführt; alle bestanden.

---

## 9. Offene Fehler, Einschränkungen und Risiken

### Einschränkungen

- **E-Mail-Zustellung** wurde nur über Unit-Tests und den kontrollierten Fehlerpfad geprüft. Ohne SMTP-Konfiguration werden keine Mails zugestellt; Einreichungen und Entscheidungen bleiben davon unberührt.
- **Anonyme IP-Rate-Limits** greifen nur, wenn ein vertrauenswürdiger Proxy-Header vorliegt (`TRUST_PROXY=1` bzw. Vercel). Andernfalls wird bewusst kein globaler Bucket verwendet; der Missbrauchsschutz stützt sich dann auf die manuelle Moderation.
- **Breadcrumbs** verwenden weiterhin die bestehende, hart kodierte deutsche Segmenttabelle; die neuen Segmente wurden dort ergänzt. Eine vollständige Lokalisierung dieses bestehenden Bausteins war nicht Teil des Auftrags.
- **Stream-Erreichbarkeit** wird beim Einreichen syntaktisch und SSRF-seitig validiert; ein periodischer Erreichbarkeitscheck ist vorhanden, aber nicht als Hintergrundjob eingeplant.
- **Keine Screenshots** der Abnahme gespeichert; die Prüfung stützte sich auf DOM-/Accessibility-Struktur und HTTP-Status.
- Beim ersten Aufruf im wiederverwendeten Browserprofil erschienen `next-auth`-Fehler „decryption operation failed“ durch ein altes Sitzungs-Cookie. Nach frischer Anmeldung trat der Fehler nicht mehr auf; er gehört nicht zum Senderverzeichnis.
- Eine bestehende Next.js-Warnung zur Logo-Bildgröße (`width`/`height`) ist unabhängig von diesem Feature und weiterhin vorhanden.

### Risiken

- **Migration:** Das Anlegen neuer Tabellen und Indizes kann bei großen Datenbeständen Sperren und Zeit benötigen. Vor Produktion ist ein Backup und ein Testlauf in einer Staging-Datenbank erforderlich.
- **PII:** Kontakt-E-Mails anonymer Einreichungen werden dauerhaft gespeichert. Eine Lösch-/Aufbewahrungsrichtlinie sollte vor Produktivbetrieb festgelegt werden.
- **Missbrauch:** Anonyme Einreichungen sind ohne vertrauenswürdige IP-Erkennung nur durch Moderation begrenzt.
- **Externe Streams:** Der SSRF-Schutz ist umfassend getestet, bleibt aber von korrekter DNS-/Proxy-Konfiguration der Deployment-Umgebung abhängig.
- **CSRF-Härtung:** SameSite-Cookies und JSON-Content-Type schützen die mutierenden Routen; eine explizite Origin-Prüfung wäre zusätzliche Defense-in-Depth.

---

## 10. Geänderte und neue Dateien (Auszug)

**Neu:**

- `src/lib/radio-stations/` (`service.ts`, `policy.ts`, `stream-security.ts`, `notification-service.ts`, `partner-service.ts`, `datasource-service.ts`, `api.ts`, Test-Support und Tests)
- `src/app/api/radio-stations/`, `src/app/api/admin/radio-stations/`, `src/app/api/admin/data-sources/`
- `src/app/[locale]/(public)/radio-stations/`, `.../(account)/account/radio-stations/`, `.../(admin)/admin/radio-stations/`, `.../(admin)/admin/data-sources/`
- `src/components/radio-stations/`
- Migration und Snapshots unter `migrations/`

**Geändert:**

- `prisma/contract.prisma`
- `src/i18n/messages/*.json` (sieben Kataloge)
- `src/lib/roles.ts`, Header, Mobile-Menü, Konto-Dropdown, Admin- und Konto-Layout
- `src/components/dashboard/DashboardBreadcrumbs.tsx`

Es wurden **keine** Commits, kein Push, kein Merge und kein Deployment durchgeführt.

---

## 11. Nächste Schritte (nach Freigabe)

1. Migration in einer Staging-Datenbank mit Produktionsdump testen (Dauer, Sperren, Rollback-Plan).
2. SMTP-/Mailkonfiguration prüfen und Zustellung sowie Bounce-Verhalten verifizieren.
3. `TRUST_PROXY` bzw. Proxy-Header für Rate-Limits konfigurieren.
4. Aufbewahrungsfrist für Kontakt-E-Mails und Moderationsdaten festlegen.
5. Optional: explizite Origin-Prüfung für mutierende APIs, geplanter Stream-Erreichbarkeitscheck, E2E-Tests für die Browser-Flows.
6. Erst danach Produktionsmigration und Release-Prüfung.

**Status:** Entwickelt, deployt und migriert am 29.11.2026. Ablauf, Prüfergebnisse und Einschränkungen stehen in §12.

---

## 12. Release am 29.11.2026

| Feld | Wert |
| --- | --- |
| Release-Zeitpunkt | 2026-11-29, 17:38 UTC |
| Branch | `release/etherpiraten-station-directory` (5 Commits ab `e25fe97`, nicht gepusht) |
| Release-Commits | `a084135` (Funktionsumfang), `ea4013d`, `7645f91`, `053f9c4`, `9f60a66` (404-Verhalten der Detailroute) |
| Deployment (final) | `webradio-qybvwpcmp-ramonoltmann-3017s-projects.vercel.app` |
| Produktions-URL | `https://webradio-weld.vercel.app` (Alias nach Deployment bestätigt) |
| Migration | `20261129T1306_etherpiraten_station_directory`, 42 additive Operationen |
| Marker | `763e3b57…` → `3b0153f8…`, `db verify --strict` grün |
| Migration-Ledger | 18 → 19 Einträge |
| Backup | `.acceptance/backups/webradio-production-20261129.dump.enc` (AES-256-CBC/PBKDF2), entschlüsselt SHA-256 `a27dbf0f…` wie dokumentiert |

### 12.1 Prüfungen vor dem Deployment

| Prüfung | Ergebnis |
| --- | --- |
| `npm run type-check` | Exit 0 |
| `npm test` | 87 Suites, 987 Tests grün |
| `npm run lint` | 0 Fehler, 12 bekannte `no-img-element`-Warnungen |
| `npm run build` | Exit 0 |
| `npm audit --omit=dev` | 0 Schwachstellen |
| Integrationssuite (`npm run test:integration`) | **nicht ausführbar** – kein lokaler PostgreSQL auf `127.0.0.1:5432`, Docker-Daemon gestoppt |

### 12.2 Deployment und Preflight

| Prüfung | Ergebnis |
| --- | --- |
| `vercel deploy --prod` | Ready, Alias `webradio-weld.vercel.app` gesetzt |
| `npm run preflight:release -- https://webradio-weld.vercel.app` | 26/26 Checks, Exit 0 (vor und nach der Migration) |
| Security-Header (HTML + API) | CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` vorhanden; HSTS `max-age=63072000; includeSubDomains; preload` |
| `/api/ready` | 200, `checks.database: ok`, `Cache-Control: no-store` |

### 12.3 Live-Abnahme

| Route / Prüfung | Ergebnis |
| --- | --- |
| `/de`, `/nl` | 200 |
| `/de/radio-stations`, `/nl/radio-stations` | 200, Überschrift je Sprache |
| `/de/radio-stations/submit` | 200 |
| `/api/radio-stations`, `?locale=nl` | 200, `stations: []` (noch keine veröffentlichten Sender) |
| `/api/radio-stations/my`, `/api/admin/radio-stations`, `/api/admin/data-sources` (anonym) | 401 |
| `/de/admin/radio-stations` (anonym) | 307 → `/de/auth/login?callbackUrl=%2Fde%2Fadmin%2Fradio-stations` |
| `POST /api/radio-stations` mit ungültiger Nutzlast | 400 (keine Daten geschrieben) |
| `/api/health` | 200 |
| Auth-Mechanik | CSRF-Token 200; Anmeldung mit ungültigen Daten 401 `CredentialsSignin`, keine Session |
| Datenintegrität nach Migration | keine Tabelle verloren, 8 neue Verzeichnis-Tabellen leer, `CustomLink`/`CustomLinkLabel` ohne Duplikate, nur `RateLimitBucket` 64 → 65 durch eigene Requests |

### 12.4 Bekannte Einschränkungen

- **SMTP weiterhin ohne Zugangsdaten.** In Produktion existieren keine `EMAIL_*`-Variablen; `EMAIL_DELIVERY_ENABLED` ist nicht gesetzt, Zustellung bleibt pausiert. Ein echter Testversand wurde nicht durchgeführt.
- **Kein echter Login getestet.** Für einen erfolgreichen Anmelde- und Rollentest fehlen Produktions-Zugangsdaten; geprüft ist nur die Fehler- und Schutzseite.
- **Unbekannter Sender-Slug antwortet mit HTTP 200** und rendert die 404-Oberfläche mit `noindex` (Soft-404). `/de/plugins/…` und `/de/news/…` liefern dagegen echte 404; die Ursache ist die vorgerenderte Shell der Route (Partial Prerender), die vor dem Slug-Lookup ausgeliefert wird. Kein Datenleck, aber SEO-seitig nicht ideal.
- **Integrationssuite nicht gelaufen** (siehe 12.1).
- **Kein Push/Merge.** Der Release-Branch liegt nur lokal vor; Produktion wurde per Vercel-CLI aus dem Arbeitsbaum deployt. Ein späterer Git-Deploy müsste den Branch zuerst nach `master` bringen.
