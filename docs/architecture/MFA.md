# Architekturkonzept: Multi-Faktor-Authentifizierung (MFA)

Stand: 18. Dezember 2026 · Status: Konzept (Phase 7, PLANNED; keine Umsetzung)
Abhängigkeiten: Phase 2 (Rechte/Audit), bestehende Anmeldung (Phase 1/Website),
Phase 6 (Reauth-Helfer und Desktop-Bereitschaft), ggf. Phase 5 (E-Mail-Versand).
MFA ist **unabhängig** von Discord OAuth2 (Phase 8) und darf nicht mit Discord
als Faktor verwechselt werden.

## 1. Ziel und Abgrenzung

Schutz von WebRadio-Konten durch einen zweiten Faktor bei der Anmeldung und
bei sicherheitskritischen Aktionen. Phase 7 umfasst **TOTP** (Authenticator-Apps)
mit QR-Einrichtung, Verifizierung, einmaligen Wiederherstellungscodes,
verschlüsselter Speicherung, Aktivieren/Deaktivieren, Wiederherstellung,
Reauth, Audit, optionaler rollenbasierter Pflicht und Brute-Force-Schutz.
WebAuthn/Passkeys werden nur als spätere Erweiterung vorgesehen und sind
**nicht** Teil von Phase 7.

Nicht Bestandteil: Anmeldung über Discord, Discord als zweiter Faktor,
Passkey-Umsetzung, SMS/E-Mail-Code als Primärfaktor, Desktop-Token als
MFA-Ersatz.

## 2. Bestand und Einordnung

- Bestehende Anmeldung: NextAuth 4.24.15 Credentials, JWT-Cookie nur
  Transport, verbindliche DB-Session (`Session`, 30 Tage, Sha-256-Hash),
  bcrypt (12), Kontosperre, Rate-Limits, Audit-Log, 48 Permissions.
- `Session` hat derzeit keine MFA-/Assurance-Felder; NextAuth `authorize()`
  prüft heute Passwort und legt direkt die DB-Session an. Ein direkter
  Passwort-Login am MFA-Check vorbei muss in Phase 7 ausgeschlossen werden.
- Phase 6 führt einen wiederverwendbaren Reauth-Nachweis für sensible
  Aktionen ein (Passwort erneut, kurzlebig, sessiongebunden). Phase 7 erweitert
  ihn um TOTP/Recovery; falls Phase 6 nicht umgesetzt ist, wird er in Phase 7
  mitgeliefert.
- Es gibt noch keinen MFA-Code, keine Tabellen und keine Permissions für MFA.
- E-Mail-Versand ist derzeit pausiert (Phase 5, DEFERRED); automatische
  Wiederherstellungslinks per E-Mail sind daher bis zur Mail-Aktivierung nicht
  verfügbar. Wiederherstellung muss ohne E-Mail-Abhängigkeit funktionieren
  (Recovery-Codes, supportgestützter Prozess).

## 3. Datenmodell (Vorschlag, additive Migration in Phase 7)

- **`UserMfa`** (1:1 zu `User`, Cascade): `id`, `userId` (unique),
  `secretEncrypted` (AES-256-GCM-Chiffrat), `secretIv`, `secretAuthTag`,
  `keyVersion` (für Schlüsselrotation), `status` (`PENDING`, `ACTIVE`,
  `DISABLED`), `createdAt`, `confirmedAt?`, `disabledAt?`,
  `lastUsedTimeStep?` (Replay-Schutz), `failedAttempts` (oder zentrale
  Rate-Limit-Buckets), `lockedUntil?`. Nur ein aktives TOTP-Geheimnis je
  Nutzer; ein neues Enrollment ersetzt ein altes PENDING-Geheimnis.
- **`MfaRecoveryCode`**: `id`, `userMfaId`, `codeHash` (bcrypt, Kosten 12),
  `usedAt?`, `createdAt`; 10 einmalige Codes je Aktivierung/Neuerzeugung;
  Klartext wird einmal angezeigt und nie gespeichert.
- **`MfaChallenge`**: `id`, `userId?`, `tokenHash` (unique, SHA-256),
  `purpose` (`LOGIN`, `REAUTH`, `DISABLE`, `REGENERATE_RECOVERY`),
  `expiresAt` (5–10 min), `attempts`, `maxAttempts` (5), `consumedAt?`,
  `createdAt`, `ipAddress?`/`userAgent?` nur soweit bestehende Login-Praxis;
  einmalig, kurzlebig; Aufräumjob.
