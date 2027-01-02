# Arbeitspakete und Abhängigkeiten

Stand: 18. Dezember 2026 · Ergänzt [`../../ROADMAP.md`](../../ROADMAP.md) und
[`webradio-cloud-platform-roadmap.md`](webradio-cloud-platform-roadmap.md).

Jedes Arbeitspaket (AP) wird erst begonnen, wenn seine Abhängigkeiten erfüllt
sind. Jede Phase endet mit Tests, Doku, Sicherheitsprüfung und Abschlussbericht.
Produktive Schritte sind gesondert gekennzeichnet (F = Freigabe nötig).
Phase 5 ist **DEFERRED**; die zugehörigen AP werden nicht begonnen.

## Phase 2 – Berechtigungen

| AP | Inhalt | Abhängig von | Akzeptanzkriterium |
|---|---|---|---|
| 2.1 ✅ | Berechtigungskatalog und Matrix (Module → Rechte → Rollen-Standard) | – | Matrix in `docs/architecture/PERMISSIONS.md` vollständig, jeder Endpunkt einer Gruppe zugeordnet |
| 2.2 ✅ | Datenmodell + Migration (`Permission`, `RolePermission`, `UserPermissionOverride`, Bestandsrechte-Backfill) | 2.1 | Migrationstest: bestehende Rollen haben exakt ihre bisherigen Fähigkeiten; `db:verify --strict` grün in Test-DB |
| 2.3 ✅ | Service `permissions.ts` (Auflösung, Prüfung, Zuweisung/Widerruf transaktional mit Sperren) | 2.2 | Unit-Tests Auflösung/Hierarchie; Nebenläufigkeitstest letzter Systemadmin |
| 2.4 ✅ | Guards `requirePermission`/`authorizePermission` und Umstellung der Endpunktgruppen (Admin, Developer, News, Store, System, Discord, Heartbeat) | 2.3 | Jeder geschützte Endpunkt prüft serverseitig ein Recht; 403-Tests je Gruppe |
| 2.5 ✅ | Audit kritischer Rechteänderungen (vorher/nachher, Akteur, Grund) | 2.3 | Jede Änderung erzeugt genau einen Audit-Eintrag; keine Secrets |
| 2.6 ✅ | Admin-UI Rollen/Berechtigungen (nur mit `roles.view`/`roles.manage`) | 2.4 | UI blendet nicht erlaubte Aktionen aus; API bleibt Grenze |
| 2.7 ✅ | Regressionstests aller bestehenden Admin-/Developer-Funktionen + Abschlussbericht | 2.4–2.6 | Alle bestehenden Tests grün; neue Rechtetests grün |
| 2.8 | Geplante Module/Rechte `mfa` (Phase 7) und ggf. Desktop-Adminrechte additiv ergänzen | 2.2, Phase 7 | Katalog/Migration additiv; bestehende Rechte unverändert; Matrix aktualisiert |

## Phase 3 – News

| AP | Inhalt | Abhängig von | Akzeptanzkriterium |
|---|---|---|---|
| 3.1 ✅ | Kategorien (`NewsCategory`, Übersetzungsnamen, Zuordnung, Admin-Verwaltung) | 2.4 | Kategorien ohne Codeänderung verwaltbar; Deaktivieren blendet Filter aus, löscht keine Artikel |
| 3.2 ✅ | Redaktionsworkflow (Prüfung einreichen, Freigabe/Ablehnung, Hervorheben, Autor) | 2.4, 3.1 | Übergangsmatrix getestet; Rechte `news.create/edit_own/edit_any/publish/archive` wirksam |
| 3.3 ✅ | Öffentliche News-Seite: Suche, Kategorienfilter, Pagination, Hervorgehobene, Autor/Datum | 3.1, 3.2 | Nur veröffentlichte Artikel im Zeitfenster; URL-Parameter validiert; `no-store` |
| 3.4 ✅ | Mehrsprachigkeit: SEO je Sprache, `hreflang`, Kennzeichnung fehlender Übersetzung | 3.2 | Fehlende Übersetzung sichtbar, Fallback Deutsch; Sitemap/OG je Sprache |
| 3.5 ⏸ | RSS (optional) – bewusst zurückgestellt | 3.3 | Entscheidung dokumentiert: zurückgestellt (Route-/Proxy-Konflikt, keine RSS-Infrastruktur) |
| 3.6 ✅ | Tests, Doku, Abschlussbericht | 3.1–3.5 | Unit/Integration/API/Browserprüfung grün; `docs/architecture/NEWS.md` und `docs/PHASE_PLATFORM3_NEWS_REPORT.md` aktualisiert |

