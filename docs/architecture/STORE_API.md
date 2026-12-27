# Architekturkonzept: Store-Integration für Plugins und Themes

Stand: 18. Dezember 2026 · Status: Konzept (Phase 10, IN PROGRESS; keine Umsetzung in Phase 6)

## 1. Ziel und Bestand

Die Desktop-Anwendung erhält eine versionierte Store-API für Plugins und
Themes: Metadaten, Versionen, Kompatibilität, Changelogs, Downloads,
Updateprüfung, Integrität, Fehlerbehandlung und Rollback-Informationen.
Der bestehende Web-Katalog bleibt erhalten.

Vorhanden: `Plugin`/`Theme` mit Versionen (`fileUrl`, `fileSize`, `checksum`,
`min/maxWebradioVersion`, `description` als Changelog, `isLatest`), Status und
Moderation (`DRAFT`, `PENDING_REVIEW`, `APPROVED`, `REJECTED`,
`CHANGES_REQUESTED`, `ARCHIVED`, `REMOVED`), öffentliche APIs `/api/plugins`,
`/api/themes`, `/api/releases`, Entwicklerportal, Download-Statistik,
URL-Prüfung. Die Desktop-Anwendung (`YourEliteSystems/WebRadio`, Version
`1.0.8-rc.1`) besitzt noch keinen Store-Client; die Details werden in AP 10.1
gegen das Desktop-Repo abgeglichen.

## 2. Fehlende Funktionen

- Versionierte Desktop-API `/api/v1/store/*` mit Suche, Filtern, Details, Versionen, Updateprüfung.
- Eigene Artefakt-Speicherung getrennt von Metadaten (Objektspeicher, z. B. S3-kompatibel oder Vercel Blob privat) mit Upload-Prüfung.
- Signierte, kurzlebige Downloads und Integritätsangaben (SHA-256, Größe).
- Updateprüfung (`installedVersion`, `webradioVersion` → passende Version, Kompatibilität, Download).
- Berechtigungen `store.*`, `developer.*` (Phase 2 vorhanden), Moderationsworkflow vollständig.
- Malware-Prüfung als geplanter Bestandteil mit klarer Kennzeichnung.

## 3. Datenmodell (Ergänzungen)

- `PluginVersion`/`ThemeVersion`: `storageKey?`, `storageProvider?`, `storageSize?`, `storageSha256?`, `contentType?`, `scanStatus` (`NOT_CONFIGURED`, `PENDING`, `CLEAN`, `INFECTED`, `FAILED`), `scanAt?`, `yankedAt?`, `publishedAt?`, `publishedById?`.
- `StoreArtifact` optional generisch (Typ Plugin/Theme, Version, Schlüssel, Größe, Checksumme, Scanstatus) statt Spalten an zwei Tabellen; Entscheidung in AP 10.1 (bevorzugt eine Tabelle, weniger Duplikate).
- `StoreDownloadMessage`/Outbox nur falls Update-Benachrichtigungen (Phase 4) nötig.
- Migrationen additiv; bestehende Versionen mit `fileUrl` bleiben gültig (Legacy-URLs werden weiter ausgeliefert, bis ein Artefakt ersetzt ist).

## 4. API-Vertrag (Vorschlag)

Basis `/api/v1/store`, `Cache-Control: no-store`, nur veröffentlichte und
freigegebene Einträge (`isPublished = true` und `status = APPROVED`), keine
Entwürfe/Prüfstände. Whitelisted DTOs, Zod-validierte Query-Parameter.

| Endpunkt | Zweck |
|---|---|
| `GET /api/v1/store/plugins?q=&category=&tag=&compatibility=&sort=&page=` | Suche/Filter/Pagination |
| `GET /api/v1/store/themes?…` | dito |
| `GET /api/v1/store/plugins/[slug]` | Details inkl. Screenshots, Tags, Entwickler (Anzeigename), Kompatibilität |
| `GET /api/v1/store/plugins/[slug]/versions` | Versionen, Changelog, Kompatibilität, Integrität, Veröffentlichungsstatus |
| `GET /api/v1/store/updates?type=plugin&slug=&installedVersion=&webradioVersion=` | Updateprüfung: neueste passende Version, ob Update nötig, Download-Referenz |
| `GET /api/v1/store/download/plugin/[slug]/[version]` | 302 auf signierte URL (kurze Frist) + Integritätsangaben in Antwort oder separatem Endpunkt |