- **`MfaPolicy`** (rollenbasierte Pflicht): `role` (unique), `required`,
  `graceUntil?`, `updatedById?`, `updatedAt`; Standard: `ADMIN` und
  `SYSTEM_ADMIN` empfohlen verpflichtend, `DEVELOPER`/`USER` optional;
  Änderung nur mit `mfa.policy.manage` (geschützt), Audit.
- **`LoginTicket`** (oder Erweiterung von `MfaChallenge` mit
  `purpose = LOGIN_TICKET`): kurzlebige, gehashte Einmal-Brücke von der
  Passwortprüfung zur NextAuth-Session. Nötig, damit der NextAuth-Endpunkt
  keinen Passwort-Login unter Umgehung von MFA mehr erlaubt.
- **`Session`**: nullable `mfaVerifiedAt?` und `authLevel` (`PASSWORD`, `MFA`)
  additiv ergänzen. **`DesktopSession`** (Phase 6) analog `authLevel`/
  `mfaVerifiedAt?`, damit MFA-Pflicht serverseitig auch für Desktop-Tokens
  gilt.
- Verschlüsselung: `MFA_ENCRYPTION_KEY` (32 Byte, Base64) ausschließlich in
  Env/Secret-Store, getrennt von `TOKEN_ENCRYPTION_KEY` und
  `NEXTAUTH_SECRET`. AES-256-GCM mit 96-Bit-Zufalls-IV, AAD aus `userId` +
  `UserMfa.id` + `keyVersion`; Schlüsselrotation über `keyVersion` (alte
  Schlüssel kurzzeitig zum Entschlüsseln, danach Neuverschlüsselung). Fehlt
  der Schlüssel oder ist er ungültig: MFA-Aktion fail-closed, keine
  Klartext-Fallbacks, keine Secrets in Logs/Fehlern. Backups enthalten nur
  Chiffrat und Hashes; Schlüssel getrennt sichern.

**Geplante Permissions (Phase 7, noch nicht implementiert; siehe
`PERMISSIONS.md`):** `mfa.policy.manage` (geschützt, nur `SYSTEM_ADMIN`),
`mfa.recovery.reset` (supportgestützter Reset mit Audit/Pflichtbenachrichtigung).
Eigene MFA-Verwaltung benötigt keine Permission; jeder Nutzer verwaltet nur
die eigene MFA.

## 4. TOTP und Einrichtung

- TOTP nach RFC 6238: HMAC-SHA-1, 30 s Zeitschritt, 6 Ziffern, 160-Bit-
  Zufallsgeheimnis (Base32); Kompatibilität mit gängigen Authenticator-Apps.
  Prüfung mit Fenster ±1 Schritt (max. 90 s Toleranz) und konstantzeitweisem
  Vergleich. `lastUsedTimeStep` verhindert Wiederverwendung desselben Codes
  (Replay); ein bereits akzeptierter/älterer Zeitschritt wird abgelehnt.
- Einrichtung nur für angemeldete Benutzer mit **frischer Reauth** (≤ 10 min):
  1. `POST /api/account/mfa/enroll` erzeugt Geheimnis und `UserMfa` im Status
     `PENDING` (10 min gültig), Antwort `no-store`.
  2. Die Website zeigt `otpauth://totp/WebRadio:<konto>?secret=...&issuer=WebRadio&algorithm=SHA1&digits=6&period=30`
     als QR-Code und als manuellen Schlüssel. Der QR-Code wird **lokal**
     erzeugt (Client-Bibliothek oder serverseitiges SVG), niemals über einen
     externen QR-Dienst; das Geheimnis erscheint nicht in Logs, Analytics
     oder URLs außerhalb der einmaligen Einrichtungsantwort.
  3. Nutzer bestätigt einen gültigen TOTP-Code. Erst dann wird `status =
     ACTIVE`, `confirmedAt` gesetzt, 10 Recovery-Codes erzeugt und **einmal**
     angezeigt (Kopieren/Download lokal). Vor der Bestätigung ist MFA nicht
     aktiv; alte PENDING-Daten werden verworfen.
  4. Audit `MFA_ENROLLED`, `MFA_ENROLLMENT_VERIFIED`; Sicherheits-
     benachrichtigung über den zentralen Service (ohne Secrets).
