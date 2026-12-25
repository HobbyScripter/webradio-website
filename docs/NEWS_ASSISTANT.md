# KI-News-Assistent

Stand: 25. Dezember 2026 · Status: umgesetzt (Prompt-Erstellung, ohne KI-API)

## 1. Zweck

Der KI-News-Assistent unter **WebRadio → News → KI-News-Assistent**
(`/admin/news/assistant`) hilft Administratorinnen und Administratoren dabei,
aus redaktionellen Angaben einen vollständigen, direkt in ChatGPT nutzbaren
Prompt für einen WebRadio-News-Beitrag zu erstellen.

Die Website erzeugt **keinen KI-Text**, ruft **keine KI-API** und **keinen
externen Dienst** auf und verursacht **keine zusätzlichen API-Kosten**. Sie
baut den Prompt deterministisch aus den Eingaben und den zentralen
WebRadio-Redaktionsregeln. Den Beitrag schreibt ChatGPT; die Übernahme in den
News-Editor und jede Veröffentlichung erfolgen weiterhin manuell durch die
Redaktion.

## 2. Bedienung

1. `/admin/news` öffnen und **KI-News-Assistent** wählen. Der Link erscheint nur
   mit der Berechtigung `news.create`; die Seite selbst prüft die Berechtigung
   serverseitig erneut.
2. Pflichtfelder ausfüllen: Thema/Anlass, eigene Anweisungen, Sprache des
   Beitrags und News-Kategorie (aus den aktiven Kategorien).
3. Optional **Erweiterte Einstellungen** öffnen: Länge, Tonalität, Zielgruppe,
   Zeitpunkt/Anlass, zusätzliche Fakten, URLs/Referenzen, Pflichtbegriffe,
   zu vermeidende Begriffe, SEO, Social-Media-Teaser und Zielsprachen für
   Übersetzungen.
4. **Prompt generieren**. Der Prompt erscheint in der Vorschau und kann
   bearbeitet, vollständig kopiert und mit **Eingaben zurücksetzen** verworfen
   werden.
5. **Prompt kopieren**, in ChatGPT einfügen und den Beitrag dort erstellen
   lassen. Anschließend das Ergebnis prüfen und manuell in den bestehenden
   News-Editor (`/admin/news/create`) übernehmen. Der Assistent befüllt den
   Editor nicht automatisch und speichert keine News.
6. Bei ungespeicherten Eingaben fragt die Oberfläche vor dem Verlassen nach –
   bei Links innerhalb der Verwaltung, bei der Browser-Zurück-Navigation und
   beim Schließen oder Neuladen des Tabs. Auch das Zurücksetzen, das Laden von
   Vorlagen und das erneute Generieren über einen bearbeiteten Prompt werden
   bestätigt.

Lokale Prompt-Vorlagen können optional unter **Eigene Prompt-Vorlagen
(lokal)** gespeichert werden. Sie liegen ausschließlich im `localStorage` des
Browsers unter `webradio-news-assistant-templates:<userId>`, sind auf 20
Einträge begrenzt und werden beim Laden erneut validiert und gekappt. Es gibt
dafür keine Datenbanktabelle und keine Serverübertragung.

## 3. Prompt-Generierung und Architektur

| Baustein | Datei | Aufgabe |
|---|---|---|
| Eingabevertrag | `src/lib/news-assistant/schema.ts` | Zod-Schema, Grenzen, Standardwerte, Validierungs-Keys, URL-Prüfung für Quellen |
| Redaktionsregeln | `src/lib/news-assistant/editorial-rules.ts` | zentrale WebRadio-Regeln, Projekt- und Zielgruppenbeschreibung, Sprachbezeichnungen |
| Prompt-Builder | `src/lib/news-assistant/prompt.ts` | deterministischer Aufbau des vollständigen Prompts |
| Lokale Vorlagen | `src/lib/news-assistant/templates.ts` | Normalisierung, Parsen und Speichern der Browser-Vorlagen |
| API | `src/app/api/admin/news/assistant/route.ts` | `POST`, Autorisierung, Same-Origin, Rate-Limit, Validierung, Prompt-Antwort |
| Seite | `src/app/[locale]/(admin)/admin/news/assistant/page.tsx` | serverseitiger Guard `news.create`, aktive Kategorien, Metadaten |
| Formular | `src/components/news-assistant/NewsAssistantForm.tsx` | responsive Eingabeoberfläche, Vorschau, Kopieren, Bearbeiten, Vorlagen |

