# WebRadio Cloud & Plattform – Roadmap (Detail)

Stand: 18. Dezember 2026 · Grundlage: [`../PLATFORM_INVENTORY.md`](../PLATFORM_INVENTORY.md) ·
Übersicht: [`../../ROADMAP.md`](../../ROADMAP.md) · Arbeitspakete:
[`WORK_PACKAGES.md`](WORK_PACKAGES.md)

Diese Detail-Roadmap löst die frühere Fassung (Phasen 1–8) ab und ordnet die
bereits enthaltenen Themen in die 12 Phasen des Gesamtauftrags ein. Neu
gegenüber der vorherigen Fassung: MFA als Phase 7, Discord OAuth2 als Phase 8;
alle folgenden Phasen verschieben sich entsprechend, weitere Cloud-Funktionen
und abschließende Sicherheitsprüfung sind in Phase 12 zusammengeführt. Phase 5
ist ausdrücklich **DEFERRED**.

| Frühere Phase | Jetzt |
|---|---|
| 1 Architektur und Spezifikation | Phase 1 |
| 2 Server- und Mail-Infrastruktur | Phase 5 (DEFERRED) |
| 3 Kontoverbindung Desktop-App | Phase 6 |
| — (neu: MFA) | Phase 7 |
| 6 Discord OAuth2 (vormals Phase 7) | Phase 8 |
| 6 Discord-Bot | Phase 9 |
| 4 Store-Integration | Phase 10 |
| 5 Heartbeat | Phase 11 |
| 7 Weitere Cloud-Dienste + 8 Sicherheit/Produktivstart | Phase 12 |

Jede Phase nennt Ziel, Funktionen, technische Anforderungen, Abhängigkeiten,
Sicherheit, Datenschutz, Akzeptanzkriterien, Testanforderungen, Status und
offene Aufgaben. Details je System stehen in `docs/architecture/`.

---

## Phase 1 – Bestandsaufnahme, Architektur und Spezifikation

**Status:** COMPLETED (Dokumentationsstand)
**Ziel:** Ist-Zustand belegen, Zielbild und Schnittstellen festlegen.
**Ergebnis:** `PLATFORM_INVENTORY.md`, diese Roadmap, `WORK_PACKAGES.md`,
Architekturkonzepte unter `docs/architecture/`.
**Offene Aufgaben:** Konzepte für Desktop-Anwendung und Bot mit deren Quellen
abgleichen. Das Desktop-Repository (`YourEliteSystems/WebRadio`) wurde in
Phase 6 lesend untersucht und im Konzept `DESKTOP_ACCOUNT_LINKING.md`
berücksichtigt; das Bot-Repository (`HobbyScripter/Discord-Bot`) ist noch nicht
analysiert (Phase 9).

---

## Phase 2 – Globales Rollen- und Berechtigungssystem

**Status:** COMPLETED in der Entwicklungsumgebung (Produktionsmigration offen) · **Umsetzung:** [`../architecture/PERMISSIONS.md`](../architecture/PERMISSIONS.md) · **Bericht:** [`../PHASE_PLATFORM2_PERMISSIONS_REPORT.md`](../PHASE_PLATFORM2_PERMISSIONS_REPORT.md)

**Ziel:** Rollenhierarchie erhalten und um granulare, serverseitig geprüfte
Berechtigungen erweitern, die alle Module nutzen.

**Funktionen**
- Berechtigungskatalog (Module: Benutzer, Rollen, News, Store, Entwicklerportal, System, Heartbeat, Discord) aus Beispielen des Auftrags vervollständigt; aktuell 48 Permissions (inkl. `news.submit`/`news.review`).
- Rollen bündeln Berechtigungen; bestehende Rollen behalten ihre bisherigen Fähigkeiten durch eine Datenmigration.
- Rollenverwaltung: Rechte einsehen, Rollen erstellen/bearbeiten (nur ergänzend, keine Aufweichung der Hierarchie), Rechte zuweisen/widerrufen.
- Schutz: Benutzer können sich keine Rechte geben; `ADMIN` kann geschützte `SYSTEM_ADMIN`-Rechte und -Konten nicht ändern; letzter Systemadmin bleibt geschützt.
- Kritische Rechteänderungen werden revisionssicher protokolliert (wer, was, vorher/nachher, Grund).

**Technische Anforderungen**
- Tabellen `Permission`, `RolePermission`, `UserPermissionOverride` und Service `src/lib/permissions.ts` sind umgesetzt.
- Effektive Rechte = Rollenbündel + direkte Overrides, aus PostgreSQL bei jeder Prüfung ermittelt; keine Rechte aus JWT/Client.
- Helfer `requirePermission()`, `authorizePermission()` für Seiten, Route Handler und Server Actions; bestehende `requireAdminSession`/`requireRoleSession` bleiben kompatibel.
- Änderungen transaktionsgesichert mit Sperren analog `lockPrivilegedUsers`.
- Migration erhält bestehende Nutzerrechte: `ADMIN` erhält alle Admin-Berechtigungen, `SYSTEM_ADMIN` alle, `DEVELOPER` die Developer-Rechte, `USER` Basisrechte.

