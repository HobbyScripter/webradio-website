# Datenschutz – Website: Konto, Desktop-Verknüpfung, Benachrichtigungen und Analytics

Stand: 20.12.2026 · Technische Dokumentation, keine Rechtsberatung.

Die öffentliche Datenschutzerklärung wird aus `src/lib/legal.ts`
(`privacySections`) erzeugt. Eine in der Datenbank veröffentlichte Fassung
(`LegalDocument`, Typ `DATENSCHUTZ`) hat Vorrang und muss separat gepflegt
werden. Diese Datei beschreibt den geprüften Codezustand. Offene rechtliche
Entscheidungen und der separat vorbereitete Desktop-Rechtstext stehen in
`docs/LEGAL_DESKTOP_ACCOUNT_LINKING_REVIEW.md`.

## 1. Überblick der Verarbeitungen (Codezustand)

| Vorgang | Daten | Speicherort / Empfänger |
|---|---|---|
| Registrierung und Anmeldung | E-Mail, Anzeigename (optional), bcrypt-Passwort-Hash, Rolle, Zeitstempel | PostgreSQL |
| Sitzung | verschlüsseltes NextAuth-JWT im HttpOnly-Cookie und Session-Zeile in PostgreSQL | Browser + PostgreSQL |
| Reauthentifizierung | HMAC-signierter Nachweis im Cookie `webradio-reauth`, Sitzungs- und Benutzerkennung, Zeitstempel | Browser-Cookie (10 Minuten) |
| Audit-Log | Aktion, optionale User-ID, optional IP/User-Agent, Details ohne Tokens, Codes oder Passwörter | PostgreSQL |
| Rate-Limiting | SHA-256-Digest aus Scope + normalisiertem Identifier + Zeitfenster, Zähler | PostgreSQL |
| Desktop-Kontoverknüpfung | Gerätename, Plattform, App-Version, Geräte-/Session-IDs, Zeitstempel, Scope `account:read`, Codes/Tokens nur als SHA-256-Hash, Audit-Ereignisse | PostgreSQL; Tokens lokal verschlüsselt in der Desktop-App |
| Benachrichtigungen | Kategorie, Vorlage/Inhalt, Parameter, Link, Lese-/Archivstatus, Zustellstatus, Kanalpräferenzen | PostgreSQL |
| Transaktions-E-Mails | E-Mail-Adresse, Inhalt, einmalig gültiger Link/Prüfwert, Zeitpunkt | E-Mail-Anbieter (nur bei `EMAIL_DELIVERY_ENABLED=true` und konfiguriertem Anbieter) |
| Werbung & Sponsoring | Bewerbungsdaten (Unternehmen, Ansprechpartner, Kontakt, Format, Platzierung, Zeitraum, Budget, Nachricht); aggregierte Impressionen/Klicks je Tag, Kampagne und Platzierung | PostgreSQL |
| Anonyme Reichweitenmessung | Tag, normalisierter Pfad, Referrer-Host, Land, Geräte-/OS-Klasse, Zähler; bei Download-Anfragen aggregierte Download-Dimensionen sowie je Aufruf `DownloadEvent` mit Zeitpunkt, Release-Tag, Kanal, Asset-Kennungen, Dateiname, Plattform, Format und Einstiegspunkt (kein Browser/OS/Geräteklasse/Referrer/Land im Ereignis) | PostgreSQL |

## 2. Cookies und Reauthentifizierung

- **Sitzungscookie:** `next-auth.session-token`, unter HTTPS
  `__Secure-next-auth.session-token`. HttpOnly, SameSite=Lax, Secure unter
  HTTPS, 30 Tage. Der Inhalt ist ein verschlüsseltes NextAuth-JWT mit der
  Kennung der Datenbank-Session; die Session-Zeile ist maßgeblich.
- **NextAuth-Schutz-Cookies:** technisch notwendige Cookies für CSRF-Schutz und
  Rücksprungadresse.
