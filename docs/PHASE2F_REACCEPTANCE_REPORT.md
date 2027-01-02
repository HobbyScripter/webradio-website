# Phase 2F – Technische Re-Acceptance (Stand 2026-12-30)

> **Historischer Prüfstand (vor 2026-12-21):** Dieses Dokument beschreibt einen früheren Stand ohne Produktionszugriff. Die Produktion steht seit 2026-12-21T14:49:38.285Z auf **Ledger 26** (Migration 26 angewendet; PR #10/Deployment `058ed9e`). Aussagen wie „Migration 26–28 ausstehend“ gelten nur für den damaligen Prüfstand; ausstehend sind 27 und 28. Aktueller Stand: `docs/PHASE3C_BLOCKER_RESOLUTION_AND_GITHUB_PR_REPORT.md`.

**Worktree:** `F:/Dev/webradio-website-phase1b`  
**Branch:** `feature/phase1b-rbac`  
**HEAD:** `2738fdbdb3a058083fdff575eebd7be0b2d2ef89`  
**Grundlage:** Phase-2E-Technische Abnahme (`NO-GO` wegen B-01c), Phase-2F-Sicherheitskorrekturbericht, einmaliges unabhängiges Nachaudit  
**Ergebnis:** **B-01c PASS. Technische Re-Acceptance Phase 2F: CONDITIONAL GO. Produktionsmigration: NO-GO.**

## 1. Prüfgegenstand und Abgrenzung

Gegenstand dieser Re-Acceptance ist ausschließlich die Behebung des Hochbefunds B-01c sowie die dadurch berührten Konto-, Session-, Reauth-, Desktop- und Token-Pfade. Phase 2F ersetzt nicht die Produktionsfreigabe und hebt keine offenen Produktions-Gates auf.

**Vorgefunden:** Der Worktree enthielt den Ausgangsstand mit 87 Git-Status-Einträgen (67 geändert, 20 untracked); `Pre_Changelog.md` fehlte. B-01c war reproduziert, aber noch nicht korrigiert.

**Tatsächlich geändert:** Die Konto-Schreibpfade sperren jetzt die Benutzerzeile innerhalb der Transaktion, revalidieren Session-Token-Hash und Credential-Fingerabdruck in derselben Transaktion und führen Credential-Wechsel, Session-Widerruf/Rotation, Token-Invalidierung, Desktop-Widerruf und Audit atomar aus. Zusätzlich wurden die Audit-Folgebefunde M-1, N-1, N-2 und T-1 umgesetzt, die Race-Suite auf 23 deterministische Tests erweitert und zwei Berichte erstellt. Details und Dateiliste stehen in `docs/PHASE2F_SECURITY_CORRECTION_REPORT.md`.

## 2. Re-Acceptance-Kriterien und Befundstatus

| Kriterium / Befund | Schwere | Status | Nachweis |
| --- | --- | --- | --- |
| B-01c: Passwort-Race überschreibt neues Passwort | Hoch | **PASS / behoben** | Snapshot + `FOR NO KEY UPDATE` auf User + `FOR UPDATE` auf Session + Revalidierung in der Schreibtransaktion; Test 1 und Zwei-Session-Test 19 bestehen |
| B-01c: E-Mail-Race trotz widerrufener Session | Hoch | **PASS / behoben** | gleiche Transaktions-/Lock-Semantik im Profilpfad; Test 2 und Zwei-Session-Test 20 bestehen; 401 `SESSION_INVALIDATED` bzw. 409 `ACCOUNT_STATE_CHANGED` |
| Atomarität, Rollback, keine globalen Sperren, kein Deadlock | Hoch | **PASS** | Rollback/Retry-Tests, Parallelitäts- und Lock-Reihenfolge-Tests; Test „kein globaler Lock über Konten“; 23/23 Race-Tests |
| Angrenzende Funktionen (Login, Session-Widerruf, Reauth, Desktop, Tokens) | Mittel | **PASS** | gezielte Race-Tests und bestehende Integrations-Suiten (Desktop-Linking 32/32 in voller Suite enthalten); Code-Prüfung der Lock-Reihenfolge |
| M-1: Zielkonto nicht gesperrt in Rollen-/Rechte-/Sperr-/Manual-Verify-Flows | Mittel (vorbestehend) | **behoben** | `lockUserTarget()` in `privileged-locks.ts`, verwendet in `auth-service.ts`, `permission-service.ts`, `account-suspension.ts`, `account-service.ts`; Race-Test Rollenwechsel/E-Mail-Wechsel |
| N-1: Reauth-Proof nicht an Sessionzeilen-Identität gebunden | Niedrig | **behoben** | `verifyReauthProofAgainstSession` prüft `proof.sessionId === session.id`; Test 22 |
| N-2: Unique-E-Mail-Konflikt liefert 500 statt 409 | Niedrig | **behoben** | Profil-Route bildet `User_email_key`-Verletzung auf 409 `EMAIL_EXISTS` ab; Kollisionstest 21 (200/409, Verlierer unverändert) |
| T-1: Zwei-Session-B-01c-Test fehlte | Testlücke | **behoben** | Tests 19 und 20: Session A verliert gegen Session B mit 401 `SESSION_INVALIDATED`; kein Überschreiben; nur Session B bleibt; Audit einmal |
| T-2: Fehlerinjektion nur simuliert | Testgrenze | **dokumentiert** | Rollback-Tests nutzen `__p2fFailRevoke` auf Service-Ebene; kein realer Verbindungsabbruch/Timeout; in beiden Berichten ausdrücklich als **simulierte Fehlerinjektion** gekennzeichnet |
| S3-Integrationstests | Blockiert | **BLOCKED** | 1 Suite / 6 Tests übersprungen; keine isolierte S3-Umgebung; nicht als PASS gewertet |
| Z-01: `USER_LOGIN`-Audit vor Session-Erstellung | Niedrig | **WARNUNG** | unverändert; kein Sicherheitsbruch, aber mögliche Falsch-Positiv-Audit-Einträge |
| Produktions-Gates G-01…G-08 | Prozess | **offen** | keine Produktionszugriffe; siehe `docs/PHASE3A_PRODUCTION_MIGRATION_PLAN.md` |

## 3. Reproduzierbare Testnachweise

**Ursprüngliche Race-Szenarien:** Vor der Korrektur antworteten beim Passwort- und E-Mail-Race jeweils beide Requests mit HTTP 200; der Angreifer-Request überschrieb das neue Passwort bzw. die E-Mail blieb trotz widerrufener Session änderbar. Nach der Korrektur bestehen die deterministischen Tests: Der stale Request erhält 409 `ACCOUNT_STATE_CHANGED` (bzw. 401 `SESSION_INVALIDATED`, wenn seine Session gelöscht wurde), und der Datenbankzustand enthält ausschließlich die Gewinner-Credentials, die Gewinner-Session und die zugehörigen Audit-/Token-/Desktop-Zustände.

Die Race-Suite `src/lib/__tests__/account-credential-race.integration.test.ts` steuert Überlappungen über explizite Barrieren/Test-Hooks statt über zufällige Sleeps. Geprüft werden HTTP-Status, Fehlercode, Benutzer-/Passwort-/E-Mail-/Rollen-Zustand, `emailVerified`, Session-Anzahl/-IDs/-Token-Hashes, Credential-Fingerabdruck, Desktop-Session/-Geräte, AuthToken-Status und Audit-Einträge. Die 23 Tests waren im finalen Lauf **23/23 PASS** (ca. 35 s, PostgreSQL 18.4); der unabhängige Auditor führte Typecheck und die Race-Suite erneut aus und bestätigte die Ergebnisse.

**T-2-Klarstellung:** Die Tests „Rollback und Retry“ injizieren einen Fehler auf Service-Ebene (`__p2fFailRevoke`). Sie belegen, dass die Transaktion vollständig zurückrollt und ein Retry gelingt. Sie simulieren **keinen** realen Verbindungsabbruch, Netzwerk-Timeout oder Prozessabbruch; dieses Restrisiko bleibt bewusst dokumentiert und ist nicht als Testabdeckung ausgewiesen.

## 4. Unabhängige Nachprüfung

Das einmalige unabhängige Nachaudit prüfte den korrigierten Worktree, führte `npm run type-check` und die 23 Race-Tests selbst aus und sichtete die QA-Protokolle. Es bewertete **B-01c als PASS**, **M-1, N-1, N-2 und T-1 als behoben** und fand **keinen neuen hohen oder kritischen Sicherheitsbefund**. Die Bewertung lag bei SPEC 8/10, DESIGN 7/10, CORRECTNESS 8/10 und QUALITY 7/10. Der Auditor empfahl **CONDITIONAL GO** mit der Bedingung, die beiden fehlenden Berichte mit korrekten Zahlen, klarer T-2-Kennzeichnung, offenem S3-Status und offenen Produktions-Gates zu erstellen; diese Bedingung ist mit den beiden Berichten erfüllt.

Verbleibende niedrige Lücken aus dem Audit: Für Rechte-Override, Sperren/Entsperren und manuelle E-Mail-Verifikation gibt es keinen eigenen parallelen Ziel-Lock-Test (die gemeinsame `lockUserTarget`-Nutzung ist codegeprüft). Desktop-Refresh- und Token-Widerrufspfade sind nicht als Race gegen Passwort-/E-Mail-Wechsel getestet; es wurde kein Zyklus mit dem User-first-Lock-Vertrag gefunden. Die Race-Testdatei und die Mutationsblöcke in Passwort-/Profil-Route enthalten laut Audit Optimierungspotenzial (Duplikation, Länge, heuristische Unique-Fehlererkennung); das sind Qualitäts-, keine Korrektheits- oder Sicherheitsbefunde.

## 5. Qualitätssicherung und Migrationsnachweise

| Prüfung | Ergebnis |
| --- | --- |
| TypeScript `npm run type-check` | PASS (Exit 0) |
| Unit-Tests | 133 Suiten / 1589 Tests PASS |
| Integrationstests (mit `TEST_DATABASE_URL` gegen isolierte DB) | 19 Suiten PASS / 331 Tests PASS; 1 Suite / 6 Tests übersprungen (S3 BLOCKED) |
| Race-Integrationstests | 23/23 PASS |
| ESLint | Exit 0; 0 Fehler; 13 Warnungen (Baseline) |
| i18n-Audit normal | Exit 0; 7 Sprachen × 1077 Keys vollständig; 188 Hard-coded-Treffer (Baseline) |
| i18n-Audit strict | Exit 1; 188 Treffer (Baseline, nicht als PASS gewertet) |
| Prisma Contract-Emit | Exit 0; storageHash `06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f` |
| Fresh-Migration (leere DB) | Exit 0; 28 Migrationen / 476 Operationen; 81 Tabellen; Marker `06df2836…` |
| Upgrade-Migration | Exit 0; 27 Migrationen / 470 Operationen, danach 1 Migration / 6 Operationen; Marker `06df2836…` |
| Strict Migration Verify | fresh und upgrade jeweils Exit 0; Marker und Schema stimmen mit Contract überein (`storageHash 06df2836…`, `profileHash 3916f444…`) |
| Isolierter Production-Build | Exit 0 in Temp-Kopie mit Platzhalter-Env; 920/920 Seiten; 16 „unexpected failure“-Logzeilen wie Baseline (Platzhalter-DB) |
| `git diff --check` | Exit 0 |

Der erste Integrationslauf der Skriptkette ohne `TEST_DATABASE_URL` schlug mit Verbindungs-/Authentifizierungsfehlern fehl (u. a. „zu viele Verbindungen“) und wurde nicht als Nachweis gewertet. Der gültige Lauf mit `TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:55433/webradio_phase2f_test` bestand 19 Suiten und 331 Tests; die 6 übersprungenen S3-Tests bleiben BLOCKED.

## 6. Offene Befunde, Warnungen und Restrisiken

- **S3-Integrationstests (BLOCKED):** 1 Suite, 6 Tests übersprungen; keine isolierte S3-Umgebung; dürfen nicht als PASS gewertet werden.
- **Produktions-Gates G-01…G-08 (offen):** kein Produktionsdatenbankzugriff, kein Produktionsbackup/-restore, keine Schlüsselverwahrungsentscheidung, keine Vercel-Prüfung, keine Rechts-/Betreiberfreigabe; siehe `docs/PHASE3A_PRODUCTION_MIGRATION_PLAN.md`.
- **Z-01 (WARNUNG, niedrig):** `USER_LOGIN`-Audit vor erfolgreicher Session-Erstellung; unverändert, kein Sicherheitsbruch.
- **B-03 (WARNUNG, mittel, vorbestehend):** Legal-Validierungsheuristik mit Restrisiko; durch Rechtsprüfung/G-06 zu kompensieren, nicht Teil von B-01c.
- **B-05 und Baseline-Warnungen:** vorbestehende i18n-strict-/Lint-/Dokumentationshinweise bestehen weiter; keine Regression durch Phase 2F.
- **T-2 (Testgrenze):** Rollback nur mit simulierter Fehlerinjektion getestet, nicht mit realem Verbindungsabbruch/Timeout.
- **Niedrige Testlücken:** Ziel-Lock-Nebenpfade und Desktop-Refresh-Races sind nicht separat getestet; Code-Prüfung ergab keinen Lock-Zyklus.

## 7. Grenzen und Abschlussprüfung

Bestätigt: keine Commits, kein Push, kein Merge, kein PR, kein Deployment, keine Produktionsdatenbankverbindung, keine Produktionsmigration, keine Vercel-Änderungen, keine Secrets, keine Änderungen am Desktop-Repository, keine Änderungen an anderen Worktrees, keine Releases oder Tags. Vorhandene Änderungen wurden nicht verworfen oder zurückgesetzt; `Pre_Changelog.md` fehlt weiterhin und wurde nicht erfunden. Branch und HEAD sind unverändert (`feature/phase1b-rbac`, `2738fdbdb3a058083fdff575eebd7be0b2d2ef89`). Die temporäre PostgreSQL-Instanz, die Build-Kopie und die temporären Protokolle wurden nach der Abschlussprüfung entfernt.

## 8. Empfehlung

**Technische Re-Acceptance:** B-01c ist nachweislich behoben und unabhängig mit **PASS** bestätigt; M-1, N-1, N-2 und T-1 sind behoben, T-2 ist als simulierte Fehlerinjektion dokumentiert. **Phase 2F: CONDITIONAL GO.** Ein uneingeschränktes GO setzt den Abschluss der S3-Integrationstests und der Produktions-Gates G-01…G-08 voraus; die niedrigen Testlücken sind optional nachzuziehen. **Für eine Produktionsmigration gilt weiterhin NO-GO.**