**Abhängigkeiten:** keine (zuerst umsetzen).
**Sicherheit:** serverseitige Prüfung, Same-Origin und Rate-Limit für Rechte-Endpunkte, Audit-Einträge ohne Secrets.
**Datenschutz:** Nur Rollen-/Rechtezuordnungen, keine zusätzlichen personenbezogenen Daten.
**Akzeptanzkriterien**
- Bestehende Admin-/Developer-Funktionen funktionieren unverändert weiter (Regressionstests).
- Ein `ADMIN` ohne `roles.manage` kann keine Rollen ändern; ein `ADMIN` kann `SYSTEM_ADMIN`-Rechte nicht ändern.
- Letzter `SYSTEM_ADMIN` kann nicht herabgestuft oder gelöscht werden.
- Jede kritische Rechteänderung erzeugt genau einen Audit-Eintrag.
- Berechtigungsschutz greift in UI und API (API ist die Grenze).
**Testanforderungen:** Unit (Rechteauflösung, Hierarchie), Integration (Migration der Bestandsrechte, Schutzregeln, Nebenläufigkeit), API-Berechtigungstests je Endpunktgruppe, UI-Rendering je Recht.
**Offene Aufgaben:** Produktionsmigration und -deployment (nur mit Freigabe); geplante Module `mfa` (Phase 7) und ggf. `desktop`-Adminrechte additiv ergänzen.

---

## Phase 3 – WebRadio-News-System

**Status:** COMPLETED (Dev) · **Konzept:** [`../architecture/NEWS.md`](../architecture/NEWS.md) · **Bericht:** [`../PHASE_PLATFORM3_NEWS_REPORT.md`](../PHASE_PLATFORM3_NEWS_REPORT.md)

**Ziel:** Offizielles WebRadio-News-System vollständig machen; ausschließlich für offizielle Nachrichten.

**Umgesetzt (Dev):** Verwaltung, Status/Zeitsteuerung, Bilder/Medien, Markdown, Vorschau, Audit, Cron, Übersetzungsanschluss; dynamische Kategorien (`NewsCategory`) mit Verwaltung; Redaktionsworkflow `DRAFT → IN_REVIEW → APPROVED → PUBLISHED/SCHEDULED → ARCHIVED` inkl. Rücknahmen und Pflichtgrund; Hervorheben, Autorzuordnung und öffentliche Anzeige (Name, nie E-Mail); öffentliche Seite mit Suche, Kategorienfilter, Pagination und hervorgehobenen Artikeln; SEO `seoTitle`/`seoDescription` übersetzbar, `hreflang` und Sitemap; granulare `news.*`-Rechte inkl. neuer `news.submit`/`news.review`.

**Bewusst zurückgestellt:** RSS (`/news/rss.xml` kollidiert mit Slug/Proxy, keine RSS-Infrastruktur).
- Mehrsprachigkeit: sprachabhängige Titel/Inhalte, SEO-Metadaten je Sprache, klare Kennzeichnung fehlender Übersetzungen in Redaktion und öffentlicher Ansicht (Fallback Deutsch).
- Berechtigungsschutz über `news.*` (Phase 2).

**Technische Anforderungen**
- Migrationen additiv (`NewsCategory`, Zuordnung am Artikel, `authorId`, `isFeatured`, Status `IN_REVIEW` o. ä. mit Übergangsregeln in `news/status.ts`).
- Öffentliche Abfragen filtern weiterhin serverseitig auf Status, Zeitfenster und Kategorie; `no-store`.
- Übersetzungen über bestehende `ContentTranslation` und den Übersetzungsmotor; fehlende Übersetzungen werden markiert, nicht automatisch veröffentlicht.
- SEO: `hreflang`, Open Graph, Sitemap je Sprache; RSS optional, wenn es zur Architektur passt (Next.js Route Handler, XML escaped).

**Abhängigkeiten:** Phase 2 (Berechtigungen).
**Sicherheit:** serverseitige Rechte je Aktion, Eingabevalidierung, kein HTML, Slug-Prüfung im Proxy, Rate-Limits für öffentliche Suche, XSS-Schutz.
**Datenschutz:** Autorenangabe nur Name/Anzeigename, keine E-Mail; keine personenbezogenen Daten in öffentlichen APIs.
**Akzeptanzkriterien**
- Kategorien sind ohne Codeänderung anlegbar/deaktivierbar; bestehende Artikel bleiben sichtbar.
- Ein Redakteur mit `news.create`/`news.edit_own` kann nur eigene Entwürfe bearbeiten; `news.publish` ist separat geschützt.
- Suche, Filter und Pagination liefern nur veröffentlichte Artikel im gültigen Zeitfenster.
- Fehlende Übersetzung ist sichtbar gekennzeichnet und fällt kontrolliert auf Deutsch zurück.
**Testanforderungen:** Unit (Übergangsregeln, Suche/Filter), Integration (Migration, Kategorien, Rechte, Übersetzungen, Zeitfenster), API-, E2E- und SEO-Tests.
**Offene Aufgaben:** Kategorie-Zuordnung mehrsprachig? (nur Anzeigename übersetzt, Slug neutral), RSS-Entscheidung; Produktionsmigration und -deployment.

---

## Phase 4 – Zentrales Notification-System

**Status:** COMPLETED (Dev) · **Architektur:** [`../architecture/NOTIFICATIONS.md`](../architecture/NOTIFICATIONS.md) · **Bericht:** [`../PHASE_PLATFORM4_NOTIFICATIONS_REPORT.md`](../PHASE_PLATFORM4_NOTIFICATIONS_REPORT.md)