- **Reauth-Cookie:** `webradio-reauth` (`src/lib/reauth.ts`). Es wird nur nach
  erneuter Passwortbestätigung über `POST /api/account/reauth` gesetzt und ist
  für die Freigabe einer Desktop-Verknüpfung erforderlich. Eigenschaften:
  10 Minuten Gültigkeit, HttpOnly, SameSite=Lax, Secure wenn `NEXTAUTH_URL`
  mit `https://` beginnt (in Produktion wird `Secure` unabhängig davon
  erzwungen), `Path=/`. Der Wert ist ein HMAC-SHA-256-signierter Nachweis
  (`v2`, `sid`, `uid`, `sb`, `lvl`, `iat`, `exp`) und an die aktuelle
  Web-Session, Benutzer-ID und den serverseitig abgeleiteten Sitzungsnachweis
  (`sb`, HMAC aus dem gespeicherten Session-Token-Hash) gebunden. Bei
  Passwortänderung, Änderung der E-Mail-Adresse, Sitzungswiderruf und Abmeldung
  wird nicht nur das Cookie gelöscht (`clearReauthCookie()`), sondern der
  gespeicherte Session-Token-Hash rotiert bzw. die Session gelöscht; ein
  kopierter alter Nachweis wird dadurch serverseitig ungültig. Eine neue
  Anmeldung erzeugt eine neue Session-ID.
- **Keine Analyse-, Marketing- oder Tracking-Cookies.** Die anonyme
  Reichweiten- und Werbeplatzmessung verwendet keine Cookies und keine
  geräteübergreifenden Kennungen.
- **Deployment-Voraussetzung:** `NEXTAUTH_URL` sollte in Produktion auf eine
  HTTPS-Origin zeigen. `isSecureReauthCookieConfig()` setzt das Reauth-Cookie
  in Produktion unabhängig von `NEXTAUTH_URL` immer mit `Secure`; außerhalb der
  Produktion wird `x-forwarded-proto: https` berücksichtigt. `src/lib/auth.ts`
  erzwingt für Produktion eine gültige HTTPS-Origin (Loopback-HTTP nur für
  lokale Prüfungen).
- **Offene rechtliche Frage:** Einwilligungsfreiheit der technisch notwendigen
  Cookies (Session, CSRF, Rücksprung, Reauth) ist durch den Betreiber bzw. eine
  qualifizierte Stelle zu bestätigen. Ein Cookie-Banner ist im Code nicht
  implementiert.

## 3. Desktop-Kontoverknüpfung

- **Ablauf:** Systembrowser → Website-Login → erneute Passwortbestätigung
  (Reauth) → Consent → Authorization Code (60 s, einmalig, atomar unter
  Datenbanksperre) → Loopback-Callback `http://127.0.0.1:<port>/callback` →
  Code-Tausch mit PKCE S256. Öffentlicher Client `webradio-desktop`, kein
  Client-Secret.
- **Scope:** ausschließlich `account:read`. `/api/v1/desktop/me` liefert
  Anzeigename, Rolle, Geräteinformationen und Sitzungszeitpunkte. Die App erhält
  kein Passwort und keinen Zugriff auf E-Mail-Adresse, Rollen- oder
  Administrationsrechte.
- **Gespeicherte Daten:** `DesktopAuthRequest` (Client, User, Web-Session-ID,
  `stateHash`, Redirect-URI, Scope, PKCE-Challenge, Gerätename, Plattform,
  App-Version, Status, `codeHash`, Ablaufzeiten), `DesktopDevice` (Name,
  Plattform, App-Version, Zeitstempel, Widerrufsgrund), `DesktopSession`
  (Access-/Refresh-Hash, Ablaufzeiten, Rotation, Widerrufsgrund),
  `DesktopClient` (öffentlicher Client, `allowedScopes`, `isActive`).
- **Hashes:** Autorisierungscodes, States, Access- und Refresh-Tokens werden nur
  als SHA-256-Hash gespeichert; Klartext existiert nur bei der Ausgabe an den
  Client. Audit-Details enthalten keine Tokens, Codes, Verifier, States oder
  Passwörter.
- **Aufbewahrung:** Autorisierungsanfrage 10 Minuten; Code 60 Sekunden;
  Access-Token 15 Minuten; Refresh-Token 30 Tage Inaktivität und maximal
  90 Tage absolut. `cleanupExpiredDesktopData()` entfernt abgelaufene Anfragen,
  markiert refresh-abgelaufene Sessions und löscht widerrufene Geräte nach
  30 Tagen (Cron/Schedule, nicht mehr bei GET-Abfragen). Kontolöschung entfernt
  Anfragen, Geräte und Sitzungen per `ON DELETE CASCADE`. Audit-Einträge
  unterliegen `LEGAL_RETENTION_AUDIT_LOGS`.