Der Prompt ist ein deutsches redaktionelles Arbeitsdokument und enthält in
dieser Reihenfolge:

1. Rolle und Aufgabe von ChatGPT
2. WebRadio-Projekt und Zielgruppe
3. Verbindliche WebRadio-Redaktionsregeln
4. Thema und Anlass
5. Individuelle Anweisungen der Redaktion
6. Sprache des Beitrags und optionale Zielsprachen
7. Gewünschte Länge, Tonalität und Zielgruppe
8. News-Kategorie
9. Fakten, URLs/Referenzquellen, Pflicht- und Vermeidungsbegriffe
10. Vorgaben zur Gliederung (Markdown des News-Editors)
11. Anforderungen an Titel, Einleitung und Schluss
12. SEO-Anforderungen (nur bei aktiviertem SEO)
13. Umgang mit fehlenden Informationen
14. Quellen und Verbot erfundener Fakten
15. Erwartetes Ausgabeformat inklusive optionalem Social-Media-Teaser und
    optionalen Übersetzungen

Der Prompt enthält keine Zugangsdaten, API-Schlüssel, Session-IDs,
Benutzer-E-Mail-Adressen oder internen Systeminformationen. Eingaben werden
serverseitig mit Zod validiert; unbekannte Felder werden entfernt, sodass
manipulierte Requests keine Veröffentlichungs- oder Akteurfelder einschleusen
können. Die Eingaben bleiben reiner Text und werden nicht als HTML gerendert
oder ausgeführt.

## 4. Ausgabeformat und Anbindung an den News-Editor

Das Ausgabeformat orientiert sich am bestehenden `NewsForm`:

- **Titel** (höchstens 200 Zeichen)
- **Untertitel (optional)** – der News-Editor hat kein separates Untertitelfeld;
  der Untertitel wird bei Bedarf als Einleitungssatz genutzt
- **Kurzbeschreibung** (höchstens 500 Zeichen)
- **Vollständiger News-Beitrag** als Markdown mit `##`/`###`-Zwischenüberschriften,
  Listen, Zitaten, Fett/Kursiv, Code und Links; kein HTML
- **SEO-Titel** (höchstens 200 Zeichen) und **Meta-Beschreibung** (höchstens
  500 Zeichen), nur wenn SEO aktiviert ist
- **Schlagwörter** (redaktionelle Einordnung; der News-Editor hat kein
  eigenes Tag-Feld)
- optional **Social-Media-Teaser**
- optional **vollständige Übersetzungen** in die gewählten Zielsprachen

Es werden keine Felder verlangt, die das bestehende News-System nicht
unterstützt. Es gibt keine automatische Übernahme, kein Überschreiben und
keine Statusänderung. Die bestehenden Workflow-Rechte (`news.submit`,
`news.review`, `news.publish`, `news.archive`) bleiben unverändert.

## 5. Redaktionsregeln

Die Regeln liegen zentral in `src/lib/news-assistant/editorial-rules.ts` und
werden in jeden Prompt eingefügt. Eine Anpassung dort wirkt für alle neuen
Prompts, ohne UI oder Route zu ändern. Sie decken ab:

