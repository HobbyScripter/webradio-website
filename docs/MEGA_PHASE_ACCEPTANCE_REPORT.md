# Mega-Phase 2D–3A – Gesamtbewertung und Abnahmeempfehlung (Stand 2026-12-30)

> **Historischer Prüfstand (vor 2026-12-21):** Dieses Dokument beschreibt einen früheren Stand ohne Produktionszugriff. Die Produktion steht seit 2026-12-21T14:49:38.285Z auf **Ledger 26** (Migration 26 angewendet; PR #10/Deployment `058ed9e`). Aussagen wie „Migration 26–28 ausstehend“ gelten nur für den damaligen Prüfstand; ausstehend sind 27 und 28. Aktueller Stand: `docs/PHASE3C_BLOCKER_RESOLUTION_AND_GITHUB_PR_REPORT.md`.

**Repository:** `F:/Dev/webradio-website-phase1b`  
**Branch:** `feature/phase1b-rbac`  
**HEAD:** `2738fdbdb3a058083fdff575eebd7be0b2d2ef89`  
**Gegenstand:** Unabhängiger Abschlussaudit (Phase 2D), technische Abnahme (Phase 2E) und Vorbereitung der Produktionsmigration (Phase 3A).  
**Gesamtergebnis:** **NO-GO** für die technische Abnahme und für die Produktionsmigration. Phase 3A (Vorbereitungsplan) ist abgeschlossen; die Produktionsmigration bleibt einer separaten Phase mit expliziter Betreiberfreigabe vorbehalten. **Phase 3B wurde nicht begonnen.**

## 1. Kurzfassung

| Phase | Ergebnis | Kern |
| --- | --- | --- |
| **Phase 2D – Nach-Audit** | **NO-GO** für technische Abnahme | Hoch-Befund **B-01c FAIL** (reproduzierte Race in Passwort-/Profil-/Session-Routen), **B-07 BLOCKED** (S3 ohne isolierte Umgebung), weitere WARNUNGEN; übrige Pflichtbefunde B-01a/B, B-02, B-04, B-06, B-10 bestanden |
| **Phase 2E – Technische Abnahme** | **Keine Abnahme / NO-GO** | Vollständige Testläufe grün (Unit 133/1589, Integration 18/1 Suiten · 308/6 Tests, Build 920/920), aber offener Hoch-FAIL, S3 nicht getestet und Produktions-Gates offen; erfolgreiche Tests sind keine rechtliche/betriebliche Freigabe |
| **Phase 3A – Vorbereitung** | **Plan vollständig; Ausführung NO-GO/BLOCKED** | Acht Gates G-01 bis G-08 definiert, 18-Schritt-Runbook mit Verantwortlichkeit, Voraussetzung, Ergebnis, Abbruchbedingung, Wiederherstellung; kein Produktionszugriff, keine Migration, kein Backup in Produktionssystemen |

**Wichtigster neuer Befund:** Die Phase-2C-Korrektur (Credential-Fingerabdruck, `FOR NO KEY UPDATE`, `loginWithCredentials`) sichert den **Login-Pfad** wirksam. Sie sichert jedoch nicht die **Passwort-, Profil- und Session-Änderungsrouten**: Dort wird der Authentifizierungszustand außerhalb der Schreibtransaktion geprüft; ein paralleler Request mit veraltetem Zustand kann danach ein neues Passwort überschreiben oder die E-Mail trotz widerrufener Session ändern. Dies wurde mit zwei deterministischen temporären Integrationstests gegen echtes PostgreSQL reproduziert (Status 200/200; Login mit Angreiferpasswort bzw. Opferpasswort auf Angreiferadresse erfolgreich). Die Race-Tests sind nicht dauerhaft im Repository; Ablauf und Rohwerte stehen in `docs/PHASE2D_AUDIT_REPORT.md`, Abschnitt 5.

## 2. Phase 2D – Ergebnis

- **Vorgehen:** Unabhängige Prüfung von Code, Tests, Migrationskette, lokaler PostgreSQL-18.4-Datenbank (temporärer Cluster) und isoliertem Build; keine Produktionszugriffe. Temporäre Probe-Testdateien wurden nach den Läufen entfernt; Quellcode, Tests und Migrationen blieben unverändert.
- **Bestanden:** B-01a (Login-Fingerabdruck/`FOR NO KEY UPDATE`/`loginWithCredentials`), B-01b (`deleteAll()`-Reichweite, Session-/Desktop-Widerruf), B-02 (idempotentes Legal-Publishing inkl. paralleler Fall, Typ-Pfad, Restore, 409, Audit), B-04 (Marker `06df…`, Contract, Snapshots, Emit, DB-Läufe), B-06 (Permissions `analytics.view`/`system.settings.manage`), B-10 (Advisory Locks 864201504/864201503 real getrennt).
- **Nicht bestanden / offen:** B-01c **FAIL (Hoch)**; B-03 **WARNING** (Heuristik-FN/FP, Rechtsprüfung nötig); B-05 **WARNING (Hoch, Gate)** (Migration 28 destruktiv); B-07 **BLOCKED** (S3); B-08 **WARNING** (i18n strict 188/74); B-09 **WARNING** (Open-Handle-Hinweis); Z-01 **WARNING** (`USER_LOGIN`-Audit vor Session); Z-02 **WARNING** (59 vs. 76 Tabellen); Z-03 **WARNING** (`Pre_Changelog.md` fehlt).
- **Urteil:** **NO-GO für die technische Abnahme.** Vollständiger Bericht: `docs/PHASE2D_AUDIT_REPORT.md`.

### 2.1 Alle offenen Befunde (Phase 2D)

| ID | Schweregrad | Status | Kurzbeschreibung | Erforderliche Maßnahme |
| --- | --- | --- | --- | --- |
| **B-01c** | **Hoch** | **FAIL** | Passwort-/Profil-/Session-Routen prüfen Auth außerhalb der Schreibtransaktion; paralleler Request überschreibt neues Passwort oder ändert E-Mail trotz widerrufener Session (`password/route.ts:66–132`, `profile/route.ts:107–161`, `sessions/route.ts:52–78`, `sessions/[sessionId]/route.ts:39–54`) | Zeile in Transaktion sperren (`FOR NO KEY UPDATE`), Session/Credential-Zustand erneut prüfen/binden, betroffene Zeilen prüfen, dauerhafte Race-Tests, erneuter Audit; vorher keine Abnahme |
| Z-01 | Niedrig | WARNING | `USER_LOGIN`-Audit vor erfolgreicher Session-Erstellung (`auth-service.ts:371–382`) | Audit nach Session-Erstellung/Transaktion oder getrennte Fehlschlag-Aktion; Test |
| B-03 | Mittel | WARNING | Legal-Heuristik: FN bei „Vercel betreibt die Website“/„von Vercel betrieben“; FP bei Negation/„Anbieter der Website-Überwachung“ (`legal-template.ts:82–147`) | Rechtsprüfung G-06 bleibt Pflicht; optional Muster verbessern (separater Auftrag) |
| B-05 | Hoch (Gate) | WARNING | Migration 28: 6 destruktive `dropColumn`; ältere App verliert Tracking; Datenverlust bei befüllter Tabelle; DEPLOYMENT-Policy-Ausnahme nötig | G-01/G-02/G-03/G-07/G-08; mehrstufige Migration empfohlen; ausdrückliche 28-Datenverlust-Freigabe |
| B-07 | Mittel | **BLOCKED** | S3-Integrationstests nicht ausgeführt (keine isolierte Umgebung, 1 Suite/6 Tests übersprungen) | Isolierte S3-Testumgebung bereitstellen, Suite ausführen, aufräumen; bis dahin nicht als PASS werten |
| B-08 | Niedrig | WARNING | i18n strict 188 Treffer/74 Dateien: 185 fest codierte deutsche UI-Texte + 3 Beispiel-URLs (171 unique Texte); Verteilung admin 84, public 31, developer 23, account 17, components 17, system-admin 11, auth 5; Legal-Admin 5, öffentliche Legal-Seiten 0 | Separate i18n-Überarbeitung; Beispiel-URLs ausnehmen/markieren |
| B-09 | Niedrig | WARNING | Open-Handle-Hinweis im Standard-Integrationstestlauf; mit `--detectOpenHandles` kein Hinweis/Handle | Teardown beobachten, CI-Policy festlegen |
| Z-02 | Mittel | WARNING | Historische „59 Tabellen bei Ledger 25“ widerspricht lokalem Nachbau (76 öffentliche Tabellen); 59 gehört zu Ledger 18 | G-01 misst echten Bestand; Dokumentation korrigieren |
| Z-03 | Niedrig | WARNING | `Pre_Changelog.md` fehlt | Klären, ob nachgeführt werden soll; nichts erfinden |

**Geschlossen (PASS):** B-01a, B-01b, B-02, B-04, B-06, B-10 sowie die Zielaussage von B-03 (unzulässige Vercel-Verantwortung wird blockiert; reine Hosting-Angabe erlaubt). Details und Dateizeilen in `docs/PHASE2D_AUDIT_REPORT.md`.

## 3. Phase 2E – Ergebnis

**Keine technische Abnahme; Ergebnis NO-GO.** Die vollständigen Prüfläufe wurden unabhängig wiederholt und sind zahlenmäßig gegenüber Phase 2C unverändert erfolgreich (Details Abschnitt 7). Dennoch sind die Abnahmebedingungen nicht erfüllt:

- Es besteht ein offener **FAIL-Befund mit hohem Schweregrad (B-01c)**, der eine Sicherheitsfunktion (Schutz vor veraltetem Authentifizierungszustand bei Kontosicherheitsänderungen) nachweislich nicht erfüllt. Die Abnahmeregel „bei FAIL-Befunden keine Abnahme“ und „bei kritischen oder hohen offenen Befunden keine Abnahme“ greift.
- **B-07 (S3) ist BLOCKED**; die übersprungenen S3-Tests dürfen ausdrücklich nicht als PASS bezeichnet werden.
- **Produktions-Gates G-01 bis G-08 sind offen** (Abschnitt 5).
- Weitere WARNUNGEN (B-03, B-05, B-08, B-09, Z-01, Z-02, Z-03, 13 Lint-Warnungen, Rollout-Hinweise) sind dokumentiert und nicht als Abnahmebestandteile geschlossen.

**Geschlossene Befunde (PASS):** B-01a, B-01b, B-02, B-04, B-06, B-10 sowie B-03-Kern (Zielaussage blockiert). **Nicht geprüft:** Produktionsdatenbank, Produktionsbackup/-restore, Vercel-Environment, S3, Rechtsfreigabe, Browser-/Deployment-Laufzeit, durchgehender 25→28-Lauf. Eine erfolgreiche technische Abnahme wäre ohnehin keine rechtliche oder betriebliche Freigabe; sie wird hier nicht erteilt. Vollständiger Bericht: `docs/PHASE2E_TECHNICAL_ACCEPTANCE.md` (neun Pflichtabschnitte).

## 4. Phase 3A – Ergebnis

**Vorbereitungsplan vollständig erstellt; Ausführung der Produktionsmigration NO-GO/BLOCKED.** In Phase 3A wurde keine Produktionsdatenbank verbunden, keine Migration ausgeführt, kein Produktionsbackup erstellt, keine Schlüssel gelesen/geändert, keine Vercel-Plattform oder S3-Systeme gelesen/geändert und keine externen Systeme verändert; lokale Env-Dateien wurden nur auf Existenz/Schlüsselnamen geprüft (keine Werte). Der Plan `docs/PHASE3A_PRODUCTION_MIGRATION_PLAN.md` enthält:

- **G-01 – Produktionsstand:** Read-only-Prüfplan (Version, `prisma_contract.contract/ledger/marker`, Ledgeranzahl/-reihenfolge, Marker, Tabellenzahl, Schema-Diff, `DownloadEvent`-Struktur/-zeilen, `LegalDocument`-Aggregate, Extensions, Datenbestände, Alt-Zweig, App-Version) mit Schutzregeln und Abbruchkriterien. Historische Angaben (PostgreSQL 17.2, Anbieter `db.prisma.io`/DB `postgres`, Ledger 25, Marker `8a2e5add…`, 2 Benutzer, 8 Sessions, 1 Plugin, 3 Legal-Dokumente, `DATENSCHUTZ` v1 PUBLISHED, keine Desktop-Tabellen, Live-Domain `https://webradio-weld.vercel.app`) sind **nicht** aktuell bestätigt; „59 Tabellen“ ist widersprüchlich (lokal bei Ledger 25: 76 öffentliche Tabellen + 3 `prisma_contract`-Tabellen).
- **G-02 – Backup:** Vollständiger `pg_dump -Fc` plus Provider-Snapshot/PITR; Format, zwei unabhängige Speicherorte (mind. eine Offsite-Kopie), Dateigröße, SHA-256 nach jedem Transfer, Erstellungszeit UTC/lokal, DB-/Client-Version, Schema-/Ledger-Marker, Prüfsumme (`pg_restore --list`), Aufbewahrung (≥ 30 Tage nach Migration empfohlen), Metadatenprotokoll. Gültigkeit erst durch G-03.
- **G-03 – Restore-Test:** Isolierte PG17-Umgebung (Produktionsmajorität, historisch 17.2), benötigte Extensions (historisch u. a. `prisma_postgres`; früherer PG18-Restore hatte 2 Fehler wegen `prisma_postgres`), getrennte Backup-Kopie, neunstufiger Restore-/Prüfplan (Hash, Restore, Ledger/Marker, Schema-Diff, kritische Tabellen, App-/Prisma-Smoke, optionaler 25→28-Upgrade-Nachweis auf zweiter Kopie, Protokoll). Nicht erfolgreich getesteter Restore = BLOCKER.
- **G-04 – Schlüsselverwahrung:** Bewertung der DPAPI-`CurrentUser`-Bindung als nicht ausreichend; Anforderungen: authentifizierte Verschlüsselung, getrennte Schlüsselverwahrung an zwei Orten, zwei Schlüsselverwalter, unabhängige Wiederherstellbarkeit auf sauberem System, MFA/Zugriffsschutz/Protokollierung, Break-Glass-/Notfallverfahren, Rotation/Verlustfall.
- **G-05 – Vercel Environment:** Prüfliste ohne Werte für `DATABASE_URL_POOLED`/`DIRECT_URL`/`DATABASE_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `CRON_SECRET`, `NEXT_PUBLIC_SITE_URL`, Storage/S3, Auth-/Session-Konfiguration, E-Mail, `LEGAL_*`, GitHub/Integrationen, unzulässige Test-/Bootstrap-Variablen (`TEST_DATABASE_URL`, `ADMIN_BOOTSTRAP_*`, `SYSTEM_ADMIN_*`, `S3_TEST_*`, `TRUST_PROXY`) und Plattform-Konfiguration (Preview/Production getrennt, Cron, Domain). Lokale Prod-Env-Kopie hat nur 4 Schlüssel (`DATABASE_URL_POOLED`, `DIRECT_URL`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL` mit alter Domain; kein `CRON_SECRET`); Vercel-Status unbekannt.
- **G-06 – Legal-Freigabe:** Technische Bestandsaufnahme Impressum, Datenschutz v2, Nutzungsbedingungen, Desktop Account Linking, Download-Tracking, Analytics, Aufbewahrungsfristen, Verantwortlichkeiten, Hosting; Kategorisierung technische Vollständigkeit/fehlende Angaben/Platzhalter/Widersprüche/Übersetzungen/Rechtsprüfung. **Keine Rechtsfreigabe**; offene Punkte u. a. DB-`DATENSCHUTZ` v1 PUBLISHED vs. Code v2, fehlende Löschfristen für Werbedaten, AdPlacement nicht eingebunden vs. Werbeseite, pausierter E-Mail-Versand, nur deutsche Texte/keine freigegebenen Übersetzungen, keine bestätigten AV-/Drittlandnachweise.
- **G-07 – Betreiberfreigabe:** Drei getrennte Freigabepunkte für Migration 26 (additiv, 30 Ops, 4 Tabellen), 27 (additiv, 5 Ops, neue `DownloadEvent`-Tabelle mit 17 Spalten) und 28 (**destruktiv**, 6 `dropColumn`, separate Datenverlust- und Policy-Ausnahme-Freigabe mit „N Zeilen, 6 Spalten“); Pauschalfreigabe genügt nicht; Freigabeprotokoll-Vorlage. Keine Freigabe erteilt.
- **G-08 – Runbook:** 18 Schritte mit jeweils Verantwortlichkeit, Voraussetzung, erwartetem Ergebnis, Abbruchbedingung und Wiederherstellungsmaßnahme; Rollenmodell; Variante A (mehrstufig 26+27 → neuer Code → 28, empfohlen) und Variante B (ein Fenster 26–28 nach separater 28-Freigabe); Recovery-Entscheidungsbaum, Nachweisablage, Stopp-/Abbruchkriterien.

