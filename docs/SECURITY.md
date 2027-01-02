# WebRadio Website - Security Concept

## Security Principles

This document outlines the security measures implemented in the WebRadio Website to protect users, data, and the application from common threats.

## 1. Authentication & Authorization

### Password Security
- **Hashing**: bcryptjs with cost factor 12 (configurable)
- **Storage**: Only password hashes stored, never plaintext
- **Requirements**: Minimum 8 characters, recommended complexity
- **Reset**: Token-based reset (`/auth/forgot-password`); 32 random bytes,
  only a SHA-256 hash is stored, 60-minute lifetime, single use, rate-limited.
  A successful reset revokes every database session for the account.
- **Verification**: One-time e-mail verification tokens (24 hours, hashed,
  single use). Assigning DEVELOPER or ADMIN requires a verified address.

### Session Management
- **Authority**: Server-side session row in PostgreSQL (`Session` model). The
  NextAuth JWT is transport only and carries the session id.
- **Transport**: HttpOnly cookie, SameSite=Lax, `Secure` + `__Secure-` prefix when
  `NEXTAUTH_URL` is HTTPS
- **Expiration**: 30 days for JWT and database session; expired rows are deleted on
  validation
- **Token**: 32 bytes from the CSPRNG, stored as SHA-256 hash only
- **Invalidation**: Logout and password reset delete the database session(s)
  immediately; roles are re-read from the database on every protected access
- **Route Protection**: `src/proxy.ts` (Next.js 16) validates protected dashboard
  requests (`/admin`, `/system-admin`, `/developer`) before rendering: it resolves
  the encrypted NextAuth cookie to the database session and current role, redirects
  missing/expired/revoked/tampered/suspended sessions to login (307) and answers an
  authenticated but unauthorized role with a real HTTP 403 (no protected content,
  cache headers `no-store`). Authorization still happens server-side in
  `src/lib/server-auth.ts` on every layout, page, Server Action and route handler
  (defense in depth; pages that read the database carry their own guard).

### Multi-Factor Authentication (Future)
- Support for TOTP-based 2FA
- Backup codes for recovery
- Optional enforcement for admin accounts

### Role-Based Access Control (RBAC)
- **Roles**: Guest, User, Developer, Admin, System Admin (`SYSTEM_ADMIN`)
- **Enforcement**: Server-side checks on all protected routes. The role is
  re-read from PostgreSQL for every protected access, never taken from the JWT
  claim or a client-supplied value.
- **Hierarchy**: `USER < DEVELOPER < ADMIN < SYSTEM_ADMIN`, defined once in
  `src/lib/auth-service.ts` (`ROLE_RANK`). `SYSTEM_ADMIN` satisfies every
  ADMIN check without changing the existing admin routes.
- **Principle of Least Privilege**: Users only get necessary permissions
- **Elevation**: Admin actions require explicit confirmation
- **No HTTP path to SYSTEM_ADMIN**: Registration strips any supplied role, and
  the role endpoint only accepts `USER`, `DEVELOPER` and `ADMIN`. The highest
  level is created by the operator-only CLI with an explicit confirmation
  phrase and database credentials.
- **Protection of the highest level**: A normal Admin cannot change, demote or
  remove a System Admin account. Role changes lock all privileged rows in a
  transaction and the last remaining System Admin cannot be demoted.
- **Verification gate**: A privileged role can only be assigned to an account
  whose e-mail address has been verified; the bootstrap CLIs mark their
  operator-controlled accounts verified
- **Audit**: `SYSTEM_ADMIN_BOOTSTRAPPED`, `SYSTEM_ADMIN_RECOVERED` and
  `ADMIN_ROLE_CHANGED` entries contain no password, hash or token

## 2. Data Protection

### Encryption at Rest
- Database encryption via PostgreSQL (configured at infrastructure level)
- Encrypted storage of sensitive tokens (GitHub tokens, API keys)
- Environment variables for secrets (never in code)

