# Rechtstexte und Datenschutz – Desktop Account Linking (H-2)

**Stand:** 20.12.2026  
**Status:** Technische Vorbereitung abgeschlossen; **keine anwaltliche Prüfung und keine rechtliche Freigabe**.  
**Gegenstand:** Website `F:/Dev/webradio-website`, Phase-6-Nachbesserung H-2 (Rechtstexte und Datenschutz für Desktop Account Linking).

> Dieses Dokument ist eine technische Arbeits- und Freigabegrundlage, keine
> Rechtsberatung. Alle hier formulierten Rechtsgrundlagen, Aufbewahrungsfristen
> und Einwilligungsfragen müssen durch den Betreiber bzw. eine qualifizierte
> Stelle geprüft und freigegeben werden, bevor die Texte veröffentlicht werden.

## 1. Geprüfte Quellen

- `src/lib/legal.ts` (`privacySections`, `termsSections`, `BUILTIN_LEGAL_DOCUMENT_IDS`)
- `src/lib/reauth.ts`, `src/app/api/account/reauth/route.ts`
- `src/lib/desktop/validation.ts`, `src/lib/desktop/service.ts`,
  `src/lib/desktop/revocation.ts`, `src/lib/desktop/step-up.ts`
- `src/app/api/account/desktop/*`, `src/app/api/v1/desktop/*`,
  `src/app/api/cron/desktop-cleanup/route.ts`
- `src/lib/notifications/catalog.ts`, `channels.ts`, `service.ts`, `worker.ts`
- `src/lib/email.ts`, `src/app/api/contact/route.ts`,
  `src/lib/radio-stations/notification-service.ts`
- `src/app/api/advertising/*`, `src/lib/advertising/service.ts`,
  `src/components/AdPlacement.tsx`, `src/app/[locale]/(public)/advertising/page.tsx`,
  `src/app/[locale]/(public)/partners/page.tsx`
- Desktop-Repo `F:/Dev/WebRadio` (nur lesend geprüft):
  `electron/core/services/AccountAuthService.js`,
  `electron/core/services/AccountTokenStore.js`, `electron/preload.js`,
  `electron/core/ipc/accountHandlers.js`, `docs/PRIVACY.md`
- `docs/PRIVACY.md`, `docs/LEGAL_LAUNCH_CHECKLIST.md`

## 2. Festgestellte Widersprüche und Lücken (vorher)

1. **Falsche Cookie-Aussage:** `src/lib/legal.ts` behauptete „Weitere Cookies
   werden nicht gesetzt“, obwohl `webradio-reauth` gesetzt wird und NextAuth
   zusätzlich CSRF-/Rücksprung-Cookies nutzt.
2. **Fehlende Desktop-Datenkategorien:** Gerätename, Plattform, App-Version,
   Geräte-/Session-IDs, Zeitstempel, Scope, Hash-Speicherung, Aufbewahrung,
   Audit-Ereignisse, Widerruf und lokale `safeStorage`-Speicherung fehlten.
3. **Fehlende Benachrichtigungen:** In-App-Benachrichtigungen mit
   90-Tage-Aufbewahrung, Präferenzen und nicht verfügbaren externen Kanälen
   wurden nicht beschrieben; die E-Mail-Angaben nannten nur Bestätigungs- und
   Passwort-Reset-Mails.
4. **Werbung/Sponsoring:** Die frühere Aussage „keine Werbedienste, keine
   Profile und keine Weitergabe zu Werbezwecken“ war zu pauschal. Es existieren
   Bewerbungen, Kampagnen und aggregierte Impressionen/Klicks.
   **Offener Widerspruch:** `src/components/AdPlacement.tsx` und die
   öffentlichen Werbe-APIs existieren, die Komponente ist aber in keiner
   öffentlichen Seite eingebunden; die Seite `/advertising` beschreibt dennoch
   die Auslieferung mit Impression-/Klickmessung.