## 5. Alle acht Produktions-Gates (G-01 bis G-08)

| Gate | Anforderung | Status | Nachweis / offener Punkt |
| --- | --- | --- | --- |
| **G-01** | Produktionsstand read-only prüfen: Ledger-Marker, Migrationsanzahl, Tabellen, Schema-Diff, `DownloadEvent`, `LegalDocument`, Voraussetzungen | **BLOCKED / NOT TESTED** | Kein Produktionszugriff; historische Angaben (PG 17.2, Anbieter-Host `db.prisma.io`/DB `postgres`, Ledger 25, Marker `8a2e5add…`, 2 Benutzer, 8 Sessions, 1 Plugin, 3 Legal-Dokumente, keine Desktop-Tabellen) unbestätigt. Lokale Kette bei Ledger 25: 76 öffentliche Tabellen + 3 `prisma_contract`-Tabellen; „59 Tabellen“ ist falsch zugeordnet (Ledger 18). Ziel bei 28: 28 Migrationen/476 Ops, Marker `06df…`, 81 öffentliche Tabellen. |
| **G-02** | Vollständiges, verifiziertes Backup mit Format, Speicherort, Größe, SHA-256, Zeitpunkt, DB-Version, Ledger/Marker, Prüfsumme, Aufbewahrung | **BLOCKED / NOT TESTED** | Kein aktuelles Backup erstellt/geprüft. Historisches Backup vom 2026-11-26 (Ledger 15, Marker `e54862c5…`, 379.888 Bytes, SHA-256 `dd6b7ad0…`) ist veraltet (u. a. Sessions 7→8, fehlende Migrationen) und **nicht** migrationsgültig. |
| **G-03** | Isolierter Restore-Test in passender Umgebung inkl. Extensions, Prisma-Kompatibilität, Ledger, Datenintegrität, kritische Tabellen | **BLOCKED / NOT TESTED** | Kein aktueller erfolgreicher Restore-Test; früherer PG18-Test schlug mit 2 Fehlern wegen `prisma_postgres` fehl. Nicht getesteter Restore = BLOCKER. |
| **G-04** | Schlüsselverwahrung: Verschlüsselung, DPAPI-Abhängigkeiten, unabhängige Wiederherstellbarkeit, Zugriffsschutz, Notfallzugriff | **BLOCKED / NOT TESTED** | Verschlüsselte Kopie DPAPI-`CurrentUser`-gebunden; „KEY STORAGE OPEN“; kein Offsite-/Zweitschlüssel-/Break-Glass-Nachweis. Lokaler Schlüssel allein ist keine ausreichende Strategie. Keine Schlüssel ausgegeben/geändert. |
| **G-05** | Vercel-Environment: `DATABASE_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `CRON_SECRET`, S3, Auth, sonstige migrationsrelevante Variablen | **BLOCKED / NOT TESTED** | Keine Vercel-Einsicht/Änderung. Lokale `.env.vercel.production` enthält nur 4 Schlüssel (`DATABASE_URL_POOLED`, `DIRECT_URL`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL` mit alter Domain), keinen `CRON_SECRET`; `NEXT_PUBLIC_SITE_URL`, Storage/S3, E-Mail, `LEGAL_*` fehlen dort. Ob Vercel diese korrekt gesetzt hat, muss ein berechtigter Betreiber prüfen; keine Werte ausgeben/ändern. |
| **G-06** | Legal-Freigabe: Impressum, Datenschutz, Nutzungsbedingungen, Desktop-Linking, Download-Tracking, Analytics, Retention, Verantwortlichkeiten, Hosting | **BLOCKED / NOT TESTED** | Keine Rechtsfreigabe; Code-Texte (Impressum, Datenschutz v2, Nutzungsbedingungen) technisch weitgehend vollständig, DB-Fassung hat Vorrang und ist historisch `DATENSCHUTZ` v1 PUBLISHED. Offene Widersprüche: DB v1 vs. Code v2, AdPlacement nicht eingebunden vs. Werbeseite, fehlende Löschfristen für Werbedaten, E-Mail-Versand pausiert, nur deutsch/keine freigegebenen Übersetzungen; B-03-Heuristikgrenzen; keine Rechtsprüfung. |
| **G-07** | Betreiberfreigabe je Migration 26, 27, 28; 28 ausdrücklich destruktiv | **BLOCKED / NOT TESTED** | Keine Freigabe erteilt; 26 (additiv, 30 Ops, 4 Tabellen), 27 (additiv, 5 Ops, 17 Spalten), 28 (destruktiv, 6 Drops, separate Datenverlust-/Policy-Ausnahme-Freigabe mit Zeilenzahl). Pauschalfreigabe ist keine Zustimmung zu Datenverlust. |
| **G-08** | Migrations- und Recovery-Runbook mit 18 Schritten und je fünf Pflichtfeldern | **Plan erstellt; Ausführung BLOCKED** | 18 Schritte mit Verantwortlichkeit, Voraussetzung, Ergebnis, Abbruchbedingung, Wiederherstellung in `docs/PHASE3A_PRODUCTION_MIGRATION_PLAN.md`; Ausführung erst nach G-01–G-07. Kein Produktionszugriff, keine Migration. |