### Encryption in Transit
- TLS 1.2+ for all connections
- HTTPS enforced in production
- Secure database connections with SSL mode

### Data Minimization
- Only collect necessary user data
- Minimal data retention policies
- Right to deletion (GDPR compliance)

### Input Validation
- **Validation Layer**: Zod schemas for all inputs
- **Type Safety**: TypeScript prevents many type-related vulnerabilities
- **Length Limits**: Maximum lengths on all text fields
- **Sanitization**: HTML sanitization for user-generated content

## 3. Protection Against Common Attacks

### SQL Injection
- **Prevention**: Prisma 8 ORM and parameterized query plans; values are never
  concatenated into SQL
- **Validation**: Zod schemas before database operations
- **Raw SQL exception**: The atomic rate-limit increment uses
  `db.raw.sql` with bound template parameters (the ORM has no atomic
  increment). Identifiers are SHA-256 digests, never user input interpolated
  into the statement

### Cross-Site Scripting (XSS)
- **Prevention**: React automatic escaping
- **CSP Headers**: Content Security Policy configured
- **Sanitization**: HTML sanitization for markdown/user content
- **HttpOnly Cookies**: Prevents cookie theft via XSS

### Cross-Site Request Forgery (CSRF)
- **Prevention**: NextAuth.js built-in CSRF protection for its own endpoints
- **SameSite Cookies**: `Lax`
- **Custom Mutating Routes**: same-origin check against `Origin`/`Host` (or
  `NEXTAUTH_URL`) in addition to the session check
- **State-Changing Methods**: POST/PUT/DELETE require a valid, non-revoked session

### Rate Limiting
- **Status**: implemented in the application, backed by PostgreSQL
  (`RateLimitBucket`), so limits are shared across serverless instances.
- **Login**: 20 attempts / 15 min per trusted IP and 8 / 15 min per normalized
  e-mail address. The credentials callback returns a real HTTP 429.
- **Registration**: 5 / hour per trusted IP and 3 / hour per e-mail address.
- **Password reset / verification**: 10 requests / 15 min per IP, 3 / 15 min
  per account; token attempts 20 / 15 min per IP.
- **Privacy**: keys are keyed HMAC-SHA-256 digests using `NEXTAUTH_SECRET`; no
  plaintext e-mail or IP is stored in the bucket row, and a database dump alone
  cannot brute-force IPv4 identifiers.
- **Trusted IP**: `x-forwarded-for` is used only with `VERCEL=1` or
  `TRUST_PROXY=1`; otherwise IP limits are skipped rather than keyed on a
  spoofable header.
- **Failure mode**: a limiter/database failure fails open and is logged without
  identifiers; authentication still requires a working database.
- **Cleanup**: expired rate-limit buckets, sessions and auth tokens are removed
  by the notification maintenance job (`/api/cron/notifications` and the Vercel
  schedule, every 30 minutes).
- **DDoS Mitigation**: Vercel's built-in protection (not a substitute for the
  application limits above).

### File Upload Security
- **Validation**: File type, size, and content validation
- **Storage**: External object storage (not on app server)
- **Sandboxing**: Files stored with random names
- **Malware Scanning**: (Future integration with virus scanning service)

## 4. Secure Headers

### HTTP Security Headers
```
Strict-Transport-Security: max-age=31536000; includeSubDomains
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
X-XSS-Protection: 1; mode=block
Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: geolocation=(), microphone=(), camera=()
```

### Cookie Security
- HttpOnly flag to prevent JavaScript access
- Secure flag in production (HTTPS only)
- SameSite=Strict or Lax
- Proper domain and path configuration

## 5. Audit & Logging

### Audit Logs
- **Recorded Actions**: All administrative and sensitive user actions
- **Information**: User ID, action, timestamp, IP address, user agent
- **Storage**: Secure database table (`AuditLog`)
- **Retention**: Configurable retention period (default: 90 days)