5. **Fehlende automatische Löschung:** Für Werbe-Bewerbungen
   (`AdvertisingApplication`) und Werbeaggregate (`AdImpression`, `AdClick`)
   ist keine automatische Löschung implementiert. Das ist als offene
   Aufbewahrungsfrage gekennzeichnet.
6. **E-Mail-Versand:** `EMAIL_DELIVERY_ENABLED` ist standardmäßig pausiert; der
   Versandpfad wird auch für Kontaktanfragen, Senderbenachrichtigungen und
   Betriebsalarme genutzt. Notification-E-Mail ist nicht als Adapter
   registriert.
7. **Desktop-Datenschutztext:** `F:/Dev/WebRadio/docs/PRIVACY.md` enthielt
   keinen Abschnitt zur Kontoverknüpfung und `safeStorage`-Speicherung. Der
   Textentwurf aus Abschnitt 7 dieses Dokuments wurde am 20.12.2026 als
   **technischer, nicht anwaltlich freigegebener Entwurf** in
   `F:/Dev/WebRadio/docs/PRIVACY.md` übernommen (Abschnitt „WebRadio-Konto und
   Kontoverknüpfung (opt-in)“ samt Eintrag in der Datenfluss-Zusammenfassung).
8. **Veröffentlichte Rechtstexte:** Eine in der Datenbank veröffentlichte
   Fassung (`LegalDocument`, Typ `DATENSCHUTZ`) hat Vorrang vor
   `src/lib/legal.ts` und muss nach rechtlicher Freigabe separat aktualisiert
   werden.

## 3. Umsetzung im Website-Repository

### `src/lib/legal.ts`

- Falsche Cookie-Aussage entfernt; Abschnitt 4 beschreibt jetzt
  Sitzungscookie, NextAuth-Schutz-Cookies und `webradio-reauth` (10 Minuten,
  HttpOnly, SameSite=Lax, Secure unter HTTPS, HMAC-signiert, an Web-Session und
  Benutzer-ID gebunden, Löschung bei Passwortänderung, Sitzungswiderruf und
  Abmeldung). Keine Analyse-, Marketing- oder Tracking-Cookies.
- Datenkategorien-Tabelle erweitert um Reauthentifizierung,
  Desktop-Kontoverknüpfung (inkl. Hashes, Aufbewahrung, Cleanup, Löschung mit
  Konto), Benachrichtigungen, Werbung/Sponsoring und präzisierte
  Transaktions-E-Mails; Audit-Zeile um Desktop-Ereignisse ergänzt.
- Neue Abschnitte: **10. Desktop-Kontoverknüpfung**, **11. Benachrichtigungen**,
  **12. Werbung und Sponsoring**; Empfänger/Rechte/Stand auf 13–15
  nachgezogen.
- Rechte-Abschnitt nennt Widerruf unter `/account/security`,
  Benachrichtigungseinstellungen und Cookie-Verwaltung im Browser.
- Kurzfassung nennt jetzt auch Desktop-Verknüpfung, Benachrichtigungen und
  Werbe-/Sponsoringanfragen; keine pauschale Aussage „keine Werbedienste“ mehr.
- Rollenmodell an die tatsächliche Implementierung angepasst: vier Rollen
  (Nutzer, Entwickler, Administratoren, Systemadministratoren) statt zuvor
  fälschlich drei; Systemadministratorenrechte werden ausschließlich durch die
  Betreiber vergeben.
- `REAUTH_COOKIE_NAME = 'webradio-reauth'` als exportierte Konstante ergänzt.
- `BUILTIN_LEGAL_DOCUMENT_IDS.DATENSCHUTZ` von `builtin:datenschutz:1` auf
  `builtin:datenschutz:2` erhöht, weil sich die Datenschutzerklärung materiell
  geändert hat. Neue Registrierungen ohne veröffentlichte DB-Fassung binden
  ihre Zustimmung damit an die neue Fassung; bestehende Zustimmungen bleiben
  unverändert gespeichert.
