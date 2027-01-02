# WebRadio Download-System (Version 1)

Stand: 27.12.2026

## 1. Ablauf

1. Besucher öffnet `/releases` (in allen sieben Sprachen).
2. Die Seite lädt Releases und Assets live über die GitHub-REST-API
   (`GET /repos/YourEliteSystems/WebRadio/releases`, `src/lib/github.ts`).
3. Jede Datei zeigt Dateiname, Version, Plattform, Format, Dateigröße und
   SHA-256-Prüfsumme. Der bevorzugte Link führt auf
   `/api/downloads/{githubAssetId}?src=releases`.
4. Der Endpunkt sortiert die Anfrage serverseitig ein, speichert das
   Download-Ereignis und antwortet mit `307 Temporary Redirect` auf die
   validierte GitHub-Release-Datei.
5. Direkt daneben bleibt der direkte GitHub-Link (`browser_download_url`)
   verfügbar.

GitHub bleibt der einzige Dateihoster. Es gibt keinen eigenen Dateiserver und
keine Kopien der Release-Dateien.

## 2. Endpunkt `/api/downloads/[assetId]`

- **Eingabe:** interne Asset-UUID oder numerische GitHub-Asset-ID.
  Alles andere → `400`.
- **Auflösung:** zuerst Tabelle `GitHubReleaseAsset`; für numerische IDs mit
  Fallback auf den Live-Release-Feed von GitHub, wenn der Datensatz fehlt oder
  die Datenbank nicht erreichbar ist. Nicht gefunden → `404`.
- **Weiterleitungsprüfung (`isValidGitHubReleaseDownloadUrl`):**
  - Protokoll `https`, Host exakt `github.com`, kein Port, keine Zugangsdaten,
  - Pfad dekodiert exakt
    `/{repo}/releases/download/{releaseTag}/{fileName}`,
  - `releaseTag` und `fileName` aus demselben Datensatz wie die URL.
  - Fehlschlag → `403`. Freie oder externe URLs werden nie akzeptiert
    (kein Open Redirect).
- **Antwort bei Erfolg:** `307`, `Cache-Control: no-store`,
  `X-Content-Type-Options: nosniff`.
- **Rate-Limit:** bestehender Bucket `downloadRequestIp` (30 Anfragen / 5 min).
- **Tracking:** wird vor der Weiterleitung angestoßen, aber mit
  `Promise.allSettled` behandelt. Ein Tracking-Fehler verhindert die
  Weiterleitung nie.

## 3. SHA-256-Prüfsummen

- **Algorithmus:** SHA-256, hexadezimal, 64 Zeichen.
- **Datenquelle:** ausschließlich das Feld `digest` des Asset-Objekts aus der
  GitHub-Releases-API. GitHub berechnet diesen Wert beim Upload aus den
  tatsächlich gespeicherten Dateibytes.
- **Validierung:** nur `^sha256:[0-9a-f]{64}$` (case-insensitive) wird
  übernommen (`validAssetDigest` in `src/lib/download-analytics-service.ts`,
  `parseAsset` in `src/lib/github.ts`). Jeder andere Wert gilt als „nicht
  vorhanden“; es wird nie ein Hash berechnet, geschätzt oder aus einer anderen
  Quelle übernommen.
- **Anzeige:** Die Release-Seite liest live aus der GitHub-API, nicht aus der
  Datenbank. Ein ersetztes Release-Asset bekommt von GitHub einen neuen Digest;
  ein veralteter Hash wird dadurch nicht weiter angezeigt. Die Seite zeigt den
  Hash vollständig, umbrechbar (`break-all`) und mit Kopierfunktion (ohne
  `sha256:`-Präfix).
- **Fehlender Hash:** Die Karte zeigt dann sichtbar
  „Keine verifizierte SHA-256-Prüfsumme verfügbar“.
- **Grenze:** Die Website lädt Release-Dateien nicht vollständig herunter, um
  sie erneut zu hashen (Dateien sind > 100 MB, Serverless-Limits). Verifiziert
  wird gegen den von GitHub berechneten Digest der veröffentlichten Datei.
  Für den Abgleich beim Besucher nennt die Oberfläche `sha256sum` (Linux) und
  `certutil -hashfile datei SHA256` (Windows).