### Security Event Logging
- Failed login attempts
- Password reset requests
- Unauthorized access attempts
- Suspicious activity patterns

### Abgelehnte privilegierte Aktionen

Abgelehnte Dashboard-Zugriffe und privilegierte Änderungsversuche werden im bestehenden `AuditLog` protokolliert (`PERMISSION_DENIED`, `ROLE_ACCESS_DENIED`, `ROLE_CHANGE_DENIED`, `ROLE_PERMISSION_CHANGE_DENIED`, `USER_PERMISSION_CHANGE_DENIED`, `ACCOUNT_SUSPENSION_DENIED`, `ACCOUNT_SUSPENSION_LIFT_DENIED`). Erfasst werden Akteur-ID (soweit bekannt), Aktion, Ressourcentyp, Ergebnis `denied`, stabiler Fehlercode und Zeitstempel. Request-Bodies, Passwörter, Tokens, Cookies und frei formulierte Gründe werden nicht gespeichert. Das Schreiben ist best-effort und verändert die ablehnende Entscheidung nicht.

Abgelehnte Dashboard-Seitenzugriffe werden bereits im Proxy vor dem Rendern mit `ROLE_ACCESS_DENIED` protokolliert; geschützte Seiten mit eigenen Datenbankabfragen (u. a. Meldungen, Entwickleranträge, Analytics) prüfen die Rolle zusätzlich vor der Datenabfrage.

Das Audit-Protokoll ist über die Anwendung nur lesbar; es gibt keinen Admin-Endpunkt zum Ändern oder Löschen. Produktionscode verwendet ausschließlich `AuditLog.create` (plus Lesezugriffe in Admin-/Systemadmin-Ansichten und in `GET /api/admin/audit-logs`). Direkte Löschungen gibt es nur in Integrationstest-Cleanups.

**Konkreter Lösungsvorschlag für datenbankseitige Unveränderbarkeit (offen, nicht umgesetzt, keine Produktionsmigration):**

1. Getrennte PostgreSQL-Rollen: Die Anwendungsrolle erhält auf `"AuditLog"` nur `SELECT` und `INSERT`; `UPDATE`, `DELETE` und `TRUNCATE` werden entzogen. Migrationen, Betrieb und ein späterer Retention-/Archivierungsjob laufen mit einer separaten Eigentümerrolle. Das ist der wirksamste Schutz, weil auch ein kompromittierter Anwendungsprozess die Tabelle nicht ändern kann.
2. Zusätzlich ein `BEFORE UPDATE OR DELETE`-Trigger auf `"AuditLog"`, der jede Änderung mit einem Fehler abbricht, sowie ein `BEFORE TRUNCATE`-Statement-Trigger. Der Trigger gehört der Migrationseigentümerrolle und kann von der Anwendungsrolle nicht deaktiviert werden; Superuser-/Betreiberzugriff bleibt technisch möglich (deshalb zusätzlich Rollentrennung, Backups und restriktiver DB-Zugang).
3. Foreign-Key-Konflikt klären: `"AuditLog"."userId"` verweist mit `ON DELETE SET NULL` auf `"User"`. Jede Benutzerlöschung erzeugt dadurch ein `UPDATE` auf Audit-Zeilen (und ein Trigger würde sie blockieren). Empfohlen ist, diese FK-Aktion vor dem Trigger zu entfernen (unveränderliche Aktoren-ID als Audit-Referenz) oder die einmalige Umstellung `userId NOT NULL -> NULL` bei sonst unveränderten Spalten eng zu erlauben. Die Entscheidung hängt an Aufbewahrungs-/DSGVO-Vorgaben.
4. Auswirkungen auf Tests: Mehrere Integrationstest-Suites (`db`, `permissions`, `role-protection`, `github-submissions`, `news-workflow`, `notifications`, `phase5`, `phase6`, `desktop-account-linking`) bereinigen `AuditLog` per `deleteAll()`. Sie müssen auf eine privilegierte Test-Cleanup-Rolle bzw. `TRUNCATE` mit Eigentümerrechten umgestellt werden; die Anwendungsrolle darf im Test nicht gelockert werden.
5. Retention: Die dokumentierte 90-Tage-Aufbewahrung widerspricht strenger Append-only-Löschfreiheit. Benötigt wird ein privilegierter Archiv-/Partition-Drop-Job (z. B. monatliche Partitionen) statt `DELETE` durch die App.
6. Ablauf: eigene Migration (z. B. nach eingefrorener Migration 26), Prisma-Contract-/Snapshot-Prüfung, lokale Integrationstests mit getrennten Rollen, danach separate Betriebs- und Produktionsfreigabe. Bis dahin schützt nur die Anwendungsgrenze vor Manipulationen durch ADMIN-Konten.