- Aussagen zu Rechtsgrundlagen sind als **technische Einordnung** markiert; die
  endgültige rechtliche Bewertung bleibt offen.

### `docs/PRIVACY.md`

- Titel und Struktur erweitert; bestehende Analytics-Dokumentation erhalten.
- Neue Abschnitte: Überblick, Cookies/Reauth, Desktop-Verknüpfung,
  Benachrichtigungen/E-Mail, Werbung/Sponsoring; Analytics als Abschnitt 6.
- Offener Auslieferungswiderspruch bei `AdPlacement` und fehlende
  Aufbewahrungsfristen dokumentiert.

### `docs/LEGAL_LAUNCH_CHECKLIST.md`

- Tatsächliche Verarbeitungen um Reauth-Cookie, Desktop-Verknüpfung,
  Benachrichtigungen, Transaktions-E-Mails, Werbung/Sponsoring und anonyme
  Reichweiten-/Werbeplatzmessung ergänzt.
- Offene Betreiberangaben, Cookie-/Desktop-/Benachrichtigungs-/Werbe-Checkpunkte
  und Abgleich mit der veröffentlichten `LegalDocument`-Fassung ergänzt.

### Tests

- `src/lib/__tests__/legal.test.ts`: Prüfungen für Reauth-Cookie, entfernte
  Falschaussage, Desktop-Datenkategorien/Hashes/Aufbewahrung/Widerruf,
  Benachrichtigungs- und Werbungskonsistenz sowie aktualisierte
  Built-in-Version.
- `src/components/__tests__/legal-pages.test.tsx`: gerenderte
  Datenschutzseite enthält `webradio-reauth`, Abschnitt
  „10. Desktop-Kontoverknüpfung“ und „12. Werbung und Sponsoring“ und nicht
  mehr die alte Cookie-Aussage.

## 4. Rechtlich zu bestätigende Aussagen

| Thema | Aktuell vorgesehene Aussage | Offene Frage / Bestätigung nötig |
|---|---|---|
| Rechtsgrundlagen | Art. 6 Abs. 1 lit. b DSGVO für Konto, Verknüpfung, Bewerbungen; lit. f für Sicherheit, Audit, Rate-Limits, Reichweiten-/Werbeplatzmessung | Einordnung je Verarbeitung durch Rechtsverantwortliche bestätigen; ggf. lit. a für optionale Benachrichtigungen prüfen |
| Reauth-Cookie | technisch notwendig, 10 Minuten, einwilligungsfrei vorgesehen | Einwilligungsfreiheit und Gestaltung (kein Banner) rechtlich bestätigen |
| NextAuth-Cookies | Sitzung, CSRF, Rücksprung technisch notwendig | Vollständigkeit (z. B. PKCE/State/Nonce nur bei OAuth) und Einordnung bestätigen |
| Desktop-Verknüpfung | Geräte-/Sitzungsdaten, Hashes, 10 min / 60 s / 15 min / 30 Tage / 90 Tage, Bereinigung nach Ablauf bzw. 30 Tage nach Widerruf/Ablauf von Geräten, Kaskadenlöschung | Aufbewahrungsfristen und Löschkonzept bestätigen; Auftragsverarbeitung Hosting/DB prüfen |
| Desktop-App-Speicherung | `safeStorage` (OS-Schlüsseldienst), sonst nur Sitzungsspeicher, keine Klartextdatei | Betriebssystemabhängige Schlüsseldienste und Formulierung im Desktop-Text bestätigen |
| Audit-Log | lit. f, Aufbewahrung `LEGAL_RETENTION_AUDIT_LOGS`, keine Tokens/Codes/Passwörter | Frist und Zweckbindung bestätigen |
| Benachrichtigungen | In-App-Speicherung, 90 Tage, Pflicht-/Opt-in-Regeln, externe Kanäle nicht verfügbar | Rechtsgrundlage für optionale Kategorien und Systemhinweise prüfen |
| E-Mail-Versand | pausiert ohne `EMAIL_DELIVERY_ENABLED=true`; bei Aktivierung Verifikation, Reset, Kontakt, Senderbenachrichtigungen, Betriebsalarme | Anbieter, AV-Vertrag, Drittlandtransfer und Aufbewahrung bestätigen |
| Werbung/Sponsoring | Bewerbungsdaten bis Bearbeitung (keine automatische Löschung); aggregierte Impressionen/Klicks ohne Profile/Cookies | Löschfrist festlegen; Rechtsgrundlage lit. b/f bestätigen; Auslieferungskomponente einbinden oder Werbetext anpassen |
| Analytics | anonyme Aggregate, 90 Tage granulare Daten, keine IP/Cookies | Endgültige Einordnung lit. f bestätigen |
| Veröffentlichung | Code-Text und DB-`LegalDocument` müssen übereinstimmen | Veröffentlichte Fassung nach Freigabe aktualisieren; Datum/Fassung dokumentieren |