## Phase 4 – Benachrichtigungen

Status: umgesetzt in der Entwicklungsumgebung (Bericht `docs/PHASE_PLATFORM4_NOTIFICATIONS_REPORT.md`); externe Kanäle vorbereitet, E-Mail-Anbindung folgt mit Phase 5 (DEFERRED), Produktionsmigration offen.

| AP | Inhalt | Abhängig von | Akzeptanzkriterium |
|---|---|---|---|
| 4.1 ✅ | Datenmodell + Migration (`Notification`, `NotificationPreference`, `NotificationDelivery`) | 2.4 | Migrationstest grün; Indizes für Nutzer/ungelesen/Aufbewahrung |
| 4.2 ✅ | Service mit Dedupe, Rate-Limit, i18n-Texten, Kategorien/Prioritäten | 4.1 | Doppelte Auslösung → ein Eintrag; keine sensiblen Daten im Text |
| 4.3 ✅ | In-App-Zentrum (Glocke, Zähler, Übersicht, gelesen/alle/archiviert, Filter) | 4.2 | IDOR-Test: fremde Benachrichtigung nicht lesbar/änderbar |
| 4.4 ✅ | Einstellungen je Kategorie/Kanal + Aufbewahrung/Bereinigung (Cron) | 4.2 | Deaktivierter Kanal unterdrückt Zustellung; alter Eintrag nach Frist gelöscht |
| 4.5 ✅ | Externe Kanäle: Interface, Registry, Retry/Backoff + Zustellstatus (Adapter verfügbar; E-Mail-Anbindung an Phase 5 offen) | 4.4 | Fehler blockiert In-App nicht; max. Versuche, Status sichtbar |
| 4.6 ✅ | Module anbinden (Konto, News, Moderation, Developer, Store, Senderverzeichnis, Admin); Sender-Mails bleiben bis E-Mail-Adapter unverändert | 4.3–4.5 | Jedes Modul nutzt den zentralen Service; Sender-Mails verhalten sich wie vorher |
| 4.7 ✅ | Desktop-/Discord-/Push-Kanäle vorbereitet, Doku, Tests, Abschlussbericht | 4.5, Phase 6/8 | Kanäle über dasselbe Interface registrierbar; Tests grün |
| 4.8 | E-Mail-, Desktop-, Discord-Adapter aktivieren (nur mit Freigabe und Opt-in) | 4.5, Phase 5/6/8/9 | Kanal nur nach ausdrücklicher Einwilligung aktiv; Widerruf wirkt; keine automatische Aktivierung |

## Phase 5 – Server und Mail (DEFERRED – wird nicht begonnen)

**Status:** DEFERRED. Keine Umsetzung, keine Produktivschritte, keine DNS-/Mail-/Serveränderungen. Die AP bleiben zur späteren Wiederaufnahme dokumentiert (F = Freigabe nötig).