- Fehler: stabile Codes (`NOT_FOUND`, `VERSION_NOT_FOUND`, `NO_COMPATIBLE_VERSION`, `RATE_LIMITED`), keine internen Details.
- Download-Statistik: aggregiert, ohne Nutzerkennung; Rate-Limits je IP/Client.
- Versionierung: `/api/v1` bleibt stabil; Breaking Changes nur über `/api/v2` mit Übergangszeit.
- Die Store-API ist öffentlich lesend; eine Desktop-Kontoverknüpfung (Phase 6)
  ist dafür nicht erforderlich. Falls künftig personalisierte Store-Funktionen
  dazukommen, gelten eigene Scopes, Einwilligungen und serverseitige Rechte.

## 5. Upload und Artefakt-Speicher

1. Berechtigung (`developer.manage` für eigene Einträge, `store.artifacts.manage` für Verwaltung), Same-Origin, Rate-Limit.
2. Grenzen: Dateigröße (z. B. 50 MB), erlaubte Formate (ZIP; Inhalt prüfen: keine absoluten Pfade, kein `..`, keine Symlinks, Größenlimit entpackt, erwartete Struktur), MIME/Magic Bytes.
3. SHA-256 serverseitig berechnen; Metadaten erst nach erfolgreichem Speichern; bei DB-Fehler Objekt entfernen.
4. Speicher: Objektspeicher (`STORAGE_*` oder Vercel Blob privat), Schlüssel serverseitig erzeugt (`store/<typ>/<id>/<version>/<uuid>.zip`), Zugriff nur über signierte URL mit kurzer Frist.
5. Malware-Prüfung: Schnittstelle `scanArtifact(url, sha256)`; bis ein Dienst konfiguriert ist `NOT_CONFIGURED`, öffentlich sichtbar „nicht gescannt" (Entscheidung mit Betreiber). `INFECTED` blockiert Download sofort.
6. Veröffentlichte Versionen sind unveränderlich; Korrekturen nur als neue Version; `yankedAt` sperrt Download und Update-Auslieferung.

## 6. Entwicklerportal und Moderation

- Entwickler: Plugin/Theme anlegen, Version hochladen (Datei statt URL optional zusätzlich), Changelog, Kompatibilität, einreichen, Status/Moderationsentscheidung sehen, Änderungen einreichen.
- Moderation: Übersicht, Prüfung (Datei, Scanstatus, Metadaten), Freigabe/Ablehnung/Änderungswunsch/Entfernen, Notizen; jede Entscheidung mit Audit-Log und Benachrichtigung (Phase 4).
- Rollback: API liefert alle nicht gesperrten Versionen; die Desktop-App entscheidet über lokale Sicherung. Die Website dokumentiert, welche Version zuletzt veröffentlicht wurde.

## 7. Sicherheit und Datenschutz

- Serverseitige Rechte bei jedem Schreibzugriff, Moderationsstatus immer in der Abfrage.
- Keine Ausführung von Uploads, kein Entpacken in Web-Nähe ohne Grenzen, Pfadprüfung, Virenscan-Schnittstelle, Checksumme und signierte Downloads gegen Manipulation.
- Rate-Limits für öffentliche Suche/Download, Größenlimits, Logging ohne Inhalte.
- Datensparsam: Download-Statistik aggregiert (Tag, Land optional bestehend), keine Kontenverknüpfung ohne Notwendigkeit; Entwickler sehen nur aggregierte Zahlen.

## 8. Tests und Abnahme

- Contract-Tests der API, Kompatibilitäts-/Update-Matrix.
- Integration: Upload → Moderation → Download → signierte URL läuft ab → Integritätsprüfung.
- Sicherheit: Pfad-Traversal, zu große/entpackte Archive, falscher Typ, manipulierte Checksumme, Rechte, unveröffentlichte/genehmigte Zustände.
- Malware-Schnittstelle mit Stub (`CLEAN`/`INFECTED`/`FAILED`), Sperre bei `INFECTED`.
- Regression: bestehender Web-Katalog und Entwicklerportal unverändert.

## 9. Offene Punkte

Speicheranbieter, Scan-Dienst (Freigabe), API-Feinschnitt mit Desktop-Repo,
ob `Latest`-Logik serverseitig vereinheitlicht wird, Desktop-Store-Client im
Desktop-Repo, Benachrichtigung bei Veröffentlichung (Phase 4).
