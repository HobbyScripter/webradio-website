# Architekturkonzept: Optionales Heartbeat-System

Stand: 18. Dezember 2026 · Status: Konzept (Phase 11, DEFERRED; keine Umsetzung)

## 1. Ziel und Grenzen

Das Heartbeat-System wird als optionale spätere Erweiterung vorgesehen. Es wird
**jetzt nicht implementiert** und ist **standardmäßig deaktiviert**. Es entsteht
keine umfassende Telemetrie und keine automatische Aktivierung durch Update,
Kontoverknüpfung (Phase 6) oder Discord-Verknüpfung (Phase 8). Die tatsächliche
Implementierung erfolgt erst nach einer gesonderten technischen und
datenschutzrechtlichen Spezifikation.

Mögliche Funktionen (nur nach Spezifikation): Erkennung aktiver
WebRadio-Installationen, technischer Status, Verbindungsstatus, Verfügbarkeit,
optionale Geräteübersicht, Statusinformationen für den Benutzer.

## 2. Drei getrennte Betriebsmodi

| Modus | Zweck | Kennung | Einwilligung | Zuordnung |
|---|---|---|---|---|
| 1 Anonym aggregiert | Auslastung/Verteilung | keine dauerhafte Kennung; Aggregation mit Mindestgruppengröße | keine (trotzdem Opt-out) | keine |
| 2 Pseudonymisiert | Gerätestatus/-verlauf | zufällige Installations-ID, serverseitig gehasht/rotiert | Einwilligung in der App | keine Konto-Verknüpfung |
| 3 Kontoverknüpft | Geräteübersicht für Nutzer | Geräte-ID + Konto | **separate ausdrückliche Einwilligung** (nicht durch Konto-/Desktop-Verknüpfung) | Konto, jederzeit widerrufbar |

Die Modi sind technisch getrennt (eigene Tabellen/Endpunkte/Rechte). Das
Weglassen einer Kennung macht Daten nicht automatisch anonym: IP-Adresse,
genaue Zeitstempel und seltene Merkmalskombinationen können wiedererkennbar
sein. Daher: Aggregation mit Mindestgruppengröße, IP nur gekürzt oder gar nicht
gespeichert, Zeitstempel auf grobe Auflösung reduziert, keine seltenen
Merkmale in kleinen Gruppen.

## 3. Datenvertrag (Vorschlag, vor Umsetzung zu spezifizieren)

- Feste Metrikfamilien: `app.heartbeat` (Kontakt/App-Version), `app.lifecycle`
  (Start/beendet), `app.performance` (ausgewählte Kennzahlen), `app.errors`
  (technische Fehlerklassen), `app.playback` (technischer Wiedergabestatus),
  `app.integrations` (Verfügbarkeit ausgewählter Integrationen).
- Keine freie Texteingabe, keine URLs, Suchanfragen, Sendernamen, Dateipfade,
  persönliche Inhalte oder Zugangsdaten.
- Schema-Version je Ereignis; unbekannte Felder werden abgelehnt; Größenlimits.
- Serverseitige Empfangszeit ist maßgeblich; Client-Zeit nur informativ.
- Aufbewahrung je Metrikfamilie (z. B. aggregierte Werte länger, rohe
  Ereignisse kurz), dokumentiert und automatisch bereinigt.

## 4. Architektur (Website-Seite)

- Endpunkte `/api/v1/heartbeat/*` (versioniert), Rate-Limits, Größenlimits, Schema-Validierung mit Zod; im Standardzustand antworten sie `503 FEATURE_DISABLED` oder sind nicht aktiv.
- Tabellen getrennt: `HeartbeatAggregateDaily` (Modus 1), `HeartbeatInstallation` + `HeartbeatEvent` (Modus 2), `HeartbeatDeviceConsent` + `HeartbeatDeviceEvent` (Modus 3). Modus 2 und 3 teilen keine Schlüssel.
- Einwilligung: in der Desktop-App, mit Zeitpunkt/Version; Widerruf stoppt Übertragung und löscht bzw. anonymisiert zuzuordnende Daten nach Frist. Modus 3 setzt eine bestehende Desktop-Verknüpfung (Phase 6) voraus, verlangt aber eine zusätzliche, getrennte Einwilligung; die Verknüpfung allein aktiviert nichts.
- Dashboard nur mit `heartbeat.view` (lesen) und `heartbeat.manage` (Einstellungen/Retention), Rechte aus Phase 2.
- Benachrichtigungen (Statusereignisse) nur über den zentralen Dienst (Phase 4), nur wenn aktiviert.

## 5. Sicherheit und Datenschutz

- Standardzustand deaktiviert; Aktivierung nur nach Spezifikation, Datenschutzprüfung/DSFA und ausdrücklicher Freigabe; Updates dürfen sie nicht einschalten.
- Datenminimierung, Zweckbindung, Aufbewahrungsfristen, Widerruf, Opt-out, Rate-Limits, sichere Speicherung, keine Weitergabe an Dritte ohne Freigabe.
- Keine Verknüpfung von Modus 1/2 mit Konten; Modus 3 nur mit separater Einwilligung und jederzeit trennbar.
- Zugriffsschutz auf Dashboards und Exporte; Audit-Log für Einstellungen.

## 6. Offene Punkte / Voraussetzungen

1. Gesonderte technische und datenschutzrechtliche Spezifikation (Zwecke, Metriken, Fristen, Rechtsgrundlage, DSFA-Bedarf).
2. Entscheidung, ob und welcher Modus zuerst umgesetzt wird.
3. Desktop-App-Änderungen (separates Repository) für Einwilligung und Übertragungsstopp.
4. Datenschutzerklärung anpassen und Einwilligungsnachweis definieren.
5. Phase 6 (Desktop-Verknüpfung) für Modus 3; Modus 1/2 dürfen nicht automatisch an eine Kontoverknüpfung gekoppelt werden.