| AP | Inhalt | Abhängig von | Akzeptanzkriterium |
|---|---|---|---|
| 5.1 | Serverwahl, Betriebsform (Compose/nativ), Ressourcen, Domain `.de` festlegen | – | Entscheidung dokumentiert (zurückgestellt) |
| 5.2 | Zielserver bereitstellen und härten (Debian, Firewall, Updates, Zeitsync) | 5.1 | Preflight 0 FAIL; nur nötige Ports offen (F) |
| 5.3 | DNS, TLS/ACME, Secrets im Passwortmanager, Units installieren | 5.2 | HTTPS gültig, Health/Ready 200 (F) |
| 5.4 | Backup + Restore-Drill im Zielmodus, externes Offsite-Ziel | 5.3 | Drill ok; Offsite verifiziert; Restore auf frischer Umgebung getestet (F) |
| 5.5 | Monitoring/Alarme, getrennte Umgebungen Dev/Test/Prod | 5.3 | Alarmweg getestet; 0 FAIL; Trennung dokumentiert |
| 5.6 | Mail-Server einrichten (SMTP-Versand aktivieren, Empfang, Postfächer, TLS) | 5.3 | Testmail ankommt; Antwort empfangen; Versand-Pause aufgehoben (F) |
| 5.7 | SPF, DKIM, DMARC, Spam-/Missbrauchsschutz, Zustellungsüberwachung | 5.6 | DMARC/SPF/DKIM „pass"; Bounce-/DMARC-Auswertung dokumentiert (F) |

*Wiederaufnahme nur mit ausdrücklicher Freigabe und gesonderter Spezifikation. Phase 5 blockiert produktive E-Mail-Zustellung (Phase 4) und Bot-Hosting (Phase 9).*

## Phase 6 – Desktop-Kontoverknüpfung (Authorization Code + PKCE)

Konzept: [`../architecture/DESKTOP_ACCOUNT_LINKING.md`](../architecture/DESKTOP_ACCOUNT_LINKING.md).
Bestandsaufnahme Website und Desktop-Repo (`YourEliteSystems/WebRadio`, Commit `ebde1ee`, `1.0.8-rc.1`) abgeschlossen; Umsetzung erst nach Freigabe.

| AP | Inhalt | Abhängig von | Akzeptanzkriterium |
|---|---|---|---|
| 6.1 | Bestandsaufnahme, API-Vertrag und Sicherheitskonzept (Auth Code + PKCE/Loopback, Scopes, Token-Lebenszyklus, Reauth-Hook) | Desktop-Repo (geprüft) | Entwurf liegt vor (dieses Dokument); **Freigabe durch Betreiber ausstehend** |
| 6.2 | Client-Konfiguration (`DesktopClient`-Seed, erlaubte Loopback-URI, Scopes, Mindestversion) + additive Migration (`DesktopClient`, `DesktopAuthRequest`, `DesktopDevice`, `DesktopSession`, ggf. Reauth-Spalte) | 6.1, 2.4 | Migrationstest in frischer Test-DB inkl. Rückbau; keine Bestandsdaten geändert; keine Produktionsmigration |
| 6.3 | Browser-Flow: Consent-Seite in 7 Locales, Login-Redirect, Reauth (≤ 10 min), Same-Origin/CSRF, kurzer einmaliger Code (60 s), Loopback-Validierung | 6.2 | Code nur gehasht/einmalig/ablaufend; falscher Client/Redirect/PKCE/Session abgelehnt; Abbruch sauber |
| 6.4 | Token-Endpunkt `/api/v1/desktop/token`: Code-Tausch, Refresh-Rotation, Reuse-Erkennung, Access-Ablauf, Revoke, Me; Rate-Limits; Sperre/Reset/Passwortänderung/Kontolöschung widerrufen Desktop-Sitzungen | 6.2, 6.3 | Rotation/Reuse/Expiry/Revoke getestet; widerrufenes Gerät → 401; gesperrtes Konto abgewiesen; Audit/Logs ohne Secrets; MFA-Hook `mfa_required` vorhanden |
| 6.5 | Geräteverwaltung Website: API + Abschnitt „Verknüpfte Desktop-Geräte“ in `/account/security` (Liste, Einzel-/Gesamtwiderruf, IDOR-Schutz, Bestätigung); bestehende „alle Sitzungen“-Aktion einbeziehen | 6.4 | Fremde Geräte nicht sichtbar/änderbar; Einzel-/Gesamtwiderruf wirkt; Audit-Eintrag; UI 7 Sprachen |
| 6.6 | Desktop-App (separates Repo): `AccountAuthService`, `AccountTokenStore` (safeStorage, fail-closed), `account:*`-IPC nur für Einstellungsfenster, Einstellungsseite „Konto“ (de-DE/en-US), Single-Flight-Refresh, Offline-/Fehlerzustände, Systembrowser/Loopback/State/PKCE | 6.4, 6.1 | Keine Tokens im Renderer/Log/Klartext; Loopback nur `127.0.0.1`/`/callback`; IPC-Fremdzugriff abgewiesen; Kaltstart/Offline/Revoke getestet; Desktop-Tests grün |
| 6.7 | Sicherheitsprüfung, Doku, Tests, Abschlussbericht | 6.3–6.6 | Alle Sicherheits-/Integrations-/Migrations-/E2E-Tests grün; keine offenen hohen Befunde; Doku aktualisiert; **keine Produktivaktivierung** |