**Gate-Gesamtstatus:** Kein Gate ist erfüllt; die Produktionsmigration ist **NO-GO**.

## 6. Risiken

### 6.1 Technische Risiken

1. **B-01c (Hoch, akut):** Stale-Auth-Race in Passwort-/Profil-/Session-Routen; Überschreiben von Passwort/E-Mail und Löschen der neuen Session durch parallelen Request mit altem Auth-Zustand; reproduziert mit Status 200/200 und erfolgreichen Logins. Muss vor jeder Abnahme behoben und dauerhaft getestet werden.
2. **B-05 / Migration 28 (Hoch):** 6 destruktive Drops; bei befüllter Tabelle endgültiger Datenverlust der 6 Spaltenwerte; ältere App nach 28 ohne funktionierendes Download-Tracking (Insert-Fehler abgefangen); App-Rollback ohne DB-Restore funktioniert nur eingeschränkt; Verstoß gegen DEPLOYMENT-Policy ohne ausdrückliche Ausnahme; kein durchgehender 25→28-Lauf und kein PG17-Test.
3. **S3 ungetestet (Mittel):** 6 Integrationstests übersprungen (B-07); Upload-/Download-/Löschpfade nicht unabhängig belegt.
4. **Legal-Heuristik B-03 (Mittel):** False Negatives („Vercel betreibt die Website“, „von Vercel betrieben“) und False Positives (Negation, „Anbieter der Website-Überwachung“); technische Prüfung ersetzt keine Rechtsprüfung.
5. **Produktionskonfiguration (Hoch, ungeprüft):** Lokale Prod-Env-Kopie nur 4 Schlüssel, alte `NEXTAUTH_URL`, kein `CRON_SECRET`; Vercel-Ist unbekannt; mögliche Laufzeit-/Cron-/Auth-/Storage-/Legal-Probleme nach Deployment.
6. **i18n/Teardown (Niedrig):** i18n strict 188/74 unverändert; 13 Lint-Warnungen; Open-Handle-Hinweis ohne nachgewiesenen Leak (mit `--detectOpenHandles` sauber); 16 „unexpected failure“-Build-Logzeilen ohne Exit-Auswirkung.
7. **Datenbank-/Marker-Risiko (Niedrig–Mittel):** Alt-Zweig `20261031T1732_legal_documents` außerhalb der Kette; historische Tabellenzahl 59 vs. 76 (Z-02); falsche Sollwerte könnten Backup-/Restore-Prüfungen verfälschen.
8. **Advisory-Lock-Rollout (Niedrig):** Locks wirken nicht zwischen gemischten Anwendungsversionen; Legal-Schreibvorgänge erst nach vollständigem Rollout.