## 5. Offene Entscheidungen und Maßnahmen vor Launch

- [ ] Veröffentlichte `LegalDocument`-Fassung (`DATENSCHUTZ`) in der
      Produktionsdatenbank durch den Betreiber nach rechtlicher Freigabe
      aktualisieren (Code-Text hat nur Fallback-Charakter).
- [x] `F:/Dev/WebRadio/docs/PRIVACY.md` im Desktop-Repository mit dem Entwurf
      aus Abschnitt 7 ergänzt (technischer Entwurf, Stand 20.12.2026; keine
      rechtliche Freigabe).
- [ ] Rechtliche Prüfung und Freigabe des Desktop-Datenschutztexts durch eine
      qualifizierte Stelle dokumentieren.
- [ ] Entscheidung zu `AdPlacement`: Komponente in öffentliche Seiten einbinden
      oder die Werbeangebotsseite `/advertising` an den tatsächlichen Stand
      anpassen; bis dahin bleibt die Datenschutzerklärung bei „soweit
      Werbeplätze ausgeliefert werden“.
- [ ] Automatische Löschfrist für `AdvertisingApplication` sowie
      `AdImpression`/`AdClick` festlegen und technisch umsetzen.
- [ ] Fristen für Audit-Logs, Sessions, Rate-Limits und Benachrichtigungen in
      der Produktionskonfiguration prüfen und in der Rechtstext-Fassung
      einsetzen.
- [ ] Produktionsvoraussetzungen prüfen: `NEXTAUTH_URL` mit HTTPS (für
      `Secure` beim Reauth-Cookie), `NEXTAUTH_SECRET`, `CRON_SECRET`,
      E-Mail-Konfiguration und `EMAIL_DELIVERY_ENABLED`.
- [ ] Cookie-/Einwilligungsentscheidung sowie Auftragsverarbeitungsverträge
      mit Hosting-, Datenbank- und E-Mail-Anbietern klären.
- [ ] Qualifizierte rechtliche Prüfung der Texte und Freigabe dokumentieren.

## 6. Hinweise zur Aktualisierung

- Die Built-in-Version der Datenschutzerklärung ist jetzt
  `builtin:datenschutz:2`. Eine Veröffentlichung aus der Datenbank sollte eine
  eigene, nachvollziehbare Version mit Freigabedatum erhalten.
- Die öffentliche Seite `/datenschutz` zeigt die DB-Fassung, sofern vorhanden;
  andernfalls den Code-Text. Nach einer Änderung an `src/lib/legal.ts` ist die
  passende Revalidierung/Cache-Aktualisierung sicherzustellen.
- Dieser Bericht ersetzt keine Rechtsberatung. Es wurde keine anwaltliche
  Prüfung oder Freigabe behauptet.