## Phase 7 – MFA (TOTP)

Konzept: [`../architecture/MFA.md`](../architecture/MFA.md). Unabhängig von Discord OAuth2.

| AP | Inhalt | Abhängig von | Akzeptanzkriterium |
|---|---|---|---|
| 7.1 | Login-Architektur mit NextAuth abstimmen: Passwortprüfung von Session-Erzeugung trennen (Login-Ticket/MFA-Challenge, HttpOnly-Cookie); MFA-Bypass ausschließen | 6.1/6.3 (Reauth), bestehende Auth-Tests | Kein Passwort-Login direkt am MFA-Schritt vorbei; bestehende Login-/Session-Tests angepasst und grün |
| 7.2 | Datenmodell + additive Migration (`UserMfa`, `MfaRecoveryCode`, `MfaChallenge`, `MfaPolicy`, ggf. `LoginTicket`; nullable `Session.authLevel/mfaVerifiedAt`) + `MFA_ENCRYPTION_KEY` | 2.4, 7.1 | Migrationstest inkl. Rückbau; Secrets nur verschlüsselt, Recovery-Codes nur gehasht; fail-closed ohne Schlüssel |
| 7.3 | TOTP-Enrollment mit Reauth, lokalem QR-Code/manuellem Schlüssel, Verifizierung vor Aktivierung, 10 Recovery-Codes einmalig, Neuregistrierung | 7.2 | Erst nach gültigem Code aktiv; QR ohne externen Dienst; Recovery-Codes einmalig; Audit ohne Secrets |
| 7.4 | Login-Verifizierung mit TOTP/Recovery, Replay-Schutz (`lastUsedTimeStep`), ±1-Fenster, Lockout/Rate-Limits, generische Fehler | 7.1–7.3 | TOTP-Testvektoren grün; Replay und >5 Fehlversuche abgelehnt; keine Enumeration; kein Bypass |
| 7.5 | Reauth/Step-up für sensible Aktionen, Deaktivieren/Neuregistrierung, supportgestützter Reset (`mfa.recovery.reset`, Audit, Pflichtbenachrichtigung, Sitzungswiderruf), Break-Glass für `SYSTEM_ADMIN` | 7.3, 7.4 | Deaktivieren nur mit Reauth/aktuellem Faktor; Reset nur mit Recht/Grund/Audit; alle Sitzungen widerrufen; Break-Glass getestet |
| 7.6 | Rollenbasierte MFA-Pflicht (`MfaPolicy`, `mfa.policy.manage` geschützt, eingeschränkte Enrollment-Session, Grace), Integration Phase 6 (Desktop-Freigabe/Refresh) und Vorbereitung Phase 8 | 7.4, 6.4 | Policy blockiert privilegierte Aktionen bis Einrichtung; Desktop-Token ohne MFA-Level wird bei Pflicht abgewiesen/widerrufen; Audit |
| 7.7 | Tests (Unit/Integration/Security/E2E 7 Locales), Doku, Abschlussbericht; WebAuthn/Passkeys nur dokumentierte spätere Erweiterung | 7.1–7.6 | Tests grün; keine offenen hohen Befunde; Doku aktualisiert; keine Produktivaktivierung |