Umgesetzt: zentraler Service, In-App-Zentrum (Glocke, Zähler, Übersicht, Filter, gelesen/alle/archiviert, Prioritäten/Gruppierung, mobil), Einstellungen je Kategorie/Kanal mit Pflichtschutz, Dedupe/Rate-Limit/Retention, Zustellstatus mit Retry/Backoff für externe Kanäle, Admin-Broadcast und Integrationen in Konto/Sicherheit, News, Store, Entwicklerportal, Moderation, Senderverzeichnis und Administration. E-Mail-, Desktop-, Discord- und Push-Adapter sind über dieselbe Schnittstelle vorbereitet und standardmäßig aus; die E-Mail-Anbindung folgt mit Phase 5, Discord/Heartbeat/Releases mit den jeweiligen Modulen. Produktionsmigration und -deployment stehen aus.

**Ziel:** Ein zentraler Service für alle Module; keine getrennten Insellösungen.

**Funktionen**
- In-App-Zentrum: Glocke in der Navigation, ungelesener Zähler, Übersicht, einzeln/alle als gelesen, Archivieren, Kategorienfilter, Prioritäten (Information, Erfolg, Warnung, Kritisch).
- Benutzereinstellungen je Kategorie/Kanal.
- Kanäle gestaffelt: In-App (umgesetzt); später E-Mail (Phase 5), Desktop (Phase 6; nur mit separatem Opt-in, nie durch Kontoverknüpfung), Discord (Phase 8/9; nur mit Einwilligung), Push optional.
- Ereignisse aus Konto, News, Store, Entwicklerportal, Moderation, Discord, Heartbeat, Administration.
- Deduplizierung/Idempotenz, Rate-Limits, Aufbewahrung und automatische Bereinigung, Zustellstatus und Wiederholung für externe Kanäle.
- Bestehende Senderverzeichnis-Mails auf den Dienst umstellen (ohne Verhalten zu verlieren).

**Technische Anforderungen**
- Modelle: `Notification`, `NotificationPreference`, `NotificationDelivery` (Kanal, Status, Versuche, Fehlercode), optional `NotificationTemplate`.
- Service `src/lib/notifications/` mit `notify({ userId, category, priority, titleKey, bodyKey, data, dedupeKey })`; Inhalte über i18n-Keys, keine sensiblen Daten im Text.
- Idempotenz über Unique-Key (`userId`, `dedupeKey`); externe Zustellung asynchron über Queue-Tabelle und Cron/Worker mit Backoff und Maximalversuchen.
- Aufbewahrung: Standardfrist (z. B. 90 Tage) konfigurierbar, Job löscht alte Einträge; Archiv bleibt bis Frist.
- Berechtigungen: `system.notifications.manage` (geschützt) für Vorlagen/globale Einstellungen; jeder Nutzer sieht nur eigene Benachrichtigungen.

**Abhängigkeiten:** Phase 2; E-Mail-Kanal zusätzlich Phase 5; Desktop-Kanal Phase 6 (mit Opt-in); Discord-Kanal Phase 8/9.
**Sicherheit:** IDOR-Schutz (Zugriff nur auf eigene Einträge), CSRF/Same-Origin, Rate-Limits, keine Secrets/Token in Texten, XSS-sichere Darstellung.
**Datenschutz:** Datenminimierung, Zweckbindung, Aufbewahrungsfrist, Widerruf von Kanälen, keine automatische E-Mail/Discord/Desktop-Zustellung für interne Systemmeldungen.
**Akzeptanzkriterien**
- Jedes Modul kann über denselben Service Benachrichtigungen erzeugen.
- Doppelte Auslösung mit gleichem `dedupeKey` erzeugt genau einen Eintrag.
- Kanal-Fehler blockieren die In-App-Zustellung nicht; Wiederholung mit Backoff sichtbar im Zustellstatus.
- Alte Einträge werden nach Frist automatisch entfernt; Nutzer sehen und ändern ihre Einstellungen.
**Testanforderungen:** Unit (Dedupe, Präferenzen, Rate-Limit), Integration (Zustellung/Retry/Retention, Rechte, IDOR), API-/UI-Tests (Glocke, Zähler, Filter, gelesen/archiviert), Ausfalltests.
**Offene Aufgaben:** Produktionsmigration/-deployment; Adapter für E-Mail (Phase 5), Desktop (Phase 6), Discord (Phase 8/9) aktivieren.

---

## Phase 5 – Eigene Server- und Mail-Infrastruktur (DEFERRED)

**Status:** DEFERRED · **Konzept:** [`../architecture/INFRASTRUCTURE_AND_MAIL.md`](../architecture/INFRASTRUCTURE_AND_MAIL.md)
**Vorhanden:** `deploy/` (Compose, native systemd, Caddy, Backups, Restore-Drill, Monitoring, Offsite lokal), Guides `SELF_HOSTED_DEPLOYMENT_GUIDE.md`, `SELF_HOSTED_SECURITY_HARDENING.md`, `DISASTER_RECOVERY_GUIDE.md`, `HOSTING_MIGRATION_GUIDE.md`; Self-hosted Betrieb in Testumgebung validiert.

**Ziel:** Verlässliche, anbieterunabhängige Betriebsgrundlage (Debian, PostgreSQL, Node, Reverse Proxy, TLS, Firewall, Secret-Verwaltung, Monitoring, Backups, dokumentierte Wiederherstellung) und eigene Mail-Infrastruktur unter einer `.de`-Domain.