- QR-/Schlüssel-Anzeige mit `Cache-Control: no-store`, `Referrer-Policy:
  no-referrer`, ohne Third-Party-Ressourcen; optional Funktion „Schlüssel
  ausblenden“. Ein externes QR-Bild ist aus Datenschutzgründen ausgeschlossen.
- Wiederholte Einrichtung im Status `ACTIVE` ist nur mit Reauth + aktuellem
  Faktor möglich (Ersatzgerät), invalidiert alte Recovery-Codes und erzeugt
  neue.

## 5. Anmeldung mit MFA (NextAuth-kompatibler Ablauf)

Damit der bestehende Credentials-Provider nicht zum MFA-Bypass wird, wird die
Passwortprüfung von der Session-Erzeugung getrennt:

1. `POST /api/auth/login/start` (Same-Origin, CSRF, Rate-Limits IP/Konto)
   prüft E-Mail/Passwort mit derselben bcrypt-/Timing-Logik wie bisher, legt
   aber **keine** Session an. Bei ungültigen Daten: generische Antwort.
2. Kein aktives MFA und keine Rollenpflicht: Server legt ein einmaliges
   `LoginTicket` an (Hash in DB, 2 min, HttpOnly/Secure/SameSite-Cookie),
   Antwort `{ mfaRequired: false }`. Die Login-Seite ruft
   `signIn('credentials', { ticket })`; `authorize()` akzeptiert **nur**
   gültige Einmal-Tickets/Challenges, kein Passwort mehr direkt, und legt wie
   bisher die DB-Session an.
3. Aktives MFA: Server legt `MfaChallenge` (`purpose=LOGIN`, 5 min) an und
   setzt ein HttpOnly-/Secure-/SameSite-Cookie mit dem rohen Challenge-Token
   (Hash in DB). Antwort `{ mfaRequired: true, methods: ['totp','recovery'] }`.
   Keine Session, keine Konto-/Rollenrechte vor dem zweiten Faktor.
4. `POST /api/auth/login/verify` bzw. `signIn('credentials', { challenge,
   code, method })` prüft Challenge (Ablauf, Einmaligkeit, max. 5 Versuche),
   TOTP oder Recovery-Code; bei Erfolg einmalige Konsumierung, Session wird
   über den bestehenden NextAuth-Flow erzeugt, `Session.authLevel='MFA'`,
   `mfaVerifiedAt` gesetzt, Audit `MFA_LOGIN_SUCCESS` bzw.
   `MFA_RECOVERY_CODE_USED`. Bei Fehlversuch bleibt die Challenge bis zum
   Limit bestehen; ab Limit sperren/verwerfen, `MFA_LOGIN_FAILED`/Lockout
   auditieren, generische Fehlermeldung ohne Unterscheidung Konto/Code.
5. Login-Ticket/Challenge werden bei Erfolg, Ablauf, Logout oder neuem Start
   ungültig. Ein direkter Aufruf des NextAuth-Passwortpfads ist nach der
   Umstellung nicht mehr möglich; Tests prüfen genau das.
6. Meldet sich ein Nutzer mit aktiver MFA über einen alten/parallelen
   Passwort-Request an, wird keine Session erzeugt.

Alternativ kann die Login-Seite die Passwortprüfung in einem eigenen
Server-Endpunkt bündeln; entscheidend ist, dass Session-Erzeugung nur nach
erfolgreichem MFA (oder gültigem Ticket ohne MFA-Pflicht) erfolgt. Die
konkrete Routenaufteilung wird in AP 7.1 mit der bestehenden NextAuth-
Konfiguration und den Login-Tests festgelegt.

## 6. Wiederherstellung, Deaktivierung, Neuregistrierung

- **Recovery-Code:** 10 einmalige, ausreichend zufällige Codes (z. B. 10×10
  Zeichen Base32, gruppiert; ≥ 80 Bit Entropie), nur als bcrypt-Hash
  gespeichert, konstantzeitweisem Vergleich, jeweils einmal verwendbar. Ein
  verwendeter Code wird sofort `usedAt` gesetzt; verständlicher Hinweis auf
  verbleibende Codes. Verbrauch wird auditiert; optional Sicherheits-
  benachrichtigung. Recovery-Codes sind kein Ersatz für ein sicheres Passwort
  und werden nie geloggt/angezeigt außer bei Erzeugung.
