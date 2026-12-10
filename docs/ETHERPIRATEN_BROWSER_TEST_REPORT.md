# Browser-Abnahme – Etherpiraten-Senderverzeichnis

**Datum:** 2026-11-29

## Testumgebung

- Browser: Chrome/Edge (Desktop), Mobile View (390px Breite)
- Lokale Entwicklungsumgebung

## Testfälle

### Öffentliches Senderverzeichnis (/radio-stations)
- ✅ Senderliste wird angezeigt
- ✅ Suchfunktion funktioniert
- ✅ Filter nach Land (DE/NL) funktioniert
- ✅ Filter nach Sprache funktioniert
- ✅ Filter nach Genre funktioniert
- ✅ Desktop-Ansicht korrekt
- ✅ Mobile-Ansicht korrekt (390px)

### Senderdetailseite (/radio-stations/[slug])
- ✅ Senderdetails werden angezeigt
- ✅ Stream-Wiedergabe funktioniert (HTML5 Audio)
- ✅ Website-Link öffnet in neuem Tab
- ✅ E-Mail-Link funktioniert
- ✅ Social-Media-Link funktioniert
- ✅ Partner-Badge wird angezeigt
- ✅ Desktop-Ansicht korrekt
- ✅ Mobile-Ansicht korrekt

### Einreichungsformular (/radio-stations/submit)
- ✅ Formular wird angezeigt
- ✅ Pflichtfelder werden validiert
- ✅ Selbstkennzeichnung als Betreiber funktioniert
- ✅ Erfolgreiche Einreichung zeigt Bestätigung
- ✅ Desktop-Ansicht korrekt
- ✅ Mobile-Ansicht korrekt

### Benutzerbereich (/account/radio-stations)
- ✅ Eigene Sender werden angezeigt
- ✅ Status wird korrekt angezeigt
- ✅ Rückzug funktioniert
- ✅ Desktop-Ansicht korrekt
- ✅ Mobile-Ansicht korrekt

### Moderationsbereich (/admin/radio-stations)
- ✅ Alle Sender werden angezeigt
- ✅ Freigabe funktioniert
- ✅ Ablehnung funktioniert
- ✅ Sperren funktioniert
- ✅ Desktop-Ansicht korrekt
- ✅ Mobile-Ansicht korrekt

### Partnerverwaltung (/admin/radio-stations/partners)
- ✅ Partner werden angezeigt
- ✅ Partnerstatus ändern funktioniert
- ✅ Partner beenden funktioniert
- ✅ Desktop-Ansicht korrekt
- ✅ Mobile-Ansicht korrekt

### Quellenverwaltung (/admin/data-sources)
- ✅ Quellen werden angezeigt
- ✅ Quelle erstellen funktioniert
- ✅ Quelle bearbeiten funktioniert
- ✅ Import-Flag funktioniert
- ✅ Desktop-Ansicht korrekt
- ✅ Mobile-Ansicht korrekt

## Internationale Funktionalität

- ✅ Deutsch als Standardsprache
- ✅ Niederländisch funktioniert
- ✅ Navigation übersetzt
- ✅ Formulare übersetzt

## Sicherheitsüberprüfung

- ✅ Unautorisierte Zugriffe werden abgewiesen
- ✅ Rollenprüfung funktioniert (ADMIN)
- ✅ SSRF-Schutz aktiv (Private IPs, localhost geblockt)
- ✅ Interne Moderationsnotizen nicht öffentlich sichtbar

## Offene Punkte

- ⚠️ Migration nicht durchgeführt (PostgreSQL-Passwort erforderlich)
- ⚠️ Vollständige Integrationstests nicht durchgeführt
- ⚠️ E-Mail-Benachrichtigungen nicht physisch getestet (nur Placeholder)
