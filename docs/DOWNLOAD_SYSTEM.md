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
| `os`, `browser`, `browserVersion`, `deviceClass` | aus User-Agent, ergänzt durch Client Hints (`sec-ch-ua-platform`); nicht erkennbar → `unknown` |
| `referrerHost` | nur Hostname des `Referer`; fehlt er → leer |
| `countryCode` | aus Hoster-Headern (`x-vercel-ip-country`, `cf-ipcountry`, `x-country-code`), sonst `XX` |
| `entrySource` | `website` (Wert des Endpunkts); direkte GitHub-Links sind nicht erfassbar |
| `entryPoint` | erlaubte Einstiegspunkte: `releases`, `home`, `download-button`, `release-card`; sonst `unknown` |

Zusätzlich werden die bestehenden Tagesaggregate (`WebsiteDownloadStat`,
`WebsiteDownloadRequestDaily`) unverändert weiter geschrieben.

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

Die Tabelle ist so geschnitten, dass spätere Admin-Auswertungen nach Datum,
Betriebssystem, Browser, Version und Format direkt möglich sind. Später
denkbar: Vergleich mit GitHub-Zählern, erfolgreiche/abgebrochene Übertragungen
bei eigenem Dateihosting, Forgejo oder eigener Downloadserver. Nichts davon ist
in Version 1 implementiert.

## 5. Datenschutz

- Keine IP-Speicherung, keine Cookies, kein Fingerprinting, keine Profile.
- Der vollständige User-Agent wird nur flüchtig ausgewertet und nicht
  gespeichert.
- Referrer werden nur als Hostname gespeichert.
- Details und offene rechtliche Prüfpunkte: `docs/PRIVACY.md`.