### 6.2 Rechtliche Risiken

1. **Keine Rechtsfreigabe (G-06):** Impressum, Datenschutz, Nutzungsbedingungen, Desktop-Linking, Download-Tracking, Analytics, Werbung, Retention, Verantwortlichkeiten und Hosting sind nicht rechtlich geprüft.
2. **DB-v1 vs. Code-v2:** Die veröffentlichte DB-Fassung `DATENSCHUTZ` v1 hat Vorrang und ist älter als Code v2; unvollständige/veraltete Pflichtinformationen zu Desktop-Linking, Download-Tracking, Analytics, Werbung, Empfängern und Fristen möglich.
3. **Werbung/Retention:** AdPlacement ist nicht eingebunden, während die Werbeseite existiert; Löschfristen für Werbedaten (AdPlacement/AdImpression/AdClick/AdCampaign) fehlen; E-Mail-Versand ist pausiert, was zu Textaussagen passen muss.
4. **Drittland/Auftragsverarbeitung:** Vercel (Hosting), Prisma Postgres/`db.prisma.io`, ggf. S3, GitHub, Resend; AV-Verträge, Subunternehmer und Transfergrundlagen (SCC/DPF) sind nicht belegt.
5. **Analytics/„anonym“:** Rechtliche Einordnung der Reichweitenmessung als anonym ist zu verifizieren (IP/Logs/Cookies/Einwilligung).
6. **Übersetzungen:** Nur deutsche Texte/keine freigegebenen Übersetzungen; fremdsprachige Rechtstexte erfordern eigene Prüfung/Freigabe.
7. **B-03-Grenzen:** Maschinelle Validierung kann unzulässige Verantwortungsangaben durch Paraphrasen durchlassen oder legitime Texte blockieren; manuelle Rechtsprüfung bleibt erforderlich.
8. **Datenminimierung bei 28:** Löschung der 6 Spalten ist datenschutzrechtlich zu bewerten (Datenminimierung vs. Löschpflichten), insbesondere wenn Migration 27 bereits Daten gesammelt hat; keine Rechtsfreigabe behauptet.