- **Neuerzeugung:** Nur mit Reauth + gültigem TOTP/Recovery-Code; alle alten
  Codes werden ungültig, 10 neue einmalig angezeigt; Audit.
- **Authenticator verloren, Recovery-Codes vorhanden:** Anmeldung mit einem
  Recovery-Code, danach Aufforderung zur Neuregistrierung (neues TOTP-Geheimnis
  + neue Recovery-Codes) mit Reauth; optional anderer Faktor/Session.
- **Authenticator und Recovery-Codes verloren:** Supportgestützter Reset.
  Voraussetzung: Identitätsprüfung nach dokumentiertem Verfahren; Berechtigung
  `mfa.recovery.reset`; Pflichtgrund; Audit `MFA_RESET_BY_ADMIN` mit Akteur,
  Ziel, Grund; Pflichtbenachrichtigung an den Nutzer (In-App; E-Mail erst mit
  Phase 5); alle bestehenden Web- und Desktop-Sitzungen des Ziels werden
  widerrufen; keine Kenntnis des alten Geheimnisses nötig. Für `SYSTEM_ADMIN`
  ist ein Vier-Augen- oder Operator-Verfahren mit Serverzugang zu definieren,
  damit ein einzelner Admin keinen Systemadmin übernehmen kann. Ein
  zeitverzögerter E-Mail-Widerruf (24 h) wird mit Phase 5 optional ergänzt.
- **Deaktivieren:** Nur mit Reauth + gültigem TOTP/Recovery-Code; bei
  rollenbasierter Pflicht ist Deaktivieren gesperrt, solange die Rolle MFA
  verlangt (Rolle zuerst ändern oder Pflicht anpassen). Deaktivieren löscht
  Geheimnis und Recovery-Codes, widerruft andere Sitzungen/Desktop-Tokens,
  Audit `MFA_DISABLED`. Ein erneutes Aktivieren ist eine Neuregistrierung.
- **Reauth/Step-up:** Sicherheitskritische Aktionen (Passwort ändern,
  E-Mail ändern, MFA de-/aktivieren, Recovery-Codes neu erzeugen, Desktop-
  Verknüpfung freigeben, Discord verknüpfen/trennen, Kontolöschung) verlangen
  einen frischen Nachweis (≤ 10 min). Bei aktiver MFA muss der Nachweis
  Passwort **und** aktueller TOTP/Recovery-Code sein; die kurze
  Reauth-Gültigkeit wird an die Session gebunden und bei Logout/Widerruf
  ungültig. Ein Recovery-Code für Reauth verbraucht einen Code wie beim Login.

## 7. Rollenbasierte MFA-Pflicht

- `MfaPolicy` erlaubt Pflicht je Rolle (empfohlen zunächst `ADMIN` und
  `SYSTEM_ADMIN`, optional `DEVELOPER`; `USER` freiwillig). Änderungen sind
  kritische Sicherheitsänderungen: `mfa.policy.manage` (geschützt), Same-
  Origin, Grund?, Audit `MFA_POLICY_CHANGED`.
- Durchsetzung: Bei aktiver Pflicht und fehlendem `UserMfa.status = ACTIVE`
  erhält der Nutzer nach Passwortprüfung nur eine eingeschränkte
  Enrollment-Session: Zugriff nur auf MFA-Einrichtung, Logout, Sicherheit;
  alle Admin-/Developer-/Konto-APIs und Seiten liefern `403
  MFA_ENROLLMENT_REQUIRED` (Seiten leiten auf die Einrichtung um). Optional
  konfigurierbare Übergangsfrist (`graceUntil`), danach vollständige Sperre
  bis zur Einrichtung; bestehende Rollen mit Pflicht werden bei Aktivierung
  benachrichtigt.
- Desktop (Phase 6): Freigabe einer Desktop-Verknüpfung, Code-Tausch und
  Token-Refresh prüfen die MFA-Policy. Ein Desktop-Token, das nur mit Passwort
  ausgestellt wurde, genügt bei aktiver Pflicht nicht: Der Nutzer muss die
  Verknüpfung mit MFA bestätigen (neu verknüpfen); zuvor ausgestellte
  Sitzungen ohne MFA-Level werden bei Pflichtaktivierung widerrufen. Der
  Desktop-Token-Refresh verlangt nicht bei jedem Refresh einen TOTP-Code,
  sondern prüft, ob die Sitzung mit `authLevel=MFA` ausgestellt wurde und der
  Nutzer die Policy weiter erfüllt; bei Policy-/MFA-Änderungen wird neu
  bewertet.