## 7. Vorbereiteter Desktop-Rechtstext (Entwurf, nicht freigegeben)

Der folgende Abschnitt wurde am 20.12.2026 als technischer Entwurf in
`F:/Dev/WebRadio/docs/PRIVACY.md` übernommen und ist dort bereits enthalten.
Er ist rechtlich zu prüfen und nicht anwaltlich freigegeben.

```markdown
## WebRadio-Konto und Kontoverknüpfung (opt-in)

WebRadio kann optional mit einem WebRadio-Websitekonto verknüpft werden. Die
Verknüpfung ist freiwillig; die lokale Nutzung der App bleibt ohne Konto
möglich, soweit keine kontogebundene Funktion verwendet wird.

- **Ablauf:** Die App öffnet den Systembrowser auf der WebRadio-Website. Nach
  Anmeldung und erneuter Eingabe des Website-Passworts kann die Verknüpfung dort
  freigegeben werden. Die App erhält niemals das Passwort. Der Zugriff ist auf
  den Berechtigungsumfang `account:read` beschränkt (Anzeigename, Rolle,
  Geräteinformationen und Sitzungszeitpunkte); E-Mail-Adresse und
  Administrationsrechte werden nicht übertragen.
- **An die Website übertragene Daten:** Gerätename, Betriebssystem/Plattform,
  App-Version, Geräte- und Sitzungskennung, Zeitstempel, Berechtigungsumfang,
  ein kurzlebiger Autorisierungscode sowie Access- und Refresh-Tokens. Die
  Website speichert Autorisierungscodes, States und Tokens ausschließlich als
  SHA-256-Hash; Klartext-Tokens werden nur an die App ausgegeben.
- **Lokale Speicherung:** Access- und Refresh-Tokens werden ausschließlich
  verschlüsselt über den Schlüsseldienst des Betriebssystems (Electron
  `safeStorage`) in der Datei `account/desktop-vault.json` im
  Anwendungsdatenverzeichnis abgelegt. Ist kein sicherer Schlüsseldienst
  verfügbar (oder nutzt Linux nur `basic_text`), wird keine Datei geschrieben;
  die Tokens bleiben dann nur im Speicher der laufenden Sitzung. Tokens werden
  niemals an den Renderer, an Plugins oder an Dritte weitergegeben und nicht
  protokolliert.
- **Aufbewahrung:** Access-Tokens gelten 15 Minuten; Refresh-Tokens 30 Tage bei
  Inaktivität und höchstens 90 Tage absolut. Die Website entfernt abgelaufene
  und widerrufene Daten nach den vorgesehenen Fristen; mit der Löschung des
  Websitekontos werden die zugehörigen Verknüpfungsdaten gelöscht.
- **Widerruf und Trennen:** Die Verknüpfung kann jederzeit in der App getrennt
  oder auf der Website unter `/account/security` widerrufen werden. Der
  Widerruf beendet die zugehörige Sitzung; die lokalen Tokens werden gelöscht.
  Auch Passwortänderung, Passwort-Reset und Kontosperrung widerrufen die
  Desktop-Sitzung. Bei Verlust des Geräts kann die Verknüpfung auf der Website
  widerrufen werden.
- **Rechtsgrundlage (technische Einordnung, rechtlich zu prüfen):**
  Art. 6 Abs. 1 lit. b DSGVO für die Bereitstellung der Verknüpfung und
  Art. 6 Abs. 1 lit. f DSGVO für Sicherheits- und Missbrauchsschutzmaßnahmen.
```

Zusätzlich wurde im Abschnitt „Zusammenfassung der externen Datenflüsse“ der
Desktop-Datei ergänzt:

```markdown
6. **WebRadio-Website (opt-in):** Kontoverknüpfung über Systembrowser,
   Loopback-Callback und verschlüsselte Token-Speicherung; Profilabfrage gegen
   die konfigurierte WebRadio-Website.
```