### 6.3 Betriebliche Risiken

1. **Backup/Restore (Hoch):** Kein aktuelles, verifiziertes Produktionsbackup; historisches Backup (2026-11-26) veraltet; früherer Restore-Test fehlerhaft (2 Fehler wegen `prisma_postgres`); ohne getesteten Restore keine Migration.
2. **Schlüsselverwahrung (Hoch):** DPAPI-`CurrentUser`-Bindung ohne Offsite-/Zweitverwahrung/Break-Glass; Verlust des Windows-Profils/Rechners kann verschlüsselte Kopie unbrauchbar machen; „KEY STORAGE OPEN“.
3. **Vercel/Umgebung (Hoch, ungeprüft):** Fehlende/abweichende Variablen möglich (lokale Kopie nur 4 Schlüssel, alte Domain, kein `CRON_SECRET`); Cron-Schutz, Storage, E-Mail, Legal-Fallback und Preview-/Production-Trennung sind zu bestätigen.
4. **Migrationsfenster/Rollback:** Migration 28 destruktiv; App-Rollback ist kein DB-Rollback; Datenverlust seit Backup/Restore-Punkt bei PITR; alte App-Instanzen nach 28 ohne Download-Tracking; keine dokumentierte RPO/RTO-Messung; kein durchgehender 25→28-Testlauf.
5. **Betreiberfreigabe (G-07):** Keine separaten Freigaben für 26/27/28; ohne ausdrückliche 28-Datenverlust-Freigabe und Policy-Ausnahme keine Ausführung; Wartungsfenster und Rollenbesetzung nicht bestätigt.
6. **S3-Testumgebung (B-07):** Fehlt; S3-Verhalten im Betrieb nicht verifiziert.
7. **Monitoring/Smoke:** Kein Produktions-Smoke/Monitoring in Phase 3A; Schwellenwerte und Bereitschaft müssen vor einer späteren Migration festgelegt werden.
8. **Dokumentation:** Fehlende `Pre_Changelog.md` (Z-03), widersprüchliche Tabellenzahl (Z-02), fehlende Gate-Nachweise; Ablage der Nachweise außerhalb des Repositories noch einzurichten.

## 7. Testnachweise und Vergleich mit Phase 2B/2C