- professioneller, glaubwürdiger und natürlicher Stil, keine übertriebene Werbung
- keine erfundenen Produktfunktionen, Termine, Zahlen, Versprechen, Zitate oder Quellen
- keine Behauptung einer bereits erfolgten Veröffentlichung bei bloßen Planungen
- klare Unterscheidung von Fakten, Planungen, Ankündigungen und Vermutungen
- keine unbestätigten Aussagen zu Sicherheitsstatus, Datenschutz oder Freigaben
- keine künstlich aufgeblähten Texte und keine unnötigen Wiederholungen
- gute Lesbarkeit, sinnvolle Gliederung und passende Zwischenüberschriften
- einheitliche WebRadio-Terminologie
- Kennzeichnung ungeprüfter Quellen und Verbot erfundener Quellen/Zitate
- keine automatische Veröffentlichungsfreigabe und keine automatische Veröffentlichung

Die bestehenden Admin-Einstellungen (Integrationen, Rechtstexte, Links,
Übersetzungen, Benachrichtigungen) enthalten kein Feld für Redaktionsregeln.
Deshalb wurde bewusst **keine neue Datenbankstruktur und keine Migration**
angelegt; die typisierte Konfiguration ist die einzige Quelle.

## 6. Recherche und Quellen

Die erste Version besitzt **keine automatische Webrecherche** und **keine
automatische Quellenprüfung**. Vom Benutzer eingetragene URLs, Referenztexte
und Fakten werden nur als Text in den Prompt übernommen; die Website ruft die
URLs nicht ab. Der Prompt fordert ChatGPT auf, Quellen bei überprüfbaren
Fakten zu verwenden, nichts zu erfinden, nicht erreichbare oder ungeprüfte
Quellen als ungeprüft zu kennzeichnen, unbestätigte Angaben nicht als
gesichert darzustellen, fehlende Angaben zu markieren und bei Widersprüchen
Rückfragen zu stellen. URLs werden auf `http(s)://` begrenzt; andere Schemes
wie `javascript:`, `data:` oder `file:` werden abgelehnt.

## 7. Mehrsprachigkeit

Die Benutzeroberfläche ist vollständig in alle sieben unterstützten Sprachen
integriert (`de`, `en`, `nl`, `fr`, `es`, `it`, `pl`). Alle neuen Texte liegen
im Namespace `newsAssistant` der bestehenden Nachrichtenkataloge; es gibt
keine hartcodierten UI-Texte in den neuen Komponenten und keine
Locale-Sonderwege. Neue Validierungsfehler des Schemas sind Message-Keys
(`newsAssistant.validation.*`), die der Browser in der aktiven Sprache
übersetzt; die API gibt nur Feldpfade und Keys zurück.

Der Prompt selbst bleibt ein deutsches Arbeitsdokument für die Redaktion.
Die gewünschte Sprache des Beitrags und zusätzliche Übersetzungssprachen
werden separat gewählt und im Prompt vorgegeben.

## 8. Sicherheitsmodell

- **Serverseitige Autorisierung:** Die Seite prüft `requirePermissionSession('news.create')`
  (zusätzlich schützt das Admin-Layout den Bereich auf `ADMIN`). Die API nutzt
  `authorizePermissionMutation(request, 'contentWrite', 'news.create')`.
  Das Ausblenden des Links auf `/admin/news` ist nur Komfort, nie die
  Zugriffskontrolle.
- **CSRF/Same-Origin:** Die API prüft vor der Autorisierung die Herkunft
  (`isSameOriginRequest`) und lehnt fremde Origins mit `403` ab.
- **Rate-Limit:** Pro Konto greift der bestehende Bucket `contentWrite`.
- **Keine Schreibzugriffe:** Die Route liest und validiert nur; sie legt keine
  News an, ändert keinen Status, schreibt kein Audit und veröffentlicht nichts.
- **Keine externen Requests/Secrets:** Kein KI-Aufruf, kein ausgehender
  HTTP-Request, keine API-Keys, keine Secrets im Client.
- **Eingabesicherheit:** Zod-Schema mit Längen- und Enum-Grenzen, Entfernen
  unbekannter Felder, keine HTML-Ausgabe, keine Ausführung von Prompt-Text.
  Antworten sind `Cache-Control: no-store` mit `X-Content-Type-Options: nosniff`.