### Log Protection
- Logs not exposed to public
- Sensitive data redacted from logs
- Log integrity protection (future: WORM storage)

## 6. Dependency Security

### Supply Chain Security
- **npm audit**: Regular security audits
- **Dependabot**: Automated dependency updates (GitHub)
- **Lockfile**: Commit package-lock.json for reproducibility
- **Peer Dependencies**: Validate compatibility

### Vulnerability Management
- Regular dependency updates
- Security patches prioritized
- Vulnerability scanning in CI/CD pipeline
- Response plan for zero-day vulnerabilities

### Version Policy
- Prefer stable releases over betas/RCs
- Wait 7 days after release before adopting (as per general policy)
- Only use actively maintained packages

### Stand der Prüfung (Phase 4.6)

`npm audit` vom 2026-10-24 meldet **15 Findings: 0 critical, 10 high,
5 moderate**. Auf Produktionsabhängigkeiten begrenzt (`npm audit --omit=dev`)
sind es **2 high**; beide hängen an `nodemailer@7.0.13`.

| Paket | Version | Art | Hinweis / offered fix |
|---|---|---|---|
| `nodemailer` | 7.0.13 | direkt, Production | Fix wäre 10.2.1 (Major). `next-auth@4.24.15` deklariert Peer `nodemailer ^7.0.7`; Upgrade nicht kompatibel |
| `next-auth` | 4.24.15 | direkt, Production | wird nur wegen der `nodemailer`-Abhängigkeit gemeldet; angebotener „Fix“ (1.12.1) ist ein unsinniger Downgrade |
| `@hono/node-server` | 1.19.9 | transitiv, nur Dev | über `prisma` → `@prisma/composer-cli` → `@prisma/dev` |
| `hono` | 4.11.4 | transitiv, nur Dev | dito |
| `lodash` | 4.17.21 | transitiv, nur Dev | über `@mrleebo/prisma-ast`/`chevrotain` |
| `@prisma/composer`, `@prisma/composer-cli`, `@prisma/dev`, `alchemy` | 0.34.0 / 0.34.0 / 0.20.0 / 2.0.0-beta.83 | transitiv, nur Dev | Prisma-8-RC-Werkzeugkette |
| `@mrleebo/prisma-ast`, `chevrotain`, `@chevrotain/*` | 0.13.1 / 10.5.0 | transitiv, nur Dev | Parser-Werkzeuge der Prisma-CLI |
| `valibot` | 1.2.0 | transitiv, nur Dev | Prisma-CLI |

Für die Dev-Findings bietet `npm audit` ausschließlich `prisma@7.10.1` an. Das
wäre ein Major-Wechsel **weg vom Contract-basierten Prisma-8-Workflow** und
wurde deshalb nicht ausgeführt. Die Pakete sind nicht Teil des
Next.js-Runtime-Bundles; `npm audit --omit=dev` bestätigt, dass nur der
E-Mail-Pfad betroffen ist.

#### Nodemailer-Mitigation im aktuellen Code