| Prüfung | Phase 2B | Phase 2C | Phase 2D/2E (unabhängig geprüft) |
| --- | --- | --- | --- |
| Unit-Suiten / -Tests | 133 / 1584 | 133 / 1589 | **133 / 1589 bestanden**, 26,025 s, Exit 0 |
| Unit gezielt (`legal-template`, `admin-api`) | — | — | 2 Suiten, 29 Tests, 2,815 s, Exit 0 |
| Integration Suiten | 18 bestanden, 1 übersprungen | 18 bestanden, 1 übersprungen | **18 bestanden, 1 übersprungen**, Exit 0 |
| Integration Tests | 295 bestanden, 6 übersprungen | 308 bestanden, 6 übersprungen | **308 bestanden, 6 übersprungen**, 90,056 s; Open-Handle-Hinweis |
| Integration `--detectOpenHandles` | — | — | 18/1 Suiten, 308/6 Tests, 99,602 s, Exit 0, kein Hinweis/Handle |
| Integration gezielt | — | — | 2 Suiten, 48 Tests, 20,418 s, Exit 0 (B-01, B-02, B-10 u. a.) |
| Typecheck | bestanden | bestanden | **Exit 0** |
| Lint | bestanden, 13 Warnungen | bestanden, 13 Warnungen | **Exit 0, 0 Fehler, 13 Warnungen** |
| i18n normal | bestanden | 7×1077 | **7 Sprachen × 1077 Schlüssel vollständig**, Exit 0 |
| i18n strict | offen | 188/74 | **188 Treffer/74 Dateien**, Exit 1 (185 UI-Texte + 3 Beispiel-URLs) |
| Contract-Emit | bestanden | bestanden | **Exit 0**, Hashes unverändert (`storage 06df…`, `profile 3916…`, `execution e79f…`) |
| Fresh-DB-Migration | — | 28/476 | **28/476, Ledger 28, 81 Tabellen, DownloadEvent 11 Spalten**; 2. Lauf „Already up to date“; Exit 0 |
| DB bis Ledger 27 + Upgrade 27→28 | — | 27→28 bestanden | Frisch bis 27 migriert (27/470), danach Upgrade auf 28 (1/6, 6 Drops), Ledger 28, 81 Tabellen, Exit 0 |
| Strict DB Verify | — | bestanden | **Fresh + Upgrade Exit 0** |
| Ledger-25-Simulation | — | — | 25/435, Marker `8a2e5add…`, 76 öffentliche Tabellen, 0 Desktop-Tabellen, keine `DownloadEvent`-Tabelle |
| Production-Build (isoliert, ohne `.env*`) | 920/920 | 920/920 | `npm ci` Exit 0; „Compiled successfully in 11.7s“; **920/920 Seiten (9,4 s)**; Build Exit 0; 16 „unexpected failure“-Logzeilen ohne Exit-Auswirkung |
| S3-Integration | BLOCKED | BLOCKED | **BLOCKED** (1 Suite/6 Tests übersprungen, keine `S3_TEST_*`-Umgebung) |
| B-03-Probe | — | — | 39 Sollfälle (18/18 BLOCK blockiert, 21/21 ALLOW erlaubt) + 7 Zusatzproben (2 FN, 2 FP) = 46 Fälle |
| B-01c-Race-Proben | — | — | 2 temporäre Integrationstests: beide Szenarien reproduziert (Status 200/200; Logins erfolgreich); Testdateien entfernt |
| `git diff --check` | — | — | Exit 0, keine Whitespace-Fehler |
| Arbeitsbaum | — | — | weiterhin 67 verfolgte Änderungen + 16 vorbestehende untracked Einträge + 4 neue Berichte; HEAD unverändert |

**Nicht ausgeführt:** Produktionsdatenbank-Zugriffe, Produktionsbackup, aktueller Restore-Test, Vercel-Prüfung, produktive oder isolierte S3-Tests (keine Umgebung), Deployment, Browser-/E2E-Test, Last-/Penetrationstests, Rechtsprüfung. Der Build ist ein isolierter Compile/Static-Generation-Lauf mit Platzhalter-Env, kein Laufzeit-Smoke. Ein erfolgreicher lokaler Testlauf ist kein Nachweis für Produktionstauglichkeit oder rechtliche Konformität.

## 8. Migrationskompatibilität

| Migration / Aspekt | Technische Bewertung |
| --- | --- |
| Kette bis Ledger 25 | Lokal: 25 Migrationen/435 Ops, Marker `8a2e5add…`, 76 öffentliche Tabellen, 3 `prisma_contract`-Tabellen, keine Desktop-Tabellen, keine `DownloadEvent`-Tabelle. Weicht von der historischen Angabe „59 Tabellen“ ab (Z-02); Produktion ungeprüft (G-01). |
| Migration 26 (`20261218T2005_desktop_account_linking`) | 30 Ops, 4 neue Tabellen (80 öffentliche Tabellen); additiv, keine Löschung. |
| Migration 27 (`20261227T1611_download_events`) | 5 Ops, neue Tabelle `DownloadEvent` mit 17 Spalten inkl. 6 `NOT NULL DEFAULT`-Spalten (81 öffentliche Tabellen); additiv. Alte App schreibt die 6 Spalten, neue nutzt Defaults; beide mit Schema 27 kompatibel. |
| Migration 28 (`20261229T1457_minimize_download_events`) | 6 destruktive `dropColumn`-Ops: `browser`, `browserVersion`, `countryCode`, `deviceClass`, `os`, `referrerHost`; `DownloadEvent` danach 11 Spalten. Zielmarker `06df…`. |
| Aktueller HEAD (Contract `06df…`) | Liest/schreibt die 6 Spalten nicht; Download-Route schreibt 11 Spalten, Fehler per `Promise.allSettled` abgefangen, Redirect bleibt; Analytics/Reports nutzen Aggregate; Retention löscht nach `occurredAt`. |
| Bereits deployte ältere App nach 28 | Kein Absturz, Redirect/Smoke funktionieren; Download-Tracking-Inserts schlagen wegen fehlender Spalten fehl (abgefangen) → kein fehlerfreier Tracking-Betrieb; keine Lesepfade betroffen. |
| Rollback Anwendung ohne DB-Restore | Technisch möglich (alte App läuft gegen Schema 28), aber Download-Tracking bleibt wirkungslos; die 6 Spaltenwerte sind ohne Backup/PITR nicht wiederherstellbar. Kein funktionaler vollständiger Rollback. |
| Rollback Datenbank | Ohne Backup/PITR nicht möglich; additive Gegenmigration könnte Spalten ohne historische Werte wieder anlegen. App-Rollback ist kein DB-Rollback. |
| Datenverlust | Bei Ledger 25/26 und leerer Tabelle vor 28: 0 Zeilen (sofern keine Schreiber zwischen 27 und 28). Bei Ledger 27 mit befüllter Tabelle: endgültiger Verlust der 6 Spaltenwerte aller Zeilen; Zeilenzahl aus G-01. |
| DEPLOYMENT-Policy | `docs/DEPLOYMENT.md:335–353` verlangt bei destruktiven Operationen Abbruch/additive Alternative; 28 benötigt ausdrückliche Policy-Ausnahme und separate Betreiberfreigabe (G-07). |
| Mehrstufigkeit | Empfohlen: 26+27 additiv → neuer Code → Beobachtung → frisches Backup → 28 destruktiv mit separater Freigabe. Alternative: 26–28 in einem Fenster nach Backup und ausdrücklicher 28-Datenverlust-Freigabe. |
| Nachweise | `refs/db.json` = `06df…` = `storageHash` = `migration.json.to`; Contract-Emit unverändert; Fresh 28/476, Upgrade 27→28 (1/6), Strict Verify Exit 0. Nicht belegt: durchgehender 25→28-Lauf, PG17-Lauf, Produktionsbedingungen. Migration 28 wurde nicht verändert. |