- **Vorlagen:** nur lokaler Browser-Speicher pro Konto, validiert und gekappt,
  keine Serverpersistenz.
- **Unveränderte Rechte:** Rollen, Berechtigungen und Workflow-Regeln werden
  weder erweitert noch umgangen.

## 9. Einschränkungen

- Keine KI-API, kein KI-Modell und keine automatische Textgenerierung durch die Website.
- Keine automatische Webrecherche und keine echte Quellenprüfung.
- Keine automatische Veröffentlichung, Freigabe, Planung oder Änderung bestehender News.
- Keine automatische Editor-Übernahme; der Editor wird nur verlinkt.
- Keine neuen Datenbanktabellen, Migrationen oder Abhängigkeiten.
- Lokale Vorlagen sind geräte- und browsergebunden und nicht zwischen Konten teilbar.
- Die Kategorie wird im Formular aus den aktiven Kategorien gewählt; die API
  prüft nur nicht-leeren, gekürzten Text bis 120 Zeichen, da der Wert
  ausschließlich in den Prompt einfließt und nicht gespeichert wird.

## 10. Tests

- `src/lib/news-assistant/__tests__/prompt.test.ts`: Schema (minimal, alle
  optionalen Felder, Grenzen, unbekannte Felder, ungültige Quellen), zentrale
  Redaktionsregeln, Prompt-Aufbau (alle 15 Abschnitte, SEO an/aus,
  Übersetzungen, Sonderzeichen/XSS, lange Prompts), Vorlagen-Helfer und
  i18n-Keys.
- `src/app/api/__tests__/news-assistant-route.test.ts`: 200 mit minimalen und
  allen Feldern, 401, 403, Cross-Origin 403 vor der Autorisierung, 429, 400
  für ungültiges JSON/ungültige Eingaben mit Keys ohne Wertleck, Entfernen
  manipulierter Veröffentlichungsfelder, kein GET/andere Methoden.
- `src/app/__tests__/news-assistant-page.test.tsx`: serverseitiger Guard
  `news.create`, Kategorieübergabe ohne sensible Daten, Fehlerweitergabe,
  lokalisierte Metadaten in allen sieben Sprachen.
- `src/components/__tests__/news-assistant.test.tsx`: Validierung und Fokus,
  Ladezustand, alle optionalen Felder, SEO aus, Zielsprachen, keine
  Kategorien, API-Fehler, Vorschau, Bearbeiten, Kopieren inkl. Fallback und
  Fehler, Zurücksetzen mit Bestätigung, Schutz vor ungespeichertem Verlassen
  (Links, Browser-Zurück, `beforeunload`), Bestätigung beim Überschreiben eines
  bearbeiteten Prompts, Vorlagen speichern/laden/löschen/Limit/Speicherfehler, englische UI,
  Labels und Live-Regionen.
- `src/i18n/__tests__/news-assistant-messages.test.ts`: jeder im neuen Code
  referenzierte `newsAssistant.*`-Key ist in allen sieben Katalogen
  vorhanden, vollständig und platzhaltergleich; keine hartcodierten deutschen
  Texte im Formular.

## 11. Geplante spätere Ausbaustufen

- Redaktionsregeln optional über bestehende Admin-Einstellungen pflegbar machen
  (dann mit sauberer Persistenz und Audit).
- Sichere Vorausfüllung des News-Editors mit Eingaben (nicht mit dem Prompt),
  weiterhin ohne automatisches Speichern oder Veröffentlichen.
- Serverseitig teilbare Vorlagen oder Übersetzungsübergabe an den bestehenden
  Übersetzungs-Workflow.
- Optionale Anbindung einer KI-API oder Web-Recherche nur nach ausdrücklicher
  Freigabe, mit eigenem Kosten-, Datenschutz- und Sicherheitskonzept; der
  jetzige Stand bleibt bewusst API-frei.