## Phase 8 – Discord OAuth2-Kontoverknüpfung

Konzept: [`../architecture/DISCORD_OAUTH2.md`](../architecture/DISCORD_OAUTH2.md). Nur Verknüpfung, kein Login, kein MFA-Faktor.

| AP | Inhalt | Abhängig von | Akzeptanzkriterium |
|---|---|---|---|
| 8.1 | Discord-App/Redirect-URI/Scopes (`identify`) festlegen, Secrets/Key-Konzept (`TOKEN_ENCRYPTION_KEY`) | Betreiber | Konfiguration dokumentiert; keine unnötigen Scopes; keine Secrets im Repo (F für App-Anlage) |
| 8.2 | Datenmodell + additive Migration (`DiscordAccount`, `DiscordOAuthState`), Token-Verschlüsselung, eindeutige Discord-ID | 2.4, 8.1 | Tokens AES-256-GCM verschlüsselt; Discord-ID unique; Migrationstest inkl. Rückbau |
| 8.3 | OAuth2-Flow (Start mit Reauth, State/PKCE/Redirect, Callback, Konflikt, Fehlerfälle, Trennen/Revoke) | 8.1, 8.2, 6.3/7.5 | Fremder/abgelaufener/gebrauchter State abgelehnt; Konflikt 409; Abbruch sauber; Reauth/MFA erzwungen |
| 8.4 | Kontobereich „Discord“ (Status, Name, ID, Zeitpunkt, erneut verbinden, trennen) | 8.3 | Trennung widerruft/löscht Tokens; Status korrekt; 7 Locales |
| 8.5 | Audit, Admin-Sicht (nur mit `discord.accounts.view`), Tests, Doku, Abschlussbericht | 8.3–8.4 | OAuth-Sicherheitstests grün; keine Rollenübernahme; keine Tokens in Logs/Client; kein Discord-Login |

## Phase 9 – Discord-Bot

Konzept: [`../architecture/DISCORD_BOT.md`](../architecture/DISCORD_BOT.md). Hosting abhängig von Phase 5 (DEFERRED).

| AP | Inhalt | Abhängig von | Akzeptanzkriterium |
|---|---|---|---|
| 9.1 | Bot-Repo (`HobbyScripter/Discord-Bot`) analysieren, Funktions- und Schnittstellenliste | Bot-Repo lesen | Bestehende Funktionen inventarisiert |
| 9.2 | Bot-API auf Website-Seite (`/api/v1/bot/*`, Token gehasht/rotierbar, Scopes, Whitelist, Idempotenz) | 2.4 | Auth-/Scope-Tests; kein DB-Direktzugriff; Rate-Limits |
| 9.3 | Bot-Dienst verpacken (systemd/Container, Health, Shutdown, Reconnect) | 9.1, 5.3 | Neustart-/Ausfalltest; Graceful Shutdown; **blockiert durch Phase 5 DEFERRED** |
| 9.4 | Ankündigungen (News, Releases, Store, Community) über API/Notification-Service; optionale Nutzerbenachrichtigungen nur mit Einwilligung (Phase 8/4) | 9.2, 4.5, 8.x | Testankündigung; keine Duplikate; Rechte/Einwilligung beachtet |
| 9.5 | Monitoring/Logs, Updateprozess, Doku, Tests, Abschlussbericht | 9.3–9.4 | Update beschrieben und geprobt; Alarm bei Ausfall |

## Phase 10 – Store-API

Konzept: [`../architecture/STORE_API.md`](../architecture/STORE_API.md). Web-Katalog/Entwicklerportal vorhanden; Desktop-Store-API fehlt.

