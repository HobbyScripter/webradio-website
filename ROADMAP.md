# WebRadio – Roadmap

Stand: 18. Dezember 2026 · Branch `release/etherpiraten-station-directory`

Diese Datei führt die Roadmap-Dokumente zusammen. Sie beschreibt den geplanten
Ausbau der Website zur zentralen Plattform für die WebRadio-Desktop-Anwendung,
den Discord-Bot und die Community. Grundlage ist die Bestandsaufnahme in
[`docs/PLATFORM_INVENTORY.md`](docs/PLATFORM_INVENTORY.md).

- Detail-Roadmap je Phase: [`docs/roadmap/webradio-cloud-platform-roadmap.md`](docs/roadmap/webradio-cloud-platform-roadmap.md)
- Arbeitspakete und Abhängigkeiten: [`docs/roadmap/WORK_PACKAGES.md`](docs/roadmap/WORK_PACKAGES.md)
- Architekturkonzepte: [`docs/architecture/`](docs/architecture/)
- Sicherheit: [`docs/SECURITY.md`](docs/SECURITY.md)
- Anforderungen: [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md)
- Phase-6-Planungsbericht: [`docs/PHASE_PLATFORM6_PLANNING_REPORT.md`](docs/PHASE_PLATFORM6_PLANNING_REPORT.md)

## Statusdefinitionen

| Status | Bedeutung |
|---|---|
| COMPLETED | Umgesetzt, getestet, dokumentiert, geprüft |
| IN PROGRESS | Teilweise umgesetzt; Lücken benannt |
| PLANNED | Konzept vorhanden, Umsetzung offen |
| BLOCKED | Wartet auf Freigabe, Zugang, externe Entscheidung oder Voraussetzung |
| DEFERRED | Bewusst zurückgestellt; gesonderte Spezifikation nötig |

## Leitlinien

- Bestehende Architektur und Funktionen wiederverwenden, keine parallele Infrastruktur.
- Kleinste Rolle und geringste Rechte; serverseitige Prüfung in jeder geschützten Aktion.
- Datenbankänderungen nur über nachvollziehbare Migrationen; Produktionsmigration nur mit ausdrücklicher Freigabe.
- Keine Secrets im Repository, in Logs oder im Chat.
- Datenschutz durch Design; Telemetrie, Discord-Verknüpfung und MFA sind nie automatisch aktiv.
- Kein Produktionsdeployment, keine Änderung an produktiven Servern ohne ausdrückliche Freigabe.
- Keine Funktion gilt als fertig, bevor Code, Tests, Doku und Sicherheitsprüfung belegt sind.
- MFA und Discord OAuth2 sind getrennte Funktionen: MFA schützt die Anmeldung, Discord OAuth2 verknüpft nur ein Konto; Discord ist kein MFA-Faktor und kein Login-Weg.

## Phasenübersicht

| Phase | Inhalt | Status | Kurzbefund |
|---|---|---|---|
| 1 | Bestandsaufnahme, Architektur und Spezifikation | COMPLETED | Bericht, Roadmap, Konzepte und Arbeitspakete liegen vor; Desktop-Repo in Phase 6 nachuntersucht |
| 2 | Globales Rollen- und Berechtigungssystem | COMPLETED (Dev) | 48 Permissions (inkl. `news.submit`/`news.review`), Rollen-Bündel, Benutzer-Overrides, zentrale Guards, Audit, Admin-UI, Tests; Produktionsmigration offen |
| 3 | WebRadio-News-System | COMPLETED (Dev) | Kategorien, Prüf-/Freigabeworkflow, Suche/Filter/Pagination, Hervorhebung, Autor, SEO, Übersetzungen, Admin-UI/API; RSS bewusst zurückgestellt; Bericht `docs/PHASE_PLATFORM3_NEWS_REPORT.md`; Produktionsmigration offen |
| 4 | Zentrales Notification-System | COMPLETED (Dev) | Zentraler Service, In-App-Zentrum mit Glocke/Filter/Einstellungen, Kategorien/Vorlagen, Dedupe/Rate-Limit/Retention/Retry, Admin-Broadcast, Modul-Integrationen; externe Kanäle vorbereitet; E-Mail-Anbindung Phase 5; Bericht `docs/PHASE_PLATFORM4_NOTIFICATIONS_REPORT.md`; Produktionsmigration offen |
| 5 | Eigene Server- und Mail-Infrastruktur | DEFERRED | Ausdrücklich zurückgestellt; wird nicht begonnen. Konzept und Testvalidierung bleiben erhalten; Zielserver, DNS, Firewall, ACME, Mail und Produktivstart sind freigabepflichtig |
| 6 | Kontoverknüpfung Desktop-Anwendung ↔ Website | PLANNED | Bestandsaufnahme beider Repos und Konzept liegen vor (Authorization Code + PKCE über Systembrowser/Loopback); noch keine Umsetzung, keine Migration |
| 7 | Multi-Faktor-Authentifizierung (MFA) | PLANNED | Konzept TOTP/QR/Recovery/Rollenpflicht/Reauth liegt vor; keine Umsetzung; unabhängig von Discord |
| 8 | Discord OAuth2-Kontoverknüpfung | PLANNED | Konzept nur Verknüpfung, Scope `identify`, verschlüsselte Tokens, Trennung; keine Umsetzung; Discord-App freigabepflichtig; kein Discord-Login |
| 9 | Integration des bestehenden Discord-Bots | PLANNED (Hosting abhängig von Phase 5 DEFERRED) | Bot-Repo nicht in diesem Arbeitsbaum; Website-API und Bot können vorbereitet werden, Produktiv-Hosting erst nach Phase 5 und Freigabe |
| 10 | Store-Integration für Plugins und Themes | IN PROGRESS | Web-Katalog, Entwicklerportal, Moderation vorhanden; Desktop-Store-API, Updateprüfung, Integrität/Rollback, Artefakt-Speicher und Malware-Prüfung fehlen |
| 11 | Heartbeat und optionale Telemetrie | DEFERRED | Nur Konzept; gesonderte technische und datenschutzrechtliche Spezifikation nötig; standardmäßig deaktiviert; Modus 3 nur mit separater Einwilligung |
| 12 | Weitere Cloud-Funktionen und abschließende Sicherheitsprüfung | PLANNED | Einstellungs-/Favoritensynchronisierung u. a. nur bei Bedarf; Querschnitts-Sicherheitsprüfung, Abnahme und Produktivstart nur mit Freigabe |

