# Phase 3E – Legal & Production Configuration Report

**Datum:** 2027-01-02 (UTC)
**Repository:** `HobbyScripter/webradio-website`
**Branch:** `feature/phase1b-rbac` → `master` (PR #14)
**Basis-Commit dieses Berichts:** `f53cbdcefbb14c8ebb9dadacb261feb2239ba943`; Audit-Fix `4c36e30d7877ee93f431a81cd84365f8d25a7384`; Test-Isolation `e416bae989f1815c6df43940a0eee638ac0fa051`; finaler Dokumentations-Commit (Doku-only, PR-Head) in §9/§11 nachgewiesen.
**Geltung:** Technische Bestandsaufnahme und Korrekturen. Keine Rechtsberatung, keine rechtliche Freigabe, keine Veröffentlichung von Rechtstexten, keine Änderung von Produktionsvariablen oder -daten.

## Statusübersicht

| Bereich | Status | Kurzbegründung |
| --- | --- | --- |
| 3E.1 Rechtstexte prüfen | **FAIL** (veröffentlichte Datenbanktexte) / **PASS** (Befunderhebung) | `DATENSCHUTZ` v1 ist veröffentlicht, enthält 18 Platzhalter-Vorkommen (16 Muster) und die falsche Angabe `Verantwortlicher: vercel.com` / `Kontakt: Nicht vorhanden`. |
| 3E.1 Korrigierte Entwürfe | **PASS** (technisch) / **BLOCKED** (Veröffentlichung, G-07) | Drei Entwürfe unter `docs/legal-drafts/` erzeugt; Platzhalter blockieren eine Veröffentlichung. Keine automatische Veröffentlichung. |
| 3E.2 Datenschutz/Analytics-Abgleich | **PASS** (Abgleich und Codekorrekturen) / **BLOCKED** (rechtliche Bewertung) | Tatsächliche Verarbeitung dokumentiert, Vorlage korrigiert, Löschung abgelaufener Auth-/Rate-Limit-Daten ergänzt. Offene Rechtsfragen dokumentiert. |
| 3E.3 Sieben Sprachen | **PASS** (technisch, Tests) | 7 Locales getestet; keine maschinell übersetzten Rechtstexte veröffentlicht; Sprachhinweis-Logik korrigiert/getestet. Live-Deployment zeigte alten Stand ohne Hinweis. |
| 3E.4 `LEGAL_*`-Konfiguration | **FAIL** (Production: 0/21 gesetzt) / **BLOCKED** (Werte) | Alle 21 Variablen dokumentiert (15 Pflicht, 5 optional; `LEGAL_MAIL_PROVIDER` nur bei aktivem E-Mail-Versand pflichtig); keine Werte erfunden; Vorlage und Admin-Workflow verlangen Pflichtangaben. |
| 3E.5 Vercel | **PASS** (read-only Präsenzprüfung) / **BLOCKED** (Änderungen) | 17 Variablen in Production vorhanden; `LEGAL_*` und E-Mail-Variablen fehlen; keine Produktionsvariable geändert. Lokale `.env.vercel.production` sicher korrigiert (ignoriert). |
| 3E.6 Restore-Testdatenbank | **PASS** (Prüfung) / **BLOCKED** (Löschung) | `phase3c-restore-test` enthält Kopie produktiver Daten; Optionen A/B dokumentiert; nichts gelöscht. |
| Fokussierte lokale Prüfungen | **PASS** | 134 Suiten / 1.602 Tests, Lint 0 Fehler (13 bestehende Warnungen), Type-Check, i18n-Audit, Build (`--webpack`). |
| Vollständiger CI-Lauf `f53cbdc` | **PASS** | Run `53227989340`: 5/5 Jobs success (Lint, Type Check, Unit Tests, Integration/PostgreSQL, Build). |
| Finaler CI-Lauf Code-Stand `e416bae` | **PASS** | Run `53232247573`: 5/5 Jobs success; Unit Tests 135 Suiten/1.611 Tests; Integration 22 Suiten (21 passed, 1 skipped), 351 Tests passed/6 skipped; `db:migrate` + `db:verify` success. |

## 1. Ausgangszustand und Datenquellen

- Produktionsdatenbank `prisma-postgres-red-helmet` (`db_b9magldc7xq03rr09bpksy3y`, Projekt `proj_no8tyd7scbk2n8idru7kvruq`, Region eu-central-1): read-only am 2027-01-02T01:04:31Z geprüft. PostgreSQL 17.2, 80 öffentliche Tabellen, Ledger 26 (`20261218T2005_desktop_account_linking`), `DownloadEvent` nicht vorhanden, keine Schreibzugriffe.
- Veröffentlichte Rechtstexte in `LegalDocument` (alle `PUBLISHED`, Version 1; keine übersetzten Fassungsspalten, nur deutscher Inhalt):

| Typ | Version | Veröffentlicht (UTC) | Umfang | Validator-Befund |
| --- | --- | --- | --- | --- |
| `DATENSCHUTZ` | 1 | 2026-10-31T19:06:08.618Z | 19.854 Zeichen, 401 Zeilen, 24 Abschnitte | **6 Meldungen**: 5 Platzhalter-Meldungen (Validator begrenzt die Ausgabe) + `FOREIGN_RESPONSIBLE`; vollständige Musteranalyse: 18 Platzhalter-Vorkommen in 16 eindeutigen Mustern |
| `IMPRESSUM` | 1 | 2026-10-31T19:10:15.633Z | 176 Zeichen, 13 Zeilen | 0 Probleme |
| `NUTZUNGSBEDINGUNGEN` | 1 | 2026-10-31T18:42:00.926Z | 12.079 Zeichen, 206 Zeilen, 15 Abschnitte | 0 Probleme |

- Vorrang der veröffentlichten Datenbankfassung: Die Seiten rendern den gespeicherten Text; die Codevorlage wird nur genutzt, wenn kein veröffentlichter Text vorliegt und alle Pflichtangaben gesetzt sind. Die veröffentlichte Fassung ist daher weiterhin der Live-Stand, obwohl die Codevorlage korrigiert wurde.
- Live-Prüfung am 2027-01-02T01:05:58Z gegen das noch laufende Produktionsdeployment (`dpl_66dLSbzLJgERsjpL4AJ9jDXRgj5V`, master `0bd57bc`): alle 21 Rechtsseiten (3 Dokumente × 7 Locales) liefern HTTP 200 und `noindex`; `DATENSCHUTZ` zeigt auf allen 7 Locales 2 Vorkommen des Platzhalters `Vollständiger Anbietername` (14 Vorkommen gesamt). Die Seiten in EN/NL/FR/ES/IT/PL zeigen den deutschen Originaltext der alten Fassung; das alte Deployment enthält keinen Sprachhinweis (Stichprobe `/en/impressum`, kein `data-testid="legal-language-notice"`).

## 2. 3E.1 – Befund zu den veröffentlichten Rechtstexten

### 2.1 `DATENSCHUTZ` v1 (veröffentlicht, fehlerhaft)

- **Verantwortlicher/Kontakt fehlen:** Platzhalter u. a. `[Vollständiger Anbietername]`, `[Straße und Hausnummer]`, `[Postleitzahl und Ort]`, `[Land]`, `[Kontakt-E-Mail]`; am Ende des gespeicherten Texts steht `Verantwortlicher: vercel.com` und `Kontakt: Nicht vorhanden` (Fußzeile ist Bestandteil des DB-Texts, nicht live gerendert; Korrekturhinweis im Phase-3D-Bericht).
- **Dienstleister/Regionen fehlen:** Hosting-Anbieter/-Region, Datenbank-Anbieter/-Region, E-Mail-Anbieter, alle als Platzhalter.
- **Aufbewahrungsdauern fehlen:** Sitzungen, Audit-Protokoll und Rate-Limit-Daten sind Platzhalter; pauschale „[Tatsächliche Speicherdauer]“ im Analyse-Abschnitt.
- **Analytics nicht deckungsgleich:** Abschnitt 16 beschreibt Analyse/Fehlerdiagnose nur allgemein und mit Platzhaltern `[Tatsächlich aktivierte Diagnose- und Analysedienste]`/`[Tatsächliche Speicherdauer]`. Die tatsächlich implementierte Reichweitenmessung (`WebsitePageViewDaily`, `WebsiteDownloadRequestDaily`, `WebsiteDownloadStat`, `DownloadEvent`) und die Werbe-Impressionen/-Klicks fehlen.
- **Spätere Funktionen fehlen vollständig:** Desktop-Kontoverknüpfung, Benachrichtigungen, Senderverzeichnis, Werbung/Sponsoring-Bewerbungen und Werbeplatzmessung, DeepL-Übersetzung, Entwickleranträge (nur allgemeiner Entwicklerbereich), Detaildaten zu Rate-Limit-HMAC.
- **Aufsichtsbehörde fehlt:** `[Name und Anschrift der zuständigen Datenschutzaufsichtsbehörde]`.
- **Bewertung:** Die veröffentlichte Fassung ist nicht mit der aktuellen Implementierung vereinbar und enthält sichtbare Platzhalter sowie eine falsche Verantwortlichen-Angabe. Ein Ersatz durch einen ungeprüften Entwurf ist nicht zulässig; Veröffentlichung bleibt bis G-07 gesperrt.

### 2.2 `IMPRESSUM` v1 (veröffentlicht, formal unauffällig)

- Enthält Anbieterangaben (Name, Anschrift, Land) und Kontakt-E-Mail; Validator: 0 Probleme, keine Platzhalter, kein Fremdverantwortlicher.
- Offene Punkte: formale rechtliche Prüfung/Betreiberfreigabe nicht dokumentiert; optionale Pflichtangaben (Telefon, Vertretung, Register, USt-ID, inhaltlich verantwortliche Person) sind nicht gesetzt. `LEGAL_*` fehlen vollständig, daher kann die Codevorlage derzeit kein vollständiges Impressum als Fallback/neue Version erzeugen. Ein neuer Entwurf ersetzt die gültige DB-Fassung erst nach bestätigten Angaben und Prüfung.

### 2.3 `NUTZUNGSBEDINGUNGEN` v1 (veröffentlicht, formal unauffällig)

- 15 Abschnitte (Geltungsbereich, Leistungsangebot, Registrierung, Rollen, Pflichten, Entwicklerbereich, Plugins/Themes, Moderation, Rechte, Verfügbarkeit, Haftung, Beendigung, Datenschutz, Änderungen, Recht/Schlussbestimmungen); keine Platzhalter, Validator 0 Probleme.
- Aktualität: Der Text stammt vom 2026-10-31 und ist bewusst generisch gehalten; spätere Funktionen (Desktop-Verknüpfung, Benachrichtigungen, Senderverzeichnis, Werbe-/Sponsoringplätze, Download-Messung) werden nicht ausdrücklich genannt. Es wurden keine direkten Widersprüche zur Implementierung festgestellt, die abschließende rechtliche Bewertung (insbesondere Haftung, Moderation, Kontolöschung, Verbraucherrecht) steht aber aus.
- `NUTZUNGSBEDINGUNGEN` werden nicht automatisch übersetzt oder veröffentlicht.

## 3. 3E.2 – Datenschutz und Analytics: tatsächliche Verarbeitung

Der Abgleich erfolgte gegen Code, Vertrag (`prisma/contract.prisma`, Stand Vertrag 28) und Produktionsdatenbank (Ledger 26).

| Verarbeitung / Tabelle | Tatsächlich gespeicherte Daten | Zweck / Ort | Löschung | Zugriff / Empfänger |
| --- | --- | --- | --- | --- |
| `WebsitePageViewDaily` | Tag (UTC), normalisierter Pfad (ohne Query/Fragment; `/admin`, `/auth`, `/api`, `/account`, `/_next` ausgeschlossen), Referrer-Hostname, Ländercode aus Hoster-Header, Geräteklasse, OS-Klasse, Zählerstand, Zeitstempel | Reichweitenmessung ohne direkte Kennungen; Produktionsdatenbank (Prisma Postgres) | Cleanup `cleanupAnalyticsRetention`: 90 Tage (`PAGE_VIEW_RETENTION_DAYS=90`), gesteuert über Wartungsschedule | Datenbankanbieter; Admin-Auswertung; keine IP, keine Cookies, keine Nutzerkennung |
| `WebsiteDownloadRequestDaily` | Tag, Asset-Kennung, Release-Tag, Kanal, Plattform, Architektur (aus Dateiname), Land, Referrer-Hostname, Zählerstand | Download-**Anfragen** (kein Nachweis eines erfolgreichen Downloads); Produktionsdatenbank | 90 Tage (`DOWNLOAD_REQUEST_RETENTION_DAYS=90`) | Datenbankanbieter |
| `WebsiteDownloadStat` (Altbestand) | Asset-Kennung, Land, Datum, Zählerstand | älterer täglicher Download-Aggregatbestand | 90 Tage (im selben Cleanup) | Datenbankanbieter |
| `DownloadEvent` | Vertrag 27: 17 Spalten (`id`, Ereigniszeit, Release-Tag, Kanal, GitHub-Asset-ID, Asset-Kennung, Dateiname, Plattform, Format, `entrySource`, `entryPoint` sowie `browser`, `browserVersion`, `countryCode`, `deviceClass`, `os`, `referrerHost`). **Anwendungscode schreibt nur 11 Spalten**; die 6 Zusatzspalten bleiben bis Migration 28 auf DB-Standardwerten (`unknown`, `XX`, leer). | je Download-Anfrage, Best-Effort; Produktionsdatenbank; Tabelle fehlt auf Ledger 26 und entsteht mit Migration 27 | 90 Tage im selben Cleanup (sobald Tabelle existiert) | Datenbankanbieter |
| `AdImpression` / `AdClick` | Tag, Kampagne, Platzierung, Zählerstand | aggregierte Werbeplatzmessung; keine IP, keine Cookies, keine Profile | keine automatische Löschfrist implementiert | Datenbankanbieter |
| Sitzungen (`Session`) | Sitzungskennung/-daten, Konto, Zeitpunkt, IP-Adresse, Browserkennung (User-Agent) | Anmeldung/Sitzung; Produktionsdatenbank | Sitzungsdauer 30 Tage; neu: `cleanupExpiredAuthData` löscht abgelaufene Sitzungen im Notification-Wartungslauf | Datenbankanbieter |
| `AuthToken` | gehashte Token, Konto, Ablauf, Zeitstempel | E-Mail-Verifizierung/Passwort-Reset | Ablauf; neu: Cleanup abgelaufener Tokens | Datenbankanbieter |
| `RateLimitBucket` | HMAC-SHA-256-Schlüssel (seit Phase 3E mit `NEXTAUTH_SECRET` statt ungesalzenem SHA-256), Zähler, Zeitfenster, Ablauf | Missbrauchsschutz; Produktionsdatenbank | Ablauf; neu: `cleanupExpiredAuthData` löscht abgelaufene Zähler; Produktion hatte am 01:04Z 133 abgelaufene Einträge | Datenbankanbieter |
| `AuditLog` | Zeitpunkt, Vorgang, beteiligtes Konto, IP-Adresse, Browserkennung, Metadaten (keine Tokens/Passwörter) | Sicherheitsnachvollziehbarkeit; Produktionsdatenbank | keine automatische Löschfrist im Code; Dauer über `LEGAL_RETENTION_AUDIT_LOGS` zu bestätigen | Datenbankanbieter |
| `LegalConsent` | Konto, Dokumenttyp, Dokumentversion, Zeitpunkt, optional IP/User-Agent | Nachweis der Zustimmung; wird nicht überschrieben/gelöscht | keine automatische Löschfrist | Datenbankanbieter |
| `Notification` / Zustellungen | Kategorie, Vorlage/Inhalt, Parameter, Link, Status, Zeitstempel, Kanalpräferenzen | In-App-Postfach | 90 Tage (`purgeExpiredNotifications`), Präferenzen bis Kontolöschung | Datenbankanbieter |
| `DeveloperApplication` | Konto, Begründung, optionale Portfolio-Adresse, Entscheidungsnotizen, Zeitstempel | Entwicklerantrag | bis Kontolöschung; keine automatische Frist | Datenbankanbieter |
| `RadioStationSubmission` | Konto oder Kontaktname/-E-Mail, Senderangaben, Moderationsnotizen, Zeitstempel | Senderverzeichnis | bis Löschung; keine automatische Frist | Datenbankanbieter |
| `AdvertisingApplication` | Unternehmens-/Kontaktdaten, Ansprechpartner, E-Mail, optional Telefon, Website, Format, Platzierung, Zeitraum, Budget, Nachricht | Werbe-/Sponsoringanfrage | bis Bearbeitung; keine automatische Frist | Datenbankanbieter |
| `TranslationJob` / `TranslationEvent` / `TranslationUsage` / `ContentTranslation` | öffentliche Texte, Zielsprache, Zeitstempel, Übersetzungs-/Nutzungsnachweise; in Produktion 66 `ContentTranslation`-Zeilen (News 42, Plugin 12, Theme 12, alle `MACHINE_TRANSLATED`/`deepl`) | maschinelle Übersetzung über DeepL (Rechtsgrundlage/Widerspruch offen) | Übersetzungen bis Änderung/Löschung des Ausgangstexts; Nachweise ohne automatische Löschfrist | DeepL, Datenbankanbieter |

**Weitere Verarbeitung und Schutzmechanismen (verifiziert im Code):**

- Seitenaufruf-Endpunkt `/api/analytics/pageview` und Download-Weiterleitung `/api/downloads/[assetId]` nutzen `shouldSkipTracking`: `DNT: 1`, `Sec-GPC: 1`, bekannte Bots (User-Agent-Muster) und Prefetch/Prerender (`Purpose`/`Sec-Purpose`/`x-purpose`/`x-moz`) werden nicht gezählt; die Download-Weiterleitung funktioniert auch bei Nichtzählung.
- Keine Analyse-, Marketing- oder Tracking-Cookies; nur technisch notwendige NextAuth-Cookies (Session, CSRF, Callback) und das 10-Minuten-Reauth-Cookie `webradio-reauth`.
- Rate-Limit-Schlüssel: `hashRateLimitKey` verwendet jetzt HMAC-SHA-256 mit `NEXTAUTH_SECRET`; in Production wirft die Funktion ohne Secret (kein stiller Fallback). Damit sind E-Mail-/IP-Kennungen ohne Secret nicht aus einem DB-Dump rückführbar.
- Aufbewahrungs-Cleanup: neu `cleanupExpiredAuthData` (Sessions, AuthTokens, Rate-Limits), aufgerufen in `/api/cron/notifications` und `/api/schedules/notifications`; Fehler werden geloggt, Antworten enthalten nur Zählerstände. Keine Produktionsdaten wurden dabei manuell gelöscht.
- Technische Serverlogs des Hosters (Vercel) verarbeiten IP-Adresse, Zeitpunkt, URL, Datenmenge, Statuscode; Speicherdauer und konkrete Log-Konfiguration wurden nicht eingesehen (offene Betreiberauskunft).

**Offene rechtliche Fragen (nicht durch Technik entscheidbar):**

1. Rechtsgrundlage der Reichweiten- und Werbeplatzmessung (Art. 6 Abs. 1 lit. f DSGVO vs. Einwilligung) und ob die Messung ohne Cookies/IP ausreichend datensparsam ist; keine Bezeichnung als „anonym“ in der Vorlage, sondern „ohne direkte Kennungen“ (Hoster-Logs, Ländercode, Referrer und Geräteklasse bleiben potenziell personenbeziehbare Metadaten).
2. Auftragsverarbeitung/Drittlandübermittlung für Vercel, Prisma Postgres und DeepL (AVV, SCC/Transfer Impact, Regionen).
3. Konkrete Löschfristen für Audit-Log, LegalConsent, Entwickleranträge, Senderverzeichnis, Werbe-Bewerbungen und Übersetzungsnachweise; derzeit keine automatischen Fristen im Code.
4. Verantwortlichkeit und Kontakt (Betreiberangaben), Aufsichtsbehörde und Vollständigkeit der Pflichtangaben.
5. E-Mail-Konfiguration: derzeit ist kein Versand eingerichtet; bei Aktivierung muss der Datenschutztext neu erzeugt werden (`mailDeliveryConfigured=true`, `LEGAL_MAIL_PROVIDER`).
6. DeepL-Übersetzung: In Production ist `DEEPL_API_KEY` gesetzt, `TRANSLATION_PROVIDER` nicht (Default `deepl`); die Vorlage nennt DeepL daher korrekt. Eine rechtliche Prüfung der Übermittlung öffentlicher Texte (einschließlich veröffentlichter Rechtstexte) steht aus.

## 4. 3E.3 – Sieben Sprachen

- Unterstützte Locales: `de`, `en`, `nl`, `fr`, `es`, `it`, `pl`.
- Veröffentlichte Rechtstexte: nur deutsche Fassung v1 (drei `LegalDocument`-Zeilen; keine `ContentTranslation`-Einträge für Rechtstexte). Es existiert **keine** freigegebene oder maschinell veröffentlichte Übersetzung der Rechtstexte.
- Codeverhalten: Für Nicht-de-Locales zeigt `legalLanguageNotice` bei nicht übersetzten veröffentlichten Texten den Hinweis `germanOriginalNote` („German original, only German legally binding“), bei tatsächlich übersetzten Texten `translationNotice` („Übersetzung, rechtlich nicht geprüft, nur deutsche Fassung bindend“); deutsche Seiten zeigen keinen Hinweis. Tests decken alle 7 Locales sowie DB-Fehler/`unavailable` ab.
- Live-Befund (altes Deployment): 21/21 Seiten HTTP 200, 21/21 `noindex`; auf Nicht-de-Seiten wird der deutsche Originaltext ohne Sprachhinweis ausgeliefert. Der neue Hinweis ist erst nach Deployment wirksam; das wurde lokal per Tests/Build geprüft, nicht live.
- Keine automatische Veröffentlichung von Übersetzungen; Rechtstexte werden nicht automatisch an DeepL zur Veröffentlichung übergeben.

## 5. 3E.4 – `LEGAL_*`-Konfiguration (21 Variablen)

Quelle: `OPERATOR_FIELDS` in `src/lib/legal.ts`, `.env.example` Zeilen 154–174. Alle Variablen sind serverseitig, keine Secrets, keine `NEXT_PUBLIC_*`-Variablen. In Production ist **keine** gesetzt (0/21). Davon sind 15 statische Pflichtfelder, 5 optionale Felder und `LEGAL_MAIL_PROVIDER` ein bedingtes Pflichtfeld: Es ist nur verlangt, wenn `isMailDeliveryConfigured(env)` wahr ist (also `EMAIL_DELIVERY_ENABLED=true`, `EMAIL_FROM` und ein Anbieter gesetzt sind).

| Variable | Pflicht | Verwendung / Auswirkung bei Fehlen |
| --- | --- | --- |
| `LEGAL_OPERATOR_NAME` | ja | Verantwortlicher, Impressum, Nutzungsbedingungen; fehlt → `complete=false`, Vorlage nicht erzeugbar, öffentliche Seite zeigt veröffentlichte DB-Fassung oder Unvollständig-Hinweis |
| `LEGAL_OPERATOR_STREET` | ja | Anschrift |
| `LEGAL_OPERATOR_POSTAL_CODE` | ja | Anschrift |
| `LEGAL_OPERATOR_CITY` | ja | Anschrift |
| `LEGAL_OPERATOR_COUNTRY` | ja | Anschrift |
| `LEGAL_OPERATOR_EMAIL` | ja | Kontakt, Rechteausübung, Nutzungsbedingungen |
| `LEGAL_OPERATOR_PHONE` | nein | optionale Telefonangabe; fehlt → weggelassen |
| `LEGAL_OPERATOR_REPRESENTED_BY` | nein | Vertretung; fehlt → Abschnitt entfällt |
| `LEGAL_OPERATOR_REGISTER_COURT` | nein | Registereintrag (nur mit Registernummer) |
| `LEGAL_OPERATOR_REGISTER_NUMBER` | nein | Registernummer |
| `LEGAL_OPERATOR_VAT_ID` | nein | USt-ID; fehlt → weggelassen |
| `LEGAL_OPERATOR_CONTENT_RESPONSIBLE` | ja | inhaltlich verantwortliche Person (Impressum) |
| `LEGAL_HOSTING_PROVIDER` | ja | Hosting-Abschnitt, Empfänger, Kurzfassung |
| `LEGAL_HOSTING_REGION` | ja | Hosting-Abschnitt |
| `LEGAL_DATABASE_PROVIDER` | ja | Datenbank-Abschnitt, Empfänger, Analytics-Tabelle |
| `LEGAL_DATABASE_REGION` | ja | Datenbank-Abschnitt |
| `LEGAL_MAIL_PROVIDER` | bedingt | Pflicht nur bei aktivem E-Mail-Versand (`EMAIL_DELIVERY_ENABLED=true` + Anbieter + `EMAIL_FROM`); Abschnitt 7/13 nur bei `mailDeliveryConfigured=true`; fehlt bei deaktiviertem Versand → unschädlich, bei aktivem Versand → `complete=false`, Vorlage blockiert |
| `LEGAL_RETENTION_SESSIONS` | ja | Speicherdauer Sitzungen (Tabelle/Abschnitt 4) |
| `LEGAL_RETENTION_AUDIT_LOGS` | ja | Speicherdauer Audit-Log/Meldungen (Tabelle/Abschnitt 5) |
| `LEGAL_RETENTION_RATE_LIMITS` | ja | Speicherdauer Rate-Limits (Tabelle/Abschnitt 6) |
| `LEGAL_SUPERVISORY_AUTHORITY` | ja | Beschwerdestelle (Abschnitt 14) |

- **Default-Werte:** keine. Fehlende Pflichtwerte führen zu `getLegalDetails().complete=false` und `missing`-Liste (nur Labels, keine Werte). Die Seiten bleiben erreichbar; ohne veröffentlichten DB-Text erscheint ein Unvollständig-Hinweis, niemals erfundene Platzhalter. `createLegalTemplateDraftAction` lehnt die Vorlagenerzeugung mit `LEGAL_DETAILS_MISSING` und Anzahl/Labels der fehlenden Pflichtangaben ab.
- **Audit-Korrektur:** Ursprünglich war `LEGAL_MAIL_PROVIDER` immer als Pflichtfeld markiert; bei deaktiviertem E-Mail-Versand blockierte das den Admin-Workflow und hielt die Seiten auf `noindex`. Seit dem Audit-Fix ist die Pflicht an `isMailDeliveryConfigured(env)` gekoppelt; Tests decken beide Fälle ab (E-Mail aus → 15 Pflichtfelder, E-Mail an → 16).
- **Abhängigkeiten:** `EMAIL_DELIVERY_ENABLED` (+ `EMAIL_FROM` und `RESEND_API_KEY` oder SMTP) steuert den E-Mail-Abschnitt; `TRANSLATION_PROVIDER` (Default `deepl`) + `DEEPL_API_KEY` steuern den DeepL-Abschnitt (in Production ist DeepL konfiguriert). `mailDeliveryConfigured=false`, `translationConfigured=true` wurden für die Entwürfe verwendet.
- **Auswirkung Production:** 0/21 gesetzt. Die veröffentlichte DB-Fassung hat Vorrang; alleiniges Setzen der Variablen ändert den Live-Text nicht. Für eine neue Fassung müssen Werte gesetzt, ein neuer Entwurf erzeugt/geprüft und über den Admin-Workflow veröffentlicht werden. Vercel-Env-Änderungen benötigen Freigabe und ein neues Deployment.

## 6. Korrigierte Entwürfe (`docs/legal-drafts/`)

Erzeugt aus der geprüften Codevorlage mit `[LEGAL_*]`-Platzhaltern, `mailDeliveryConfigured=false`, `translationConfigured=true`, ohne Veröffentlichung:

- `DATENSCHUTZ_ENTWURF.md` (20943 Zeichen Inhalt): Kurzfassung + Datentabelle, Verantwortlicher, Hosting/Datenbank, Konto/Anmeldung, Sitzung/Cookie, Sicherheitsprotokoll, HMAC-Missbrauchsschutz, E-Mail (nicht eingerichtet), Meldungen/Entwickleranträge/Senderverzeichnis, Reichweitenmessung (inkl. `DownloadEvent`-Schema 27 und Defaults der 6 Zusatzspalten), Desktop-Verknüpfung, Benachrichtigungen, Werbung/Sponsoring, Empfänger, Rechte, DeepL-Übersetzung, Stand.
- `IMPRESSUM_ENTWURF.md`, `NUTZUNGSBEDINGUNGEN_ENTWURF.md` sowie `README.md` mit Vor-Veröffentlichungs-Checkliste.
- Validator-Ergebnis: Alle drei Entwürfe werden wegen `[LEGAL_*]`-Platzhaltern blockiert (`PLACEHOLDER`); keine automatische Veröffentlichung. Veröffentlichung bleibt G-07 (Betreiberangaben + Rechtsprüfung + ausdrückliche Freigabe).

## 7. 3E.5 – Vercel-Konfiguration (read-only)

- Projekt `webradio`, Scope `ramonoltmann-3017s-projects`; Produktionsdomain `https://webradio-weld.vercel.app`.
- Letztes Produktionsdeployment: `dpl_66dLSbzLJgERsjpL4AJ9jDXRgj5V`, Status `READY`, Ref `master`, Commit `0bd57bc7cea737ff7e4f33296838d24d5c67329e`, erstellt 2026-12-26T20:30:05.323Z. Der Master-Commit `0bd57bc` stammt von 2026-12-26T20:30:01Z; das Deployment folgte 4 Sekunden später (Git-Auto-Deploy). Frühere Produktionsdeployments stammen ebenfalls von `master`. **Folge:** Ein Merge in `master` kann automatisch ein Produktionsdeployment auslösen (siehe Phase-3G-/3H-Bericht).
- Environment `Production`: 17 Variablen vorhanden (nur Namen/Typ/Zuordnung geprüft, keine Werte gelesen oder ausgegeben):
  - Nur Production: `CRON_SECRET`, `DEEPL_API_KEY`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_INSTALLATION_ID`, `GITHUB_WEBHOOK_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_APP_ID`, `DATABASE_URL_POOLED`, `DIRECT_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET` (Secrets).
  - Preview + Production: `BLOB_STORE_ID`, `BLOB_READ_WRITE_TOKEN` (Secret), `BLOB_WEBHOOK_PUBLIC_KEY` (Config), `DATABASE_URL`, `PRISMA_DATABASE_URL`, `POSTGRES_URL`.
- Nicht gesetzt: alle 21 `LEGAL_*`; `EMAIL_DELIVERY_ENABLED`, `EMAIL_FROM`, `RESEND_API_KEY`/SMTP-Variablen; `NEXT_PUBLIC_SITE_URL`; `CONTACT_FORM_ENABLED` (Code-Default: aus); `REGISTRATION_ENABLED` (Code-Default: an); `TRUST_PROXY`; `GITHUB_CLIENT_SECRET` (im Code referenziert, aber nicht in Production gesetzt); `STORAGE_*` (S3-kompatible Variablen; Vercel-Blob ist separat konfiguriert). Secret-Werte wurden nicht verifiziert; `NEXTAUTH_URL`-Wert in Production nicht ausgelesen, die Runtime lieferte über `/api/auth/providers` die Callback-URL `https://webradio-weld.vercel.app/api/auth/callback/credentials`.
- Lokale Datei `.env.vercel.production` (gitignoriert, 4 Zeilen): `NEXTAUTH_URL` war veraltet und wurde lokal auf `https://webradio-weld.vercel.app` korrigiert; die übrigen drei Zeilen blieben unverändert. Keine Produktionsvariable wurde geändert, kein Secret ausgegeben.
- Keine Produktionsvariablen wurden verändert; Änderungen bleiben Freigabe vorbehalten.

## 8. 3E.6 – Restore-Testdatenbank `phase3c-restore-test`

- Datenbank-ID `db_c9yn3b18g37wdc8e24t1nhw5`, Projekt `proj_no8tyd7scbk2n8idru7kvruq`, Status `ready` (am 2027-01-02T01:07Z erneut geprüft), genau eine Verbindung (`con_ylorietqm4suzz555op5n6zr`, Standardverbindung), keine temporären Prüfverbindungen, keine laufenden Prüfungen.
- Inhalt: Kopie produktiver Daten (PITR-Restore vom 2027-01-01, 80 Tabellen, Ledger 26, 18 MB, 8.248 Zeilen in allen 80 Tabellen identisch; `DownloadEvent` fehlt; Abweichung nur Extension-Version und eine erwartete Live-Änderung in `GitHubAppInstallation`). Enthält damit personenbezogene Daten (u. a. Konten, Sessions, Audit-Log).
- Aufbewahrungsrisiko: dauerhafte Kopie produktiver Daten ohne Prüfzweck erhöht Zugriffs- und Datenschutzrisiko; keine feste Löschfrist gesetzt.

**Option A – Kontrollierte Löschung nach ausdrücklicher Freigabe (empfohlen):** Datenbank `phase3c-restore-test` (`db_c9yn3b18g37wdc8e24t1nhw5`) nach schriftlicher Freigabe über die Prisma Console/CLI löschen; vorher ID/Name/Status und Verbindungen prüfen; Nachweis (Zeitpunkt, Ausführender, API-Antwort) außerhalb des Repos dokumentieren. Keine Ausführung in dieser Phase.

**Option B – Befristete Aufbewahrung mit festem Löschdatum:** z. B. 7 Tage (Löschung bis 2027-01-09), keine Zusatzverbindungen, keine weiteren Kopien, feste Verantwortlichkeit; danach erneut entscheiden und löschen. Erfordert dokumentierte Begründung; Verlängerung nur mit neuer Freigabe.

**Nicht getestet:** tatsächliche Löschberechtigung/-ausführbarkeit (Prüfung war read-only). Freigabe-Wortlaut siehe Phase-3D-Bericht §1; unverändert gültig.

## 9. Prüfungen und Nachweise

| Prüfung | Ergebnis | Beleg |
| --- | --- | --- |
| Veröffentlichter Rechtstext-Validator | **FAIL** (DATENSCHUTZ 6 Meldungen) / **PASS** für IMPRESSUM, NUTZUNGSBEDINGUNGEN | Read-only-Analyse der DB-Inhalte, 2027-01-02 |
| Entwürfe-Validator | **PASS** (Platzhalter werden blockiert) | Generator-Lauf, 3 Entwürfe, 21 Platzhalterfelder |
| Unit-Tests (fokussiert) | **PASS** | `legal`, `legal-template`, `rate-limit-hash`, `legal-pages`, `notification-routes`; Teil des Gesamtlaufs |
| Unit-Tests gesamt | **PASS** | 135 Suiten / 1.611 Tests (2027-01-02) |
| Audit-Fix-Tests (fokussiert) | **PASS** | 6 Suiten / 102 Tests (`legal`, `legal-template`, `legal-metadata`, `legal-pages`, `rate-limit-hash`, `notification-routes`) |
| Lint | **PASS** | 0 Fehler, 13 bestehende Warnungen |
| Type-Check | **PASS** | `tsc --noEmit` |
| i18n-Audit | **PASS** | bestehende Migrationshinweise unverändert |
| Build | **PASS** | `npx next build --webpack` (Turbopack lokal wegen `node_modules`-Symlink nicht nutzbar; CI-Build nutzt Standard-Build) |
| CI-Lauf `f53cbdc` | **PASS** | Run `53227989340`, 5/5 Jobs success, 2027-01-02T01:17:23Z |
| CI-Lauf `f512a0b` | **PASS** | Run `53229537051`, success (5 CI-Jobs + Vercel Preview Comments), 2027-01-02T01:28:13Z–01:33:27Z |
| CI-Lauf `4c36e30` (Audit-Fix) | **FAIL** (Integration) | Run `53231769430`: Lint, Type Check, Unit Tests, Build success; Integration fehlgeschlagen, weil das neue Cleanup-Fixture einen aktiven `PASSWORD_RESET`-Token hinterließ (späterer Test erwartete 0) |
| CI-Lauf `e416bae` (Test-Isolation) | **PASS** | Run `53232247573`: 5/5 Jobs success, 2027-01-02T01:53:51Z–01:58:33Z; Unit 135/1.611; Integration 22 Suiten (21 passed, 1 skipped), 351 Tests passed, 6 skipped; `db:migrate` + `db:verify` success; Build success |
| Live-Prüfung altes Deployment | **PASS** (Erreichbarkeit/Status) / **FAIL** (Rechtsinhalt) | 21/21 HTTP 200 + noindex; DATENSCHUTZ mit Platzhaltern; kein Sprachhinweis alt |

## 10. Offene Betreiberentscheidungen und Risiken (Phase 3E)

1. **G-07 (BLOCKED):** Betreiberangaben für alle 15 Pflicht- und 5 optionalen `LEGAL_*`-Variablen bestätigen (plus `LEGAL_MAIL_PROVIDER`, falls E-Mail-Versand aktiviert wird); Aufbewahrungsfristen festlegen; Datenschutz-/Impressum-/Nutzungsbedingungen-Entwürfe rechtlich prüfen; Veröffentlichung ausdrücklich freigeben. Keine Werte schätzen.
2. **Produktionsvariablen (BLOCKED):** Setzen der `LEGAL_*` (und ggf. E-Mail-/Kontakt-/Registrierungsvariablen) in Vercel Production erst nach Freigabe; danach neues Deployment und neue Rechtstextversion.
3. **Restore-DB (BLOCKED):** Option A oder B nach ausdrücklicher Freigabe; aktuell unverändert.
4. **DeepL/Analytics/Retention:** rechtliche Bewertung der Verarbeitung und der Drittland-/Auftragsverarbeiterfragen; ggf. Rechtsgrundlagen und Fristen anpassen.
5. **Risiko:** Veröffentlichung der fehlerhaften `DATENSCHUTZ`-Fassung bleibt bis zur Ersetzung bestehen; Seiten sind bereits `noindex`, das mildert, beseitigt aber nicht die inhaltliche Pflichtverletzung. Merge/Deployment vor neuem Rechtstext würde die fehlerhafte Fassung nicht automatisch verbessern.

## 11. Audit-Nachtrag (Phase 3F.6)

Der einmalige unabhängige Read-only-Audit bewertete den Stand vor den Fixes mit Spec 7/10, Design 6/10, Correctness 6/10 und Quality 7/10. Einziger funktionaler Blocker war die unbedingte Pflicht von `LEGAL_MAIL_PROVIDER` (bei deaktiviertem E-Mail-Versand wären Admin-Vorlage und Indexierung dauerhaft blockiert). Behoben: bedingte Pflicht (15 Pflichtfelder bei E-Mail aus, 16 bei E-Mail an), Tests für beide Fälle; Datenschutzformulierung „Analyse-Tabellen“ statt „Analysedatenbank“ (Analyse-Tabellen liegen in derselben Produktionsdatenbank wie Sitzungen/Audit); Integrationstest für `cleanupExpiredAuthData`; Unit-Test für den Build-Zweig von `legalPageRobots`; Entwürfe neu erzeugt. Verbleibende Design-Hinweise (mehrfache E-Mail-/Übersetzungs-Konfigurationslogik, großer `legal.ts`-Block, zusätzlicher DB-Lesezugriff in `legalPageRobots`) sind als technische Schuld dokumentiert und nicht funktional blockierend. Details im Phase-3F-Bericht §6.

**Nachweis nach Audit-Fix (2027-01-02):**

- Commits: `4c36e30` (Audit-Fix) und `e416bae` (Test-Isolation: das Cleanup-Fixture entfernt nun aktive Sitzung/Token, damit der spätere Passwort-Reset-Test weiterhin 0 `PASSWORD_RESET`-Tokens vorfindet).
- CI-Lauf `53231769430` auf `4c36e30`: 4/5 Jobs success, Integration fehlgeschlagen (Fixture-Rest); **kein** Codefehler in Cleanup/Rechtstexten.
- CI-Lauf `53232247573` auf `e416bae`: **5/5 Jobs success** (Lint 01:55:21Z, Type Check 01:55:30Z, Unit Tests 01:55:48Z, Build 01:55:56Z, Integration 01:58:32Z); Unit 135 Suiten/1.611 Tests; Integration 22 Suiten (21 passed, 1 skipped), 351 Tests passed, 6 skipped.
- PR #14 nach dem finalen Dokumentations-Commit: offen, **Ready for review** (nicht gemergt), keine Konflikte; finale Dateizahl 351 (344 bei `f53cbdc` + 5 Berichte + neue Testdatei `legal-metadata.test.ts` + im PR geänderte `.env.example`), 18 Commits bis `e416bae` plus finaler Doku-Commit.
- Keine Produktionsmigration, kein Produktionsdeployment, keine Vercel-Variablenänderung, keine Löschung der Restore-DB, keine Veröffentlichung von Rechtstexten, kein Merge.