## 4. Download-Tracking

### Tabelle `DownloadEvent`

Eine Zeile pro Aufruf des Website-Endpunkts. Kein Fremdschlüssel, damit
Tracking unabhängig von Asset-Synchronisation und Löschungen bleibt.

| Feld | Inhalt |
|---|---|
| `id` | interne ID |
| `occurredAt` | Zeitpunkt des Aufrufs (UTC) |
| `releaseTag`, `releaseChannel` | Version und Kanal |
| `githubAssetId`, `assetId` | Asset-ID (GitHub und ggf. intern) |
| `fileName`, `platform`, `format` | Datei- und Zielplattform |
| `entrySource` | `website` (Wert des Endpunkts); direkte GitHub-Links sind nicht erfassbar |
| `entryPoint` | erlaubte Einstiegspunkte: `releases`, `home`, `download-button`, `release-card`; sonst `unknown` |

Die früheren Spalten `os`, `browser`, `browserVersion`, `deviceClass`,
`referrerHost` und `countryCode` wurden mit Migration 28 entfernt. Das
Ereignis speichert bewusst keine Client- oder Netzwerkmerkmale; diese
Dimensionen existieren nur in den Tagesaggregaten. Tagesaggregate
(`WebsiteDownloadStat`, `WebsiteDownloadRequestDaily`) werden unverändert
weiter geschrieben.

### Filter

Die Download-Route nutzt denselben Filter wie der Pageview-Beacon
(`shouldSkipTracking` in `src/lib/analytics/website.ts`): bei `DNT: 1`,
`Sec-GPC: 1`, bekannten Bots oder Prefetch-/Prerender-/Preview-Anfragen
(`Sec-Purpose`, `Purpose`, `X-Purpose`, `X-Moz`) wird kein Ereignis und kein
Aggregat geschrieben. Die 307-Weiterleitung zur geprüften GitHub-URL erfolgt
in jedem dieser Fälle trotzdem. Der User-Agent wird ausschließlich flüchtig
für die Bot-Erkennung geprüft und nicht gespeichert.

### Grenzen

- Erfasst wird der **Download-Aufruf** (Anfrage + Weiterleitung), nicht ein
  erfolgreich abgeschlossener Download. Die Datei liefert GitHub aus.
- Downloads über den direkten GitHub-Link laufen nicht über die Website und
  können dort nicht gezählt werden. `entrySource` beschreibt deshalb immer
  den Website-Pfad.
- Aufrufe sind keine eindeutigen Nutzer; es gibt keine Nutzerkennung.

### Aufbewahrung

`cleanupAnalyticsRetention()` löscht `DownloadEvent`-Zeilen, die älter als
90 Tage sind (gleiche Frist wie die übrigen granularen Aggregate).

### Erweiterbarkeit (nicht in Version 1 umgesetzt)

Die Tabelle erlaubt spätere Admin-Auswertungen nach Datum, Release-Tag, Kanal,
Plattform, Format und Einstiegspunkt. Browser-, Betriebssystem-, Geräte-,
Referrer- und Länderauswertungen sind nur auf Basis der Tagesaggregate möglich,
nicht je Einzelereignis. Später denkbar: Vergleich mit GitHub-Zählern,
erfolgreiche/abgebrochene Übertragungen bei eigenem Dateihosting, Forgejo oder
eigener Downloadserver. Nichts davon ist in Version 1 implementiert; neue
Felder in `DownloadEvent` benötigen Contract, Migration und eine Aktualisierung
von `docs/PRIVACY.md` und `src/lib/legal.ts`.

## 5. Datenschutz

- Keine IP-Speicherung, keine Cookies, kein Fingerprinting, keine Profile.
- `DownloadEvent` speichert keine Client- oder Netzwerkmerkmale (kein
  User-Agent, Browser, OS, Geräteklasse, Referrer, Land).
- In den Tagesaggregaten werden Referrer nur als Hostname und Land nur aus
  Hoster-Headern gespeichert; der User-Agent wird dafür grob klassifiziert und
  nicht gespeichert.
- Details und offene rechtliche Prüfpunkte: `docs/PRIVACY.md`.