| AP | Inhalt | Abhängig von | Akzeptanzkriterium |
|---|---|---|---|
| 10.1 | API-Vertrag `/api/v1/store/*` und Desktop-Store-Client mit Desktop-Repo abstimmen | Desktop-Repo lesen (erfolgt in Phase 6; Store-spezifische Details noch offen) | Vertrag dokumentiert (Suche, Detail, Versionen, Updateprüfung, Download) |
| 10.2 | Artefakt-Speicher + Upload-Prüfung (Größe, Typ, Archivinhalt, Checksumme) | 2.4 | Manipulierte/zu große/unsichere Archive abgelehnt |
| 10.3 | Versionierte Store-Endpunkte inkl. signierter Downloads und Integritätsangaben | 10.1, 10.2 | Unveröffentlichtes nie abrufbar; Signatur läuft ab |
| 10.4 | Updateprüfung/Kompatibilität/Rollback-Informationen | 10.3 | Korrekte Update-Antwort je Version/Kompatibilität |
| 10.5 | Moderationsworkflow und Rechte `store.*`/`developer.*` | 2.4 | Rechte je Aktion getestet; Audit-Eintrag |
| 10.6 | Malware-Prüfung (Schnittstelle + Dienst) | 10.2, Dienst-Freigabe | Scan-Status sichtbar; nicht gescannt klar gekennzeichnet |
| 10.7 | Tests, Doku, Abschlussbericht | 10.1–10.6 | Contract-/Sicherheits-/Integrationstests grün; Store-API öffentlich lesend, keine Desktop-Verknüpfung nötig |

## Phase 11 – Heartbeat und optionale Telemetrie (DEFERRED)

Konzept: [`../architecture/HEARTBEAT.md`](../architecture/HEARTBEAT.md).

| AP | Inhalt | Abhängig von | Akzeptanzkriterium |
|---|---|---|---|
| 11.1 | Technische und datenschutzrechtliche Spezifikation (Modi, Metriken, Fristen, DSFA) | Phase 6 (Modus 3), Phase 4, Datenschutzprüfung | Spezifikation freigegeben |
| 11.2 | Implementierung erst danach | 11.1, 2.4 | Standard aus; Widerruf sofort; Modi getrennt; Modus 3 nur mit separater Einwilligung, nie durch Kontoverknüpfung |

## Phase 12 – Weitere Cloud-Funktionen und abschließende Sicherheitsprüfung (F)

| AP | Inhalt | Abhängig von | Akzeptanzkriterium |
|---|---|---|---|
| 12.1 | Weitere Cloud-Funktionen (z. B. Einstellungs-/Favoritensynchronisierung, Release-Mitteilungen, erweiterte Store-/Entwicklerfunktionen) – je eigenes AP mit Zweck, Einwilligung, Rechten, Tests, Rückbauplan | 2.4, 4, 6, 7/8/10 soweit relevant | Nur bei konkretem Bedarf; keine Funktion ohne Einwilligung bei personenbezogenen Daten |
| 12.2 | Vollständige Testmatrix (Unit, Integration, API, Rechte, Migration, E2E, OAuth/Desktop/MFA, Restore) | Phasen 2–10 (soweit umgesetzt) | Alles grün, Nachweise dokumentiert |
| 12.3 | Sicherheitsprüfung (CSRF, XSS, Rate-Limits, Sessions, Desktop-/MFA-/Discord-Tokens, Uploads, Logs, Datenschutz) | 12.2 | Keine offenen hohen Befunde |
| 12.4 | Betriebsprüfung (Backups, Restore, Monitoring, Rollback, Doku) | 12.2, Phase 5 (nur falls freigegeben) | Checkliste vollständig |
| 12.5 | Produktivstart/Aktivierungen (Mail, Desktop, MFA, Discord, Heartbeat, Store) | 12.1–12.4 | Nur mit ausdrücklicher Freigabe |
