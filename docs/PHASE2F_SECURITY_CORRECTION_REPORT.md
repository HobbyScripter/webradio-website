# Phase 2F – Sicherheitskorrektur B-01c (Stand 2026-12-30)

> **Historischer Prüfstand (vor 2026-12-21):** Dieses Dokument beschreibt einen früheren Stand ohne Produktionszugriff. Die Produktion steht seit 2026-12-21T14:49:38.285Z auf **Ledger 26** (Migration 26 angewendet; PR #10/Deployment `058ed9e`). Aussagen wie „Migration 26–28 ausstehend“ gelten nur für den damaligen Prüfstand; ausstehend sind 27 und 28. Aktueller Stand: `docs/PHASE3C_BLOCKER_RESOLUTION_AND_GITHUB_PR_REPORT.md`.

**Worktree:** `F:/Dev/webradio-website-phase1b`  
**Branch:** `feature/phase1b-rbac`  
**HEAD:** `2738fdbdb3a058083fdff575eebd7be0b2d2ef89`  
**Grundlage:** Phase-2D-Befund B-01c (Hoch), Phase-2E-Technische Abnahme (`NO-GO`), Phase-3A-Produktionsmigrationsplan  
**Ergebnis:** **B-01c behoben (PASS); unabhängiges Nachaudit bestätigt PASS. Phase 2F: CONDITIONAL GO, Produktionsmigration: NO-GO.**

## 1. Ergebnisüberblick

B-01c ist die Race-Condition in den Konto-Schreibpfaden: Passwort- und E-Mail-Änderungen prüften Authentifizierung und Credential-Zustand außerhalb der Schreibtransaktion. Ein paralleler Request mit veraltetem Zustand konnte deshalb ein neues Passwort überschreiben oder die E-Mail trotz zwischenzeitlich widerrufener Session ändern.

Die Korrektur ist umgesetzt und durch deterministische Integrationstests gegen PostgreSQL 18.4 nachgewiesen:

- **B-01c: PASS.** 23 deterministische Race-Integrationstests bestehen, darunter beide ursprünglichen Szenarien (Passwort-Race und E-Mail-Race) sowie Zwei-Session-Races.
- **Unabhängiges Nachaudit (einmalig):** B-01c PASS, M-1/N-1/N-2/T-1 als behoben bestätigt, keine neuen hohen oder kritischen Sicherheitsbefunde.
- **Vollständige Qualitätssicherung:** 133 Unit-Suiten (1589 Tests), 19 Integrations-Suiten bestanden (331 Tests), 1 Suite mit 6 Tests übersprungen (S3 BLOCKED), Typecheck, Lint (0 Fehler, 13 Baseline-Warnungen), i18n-Audit, Contract-Emit, Fresh-Migration, Upgrade-Migration, Strict Verify und isolierter Production-Build (920/920) erfolgreich.
- **Offene Punkte außerhalb B-01c:** S3-Integrationstests BLOCKED; Produktions-Gates G-01…G-08 offen; Z-01 (Audit `USER_LOGIN` vor Session-Erstellung) bleibt WARNUNG; T-2 ist eine simulierte Fehlerinjektion; einzelne niedrige Testlücken für Nebenpfade bleiben dokumentiert.

## 2. Ausgangslage und vorgefundener Stand

Der Worktree und HEAD wurden geprüft. `Pre_Changelog.md` fehlt; sie wurde nicht angelegt oder erfunden. Der Git-Ausgangsstatus (87 Einträge: 67 geändert, 20 untracked) blieb erhalten; alle vorhandenen Änderungen anderer Phasen wurden nicht zurückgesetzt. Gearbeitet wurde ausschließlich im Worktree `F:/Dev/webradio-website-phase1b`.

Vor der Korrektur wurde B-01c reproduziert: Beim Passwort-Race antworteten beide Requests mit HTTP 200; der Angreifer-Request überschrieb das neue Passwort und konnte die neue Session löschen. Beim E-Mail-Race antworteten ebenfalls beide Requests mit HTTP 200; die E-Mail-Änderung gelang trotz widerrufener Session. Die temporäre Reproduktionsumgebung wurde danach entfernt und für die Regressionstests neu isoliert aufgebaut.

## 3. Ursache und Korrekturdesign

**Ursache:** Die Routen luden Session und Benutzer vor der Transaktion, prüften das aktuelle Passwort per bcrypt außerhalb der Transaktion und schrieben anschließend Passwort oder E-Mail, widerriefen Sessions/Tokens und schrieben Audit-Einträge, ohne den zwischenzeitlich veränderten Zustand unter Sperre erneut zu prüfen.

**Korrektur (Kern):**

- `src/lib/credential-fingerprint.ts` berechnet einen Credential-Fingerabdruck `SHA-256(email + "\n" + passwordHash)`.
- `src/lib/account-security.ts` lädt einen Snapshot (Session-ID, Benutzer-ID, Session-Token-Hash, Credential-Fingerabdruck, Konto-/Session-Status) vor der teuren Passwortprüfung.
- `lockAndRevalidateAccountState(tx, snapshot)` sperrt in derselben Schreibtransaktion zuerst die Benutzerzeile mit `SELECT ... FOR NO KEY UPDATE` und danach die Sessionzeile mit `SELECT ... FOR UPDATE` (Lock-Reihenfolge **User → Session**). Danach werden Session-Token-Hash und Credential-Fingerabdruck erneut verglichen.
- Abweichungen liefern deterministisch **401 `SESSION_INVALIDATED`** (Session gelöscht/ungültig) oder **409 `ACCOUNT_STATE_CHANGED`** (Credential oder Konto zwischenzeitlich geändert). Der Verlierer schreibt nichts.
- Passwort- und E-Mail-Wechsel sind atomar: Benutzer-Update, Token-Invalidierung (`PASSWORD_RESET` bzw. `EMAIL_VERIFICATION` und `PASSWORD_RESET`), Session-Rotation der aktuellen Session, Löschen aller anderen Web-Sessions, Desktop-Widerruf und Audit-Eintrag laufen in einer Transaktion. Fehler rollen alles zurück.
- Die Sessionrotation ersetzt den Token-Hash der überlebenden Session; alte Reauth-Proofs verlieren dadurch ihre Bindung. E-Mail-Wechsel setzt `emailVerified` nur bei tatsächlichem Adresswechsel auf `null`.

## 4. Sperr-, Transaktions- und Konsistenzsemantik

- **Lock-Reihenfolge:** `User FOR NO KEY UPDATE` → `Session FOR UPDATE` → `AuthToken`/Desktop-Tabellen. Rollen-, Rechte-, Sperr- und Verifikationspfade sperren zuerst privilegierte Konten (`lockPrivilegedUsers`, stabile ID-Reihenfolge) und danach das Zielkonto (`lockUserTarget`). Dadurch entsteht kein Zyklus zwischen den Pfaden.
- **Keine globale Sperre:** Gesperrt werden nur die konkreten Benutzer- und Sessionzeilen. Ein Test belegt, dass ein gesperrtes Fremdkonto einen Passwortwechsel eines anderen Kontos nicht blockiert.
- **Deadlock-Vermeidung:** Alle geprüften Pfade halten die Reihenfolge User → Session ein. Paralleler Passwortwechsel und „alle anderen Sessions widerrufen“ laufen ohne Deadlock; der Test erwartet eine erfolgreiche und eine abgelehnte/konkurrierende Antwort ohne Hänger.
- **Revalidierung in derselben Schreibtransaktion:** Snapshot-Vergleich (Session-Token-Hash, Credential-Fingerabdruck) passiert nach dem Sperren der Benutzer- und Sessionzeile. Prüfungen außerhalb der Transaktion dienen nur der frühen Ablehnung/Rate-Limit-Budgetierung.
- **Konsistenz bei Fehlern:** Schlägt ein Schritt innerhalb der Transaktion fehl (z. B. Desktop-Widerruf), wird die gesamte Änderung zurückgerollt; ein anschließender Retry gelingt. Fehlgeschlagene Unique-E-Mail-Kollisionen werden auf 409 `EMAIL_EXISTS` abgebildet und rollen zurück.
- **Session-Invalidierungsregel:** Eine gelöschte Session liefert 401 `SESSION_INVALIDATED`; eine noch vorhandene Session mit verändertem Token-Hash oder Credential-Fingerabdruck liefert 409 `ACCOUNT_STATE_CHANGED`. Session-Widerruf (`DELETE /api/account/sessions`) und Einzel-Widerruf revalidieren denselben Snapshot in der Transaktion.

## 5. Angrenzende Sicherheitsfunktionen

- **Login:** `createDatabaseSession` sperrt die Benutzerzeile, vergleicht den Credential-Fingerabdruck und erstellt die Session nur bei aktuellem Zustand. Ein Login-Race gegen E-Mail-Wechsel wird abgelehnt; alte Zugangsdaten funktionieren nicht mehr.
- **Passwortänderung:** Aktuelle Session bleibt mit rotiertem Token erhalten; alle anderen Web-Sessions und Desktop-Sessions/-Geräte werden widerrufen; offene `PASSWORD_RESET`-Tokens werden ungültig.
- **E-Mail-Änderung:** Normalisierung, Vorab- und Transaktions-Kollisionsprüfung, `emailVerified = null`, Ungültigmachen von `EMAIL_VERIFICATION`- und `PASSWORD_RESET`-Tokens, Rotation der aktuellen Session, Widerruf anderer Web- und aller Desktop-Sessions, Audit in der Transaktion und 409 bei Unique-Kollision.
- **Session-Widerruf:** Einzel- und Massen-Widerruf nutzen Snapshot, Zielsession-Sperre (`forUpdate`) und Audit in der Transaktion; fremde oder fehlende Sessions liefern 404.
- **Reauthentifizierung:** Die Route prüft das Passwort gegen den Snapshot und gibt Proof + Cookie erst nach Transaktion mit gesperrter Session aus (`computeReauthSessionBinding`, `createReauthToken`, `writeReauthCookieToken`). `verifyReauthProofAgainstSession` bindet den Proof zusätzlich an die Identität der gesperrten Sessionzeile (`proof.sessionId === session.id`).
- **Desktop-Sessions:** Autorisierungsentscheidungen sperren User → Session → Request und prüfen rohe Reauth-Proofs gegen die gesperrte Session; Geräte- und Massen-Widerruf revalidieren den Web-Session-Snapshot in der Transaktion. Alte Proofs nach Passwortwechsel werden abgelehnt, frische akzeptiert.
- **Verifikations- und Passwort-Reset-Tokens:** Ausstellung und Einlösung sperren die Benutzerzeile; `requestPasswordReset`/`requestEmailVerification` prüfen E-Mail und Status unter Sperre erneut und versenden an die gesperrte Adresse. Ein paralleler E-Mail-Wechsel hinterlässt kein nutzbares Altadress-Token.

## 6. Unabhängiges Nachaudit und eingearbeitete Folgebefunde

Das einmalige unabhängige Nachaudit prüfte den korrigierten Stand und führte Typecheck sowie die 23 Race-Tests selbst aus. Ergebnis: **B-01c PASS**, keine neuen hohen oder kritischen Sicherheitsbefunde. Die zuvor benannten Folgebefunde wurden eingearbeitet und im Nachaudit als behoben bestätigt:

| Befund | Schwere | Status | Umsetzung / Nachweis |
| --- | --- | --- | --- |
| M-1 | Mittel (vorbestehend) | **behoben** | `lockUserTarget()` sperrt nicht-privilegierte Zielkonten nach den privilegierten Konten; verwendet in Rollenwechsel, Rechte-Override, Sperren/Entsperren und manueller E-Mail-Verifikation. Race-Test Rollenwechsel gegen E-Mail-Wechsel besteht. |
| N-1 | Niedrig | **behoben** | `verifyReauthProofAgainstSession` erzwingt `proof.sessionId === session.id`; Session-Bindungstest besteht. |
| N-2 | Niedrig | **behoben** | Unique-Verletzung `User_email_key` wird auf 409 `EMAIL_EXISTS` abgebildet; paralleler Kollisionstest zweier Konten besteht (200/409, Verlierer unverändert). |
| T-1 | Testlücke | **behoben** | Zwei-Session-Tests für Passwort und E-Mail: Session A verliert gegen Session B, erwartet 401 `SESSION_INVALIDATED`, kein Überschreiben, nur Session B bleibt, Audit genau einmal. |
| T-2 | Testgrenze | **dokumentiert** | Die Rollback-Tests nutzen eine **simulierte Fehlerinjektion** (`__p2fFailRevoke` auf Service-Ebene), keinen realen Verbindungsabbruch/Timeout. Sie belegen Transaktionsrollback und Retry, nicht das Verhalten bei echtem Netzwerkverlust. |

**Verbleibende niedrige Lücken (vom Nachaudit benannt, nicht als Fehler eingestuft):** Für `setUserPermissionOverrideInternal`, `suspendAccountInternal`, `liftSuspensionInternal` und die manuelle E-Mail-Verifikation gibt es keinen eigenen parallelen Ziel-Lock-Test; die gemeinsame `lockUserTarget`-Nutzung ist per Code geprüft. Desktop-Refresh-Pfade (`rotateDesktopRefreshToken`, `revokeDesktopTokenByValue`) sind nicht als Race gegen Passwort-/E-Mail-Wechsel getestet; es wurde kein Zyklus mit dem User-first-Lock-Vertrag gefunden.

## 7. Deterministische Integrationstests

Datei: `src/lib/__tests__/account-credential-race.integration.test.ts` (23 Tests, 23/23 PASS, ca. 35 s, PostgreSQL 18.4). Alle Überlappungen werden über explizite Barrieren/Test-Hooks (`armGate`, Mock-Wrapper für `lockAndRevalidateAccountState`, `verifyPassword`, `hashPassword`, `revokeAllDesktopInTransaction`, `lockUserTarget`) gesteuert. Es gibt keine zufälligen Sleeps als alleinige Synchronisierung; Timeouts dienen nur als begrenzte Sicherung.

Abgedeckt sind:

1. Passwort-Race (stale Request verliert mit 409; Gewinner-Credentials, Sessionrotation, Desktop-Widerruf, Token-Invalidierung, Audit, Login).
2. E-Mail-Race (stale Request verliert mit 409; E-Mail/Verifikation, Sessionrotation, Desktop-Widerruf, Token-Invalidierung, Reauth-Bindung, Audit).
3. Passwortwechsel: nur rotierte aktuelle Session bleibt, Desktop-Sessions/-Geräte widerrufen, alte Credentials blockiert.
4. Login-Race gegen E-Mail-Wechsel.
5. Reauth-Race gegen parallelen Passwortwechsel.
6. Desktop-Einzel- und Massen-Widerruf gegen Passwort-/E-Mail-Wechsel.
7. Desktop-Autorisierung mit altem und frischem Reauth-Proof.
8. Paralleler Passwort-/E-Mail-Wechsel (genau einer gewinnt).
9. Wiederholte parallele Passwort-Requests und sequenzieller Replay.
10. Massen- und Einzel-Session-Widerruf gegen Passwortwechsel.
11. Rollback und Retry bei **simulierter Fehlerinjektion** (T-2) für Passwort und E-Mail.
12. Token-Verhalten über Passwort-/E-Mail-Wechsel.
13. Passwortwechsel parallel zu Massen-Session-Widerruf (Lock-Reihenfolge, kein Deadlock).
14. Kein globaler Lock über Konten.
15. Kein nutzbares Altadress-Token nach Rennen zwischen E-Mail-Wechsel und Passwort-Reset.
16. Zwei-Session-Passwort-Race: Session A verliert mit 401 `SESSION_INVALIDATED` gegen Session B; kein Überschreiben, nur Session B mit rotiertem Token, Audit einmal (T-1).
17. Zwei-Session-E-Mail-Race: Session A verliert mit 401 `SESSION_INVALIDATED`; E-Mail bleibt die des Gewinners, nur Session B, Tokens invalidiert, Audit einmal (T-1).
18. Unique-E-Mail-Kollision zweier Konten: 200/409 `EMAIL_EXISTS`, Verlierer unverändert, Gewinner-Session rotiert, Audit nur beim Gewinner (N-2).
19. Reauth-Proof-Bindung an die gesperrte Sessionzeile (N-1).
20. Rollenwechsel gegen parallelen E-Mail-Wechsel: Zielkonto wird gesperrt; Förderung wird mit 409 `EMAIL_NOT_VERIFIED` abgelehnt, Rolle bleibt `USER` (M-1).

Geprüft werden HTTP-Status und Fehlercode, Datenbankzustand (Benutzer, Passwort-Hash, E-Mail, `emailVerified`, Rolle), Session-Anzahl/-IDs/-Token-Hashes, Credential-Fingerabdruck, Desktop-Session-/Gerätestatus, AuthToken-Status und Audit-Einträge. **T-2-Einschränkung:** Die Rollback-Tests simulieren einen Fehler auf Service-Ebene; ein realer Verbindungsabbruch oder Timeout wurde nicht getestet.

## 8. Qualitätssicherung (finaler Stand)

| Prüfung | Ergebnis |
| --- | --- |
| `npm run type-check` | PASS (Exit 0) |
| Unit-Tests `npm test` | 133 Suiten, 1589 Tests PASS |
| Integrations-Suite `npm run test:integration` (mit `TEST_DATABASE_URL`) | 19 Suiten PASS, 331 Tests PASS; 1 Suite/6 Tests übersprungen (**S3 BLOCKED**); 0 Fehler |
| Race-Suite gezielt | 23/23 PASS (unabhängig erneut ausgeführt) |
| `npm run lint` | Exit 0, 0 Fehler, 13 Warnungen (Baseline) |
| i18n-Audit normal | Exit 0; 7 Sprachen × 1077 Keys vollständig; 188 Hard-coded-Treffer (Baseline) |
| i18n-Audit strict | Exit 1; 188 Treffer (Baseline, nicht als PASS gewertet) |
| Contract-Emit | Exit 0; storageHash `06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f` |
| Fresh-Migration | Exit 0; 28 Migrationen / 476 Operationen; 81 Tabellen; Marker `06df2836…` |
| Upgrade-Migration | Exit 0; 27 Migrationen / 470 Operationen → 1 Migration / 6 Operationen; Marker `06df2836…` |
| Strict DB Verify fresh + upgrade | jeweils Exit 0; `storageHash 06df2836…`, `profileHash 3916f444…`, Marker und Schema stimmen |
| Isolierter Production-Build (Temp-Kopie, Platzhalter-Env) | Exit 0; 920/920 Seiten; 16 „unexpected failure“-Logzeilen wie Baseline durch Platzhalter-DB |
| `git diff --check` | Exit 0 |

Hinweis: Ein erster Integrationslauf ohne gesetzte `TEST_DATABASE_URL` schlug mit Verbindungs-/Auth-Fehlern fehl und ist kein Code- oder Testnachweis; der gültige Lauf ist mit `TEST_DATABASE_URL` gegen die isolierte Testdatenbank ausgeführt und dokumentiert.

## 9. Geänderte und neue Dateien (Phase 2F)

**Neu:** `src/lib/credential-fingerprint.ts`, `src/lib/account-security.ts`, `src/lib/__tests__/account-credential-race.integration.test.ts`, `docs/PHASE2F_SECURITY_CORRECTION_REPORT.md`, `docs/PHASE2F_REACCEPTANCE_REPORT.md`.

**Geändert:** `src/lib/auth-service.ts`, `src/lib/auth-tokens.ts`, `src/lib/account-service.ts`, `src/lib/account-suspension.ts`, `src/lib/permission-service.ts`, `src/lib/privileged-locks.ts`, `src/lib/reauth.ts`, `src/lib/desktop/service.ts`, `src/lib/account-messages.ts`, `src/app/api/account/password/route.ts`, `src/app/api/account/profile/route.ts`, `src/app/api/account/sessions/route.ts`, `src/app/api/account/sessions/[sessionId]/route.ts`, `src/app/api/account/reauth/route.ts`, `src/app/api/account/desktop/authorize/route.ts`, `src/app/api/account/desktop/devices/route.ts`, `src/app/api/account/desktop/devices/[deviceId]/route.ts`, `src/lib/__tests__/desktop-account-linking.integration.test.ts`, `src/app/api/__tests__/profile-route.test.ts`, `src/app/api/__tests__/desktop-routes.test.ts`.

## 10. Grenzen, offene Punkte und Empfehlung

- **S3-Integrationstests: BLOCKED** (keine isolierte S3-Testumgebung; 1 Suite/6 Tests übersprungen). Nicht als PASS gewertet.
- **Produktions-Gates G-01…G-08: offen.** Keine Produktionsdatenbankverbindung, keine Produktionsmigration, kein Deployment, keine Vercel-Änderungen, keine Secrets, keine Änderungen am Desktop-Repository oder an anderen Worktrees, keine Commits/Pushes/Merges/PRs/Tags. `Pre_Changelog.md` fehlt weiterhin und wurde nicht erfunden.
- **Z-01 (WARNUNG, niedrig):** `USER_LOGIN`-Audit entsteht weiterhin vor erfolgreicher Session-Erstellung. Kein Sicherheitsbruch, aber mögliche Falsch-Positiv-Audit-Einträge; nicht Teil von B-01c.
- **Weitere vorbestehende Warnungen:** B-03 (Legal-Heuristik, durch G-06 kompensiert), B-05 (Dokumentations-/Migrationshinweise) und Baseline-Lint/i18n-Warnungen bleiben außerhalb des B-01c-Umfangs offen.
- **T-2:** simulierte Fehlerinjektion, kein realer Verbindungsabbruch/Timeout.
- **Empfehlung:** **CONDITIONAL GO für Phase 2F** – B-01c ist nachweislich behoben und unabhängig mit PASS bestätigt; M-1, N-1, N-2 und T-1 sind behoben, T-2 ist dokumentiert. Bedingungen für ein uneingeschränktes GO bleiben die Schließung von S3 und der Produktions-Gates G-01…G-08 sowie optional die niedrigen Testlücken. **Kein GO für eine Produktionsmigration.**