**Ausdrücklich zurückgestellt:** Phase 5 wird **nicht begonnen**. Keine Server-, DNS-, Firewall-, ACME-, Mail- oder Produktivänderungen. Die vorhandenen Konzepte und Testartefakte bleiben erhalten; eine spätere Wiederaufnahme erfordert ausdrückliche Freigabe und eine gesonderte Spezifikation.

**Offene Funktionen (bei späterer Wiederaufnahme)**
- Zielserver bereitstellen und härten; DNS, Firewall, ACME; Produktiv-Secrets im Passwortmanager; Root-Installation der Units.
- Externe Offsite-Kopie (SSH/S3) einrichten und testen.
- Mail: Domäne unter `.de`, Postfächer/Adressen, SMTP-Versand (bestehender Code aktivieren), **Empfang** (MTA + IMAP oder Weiterleitung), SPF/DKIM/DMARC, TLS, Spam-/Missbrauchsschutz, Zustellungsüberwachung (Bounces, DMARC-Berichte).
- Umgebungen Development/Test/Production trennen und dokumentieren.
- Automatische Sicherheitsupdates, Ressourcenüberwachung, Alarmwege.

**Abhängigkeiten:** Domaininhaber, DNS-Zugang, Serverzugang, Freigaben (alles BLOCKED); Freigabe zur Wiederaufnahme.
**Sicherheit:** nur 22/80/443 öffentlich, Mail-Ports nach Bedarf; keine Secrets in Images/Backups/Logs; TLS überall; getrennte DB-Rollen; Fail2ban/Edge-Schutz.
**Datenschutz:** Mailinhalte nur so lange wie nötig; Transportverschlüsselung; Löschkonzept für Postfächer; AV-/Spamfilter datenschutzkonform.
**Akzeptanzkriterien (später):** `preflight.sh` 0 FAIL, App/Proxy/DB laufen, Health/Ready 200, TLS gültig; Backup + Restore-Drill im Zielmodus erfolgreich, Offsite-Kopie extern verifiziert; Testmail kommt an, SPF/DKIM/DMARC „pass", Empfang einer Antwort funktioniert, Missbrauchsschutz aktiv; Monitoring 0 FAIL, Alarmweg getestet.
**Testanforderungen (später):** Betriebsprobe, Restore auf frischer Umgebung, Mail-Zustelltest, DMARC-Auswertung, Firewall-Scan von außen.
**Offene Aufgaben:** alle produktiven Schritte (freigabepflichtig), Mail-Server-Auswahl, Domainname; **keine Umsetzung, solange DEFERRED**.

---

## Phase 6 – Kontoverknüpfung Desktop-Anwendung ↔ Website

**Status:** PLANNED (Bestandsaufnahme und Konzept liegen vor; Umsetzung und Migration erst nach Freigabe) · **Konzept:** [`../architecture/DESKTOP_ACCOUNT_LINKING.md`](../architecture/DESKTOP_ACCOUNT_LINKING.md) · **Bericht:** [`../PHASE_PLATFORM6_PLANNING_REPORT.md`](../PHASE_PLATFORM6_PLANNING_REPORT.md)

**Ziel:** Bestehendes WebRadio-Konto sicher in der Desktop-App nutzen, ohne dauerhafte Passwörter in der App, ohne Client-Rechteübernahme und ohne automatische Telemetrie-Einwilligung.

**Bestandsaufnahme:** Website-Auth/Sessions/Permissions geprüft; Desktop-Repo `YourEliteSystems/WebRadio` ist öffentlich erreichbar und wurde gelesen (Electron 44.4.1, React 19, Node ≥ 26, JavaScript, Version `1.0.8-rc.1`, vorhandenes OAuth-Muster `MediaHubOAuth.js` mit Systembrowser/Loopback/PKCE). Keine Desktop-Verknüpfung im Bestand.

**Funktionen:** Kontoverknüpfung über Systembrowser mit Authorization Code + PKCE (S256) und Loopback-Callback auf `127.0.0.1`; Anzeige/Verwaltung verknüpfter Geräte unter `/account/security`; Abmelden einzelner/aller Geräte; Ablauf, Rotation und Widerruf von Tokens; Reauth für die Freigabe; Offline-/Fehlerverhalten; MFA-Hooks für Phase 7.

**Technische Anforderungen**
- Kein Client-Secret; PKCE S256, `state`, exakte Loopback-URI, Autorisierungscode nur gehasht/60 s/einmalig; Reauth ≤ 10 min vor Freigabe; Same-Origin/CSRF auf Browser-Aktionen.
- Modelle `DesktopClient`, `DesktopAuthRequest`, `DesktopDevice`, `DesktopSession`; Tokens nur gehasht (SHA-256), widerrufbar; Access 15 min, Refresh 30 Tage inaktiv/90 Tage absolut, Rotation + Reuse-Erkennung; Refresh nur Single-Flight in der App.
- API versioniert unter `/api/v1/desktop/*` (Token, Revoke, Me); Browser-/Konto-APIs für Consent und Geräte; Rechte immer serverseitig aus Benutzer/Rolle/Permissions.
- Desktop: Tokens nur im Main-Prozess, Speicherung via Electron `safeStorage` (fail-closed ohne sicheren Schlüsselspeicher), neue `account:*`-IPC nur für das Einstellungsfenster, Einstellungsseite „Konto“, keine Tokens im Renderer/Logs.
- Integration mit bestehendem Kontosystem: Sperre/Passwort-Reset/Passwortänderung/„alle Sitzungen“ widerrufen Desktop-Sitzungen; Kontolöschung kaskadiert.
- MFA-Vorbereitung: gemeinsamer Reauth-Helfer, Policy-Hook `mfa_required`/Step-up, `assuranceLevel`-Feld; keine MFA-Umsetzung in Phase 6.

