# Rechtstext-Entwürfe (Phase 3E) – NICHT VERÖFFENTLICHT

Diese Entwürfe wurden am 2027-01-02 aus der codebasierten Vorlage (`src/lib/legal.ts`,
`renderLegalTemplate`) mit Platzhaltern für die verwendeten Betreiberangaben erzeugt
(20 von 21 `LEGAL_*`-Variablen; `LEGAL_MAIL_PROVIDER` wird nur bei aktiviertem
E-Mail-Versand benötigt und erscheint dann im Datenschutzentwurf).
Sie sind **weder veröffentlicht noch rechtlich geprüft** und ersetzen nicht die
aktuelle Datenbankfassung. Eine Veröffentlichung erfolgt ausschließlich nach
Bestätigung der Betreiberangaben, rechtlicher Prüfung und ausdrücklicher Freigabe
über den Admin-Workflow.

## Dateien

| Datei | Inhalt | Platzhalter |
| --- | --- | --- |
| `DATENSCHUTZ_ENTWURF.md` | Korrigierte Datenschutzerklärung (Stand Phase 3E, Migration 27) | `[LEGAL_*]`-Platzhalter, u. a. Betreiber, Hosting, Datenbank, Retention, Aufsichtsbehörde |
| `IMPRESSUM_ENTWURF.md` | Impressum gemäß § 5 DDG | `[LEGAL_*]`-Platzhalter (Betreiber, Kontakt, Inhaltverantwortliche Person) |
| `NUTZUNGSBEDINGUNGEN_ENTWURF.md` | Nutzungsbedingungen | `[LEGAL_*]`-Platzhalter (Betreiber, Kontakt) |

## Vor einer Veröffentlichung zu erledigen

1. **Betreiberangaben bestätigen:** 15 Pflichtfelder und 5 optionale Felder der
   `LEGAL_*`-Variablen; `LEGAL_MAIL_PROVIDER` wird zusätzlich Pflicht, sobald
   E-Mail-Versand konfiguriert ist (dann 16 Pflichtfelder). Liste in
   `docs/PHASE3E_LEGAL_AND_CONFIGURATION_REPORT.md` und `.env.example`.
   Keine Werte schätzen oder erfinden.
2. **Platzhalter ersetzen:** Alle `[LEGAL_*]`-Einträge müssen durch bestätigte
   Angaben ersetzt werden. Der Veröffentlichungs-Guard
   (`findLegalContentProblems`) blockiert Texte mit Platzhaltern weiterhin.
3. **Rechtliche Prüfung:** Der Entwurf ist keine Rechtsberatung. Insbesondere die
   Rechtsgrundlagen, die Bewertung der Reichweitenmessung ohne direkte Kennungen,
   die Aufbewahrungsfristen (Sitzungen, Audit-Log, Rate-Limits, Benachrichtigungen,
   Werbe-Bewerbungen, Entwickleranträge, Senderverzeichnis) und die
   Drittland-/Auftragsverarbeiterfragen (Hosting, Datenbank, DeepL) sind durch eine
   qualifizierte Person zu prüfen.
4. **Konfigurationsannahmen abgleichen:** Die Entwürfe wurden mit
   `mailDeliveryConfigured=false` (E-Mail-Versand derzeit nicht eingerichtet) und
   `translationConfigured=true` (DeepL-Schlüssel in Production vorhanden) erzeugt.
   Bei abweichender Konfiguration Vorlage über den Admin-Workflow neu erzeugen.
5. **Migration 28 berücksichtigen:** Der Datenschutzentwurf beschreibt den Stand
   mit Migration 27. Die Tabelle `DownloadEvent` enthält darin migrationsbedingt
   noch die Spalten `browser`, `browserVersion`, `countryCode`, `deviceClass`,
   `os` und `referrerHost`; der aktuelle Anwendungscode befüllt diese nicht,
   sie bleiben auf Standardwerten (`XX`, `unknown`, leer). Migration 28 entfernt
   diese sechs Spalten; nach ihrer Ausführung muss der Datenschutztext erneut
   angepasst werden.
6. **Veröffentlichen:** Erst nach bestätigten Angaben und Prüfung im Admin-Bereich
   als neue Version anlegen, prüfen, veröffentlichen und die Freigabe schriftlich
   dokumentieren. Die aktuelle Datenbankfassung `DATENSCHUTZ` v1
   (2026-10-31T19:06:08.618Z) enthält weiterhin Platzhalter und die falsche
   Fußzeile `Verantwortlicher: vercel.com` / `Kontakt: Nicht vorhanden`.

## Warum diese Entwürfe nicht automatisch veröffentlicht werden

- Veröffentlichen ist eine rechtliche Freigabe (Gate G-07) und erfordert
  ausdrückliche Betreiberfreigabe.
- Die Platzhalter sind bewusst sichtbar; der Validator würde eine Veröffentlichung
  ablehnen.
- Die Übersetzungen in weitere Sprachen sind nicht Teil dieser Entwürfe; die
  öffentlichen Seiten zeigen bis zur freigegebenen Übersetzung den deutschen Text
  mit Sprachhinweis.