- MFA-Pflicht gilt auch für Discord-Verknüpfung (Phase 8) über den
  Reauth-/Step-up-Helfer, nicht als Discord-Faktor.

## 8. WebAuthn/Passkeys (spätere Erweiterung)

Nicht in Phase 7 implementiert. Das Modell bleibt erweiterbar: `UserMfa`
bleibt TOTP-spezifisch; künftige `WebAuthnCredential`-Tabelle (Credential-ID,
Public Key, Sign-Count, AAGUID, Transports, Backup-Flags, Name, Zeitpunkte)
mit RP-ID/Origin-Bindung, Challenge-Einmaligkeit, optional Attestation, würde
als zusätzlicher Faktor neben TOTP und Recovery-Codes treten. Bestehende
Session-/Reauth-/Audit-/Rate-Limit-Bausteine werden wiederverwendet; ein
Passkey ersetzt TOTP nicht automatisch, und Recovery-Codes bleiben
Wiederherstellungsweg. Eigene Phase/Entscheidung nach Phase 7.

## 9. Rate-Limits, Missbrauchsschutz und Sicherheit

- Neue `RateLimitBucket`-Scopes: Login-Start (bestehendes `loginIp`/
  `loginAccount` erweitern), MFA-Verifikation je Konto und IP (z. B. 5
  Fehlversuche/15 min, danach Challenge verwerfen und 15 min Sperre mit
  Backoff), Enrollment, Recovery-Code-Einlösung, Reauth (10/15 min Konto),
  Admin-Reset (z. B. 10/h Admin). Zusätzlich `MfaChallenge.attempts`/
  `maxAttempts` als harte Obergrenze; Zähler sind nicht durch neue
  Challenge-Anforderungen umgehbar.
- Kein Konto-Enumeration: Login-Start und Verifikation antworten generisch;
  MFA-Status wird nur nach korrektem Passwort offengelegt. Keine TOTP-Codes,
  Secrets, Recovery-Codes, Hashes oder QR-Inhalte in Logs, Audit, Fehlern,
  Analytics oder Benachrichtigungen.
- CSRF/Same-Origin für alle zustandändernden MFA-Endpunkte; Cookies
  HttpOnly/Secure/SameSite; bei HTTPS `__Host-`-Präfix; Session-ID wird nach
  erfolgreicher MFA nicht neu verwendet? Die bestehende DB-Session wird nach
  MFA erst erzeugt (keine vorherige Session-Fixation).
- Replay: TOTP-Zeitschritt wird gespeichert; Challenge/Ticket einmalig;
  Recovery-Codes einmalig; alte MFA-Secrets werden bei Neuregistrierung
  sofort ungültig.
- Admin-Reset ist mächtig und wird streng begrenzt, begründet, auditiert und
  benachrichtigt; Schutz des letzten `SYSTEM_ADMIN` und bestehende
  Rollen-Schutzregeln bleiben erhalten.
- Verschlüsselungsschlüssel außerhalb der DB, getrennt von anderen Schlüsseln;
  Rotation dokumentiert; Backup-/Restore-Test beinhaltet verschlüsselte
  MFA-Daten (ohne Schlüssel unbrauchbar).
- Audit-Aktionen (ohne Secrets): `MFA_ENROLLED`, `MFA_ENROLLMENT_VERIFIED`,
  `MFA_LOGIN_SUCCESS`, `MFA_LOGIN_FAILED`, `MFA_CHALLENGE_LOCKED`,
  `MFA_RECOVERY_CODE_USED`, `MFA_RECOVERY_CODES_REGENERATED`,
  `MFA_DISABLED`, `MFA_RESET_BY_ADMIN`, `MFA_POLICY_CHANGED`,
  `MFA_ENROLLMENT_REQUIRED`.
- Grundsatz: MFA schützt die Anmeldung, ersetzt aber nicht die serverseitige
  Autorisierung; Rollen/Rechte werden weiterhin live aus PostgreSQL geprüft.

## 10. Tests und Abnahme

- Unit: TOTP gegen RFC-6238-Testvektoren, ±1-Fenster, Replay, Geheimnis-
  verschlüsselung/-entschlüsselung inkl. Schlüsselrotation und fehlendem
  Schlüssel, Recovery-Code-Erzeugung/Hash/Einmaligkeit, Policy-Auswertung,
  Fehlercode-Mapping.