- **Lokale Speicherung in der Desktop-App:** `AccountTokenStore` nutzt
  ausschließlich Electron `safeStorage`. Fehlt `safeStorage`, ist die
  Verschlüsselung nicht verfügbar oder meldet Linux `basic_text`, wird keine
  Datei geschrieben; Tokens bleiben nur im Speicher der laufenden Sitzung.
  Die Vault-Datei wird atomar mit Modus `0600` geschrieben; Symlinks,
  beschädigte Dateien und fehlender Schlüssel werden fail-closed behandelt.
  Tokens verlassen den Main-Prozess nicht und werden nicht an den Renderer
  übergeben.
- **Widerruf:** Einzelne Geräte oder alle Geräte unter `/account/security`,
  App-seitiges Trennen (`POST /api/v1/desktop/revoke`, idempotent),
  Passwortänderung, Passwort-Reset, Sitzungswiderruf, Abmeldung aller anderen
  Sitzungen und Kontosperrung widerrufen Desktop-Sitzungen. Die
  Sicherheitsseite zeigt außerdem die Session-Zusammenfassung je Gerät.
- **Rechtliche Einordnung (nicht abschließend geprüft):** Art. 6 Abs. 1 lit. b
  DSGVO für Bereitstellung der Verknüpfung, Art. 6 Abs. 1 lit. f DSGVO für
  Sicherheitsaudit, Reuse-Erkennung und Missbrauchsschutz. Die endgültige
  Bewertung und die Aufnahme in die veröffentlichte Datenschutzerklärung
  stehen aus.

## 4. Benachrichtigungen und E-Mail-Versand

- **In-App-Benachrichtigungen:** Die Tabelle `Notification` speichert pro Konto
  Kategorie, Priorität, Vorlage, Parameter, Link, Lese-/Archivstatus,
  Pflichtkennzeichen und Ablaufzeit; `NotificationDelivery` speichert Kanal,
  Status, Versuche, Fehlercode und Zeitstempel; `NotificationPreference` und
  `NewsCategoryNotificationPreference` speichern Kanal- und Kategorieauswahl.
- **Aufbewahrung:** Aktive und archivierte Benachrichtigungen laufen nach
  90 Tagen ab und werden über den Wartungslauf (`purgeExpiredNotifications`)
  gelöscht. Präferenzen bleiben bis zur Kontolöschung.
- **Pflicht und Opt-in:** In-App ist standardmäßig aktiv; Pflichtkategorien
  (Sicherheit, Konto, Moderation) können In-App nicht deaktiviert werden.
  Optionale Kategorien und Nachrichtenkategorien sind einstellbar.
- **Kanäle:** Derzeit ist nur `IN_APP` verfügbar. `EMAIL`, `DESKTOP`, `DISCORD`
  und `PUSH` sind als nicht verfügbare Adapter vorbereitet; entsprechende
  Zustellungen werden als `SKIPPED` mit `CHANNEL_NOT_AVAILABLE` vermerkt und
  nicht versendet. Es gibt keinen Newsletter und keine Werbe-Benachrichtigungen.
- **Transaktions-E-Mails:** `EMAIL_DELIVERY_ENABLED` ist der Hauptschalter
  (Standard: pausiert). Bei pausiertem Versand erfolgt kein Anbieteraufruf und
  keine Outbox-Datei. Genutzt wird der Versandpfad für
  E-Mail-Verifikation, Passwort-Reset, Kontaktformular,
  Senderbenachrichtigungen und Betriebsalarme; im Code ist kein
  Notification-E-Mail-Adapter registriert. Einmalige Links werden nur als
  Hash gespeichert; Tokens, Adressen und Nachrichteninhalte werden nicht
  geloggt.
- **Rechtsgrundlagen (technische Einordnung):** Art. 6 Abs. 1 lit. b DSGVO für
  kontobezogene Hinweise, Art. 6 Abs. 1 lit. f DSGVO für Sicherheits- und
  Systemhinweise. Rechtliche Prüfung offen.

## 5. Werbung und Sponsoring

- **Bewerbungen:** Das öffentliche Formular unter `/advertising` übermittelt
  Unternehmen, Ansprechpartner, E-Mail, optional Telefon und Website,
  gewünschtes Format und Platzierung, Zeitraum, Budget und Nachricht an
  `POST /api/advertising/application`. Die Daten werden in
  `AdvertisingApplication` gespeichert und im Admin-Bereich manuell geprüft
  (`PENDING`/`UNDER_REVIEW`/`APPROVED`/`REJECTED`/`WITHDRAWN`). Es gibt derzeit
  keine automatische Löschung für Bewerbungsdaten; die endgültige
  Aufbewahrungsfrist ist eine offene rechtliche/operative Entscheidung.