**Abhängigkeiten:** Phase 2 (Rechte), Desktop-Repo (geprüft); Phase 7 (MFA) erweitert die Hooks; Phase 8 nutzt Reauth, ist aber getrennt.
**Sicherheit:** kein Passwort in der App; keine Klartext-Tokens; keine Tokens in Logs; PKCE/State/Replay-Schutz; Rate-Limits; Audit; Widerruf sofort wirksam; Verknüpfung ist keine Telemetrie-Einwilligung.
**Datenschutz:** Gerätedaten minimal (Name, Plattform, App-Version, Zeit); keine Hardware-ID/IP-Speicherung; Aufräumfrist 30 Tage für widerrufene Geräte; Datenschutzerklärung ergänzen.
**Akzeptanzkriterien:** Code abgelaufen/gebraucht/falscher PKCE/falsche Redirect-URI → abgelehnt; Bestätigung nur mit Web-Session + Reauth; widerrufenes Gerät erhält 401; Reuse widerruft Sitzung; gesperrtes Konto kann nicht verknüpfen und verliert Zugriff; „alle Sitzungen“ trennt Desktop-Geräte; Desktop-App speichert keine Klartext-Tokens; keine Telemetrie aktiviert.
**Testanforderungen:** Unit (PKCE/Tokens/Rotation/Reuse/Expiry), Integration (kompletter Flow, Widerruf, Sperre, Kontolöschung, IDOR, Audit ohne Secrets), API-Sicherheitstests (CSRF, Replay, Rate-Limit, Redirect), Browser-E2E mit Mock-Desktop, Desktop-Node-/Electron-Tests (Loopback, IPC, safeStorage, Offline), Migrationstest inkl. Rückbau.
**Offene Aufgaben:** Freigabe des Konzepts/API-Vertrags; additive Migration; Website-Implementierung; Desktop-Implementierung im separaten Repo; UI 7 Website-/2 Desktop-Locales; Datenschutztexte; produktive Aktivierung nur mit Freigabe.

---

## Phase 7 – Multi-Faktor-Authentifizierung (MFA)

**Status:** PLANNED (Konzept liegt vor; keine Umsetzung) · **Konzept:** [`../architecture/MFA.md`](../architecture/MFA.md)

**Ziel:** Schutz von WebRadio-Konten durch einen zweiten Faktor (TOTP) bei Anmeldung und sicherheitskritischen Aktionen. Eigenständig und **unabhängig von Discord OAuth2**; Discord ist kein MFA-Faktor.

**Funktionen:** TOTP für Authenticator-Apps, QR-Einrichtung mit lokaler Darstellung und manuellem Schlüssel, Verifizierung vor Aktivierung, 10 einmalige Wiederherstellungscodes (gehasht), verschlüsselte Speicherung der MFA-Geheimnisse (AES-256-GCM, Schlüssel außerhalb DB), Aktivieren/Deaktivieren/Neuregistrierung, Reauth/Step-up für sensible Aktionen, supportgestützter Reset mit Audit/Pflichtbenachrichtigung, Audit-Protokollierung, optionale rollenbasierte MFA-Pflicht (Empfehlung: `ADMIN`/`SYSTEM_ADMIN`), Schutz vor Brute-Force/Replay. WebAuthn/Passkeys nur als spätere Erweiterung.

**Technische Anforderungen**
- NextAuth-kompatible Trennung von Passwortprüfung und Session-Erzeugung: kein direkter Passwort-Login am MFA-Schritt vorbei; kurzlebige, gehashte Login-Tickets/MFA-Challenges, HttpOnly-Cookies, max. 5 Versuche; TOTP ±1 Zeitschritt mit Replay-Schutz (`lastUsedTimeStep`).
- Modelle `UserMfa`, `MfaRecoveryCode`, `MfaChallenge`, `MfaPolicy` (optional `LoginTicket`), nullable `Session.authLevel`/`mfaVerifiedAt`; additive Migration.
- Neue Env `MFA_ENCRYPTION_KEY` (32 Byte Base64, getrennt von Token-/NextAuth-Schlüsseln), Schlüsselversion/Rotation, fail-closed.
- Rollenpflicht über `MfaPolicy` mit eingeschränkter Enrollment-Session und optionaler Grace-Frist; Desktop-Freigabe/Refresh (Phase 6) und Discord-Verknüpfung (Phase 8) prüfen die Policy; neue geschützte Permission `mfa.policy.manage` und `mfa.recovery.reset`.
- Rate-Limits und Challenge-Limits gegen Brute-Force und Umgehung; generische Fehler ohne Konto-Enumeration; keine Secrets/Codes in Logs/Audit/Fehlern.
- WebAuthn/Passkeys nur als dokumentierte spätere Erweiterung, keine Umsetzung in Phase 7.