- Integration (Test-DB): Enrollment mit Reauth, Verifizierung, Aktivierung,
  Login mit TOTP/Recovery, Fehlversuche/Lockout, Replay, Deaktivieren mit/ohne
  Pflicht, Neuregistrierung, Admin-Reset mit Audit/Benachrichtigung/Widerruf
  der Sitzungen, Rollenpflicht mit eingeschränkter Enrollment-Session,
  Desktop-Verknüpfung/Refresh unter MFA-Policy, Reauth abgelaufen/gefälscht,
  Session-/Desktop-Widerruf bei MFA-Änderung, Kontolöschung.
- Sicherheit: direkter NextAuth-Passwort-Login ohne MFA wird abgelehnt;
  Challenge-/Ticket-Replay, fremde Challenge, CSRF/Same-Origin, Rate-Limit-
  Umgehung, Enumeration, XSS/QR-Leak, keine Secrets in Logs/Audit/Fehlern,
  Admin-Reset nicht über HTTP ohne Permission, Fail-closed ohne
  Encryption-Key.
- UI/E2E (Browser): Einrichtung mit QR/manueller Schlüssel, Bestätigung,
  Recovery-Codes einmal anzeigen, Login mit TOTP/Recovery, Fehlermeldungen,
  7 Locales, Tastaturbedienung; QR wird lokal gerendert (kein externer
  Request).
- Migrationstest auf frischer Test-DB inkl. Rückbau; Regression der
  bestehenden Login-/Session-/Permission-Tests (alle bisherigen Nutzer ohne
  MFA bleiben handlungsfähig).
- Abnahme: keine offenen hohen Sicherheitsbefunde; MFA-Policy für
  `SYSTEM_ADMIN` mit getestetem Break-Glass-Verfahren; Doku/Security
  aktualisiert; Produktionsmigration und -aktivierung nur mit Freigabe.

## 11. Migrationsbedarf und Einführung

- Additive Migration: `UserMfa`, `MfaRecoveryCode`, `MfaChallenge`,
  `MfaPolicy`, ggf. `LoginTicket`; nullable `Session.mfaVerifiedAt`/
  `Session.authLevel`; nullable Ergänzungen an `DesktopSession` (Phase 6).
  Keine Änderung bestehender Bestandsdaten; bestehende Nutzer haben
  `status`-loses MFA (nicht aktiviert) und werden nicht ausgesperrt.
- Neue Env: `MFA_ENCRYPTION_KEY` (32 Byte Base64; muss vor Aktivierung in
  Development/Test und später Produktion vorhanden sein; fehlt er, bleibt MFA
  fail-closed deaktiviert).
- Rollout: zuerst Funktion bereitstellen (opt-in), dann Rollenpflicht mit
  Vorlauf/Grace und Benachrichtigung aktivieren; für `SYSTEM_ADMIN` vorab
  Recovery-/Break-Glass-Verfahren testen; Produktionsmigration und -
  aktivierung separat nur mit Freigabe. Keine Migration in dieser
  Konzeptphase.

## 12. Offene Entscheidungen und Risiken

**Offen:** endgültige Login-Endpunkt-Aufteilung mit NextAuth; QR-Bibliothek
(lokal, keine externe API); genaue Aufbewahrung/Limit der Challenges;
Pflichtrollen und Grace-Zeitraum; Admin-Reset-Verfahren (Vier-Augen/
Break-Glass) für Systemadmins; E-Mail-Widerruf erst mit Phase 5; UI-Texte in
7 Sprachen; Datenschutzerklärung um MFA-Daten ergänzen.

**Risiken:** Aussperrung bei verlorenem Gerät/Recovery-Codes (Mitigation:
Recovery-Codes, supportgestützter Reset, Break-Glass, Benachrichtigung);
NextAuth-Bypass bei unvollständiger Umstellung (Mitigation: Passwort-Login
im Provider entfernen, Tests auf Direktaufruf); schwache Linux-
Secret-Verwaltung betrifft nur Desktop-Token, nicht Web-MFA; TOTP-Anfälligkeit
gegenüber Phishing bleibt (Passkeys als spätere Erweiterung); fehlender
Mail-Versand begrenzt automatische Wiederherstellung bis Phase 5.