- **Kampagnen:** `Advertiser`/`Partner`, `AdCampaign` und `AdCreative` werden
  ausschließlich im Admin-Bereich angelegt und manuell freigegeben. Die
  Auswahl aktiver Kampagnen erfolgt nur nach Platzierung, Status und
  Zeitraum – keine personenbezogene Zielgruppenansprache.
- **Messung:** `AdImpression` und `AdClick` speichern ausschließlich Tag (UTC),
  Kampagne, Platzierung und Zählerstand. IP-Adresse, User-Agent, Cookies und
  Nutzerkennungen werden nicht gespeichert. Es gibt keine automatische
  Löschung der Aggregate.
- **Aktueller Auslieferungsstand:** Die Komponente `src/components/AdPlacement.tsx`
  und die öffentlichen APIs `/api/advertising/campaigns`,
  `/api/advertising/impression` und `/api/advertising/click` existieren, die
  Komponente ist aber in keiner öffentlichen Seite eingebunden. Die
  Werbeangebotsseite (`/advertising`) beschreibt dennoch eine Auslieferung mit
  Impression-/Klickmessung. Dieser Widerspruch ist offen und vor einem Launch
  zu entscheiden (Komponente einbinden oder Angebotstext anpassen); die
  Datenschutzerklärung formuliert die Messung deshalb als „soweit Werbeplätze
  ausgeliefert werden“.
- **Partnerverzeichnis:** `/partners` zeigt freigegebene Partner- und
  Sponsorenangaben; es werden dabei keine Nutzerdaten getrackt.
- **Rechtsgrundlagen (technische Einordnung):** Art. 6 Abs. 1 lit. b DSGVO für
  Bewerbungen (vorvertraglich), Art. 6 Abs. 1 lit. f DSGVO für die aggregierte
  Erfolgsmessung. Rechtliche Prüfung und Aufnahme in die veröffentlichte
  Fassung stehen aus.

## 6. Anonyme Reichweitenmessung (Website-Analytics)

### Verarbeitete Daten

| Feld | Quelle | Beispiel |
|---|---|---|
| Tag (UTC) | Serverzeit | `2026-11-14` |
| Pfad | normalisierte Route | `/downloads` |
| Referrer-Host | `document.referrer`, nur Origin | `github.com` |
| Land | `x-vercel-ip-country` / `cf-ipcountry` | `DE` |
| Geräteklasse | grobe User-Agent-Auswertung | `desktop` |
| Betriebssystem | grobe User-Agent-Auswertung | `windows` |
| Zähler | Aggregation | `42` |
| Download-Dimensionen | Asset-Datensatz | Kanal, Plattform, Architektur |

Zusätzlich für Download-Anfragen: Asset-ID, Release-Tag, Kanal, Plattform und
Architektur (aus dem Dateinamen). Diese Werte werden tageweise aggregiert.

Zusätzlich zur Tagesaggregation speichert der Download-Endpunkt einen
ereignisbezogenen Datensatz `DownloadEvent` je Aufruf (datenminimiert seit
Migration 28, siehe `docs/DOWNLOAD_SYSTEM.md`): Zeitpunkt (UTC), Release-Tag,
Kanal, Asset-IDs, Dateiname, Zielplattform, Format, Einstiegsquelle (`website`)
und Einstiegspunkt (feste Liste). Browser, Browser-Version, Betriebssystem,
Geräteklasse, Referrer-Hostname und Land werden in `DownloadEvent` nicht
gespeichert; diese Dimensionen existieren nur in den Tagesaggregaten
(`WebsitePageViewDaily`, `WebsiteDownloadRequestDaily`, `WebsiteDownloadStat`).
IP-Adresse, Cookie, User-Agent und Nutzerkennung werden nicht gespeichert.
Erfasst wird nur der Download-Aufruf, kein bestätigter Download; direkte
GitHub-Downloads sind nicht erfassbar.

### Nicht verarbeitet