`src/lib/email.ts` verwendet ausschließlich:

- `createTransport({ host, port, secure, requireTLS, auth? })`,
- `sendMail({ from, to, subject, text })` mit festen, serverseitig erzeugten
  Texten,
- Empfängeradressen aus der Datenbank (bei Registrierung per Zod validiert).

Nicht verwendet werden `envelope.size`, `raw`, benutzerdefinierte Header,
`List-*`-Kommentare, OAuth2-Tokenabruf, DKIM-Signierung, `jsonTransport`,
`disableFileAccess`/`disableUrlAccess`, `resolveContent()` oder ein
benutzerdefinierter `name` der Transportverbindung. Damit sind mehrere der
gemeldeten Vektoren im aktuellen Pfad nicht erreichbar. Das beseitigt die
Advisories **nicht**: Adressparser-DoS und ein kompromittierter SMTP-Server
bleiben möglich.

**Empfehlung:** Vor einem Produktivstart entweder auf eine Nodemailer-Version
mit Fixes wechseln, sobald `next-auth` sie als Peer akzeptiert, oder den
E-Mail-Versand über einen gepflegten Anbieter-SDK/HTTP-API ersetzen. Kein
`npm audit fix --force`, kein unkontrolliertes Major-Upgrade.

## 7. API Security

### API Authentication
- Session-based authentication for the protected web app
- The read-only endpoints `/api/plugins`, `/api/themes`, `/api/releases` and
  `/api/news` are intentionally public; they expose only published data
- Every protected route validates the database session and re-reads the role
  (see `src/lib/server-auth.ts`)
- Future: API keys for third-party integrations

### API Rate Limiting
Authentication and token endpoints are limited as described in §3. Public
read-only catalogue endpoints are not rate-limited yet; they are cache-disabled
(`no-store`) for correctness, so an edge/WAF limit is still advisable for a
public launch. Per-user API keys do not exist yet.

### Public Catalogue and API (Phase 4)
- Every public query filters on `isPublished = true` **and**
  `status = APPROVED`; the condition lives in `src/lib/catalog.ts`, not in the
  client
- Responses are whitelisted DTOs. They never contain e-mail addresses, session
  tokens, audit logs, review notes or private drafts
- `q`, `sort` and `page` are validated with Zod; invalid values return `400`
- Download and preview URLs must be absolute HTTP(S) URLs without embedded
  credentials. Unsafe values are returned as `null` or not rendered
- Public API responses use `Cache-Control: no-store`. A withdrawn entry is
  therefore not served from a shared cache after the next request
- Successful detail pages and catalogue pages are also non-cacheable
  (`private, no-cache, no-store`), because every request reads PostgreSQL
- With Cache Components, the Next.js proxy checks plugin/theme/news detail
  slugs before rendering and rewrites unknown or unpublished entries to
  `/404` with status `404`. A database outage is not turned into a 404
- Known framework limitation: Next.js 16.4 attaches its pre-rendered
  `s-maxage=31536000` header to the rendered `404` answer even though the proxy
  sets `no-store`. Withdrawn *content* is never cached (the 200 page and the
  API are `no-store`), but a negative 404 can outlive a later publication. This
  must be handled at the CDN or re-checked after a Next.js update; see
  `docs/PHASE4_5_REPORT.md` §6 and §13
- The proxy check adds one indexed slug lookup per detail request. It is not an
  authorization boundary and does not replace the page-level filter

### API Input Validation
- Zod schemas for all API inputs
- Strict type checking
- No implicit type coercion
- Error messages don't leak sensitive info
- Public read-only endpoints reject invalid query parameters instead of
  silently coercing them

## 8. GitHub Integration Security

### Token Storage
- Encrypted storage in database
- Scoped tokens with minimal permissions
- Token rotation capability
- Revocation on user request

### Webhook Security
- Signature verification for all webhooks
- Replay attack prevention
- IP allowlisting (optional)
- Rate limiting for webhook endpoints