## 9. Backup-/Restore-Status

| Punkt | Status |
| --- | --- |
| Aktuelles Produktionsbackup (G-02) | **Nicht vorhanden/ungeprüft** – kein Produktionszugriff, kein Backup erstellt. |
| Historisches Backup | 2026-11-26, Ledger 15, Marker `e54862c5…`, 379.888 Bytes, SHA-256 `dd6b7ad0…`; **veraltet** (Session-Anstieg 7→8, fehlende Migrationen 16–28) und nicht als Migrationsbackup gültig. |
| Verschlüsselung / Schlüssel (G-04) | Verschlüsselte Kopie DPAPI-`CurrentUser`-gebunden; „KEY STORAGE OPEN“; keine unabhängige Zweitverwahrung, kein Offsite-/Break-Glass-Nachweis; keine Schlüssel ausgegeben/verändert. |
| Restore-Test (G-03) | **Nicht bestanden/nicht aktuell geprüft:** historischer PG18-Test mit 2 Fehlern wegen `prisma_postgres`; kein erfolgreicher isolierter Restore der Produktion. Gilt als BLOCKER. |
| Lokale DB-Prüfungen (kein Produktionsrestore) | PostgreSQL 18.4: Fresh 28/476 (81 Tabellen), Upgrade 27→28 (1/6, 81 Tabellen), Strict Verify Exit 0, Ledger-25-Simulation (25/435, 76 Tabellen); nur lokale Nachweise, ersetzen weder Produktionsbackup noch PG17-Restore-Test. |
| Erforderlich vor Migration | G-01 read-only, frisches vollständiges Backup mit SHA-256/Zweitkopie/Provider-Snapshot, isolierter PG17-Restore-Test inkl. Extension `prisma_postgres` und App-/Prisma-Smoke, unabhängige Schlüsselverwahrung, dokumentierte Aufbewahrung (≥ 30 Tage nach Migration empfohlen), PITR-/RPO-/RTO-Klärung. |

**Backup-/Restore-Gesamtstatus: BLOCKER – nicht erfüllt.** Ein nicht erfolgreich getesteter Restore verhindert die Produktionsmigration.

## 10. Klassifikation A–E

| Kategorie | Bewertung |
| --- | --- |
| **A. Technisch bestanden** | Lokale, unabhängig wiederholte Prüfungen ohne offenen Fehler: Unit 133 Suiten/1589 Tests; Integration 18/1 Suiten · 308/6 Tests; Typecheck; Lint (0 Fehler, 13 Warnungen); i18n normal (7×1077); Contract-Emit; Fresh-Migration 28/476; Upgrade 27→28; Strict DB Verify; isolierter Build 920/920; `git diff --check`. Befunde: **B-01a** (Login-Fingerabdruck/`FOR NO KEY UPDATE`/`loginWithCredentials`), **B-01b** (`deleteAll()`-Reichweite, Session-/Desktop-Widerruf), **B-02** (idempotentes Legal-Publishing), **B-04** (Marker/Contract/Snapshots), **B-06** (Permissions), **B-10** (Advisory Locks); **B-03-Kern** (Zielaussage blockiert, reine Hosting-Angabe erlaubt). |
| **B. Technisch mit Einschränkungen bestanden** | Nur eingeschränkt/auflagenbehaftet: **B-03** (Heuristik-FN/FP, Rechtsprüfung nötig – WARNING), **B-05** (Migration 28 technisch lauffähig, aber destruktiv, Policy-Ausnahme/Betreiberentscheidung – WARNING Hoch), **B-08** (i18n strict 188/74 – WARNING), **B-09** (Open-Handle-Hinweis, `--detectOpenHandles` sauber – WARNING), **Z-01** (`USER_LOGIN`-Audit vor Session – WARNING), **Z-02** (59 vs. 76 Tabellen – WARNING), **Z-03** (`Pre_Changelog.md` fehlt – WARNING), 13 Lint-Warnungen, Rollout-Hinweis Advisory Locks. |
| **C. Nicht geprüft** | **S3** (B-07, keine isolierte Umgebung), **Produktionsdatenbank/Produktionsstand** (G-01), **Produktionsbackup** (G-02), **Restore der Produktion** (G-03), **Schlüsselverwahrung in der Praxis** (G-04, nur dokumentarisch), **Vercel-Environment** (G-05), **Rechtsfreigabe** (G-06), **Betreiberfreigabe** (G-07), **Browser-/Deployment-Laufzeit**, **durchgehender 25→28-Lauf**, **PG17-Lauf**. |
| **D. Blockiert** | **B-01c** (Hoch, FAIL) blockiert die technische Abnahme; **B-07** (S3) blockiert; **G-01 bis G-08** blockieren die Produktionsmigration, insbesondere **G-02/G-03** (kein frisches Backup, kein getesteter Restore), **G-04** (keine unabhängige Schlüsselverwahrung), **G-05** (ungeprüfte Vercel-Konfiguration), **G-06** (keine Rechtsfreigabe), **G-07** (keine Freigaben, insbesondere keine 28-Datenverlust-Freigabe). |
| **E. Nicht freigegeben** | **Technische Abnahme (Phase 2E): verweigert / NO-GO**; **Produktionsmigration: NO-GO**; **Rechtsfreigabe: nicht erteilt**; **Betreiberfreigabe 26/27/28: nicht erteilt**; **Deployment: nicht freigegeben**; **S3-Tests: nicht als PASS freigegeben**. Phase 3A liefert ausschließlich den Vorbereitungsplan; keine Freigabe zur Ausführung. |