- IP-Adressen (auch nicht gekürzt oder gehasht in Analytics-Tabellen)
- Cookies oder localStorage-IDs
- vollständige User-Agents
- Query-Strings, Fragmente, Formularinhalte
- geräteübergreifende oder dauerhafte Kennungen
- Fingerprints, Canvas-/Font-Signale
- Konto- oder E-Mail-Bezug
- externe GeoIP-Abfragen

Der Rate-Limiter speichert ausschließlich einen SHA-256-Prüfwert aus Zweck,
normalisierter IP und Zeitfenster – nicht die IP selbst.

### Filter

| Filter | Verhalten |
|---|---|
| `DNT: 1` | keine Zählung (Client und Server) |
| `Sec-GPC: 1` | keine Zählung (Client und Server) |
| Bot-/Headless-UA | keine Zählung |
| `/admin`, `/auth`, `/account`, `/api`, `/_next` | keine Zählung |
| Pfad > 200 Zeichen | verworfen |
| absolute/fremde URLs als Pfad | verworfen |
| Prefetch/Prerender/Preview (`Sec-Purpose`, `Purpose`, `X-Purpose`, `X-Moz`) | keine Zählung (Download-Weiterleitung bleibt aktiv) |
| Download-Weiterleitung bei DNT/GPC/Bot/Prefetch | 307-Redirect bleibt aktiv, kein Tracking-Ereignis |

### Zweck und Rechtsgrundlage

Zweck ist die datensparsame Messung der Reichweite und der Nachfrage nach
Release-Assets. Es werden keine Profile gebildet und keine personalisierte
Werbung ausgespielt. Die öffentliche Erklärung nennt Art. 6 Abs. 1 lit. f DSGVO
(berechtigtes Interesse); die endgültige rechtliche Bewertung liegt beim
Betreiber.

Eine Einwilligung ist für diese Form der anonymen, aggregierten Zählung nach
der hier gewählten Gestaltung nicht vorgesehen. Sobald Cookies, dauerhafte IDs,
Cross-Site-Tracking oder personenbezogene Profile hinzukommen, wäre eine
Einwilligung erforderlich und diese Dokumentation zu ändern.

### Aufbewahrung und Löschung

- Granulare Pageview- und Download-Aggregate (`WebsitePageViewDaily`, `WebsiteDownloadRequestDaily`, `WebsiteDownloadStat`) sowie `DownloadEvent`-Zeilen: **90 Tage**.
- Löschung: `cleanupAnalyticsRetention()` im täglichen Sync.
- Traffic-/Release-/Repo-Aggregate: dauerhaft, ohne Personenbezug.
- Referrer-/Pfad-Snapshots und Sync-Läufe: derzeit ohne automatische Löschung.

### Empfänger und Übermittlung

Die Daten liegen in der Anwendungsdatenbank beim konfigurierten
Datenbankanbieter. Es gibt keine Weitergabe an Analyse-, Werbe- oder
GeoIP-Dienste. Der Hoster liefert das Land als Header; eine zusätzliche
Übermittlung der IP an Dritte findet nicht statt.

### Betroffenenrechte

Da keine personenbezogenen Kennungen gespeichert werden, ist eine Zuordnung
aggregierter Zeilen zu einer Person nicht möglich. Anfragen nach Auskunft oder
Löschung können sich dennoch an die im Impressum genannte Adresse richten.

### Prüfpunkte vor Veröffentlichung

1. Öffentliche Datenschutzerklärung enthält die Abschnitte zu Reauth-Cookie,
   Desktop-Verknüpfung, Benachrichtigungen, Werbung/Sponsoring und
   Reichweitenmessung (Code oder veröffentlichtes `LegalDocument`).
2. `Administration: read` ist bewusst dokumentiert und freigegeben.
3. Retention-Job läuft täglich und ist im Sync-Status sichtbar.
4. Keine Protokolle enthalten IP-Adressen oder User-Agents aus
   Analytics-Anfragen.
5. Bei Änderungen an Beacon, Download-Route oder Dimensionen diese Datei und
   `docs/ANALYTICS.md` aktualisieren.
6. Veröffentlichte `LegalDocument`-Fassung (Typ `DATENSCHUTZ`) nach
   rechtlicher Freigabe aus `src/lib/legal.ts` aktualisieren; sie hat Vorrang
   vor dem Code-Text.
7. `docs/LEGAL_DESKTOP_ACCOUNT_LINKING_REVIEW.md` abarbeiten und den
   Desktop-Rechtstext im Desktop-Repository separat pflegen.