### API Limits
- Respect GitHub API rate limits
- Implement exponential backoff
- Cache responses where appropriate
- Monitor usage and alert on anomalies

## 9. Privacy & Compliance

### GDPR Compliance
- Explicit consent for data collection
- Right to access user data
- Right to deletion
- Data portability
- Clear privacy policy

### Data Retention
- Clear retention policies
- Automatic deletion of expired data
- User-controlled data deletion
- Backup retention policies

### Email Privacy
- Email addresses only for authentication
- No third-party marketing without consent
- Unsubscribe mechanism for newsletters
- BCC for mass emails

## 10. Development Security

### Development Practices
- Never commit secrets or credentials
- Use environment variables for configuration
- Code review for security issues
- Security testing in CI/CD

### Secrets Management
- No secrets in code
- Environment variables for all secrets
- Separate secrets per environment
- Secret rotation strategy

### Access Control
- Minimal production access
- Temporary access for maintenance
- Audit log of all production access
- Separate admin accounts

## 11. Incident Response

### Incident Types
- Data breach
- Unauthorized access
- DDoS attack
- Vulnerability disclosure
- Service outage

### Response Plan
1. **Detection**: Monitoring and alerting
2. **Containment**: Isolate affected systems
3. **Investigation**: Determine scope and impact
4. **Remediation**: Fix the issue
5. **Recovery**: Restore normal operations
6. **Post-Mortem**: Document and learn

### Communication
- Timely notification to affected users
- Transparent communication about incidents
- Coordination with security team
- Regulatory reporting if required

## 12. Security Testing

### Automated Testing
- Static analysis (ESLint, TypeScript)
- Dependency scanning (npm audit)
- Secret scanning (GitGuardian or similar)
- SAST in CI/CD pipeline

### Manual Testing
- Regular penetration testing
- Code review for security issues
- Threat modeling
- Security architecture review

### Third-Party Assessments
- Annual security audit (optional)
- Penetration testing by external firm
- Compliance certifications (if needed)

## 13. Configuration Security

### Environment Variables
- All secrets in environment variables
- Different values per environment
- Never hardcoded in code
- Validation at startup

### Database Security
- Strong passwords for database users
- Principle of least privilege for DB users
- Network-level access controls
- Regular backups

### Server Security
- Regular OS updates
- Firewall configuration
- Minimal exposed services
- Intrusion detection (optional)

## 14. Future Security Enhancements

### Planned Enhancements
- Multi-factor authentication (2FA)
- Security question challenges (fallback)
- Biometric authentication (WebAuthn)
- Advanced threat detection
- Automated security testing
- Bug bounty program

### Monitoring & Alerting
- Real-time security monitoring
- Anomaly detection
- Automated alerting
- Dashboard for security metrics

## 15. Security Checklist

### Before Production Deployment
- [ ] All secrets in environment variables
- [ ] HTTPS enforced
- [ ] Security headers configured
- [ ] Rate limiting enabled
- [ ] Audit logging active
- [ ] Database backups configured
- [ ] Error pages don't leak info
- [ ] Dependencies audited
- [ ] Password policies enforced
- [ ] Session expiration configured
- [ ] CORS properly configured
- [ ] CSP headers set
- [ ] No debug info in production

### Regular Security Tasks
- [ ] Monthly dependency updates
- [ ] Quarterly security audit
- [ ] Annual penetration test
- [ ] Regular backup testing
- [ ] Review audit logs
- [ ] Update security documentation
- [ ] Train team on security best practices

## 16. Geplante Plattform-Systeme (Dezember 2026)