## 11. Abschließende Empfehlung

**Gesamtergebnis: NO-GO für die technische Abnahme und für die Produktionsmigration.**  
**CONDITIONAL GO ausschließlich für die klar begrenzten, nicht-produktiven Vorbereitungs- und Korrekturschritte** (Behebung B-01c mit dauerhaften Race-Tests, isolierte S3-Tests, G-01-read-only-Aufnahme, Backup-/Restore-/Schlüssel-/Vercel-/Rechts-/Betreiber-Nachweise). Dies ist **keine** Freigabe für Phase 3B, für ein Deployment oder für die Produktionsmigration.

**Reihenfolge der nächsten Schritte (jeweils separater Auftrag/Freigabe):**

1. **B-01c beheben:** Passwort-, Profil- und Session-Widerrufsrouten mit Zeilensperre (`FOR NO KEY UPDATE`) und erneuter Session-/Credential-Revalidierung innerhalb der Schreibtransaktion absichern; deterministische Race-Integrationstests für Passwort- und E-Mail-Szenario dauerhaft aufnehmen; gezielte und vollständige Tests + erneuter unabhängiger Audit.
2. **Z-01 beheben** (`USER_LOGIN`-Audit erst nach erfolgreicher Session-Erstellung) oder als akzeptiert dokumentieren.
3. **B-07:** Isolierte S3-Testumgebung bereitstellen, 6 übersprungene Tests ausführen, Testdaten/Bucket aufräumen, Ergebnis dokumentieren.
4. **G-01:** Read-only-Bestandsaufnahme in Produktion durch berechtigten Betreiber; tatsächlichen Ledger/Marker/Tabellenbestand (59 vs. 76 klären), `DownloadEvent`, `LegalDocument`, Extensions und App-Version messen.
5. **G-02/G-03/G-04:** Frisches vollständiges Backup mit SHA-256 und unabhängiger Zweitkopie/Offsite; isolierter PG17-Restore-Test inkl. `prisma_postgres`, Ledger/Marker, Schema-Diff, kritischen Tabellen und App-Smoke; unabhängige Schlüsselverwahrung mit zwei Verwaltern und Break-Glass-Verfahren.
6. **G-05/G-06/G-07:** Vercel-Prüfliste durch Betreiber ohne Wertausgabe; qualifizierte Rechtsprüfung und Aktualisierung der maßgeblichen DB-Texte (Widersprüche, Fristen, Empfänger, Übersetzungen); getrennte ausdrückliche Betreiberfreigaben für 26, 27 und 28 inklusive separater 28-Datenverlust- und Policy-Ausnahme-Freigabe mit Zeilenzahl.
7. **G-08:** Runbook anhand der gemessenen Ausgangslage finalisieren, Wartungsfenster und Rollen besetzen, Variante A (mehrstufig) bevorzugen; erst nach vollständiger Erfüllung aller Gates und erneuter unabhängiger Prüfung über die Produktionsmigration in einer eigenen Phase entscheiden.

**Ausdrückliche Bestätigungen für diese Mega-Phase:**

- Keine Commits, keine Pushes, keine Merges, keine PRs, keine Releases/Tags, keine Deployments.
- Keine Produktionsdatenbank verbunden, keine Produktionsmigration ausgeführt, kein Backup in Produktionssystemen erstellt, keine produktiven S3-Zugriffe.
- Keine Vercel-Plattform oder S3-Systeme gelesen/geändert; lokale Env-Dateien nur auf Existenz/Schlüsselnamen geprüft, keine Werte gelesen/ausgegeben; keine externen Systeme verändert, keine Secrets oder Zugangsdaten ausgegeben.
- Keine Änderungen an anderen Worktrees oder am Desktop-WebRadio-Repository; vorhandene 67 Änderungen und 16 untracked Einträge nicht zurückgesetzt.
- Keine Quellcode-, Test- oder Migrationsänderung; nur die vier Berichte neu erstellt; temporäre Testdateien, PG-Cluster, Build-Kopie und Logs/Skripte bereinigt; `Pre_Changelog.md` nicht erfunden; HEAD `2738fdbdb3a058083fdff575eebd7be0b2d2ef89` auf Branch `feature/phase1b-rbac` unverändert.
- **Phase 3B oder Produktionsmigration nicht begonnen.** Nach Abschluss wird gestoppt.

**Erstellte Berichte:** `docs/PHASE2D_AUDIT_REPORT.md`, `docs/PHASE2E_TECHNICAL_ACCEPTANCE.md`, `docs/PHASE3A_PRODUCTION_MIGRATION_PLAN.md`, `docs/MEGA_PHASE_ACCEPTANCE_REPORT.md`.