**Abhängigkeiten:** bestehende Anmeldung/Phase 2; Phase 6 (Reauth-Helfer und MFA-fähige Desktop-Hooks; falls nicht vorhanden, in Phase 7 mitliefern); optional Phase 5 für E-Mail-gestützte Wiederherstellung (bis dahin Recovery-Codes/Support-Reset).
**Sicherheit:** verschlüsselte Secrets, einmalige Recovery-Codes, Replay-Schutz, Lockout/Backoff, CSRF/Same-Origin, Reauth/Step-up, Admin-Reset streng begrenzt/auditiert, Break-Glass für `SYSTEM_ADMIN`.
**Datenschutz:** nur notwendige MFA-Daten; keine Telefonnummern/E-Mail-Codes; Benachrichtigung nur ohne Secrets; Datenschutzerklärung ergänzen.
**Akzeptanzkriterien:** Einrichtung erst nach erfolgreicher Code-Verifizierung aktiv; Login ohne zweiten Faktor nicht möglich (auch nicht über direkten NextAuth-Aufruf); Recovery-Code einmalig; Replay abgelehnt; Deaktivieren nur mit Reauth/aktuellem Faktor und nicht bei Rollenpflicht; Verlust-Fall über Recovery/Admin-Reset ohne Aussperrung; Policy blockiert privilegierte Aktionen bis zur Einrichtung; Desktop-/Discord-Verknüpfung beachtet MFA; Audit ohne Secrets.
**Testanforderungen:** Unit (TOTP-Testvektoren, Replay, Verschlüsselung/Rotation, Recovery, Policy), Integration (Enrollment, Login, Lockout, Reset, Rollenpflicht, Desktop/Discord-Hooks, Sitzungswiderruf), Sicherheit (Bypass-Versuch, CSRF, Rate-Limit, Enumeration, Fail-closed), Browser-E2E (7 Locales), Migrationstest inkl. Rückbau.
**Offene Aufgaben:** Login-Endpunkt-Aufteilung mit NextAuth, QR-Bibliothek, Pflichtrollen/Grace, Break-Glass-Verfahren, UI/Übersetzungen, Datenschutztext; additive Migration; Produktivaktivierung nur mit Freigabe.

---

## Phase 8 – Discord OAuth2-Kontoverknüpfung

**Status:** PLANNED (Konzept aktualisiert; keine Umsetzung; Discord-App freigabepflichtig) · **Konzept:** [`../architecture/DISCORD_OAUTH2.md`](../architecture/DISCORD_OAUTH2.md)

**Ziel:** Persönliches Discord-Konto freiwillig mit dem bestehenden WebRadio-Konto verknüpfen. Zunächst **nur Verknüpfung**; keine Anmeldung über Discord, kein Serverbeitritt, keine Rollenübernahme, kein MFA-Faktor, getrennt vom Bot (Phase 9).

**Funktionen:** „Discord verbinden“ im Konto, Weiterleitung zum offiziellen Discord-OAuth2-Flow, Callback, Statusanzeige (verbunden, Name, ID, Zeitpunkt, Scope), erneute Autorisierung, Trennen/Widerruf, eindeutige Discord-ID, Audit. UI in 7 Sprachen.

**Technische Anforderungen**
- Modelle `DiscordAccount` (userId unique, discordId unique, verschlüsselte Tokens, Scope, Zeitpunkte, Status) und `DiscordOAuthState` (gehasht, Ablauf, einmalig, an User+Session gebunden).
- OAuth2 Authorization Code mit State + PKCE S256, exakte Redirect-URI, Scope nur `identify`; kein `email`/`guilds`/`connections`; Tokens AES-256-GCM mit `TOKEN_ENCRYPTION_KEY` (Schlüssel außerhalb DB, getrennt von MFA), Revoke best effort, lokale Löschung.
- Reauth vor Start und Trennen; bei aktiver MFA Step-up über Phase 7; keine Discord-Rollen als Website-Rechte; kein automatischer Serverbeitritt; keine automatische Verknüpfung.
- Konfliktbehandlung bei bereits verknüpfter Discord-ID (409, keine Umhängung); kontolöschung/-sperre räumt auf.

**Abhängigkeiten:** Phase 2 (Rechte `discord.integration.manage`, `discord.accounts.view`, Audit), Phase 6 (Reauth), Phase 7 (MFA-Step-up), Discord-Entwickler-App/Client-Secret/Redirect-URI (Betreiber/Freigabe). Keine Abhängigkeit vom Bot.
**Sicherheit:** State-/PKCE-/Redirect-Prüfung, Same-Origin auf Init/Trennung, CSRF, Rate-Limits, Reauth/MFA, Tokens nie im Client/Log, Audit ohne Secrets.
**Datenschutz:** Einwilligung durch aktive Aktion, Anzeige der verwendeten Daten, Trennung löscht Tokens/Verknüpfung, Widerruf jederzeit, Admin-Einsicht datensparsam nur mit Recht.
**Akzeptanzkriterien:** Fremder/abgelaufener/wiederverwendeter State wird abgelehnt; Discord-ID ist nur einmal verknüpfbar; Trennung entzieht/ löscht Tokens; Reauth/MFA wird erzwungen; Abbruch/Scope-Fehler verständlich; kein Discord-Login und keine Rollenübernahme.
**Testanforderungen:** Unit (State/PKCE/Verschlüsselung/Scope), Integration mit Mock-Discord (Callback, Abbruch, Konflikt, Reauth, Trennung/Revoke, Kontolöschung), Sicherheit (CSRF, Redirects, Rate-Limit, Logs), E2E (Mock), Migrationstest inkl. Rückbau.
**Offene Aufgaben:** Discord-App anlegen (freigabepflichtig), Secrets/Schlüsselverwaltung, UI-Position/7 Locales, Admin-Aggregat entscheiden, Datenschutztext; additive Migration; keine Umsetzung in Phase 6. Spätere Anmeldung über Discord bleibt separate Entscheidung.

---