Die folgenden Systeme sind geplant bzw. teilweise umgesetzt (Status in
[`../ROADMAP.md`](../ROADMAP.md)). Verbindliche Sicherheits- und
Datenschutzvorgaben stehen in den Konzepten unter `docs/architecture/`.
Reihenfolge: Phase 1–4 abgeschlossen, Phase 5 DEFERRED (nicht begonnen),
Phase 6 Desktop-Verknüpfung, Phase 7 MFA, Phase 8 Discord OAuth2, Phase 9
Discord-Bot, Phase 10 Store, Phase 11 Heartbeat, Phase 12 weitere
Cloud-Funktionen und abschließende Sicherheitsprüfung.

- **Berechtigungen** (`PERMISSIONS.md`): granulare Permissions zusätzlich zur
  Rollenhierarchie, immer serverseitig aus PostgreSQL geprüft; Rollen-Bündel
  und Overrides transaktional mit Sperre; `ADMIN` kann geschützte
  `SYSTEM_ADMIN`-Rechte und -Konten nicht ändern; letzter Systemadmin
  geschützt; jede kritische Rechteänderung mit Audit-Eintrag ohne Secrets.
  **Status:** in der Entwicklungsumgebung umgesetzt und getestet (Phase 2,
  siehe [`PHASE_PLATFORM2_PERMISSIONS_REPORT.md`](PHASE_PLATFORM2_PERMISSIONS_REPORT.md));
  Produktionsmigration und -deployment stehen aus.
- **News** (`NEWS.md`): Rechte je Aktion (`news.*`), kein HTML, nur
  veröffentlichte Artikel im gültigen Zeitfenster, Suche/Eingaben validiert und
  limitiert, Autorenangabe ohne E-Mail, Audit ohne interne Inhalte.
- **Benachrichtigungen** (`NOTIFICATIONS.md`): Zugriff nur auf eigene Einträge
  (IDOR-Schutz), Same-Origin, Rate-Limits, keine Passwörter/Tokens/Secrets in
  Texten, keine automatische E-Mail-/Discord-Zustellung für interne Meldungen,
  Aufbewahrungsfrist und automatische Bereinigung, Zustellfehler ohne
  Empfänger/Inhalt loggen.
- **Server und Mail** (`INFRASTRUCTURE_AND_MAIL.md`): Härtung nach
  `SELF_HOSTED_SECURITY_HARDENING.md`, Secrets nur in 0600-Dateien oder
  Secret-Store, verschlüsselte Backups mit externer Offsite-Kopie,
  Restore-Drills, SPF/DKIM/DMARC, TLS, Spam-/Missbrauchsschutz, kein offener
  Relay, Zustellungsüberwachung ohne Mailinhalte in Logs.
- **MFA (Phase 7)** (`MFA.md`): TOTP (RFC 6238) mit ±1-Fenster und
  Replay-Schutz (`lastUsedTimeStep`); Locally gerenderter QR-Code (kein
  externer QR-Dienst); Aktivierung erst nach gültiger Code-Verifizierung;
  10 einmalige Recovery-Codes nur als bcrypt-Hash, Klartext einmalig; Secrets
  AES-256-GCM mit `MFA_ENCRYPTION_KEY` außerhalb der DB (getrennt von
  Token-/NextAuth-Schlüsseln), `keyVersion`/Rotation, fail-closed; Reauth/
  Step-up für sensible Aktionen; rollenbasierte Pflicht (`mfa.policy.manage`
  geschützt) mit eingeschränkter Enrollment-Session; Admin-Reset nur mit
  `mfa.recovery.reset`, Grund, Audit, Pflichtbenachrichtigung und
  Sitzungswiderruf; Brute-Force-Schutz durch Challenge-Limits und Rate-Limits;
  kein direkter Passwort-Login am MFA-Schritt vorbei; **unabhängig von
  Discord**, Discord ist kein MFA-Faktor; WebAuthn/Passkeys nur spätere
  Erweiterung.