## Abhängigkeiten

- Phase 2 ist Grundlage für Phase 3, 4, 7, 8, 9, 10 und 11 (Rechte, Audit, geschützte Verwaltung).
- Phase 4 (E-Mail-Kanal) und Phase 9 (Bot-Hosting) hängen von Phase 5 ab; Phase 5 ist DEFERRED. Phase 9 kann website-seitig vorbereitet werden, aber ohne Phase 5 nicht produktiv gehostet werden.
- Phase 6 (Desktop-Verknüpfung) hängt von Phase 2 und dem Desktop-Repo ab (Repo geprüft; Konzept liegt vor). Phase 6 liefert den Reauth-Helfer und die MFA-Hooks, ohne MFA bereits umzusetzen.
- Phase 7 (MFA) baut auf der bestehenden Anmeldung/Session und Phase 6 (Reauth-Helfer) auf; sie ist unabhängig von Discord und sollte vor Phase 8 umgesetzt werden, damit sensible Kontoverknüpfungen MFA-geschützt sind. Optional nutzt die Wiederherstellung E-Mail aus Phase 5.
- Phase 8 (Discord OAuth2) baut auf Phase 2, 6 (Reauth) und 7 (MFA-Step-up) auf; keine Abhängigkeit vom Discord-Bot.
- Phase 9 (Discord-Bot) baut auf Phase 8 (optional verknüpfte Discord-Identitäten), Phase 4 (Benachrichtigungen) und Phase 5 (Hosting) auf.
- Phase 10 (Store) hängt von Phase 2 und dem Desktop-Repo ab; unabhängig von MFA/Discord; Desktop-Client-Kompatibilität wird mit dem Desktop-Repo abgestimmt.
- Phase 11 (Heartbeat) Modus 3 hängt von Phase 6 ab; alle Heartbeat-Modi von einer gesonderten Spezifikation und Datenschutzprüfung.
- Phase 12 baut auf Phase 2, 4, 6, 7, 8, 9, 10 auf; abschließende Sicherheitsprüfung und Produktivstart nur mit Freigabe.

Die Wunschreihenfolge 6 → 7 → 8 → 9 → 10 → 11 → 12 ist technisch tragfähig
und wird beibehalten. Phase 6 wird so entworfen, dass MFA in Phase 7 ohne
Umbau ergänzt werden kann; MFA vor Discord OAuth2 ist sicherheitstechnisch
sinnvoll. Es werden keine künstlichen Abhängigkeiten erzeugt (MFA benötigt
weder Discord noch den Bot; der Store benötigt keine MFA; Discord OAuth2
benötigt keinen Bot).

## Offene Arbeitspakete (Übersicht)

Die konkreten Arbeitspakete mit Akzeptanzkriterien stehen in
[`docs/roadmap/WORK_PACKAGES.md`](docs/roadmap/WORK_PACKAGES.md). Reihenfolge:
Phase 2 → 3 → 4 abgeschlossen; Phase 5 (DEFERRED, nicht begonnen) →
Phase 6 → Phase 7 → Phase 8 → Phase 9 → Phase 10 → Phase 11 →
Phase 12 (begleitend/abschließend).

## Nicht-Ziele

- Keine Microservice-Architektur ohne begründeten Bedarf.
- Keine zusätzlichen Datenbanken oder Analyseplattformen ohne Bedarf.
- Keine automatische Telemetrie, keine automatische Discord-Verknüpfung, keine automatische MFA-Aktivierung, keine Übernahme von Discord-Rollen als Website-Rechte.
- Keine Anmeldung über Discord und kein Discord als MFA-Faktor in den Phasen 7/8.
- Keine Produktionsänderung allein durch eine Roadmap-Aktualisierung.

## Definition of Done (für jede Phase)

1. Umgesetzt nach den Konzepten in `docs/architecture/`.
2. Unit-, Integrations-, API- und Berechtigungstests grün; Migrationstest, wo Datenmodell geändert.
3. Dokumentation aktualisiert (Roadmap-Status, Architektur, Sicherheit, ggf. Betrieb).
4. Sicherheitsprüfung: serverseitige Autorisierung, CSRF/Same-Origin, Rate-Limits, Eingabevalidierung, Audit-Log, keine Secrets in Logs/Texten.
5. Abschlussbericht mit Ergebnis, Abweichungen und offenen Punkten.
6. Produktive Aktivierung separat und nur mit ausdrücklicher Freigabe.