## Phase 9 – Integration des bestehenden Discord-Bots

**Status:** PLANNED; Hosting abhängig von Phase 5 (DEFERRED) · **Konzept:** [`../architecture/DISCORD_BOT.md`](../architecture/DISCORD_BOT.md)

**Ziel:** Bestehenden Bot (`HobbyScripter/Discord-Bot`) als eigenständigen Dauerprozess integrieren. Kein Login/MFA über Discord, keine Discord-Rollen als Website-Rechte.

**Funktionen:** Bot getrennt von Next.js; Kommunikation über abgesicherte API; Gesundheitsendpunkt; Wiederverbindung; Graceful Shutdown; Logging/Monitoring; Updateprozess; Ankündigungen (Releases, News, Store, Community, optional Status/Benachrichtigungen mit Einwilligung). Bot-Repo muss vor Umsetzung gelesen/analysiert werden.

**Technische Anforderungen**
- Dienst-Schnittstelle `/api/v1/bot/*` mit Bot-Token (gehasht, rotierbar, Scopes wie `announcements.read`, `notifications.read`, `notifications.report`), optional mTLS/HMAC.
- Kein DB-Direktzugriff für den Bot; nur Whitelist-Endpunkte, Rate-Limits, Idempotenz (`dedupeKey`), `no-store`.
- Hosting als systemd-Unit/Container auf eigenem Server (Phase 5); `Restart=always`, Health Check, `SIGTERM`-Handling. Website-API und Bot-Repo-Analyse können vorbereitet werden; Produktiv-Hosting erst nach Aufhebung von Phase 5 und Freigabe.
- Optionale Nutzerbenachrichtigungen an verknüpfte Discord-Konten (Phase 8) nur mit separater Einwilligung über den Notification-Service (Phase 4).

**Abhängigkeiten:** Phase 5 (Host, DEFERRED), Phase 8 (Konten, optional), Phase 4 (Benachrichtigungen), Bot-Repo und Bot-Token.
**Sicherheit:** minimale Discord-Intents/Permissions, Secrets nur in Env/Secret-Store, Rate-Limits, Replay-Schutz, keine personenbezogenen Daten in Logs, Token-Rotation.
**Datenschutz:** Nur öffentliche/ausdrücklich freigegebene Inhalte; optionale Nutzerbenachrichtigungen nur mit Einwilligung; Widerruf wirkt.
**Akzeptanzkriterien:** Bot startet/stoppt sauber, verbindet sich nach Ausfall automatisch neu, meldet Health, sendet Testankündigung über die API; kompromittiertes Bot-Token ist rotierbar und begrenzt; keine Rollenübernahme/kein Login.
**Testanforderungen:** API-Auth-/Scope-Tests, Vertrags-/Integrationstests mit Bot-Stub, Neustart-/Ausfalltests, Update-Probe, Rollback.
**Offene Aufgaben:** Bot-Repo analysieren, Funktionsliste abstimmen, Bot-/Website-Token anlegen (Freigabe), Hosting (Phase 5 DEFERRED), Kanäle/Server-Konfiguration, Datenschutzprüfung.

---

## Phase 10 – Store-Integration für Plugins und Themes

**Status:** IN PROGRESS (Web-Katalog vorhanden; Desktop-Store-API fehlt) · **Konzept:** [`../architecture/STORE_API.md`](../architecture/STORE_API.md)

**Vorhanden:** Web-Katalog und öffentliche APIs, Entwicklerportal, Moderation, Versionen mit Checksum/URL, Download-Statistik, 48 Permissions inkl. `store.*`/`developer.*`.
**Ziel:** Desktop-App erhält versionierte Store-API mit Suche, Details, Versionen, Kompatibilität, Changelog, Download, Updateprüfung, Integrität, Fehlerbehandlung, Rollback (soweit möglich).

**Funktionen**
- `/api/v1/store/*`: Liste/Suche/Filter, Detail, Versionen, Kompatibilität, Changelog, Download-URL mit kurzlebiger Signatur, Updateprüfung (`installedVersion` → verfügbare Version/Kompatibilität), Integritätsangaben (SHA-256, Größe).
- Artefakt-Speicher getrennt von DB (S3-kompatibel/Objektspeicher), Upload über Admin/Entwickler mit Prüfung (Größe, Typ, Zip-Inhalte, Pfad-Traversal, Checksumme).
- Moderationsworkflow mit Status, Prüfung, Ablehnung, Änderungswunsch, Entfernen; Rechte `store.*`/`developer.*`.
- Malware-Prüfung als geplanter Bestandteil mit dokumentierter Schnittstelle (z. B. ClamAV), bis dahin klare Kennzeichnung „nicht gescannt".
- Rollback-Hinweis: App-seitig letzte Version sichern; API liefert vorherige Versionen.
- Store-API ist öffentlich lesend; Desktop-Verknüpfung (Phase 6) nicht erforderlich; Desktop-Client fehlt noch und wird in AP 10.1 mit dem Desktop-Repo abgestimmt.