- **Desktop-Verknüpfung (Phase 6)** (`DESKTOP_ACCOUNT_LINKING.md`):
  Authorization Code + PKCE (S256) über Systembrowser und Loopback
  `http://127.0.0.1:<port>/callback` (kein eingebettetes Browserfenster, kein
  Client-Secret, kein Device-Grant in v1); `state` ≥ 128 Bit einmalig,
  Autorisierungscode ≥ 256 Bit, nur gehasht, 60 s, einmalig; Bindung an
  Client, Redirect-URI, PKCE und Web-Session; Bestätigung nur angemeldet mit
  frischer Reauth (≤ 10 min), Same-Origin/CSRF, Anzeige von App/Gerät, kein
  Auto-Approve; Access-Token 15 min, Refresh 30 Tage inaktiv/90 Tage absolut,
  Rotation mit Reuse-Erkennung (Widerruf der Sitzung), sofortiger Widerruf,
  Sperre/Passwort-Reset/„alle Sitzungen“ widerrufen Desktop-Sitzungen;
  Desktop-Token nur im Main-Prozess, Speicherung via Electron `safeStorage`
  fail-closed (Linux ohne Keyring nur im Speicher), nie in Logs/Renderer/
  Plugin-Daten; Rechte serverseitig; Verknüpfung ist keine Telemetrie-
  Einwilligung; MFA-Hooks (`mfa_required`) für Phase 7.
- **Discord OAuth2 (Phase 8)** (`DISCORD_OAUTH2.md`): Nur freiwillige
  Kontoverknüpfung, kein Login/MFA über Discord; Reauth vor Start/Trennen,
  bei aktiver MFA Step-up; State einmalig, gehasht, kurzlebig und an
  Session/Nutzer gebunden; PKCE; exakte Redirect-URI; Scope nur `identify`;
  Tokens AES-256-GCM-verschlüsselt mit `TOKEN_ENCRYPTION_KEY` außerhalb der DB
  (getrennt von MFA); Widerruf/Trennung löscht Tokens und Verknüpfung; keine
  Übernahme von Discord-Rollen, kein automatischer Serverbeitritt.
- **Discord-Bot (Phase 9)** (`DISCORD_BOT.md`): eigener Dienst, nur ausgehende
  Aufrufe an eine abgesicherte `/api/v1/bot`-API mit gehashtem, rotierbarem
  Token und minimalen Scopes; kein pauschaler Datenbankzugriff; minimale
  Discord-Intents/Berechtigungen; keine Secrets in Logs/Images; Rate-Limits
  und Idempotenz. Hosting abhängig von Phase 5 (DEFERRED); kein Login/MFA
  über Discord, keine Rollenübernahme.
- **Store (Phase 10)** (`STORE_API.md`): Moderationsstatus immer in der Abfrage,
  kurzlebige signierte Downloads, Integritätsangaben, Upload-Prüfung
  (Größe, Typ, Archivinhalte, Pfade), Malware-Prüfung als geplanter Bestandteil,
  gesperrte Versionen sofort nicht mehr ausgeliefert, Rechte `store.*`.
- **Heartbeat (Phase 11)** (`HEARTBEAT.md`): standardmäßig deaktiviert; drei
  technisch getrennte Modi; keine Metrik ohne Zweck, Frist und Rechtsgrundlage;
  Modus 3 nur mit separater ausdrücklicher Einwilligung (nicht durch
  Desktop-Verknüpfung); Widerruf und Opt-out jederzeit; keine freien Texte,
  URLs oder persönlichen Inhalte; erst nach gesonderter Spezifikation und
  Datenschutzprüfung.
- **Server und Mail (Phase 5):** DEFERRED, keine Umsetzung/Produktivänderung.

**Grundsatz:** Keine Produktionsmigration, kein Produktionsdeployment und keine
Änderung an produktiven Servern ohne ausdrückliche Freigabe. Keine
automatische Aktivierung von Telemetrie, MFA, Desktop- oder
Discord-Verknüpfung. MFA und Discord OAuth2 bleiben getrennte Funktionen.