**Abhängigkeiten:** Phase 2 (Berechtigungen), Phase 5 (optional eigener Artefakt-Speicher, DEFERRED), Desktop-Repo.
**Sicherheit:** Rechte serverseitig, signierte Downloads mit kurzer Frist, Größenlimits, Rate-Limits, keine Ausführung von Uploads, Malware-Scan, Schutz vor manipulierten Paketen über Checksummen.
**Datenschutz:** Download-Statistik aggregiert, keine Nutzeridentifikation im Store-API ohne Notwendigkeit.
**Akzeptanzkriterien:** Desktop kann Suche, Detail, Updateprüfung und Download gegen die API durchführen; manipulierte Datei/Checksumme wird abgelehnt; unveröffentlichte Versionen sind nie abrufbar; Rechte je Aktion getestet.
**Testanforderungen:** Contract-Tests der API, Integration (Upload/Moderation/Download/Signatur/Checksumme), Sicherheitstests (Pfade, Größen, Rechte), Lastprobe für Download.
**Offene Aufgaben:** Artefakt-Speicher-Anbieter entscheiden, API-Vertrag und Desktop-Store-Client mit Desktop-Repo abstimmen, Scanning-Dienst wählen (Dienst-Freigabe), Benachrichtigungen (Phase 4).

---

## Phase 11 – Heartbeat und optionale Telemetrie

**Status:** DEFERRED (Konzept) · **Konzept:** [`../architecture/HEARTBEAT.md`](../architecture/HEARTBEAT.md)

**Ziel:** Optionale spätere Erfassung technischer Statusinformationen; **standardmäßig deaktiviert**; keine umfassende Telemetrie ohne gesonderte Spezifikation. Keine automatische Aktivierung durch Update, Desktop-Verknüpfung oder Discord-Verknüpfung.

**Architektur (vorab festgelegt)**
- Drei getrennte Modi: anonym aggregiert, pseudonymisiert (zufällige Installations-ID), kontoverknüpft nur mit separater ausdrücklicher Einwilligung.
- Datenmodell getrennt je Modus; serverseitige Empfangszeit; feste Metrikfamilien ohne Freitext; Rate-Limits; Aufbewahrungsfristen; Opt-out/Widerruf.
- Modus 3 setzt eine Desktop-Verknüpfung (Phase 6) voraus, benötigt aber zusätzlich eine getrennte Einwilligung.

**Abhängigkeiten:** gesonderte technische und datenschutzrechtliche Spezifikation, Phase 2 (`heartbeat.view`/`heartbeat.manage`), Phase 4 (Benachrichtigungen), Phase 6 (Modus 3), Datenschutzprüfung/DSFA.
**Sicherheit/Datenschutz:** Datenminimierung, Zweckbindung, Pseudonymisierung, keine IP-Speicherung ohne Notwendigkeit, Löschkonzept, Einwilligungsnachweis, Dashboards nur mit Recht.
**Akzeptanzkriterien:** Erst nach Spezifikation definierbar; Mindestanforderung: Standard aus, Widerruf wirkt sofort, Modi technisch getrennt, Dashboard nur mit Recht.
**Offene Aufgaben:** Spezifikation, Datenschutz-Folgenabschätzung, Implementierung nur nach Freigabe.

---

## Phase 12 – Weitere Cloud-Funktionen und abschließende Sicherheitsprüfung

**Status:** PLANNED

**Weitere Cloud-Funktionen (nur bei Bedarf, je mit Zweck, Schnittstelle, Rechten, Einwilligung, Tests, Rückbauplan):**
- Synchronisierung ausgewählter Einstellungen und Favoriten (nur mit ausdrücklicher Einwilligung; nutzt Desktop-Verknüpfung/Scopes aus Phase 6).
- Release-Mitteilungen und benutzerbezogene Benachrichtigungen (über Phase 4).
- Erweiterte Store-Funktionen (Phase 10).
- Entwickler- und Moderationsfunktionen.
- Weitere Dienste nach Nutzen-, Datenschutz-, Kosten- und Wartungsklärung.

**Abschließende Sicherheitsprüfung und Produktivstart (Querschnitt, am Ende):**
- [ ] Unit-, Integrations-, API-, Berechtigungs-, Migrations-, E2E-, OAuth2-/Desktop-/MFA-Sicherheits- und Wiederherstellungstests vollständig grün.
- [ ] Serverseitige Zugriffskontrolle, CSRF, XSS, Rate-Limits, Sessions, Desktop-/MFA-/Discord-Tokens, Audit-Logs, Uploads, Datenschutz geprüft.
- [ ] Migrationen geprüft, Backups vorhanden, Restore getestet, Monitoring aktiv, Rollback dokumentiert.
- [ ] Dokumentation vollständig (`ROADMAP.md`, `REQUIREMENTS.md`, `SECURITY.md`, Architektur, Betrieb).
- [ ] Produktivstart und Aktivierungen (Mail, Desktop, MFA, Discord, Heartbeat, Store) nur mit ausdrücklicher Freigabe.

**Abhängigkeiten:** Phase 2, 4, 6, 7, 8, 9, 10 (soweit umgesetzt); Phase 5 nur bei Freigabe/Wiederaufnahme; Phase 11 nur nach Spezifikation.
**Akzeptanzkriterien:** je Cloud-Funktion definiert; keine Funktion ohne Einwilligung, wo personenbezogene Daten anfallen; Abschlussprüfung ohne offene hohe Befunde; Produktivstart nur mit ausdrücklicher Freigabe.

---

## Frühere Fassung – Zuordnung der Ziele

Die Leitlinien der früheren Roadmap gelten weiter: schrittweise statt Big Bang,
Bestehendes wiederverwenden, klare Dienstgrenzen, sicherheitsorientiert,
Datenschutz durch Design, kontrollierte Aktivierung. Die früheren
Nicht-Ziele bleiben gültig und sind in `ROADMAP.md` übernommen.
