# Architekturkonzept: Eigene Server- und Mail-Infrastruktur

Stand: 18. Dezember 2026 · Status: Konzept (Phase 5, **DEFERRED**; wird nicht begonnen)

> Phase 5 ist ausdrücklich zurückgestellt. Keine Server-, DNS-, Firewall-,
> Mail- oder Produktivänderungen. Die bisherigen Test- und Konzeptartefakte
> bleiben erhalten; eine Wiederaufnahme erfolgt nur mit ausdrücklicher Freigabe
> und gesonderter Spezifikation.

## 1. Ziel und Bestand (bei späterer Wiederaufnahme)

Langfristig anbieterunabhängiger Betrieb der Plattform auf eigener
Serverinfrastruktur (Debian, PostgreSQL, Node.js, Reverse Proxy, TLS,
Firewall, sichere Secrets, Monitoring, Backups, dokumentierte
Wiederherstellung) sowie eigene Mail-Infrastruktur unter einer `.de`-Domain.

Vorhanden und in Testumgebung validiert (INFRA 1.1–1.5):

- `compose.yaml`, `Dockerfile`, `deploy/Caddyfile*`, native Caddy-Konfiguration.
- 13 systemd-Units/Timer (App, Caddy, Backup, Config-Backup, Offsite, Cron, Health, Restore-Drill, Alert).
- Installer/Preflight (`deploy/install/`), Monitoring (`deploy/monitoring/`), Backups (`deploy/backup/`).
- Guides: `SELF_HOSTED_DEPLOYMENT_GUIDE.md`, `SELF_HOSTED_SECURITY_HARDENING.md`, `DISASTER_RECOVERY_GUIDE.md`, `HOSTING_MIGRATION_GUIDE.md`, `HOSTING_PORTABILITY.md`.
- E-Mail-Versand im Code (Resend oder SMTP mit TLS), aktuell pausiert (`EMAIL_DELIVERY_ENABLED` nicht `true`, kein Provider).

Nicht vorhanden: Zielserver, DNS/Firewall/ACME im Echtbetrieb, externe
Offsite-Kopie, Mail-Empfang, Mail-Domäne, SPF/DKIM/DMARC, Spam-/Missbrauchsschutz,
Zustellungsüberwachung über Provider-Logs hinaus.

## 2. Serverkonzept

- **Betriebsform:** genau eine pro Host – Docker Compose (empfohlen) oder nativ (systemd + Host-PostgreSQL + Caddy). Nie beide.
- **Dimensionierung** laut Messung: 2 vCPU, 2 GB RAM, 20 GB Disk als Empfehlung (Minimum 1 vCPU/1 GB/10 GB).
- **Netz:** öffentlich nur 22 (Admin, eingeschränkt), 80/443; App und DB nicht veröffentlicht; DB-Netz intern; Caddy als einziger Listener.
- **PostgreSQL:** Version 18, getrennte Rollen für App (DML), Backup (`SELECT`/Dump), Monitoring (`CONNECT`/`SELECT 1`); `scram-sha-256`.
- **Deployment:** Git-Commit + reproduzierbares Image/Build; Migrationen als eigener Schritt (`db:migrate`) nur mit Freigabe; `db:verify --strict` danach.
- **Secrets:** `/etc/webradio/*.env` (0600) bzw. `deploy/env.production` (0600), Backup-Schlüssel separat, Kopien im Passwortmanager; nie in Images, Backups, Logs, Repo oder Chat.
- **Updates:** `unattended-upgrades` für Sicherheitsupdates, geplante Docker-/Kernel-Updates, dokumentierter Rollback.
- **Umgebungen:** Development (lokal), Test (separater Host/DB/Testdaten), Production (eigener Host) getrennt; keine gemeinsamen Secrets oder Datenbanken.

## 3. Betrieb, Backup, Wiederherstellung

- Tägliches verschlüsseltes `pg_dump -Fc` (02:15), Integritätsprüfung vor Verschlüsselung, SHA-256, Rotation (Standard 14).
- Konfigurationsarchiv (secret-frei), wöchentlicher Restore-Drill (So 05:30), Monitoring aller 5 Minuten, Alarm bei Fehler (`OnFailure`, Webhook optional).
- Externe Offsite-Kopie (SSH/S3) des verschlüsselten Archivs mit Prüfsummen-Verifikation; **noch nicht eingerichtet**.
- Disaster Recovery: RPO 24 h, RTO 30–60 min; Restore-Verfahren für Compose/nativ dokumentiert und getestet; Restore auf fremder Hardware noch nicht geprüft.
- Überwachung: Health (Liveness), Ready (DB `SELECT 1`), Backup-Alter/-SHA, Zertifikat, Container/Prozesse, CPU/RAM/Disk; Alarmweg.

## 4. Mail-Infrastruktur

- **Domain:** eigene `.de`-Domain (Name vom Betreiber festzulegen), Trennung von Website- und Mail-Host oder gemeinsamer Host mit getrennten Diensten.
- **Versand:** bestehender Code (`src/lib/email.ts`) unterstützt Resend HTTPS oder SMTP mit TLS; SMTP-Pfad wird für eigene Infrastruktur genutzt (Submission Port 587 STARTTLS oder 465 TLS). Aktivierung durch `EMAIL_DELIVERY_ENABLED=true` erst nach erfolgreichem Test.
- **Empfang:** MTA (z. B. Postfix) + Postfachzugriff (Dovecot IMAP) oder Weiterleitung an eine bestehende Mailbox; Mailadressen wie `noreply@`, `security@`, `support@` nach Bedarf.
- **Authentifizierung:** SPF (nur autorisierte Sender), DKIM (Signierung Schlüsselpaar, Rotation), DMARC (Start `p=none` mit Reporting, danach `p=quarantine`/`reject`), TLS (MTA-STS/DANE optional).
- **Schutz:** Spamfilter (z. B. Rspamd/SpamAssassin), Greylisting/Connection-Limits, Fail2ban, Rate-Limits für Versand über die App, Schutz vor offenem Relay (nur authentifizierte Nutzer/known senders), Monitoring von Queue und Bounces.
- **Zustellungsüberwachung:** Queue-Länge, Bounce-/Beschwerde-Rate, DMARC-Berichte, Alarm bei Auffälligkeiten; Logs ohne Mailinhalte.
- **Datenschutz:** Transportverschlüsselung, minimale Aufbewahrung, Löschkonzept für Postfächer, AV-Schutz datenschutzkonform, kein Tracking in Transaktionsmails (bestehender Klartext-Stil bleibt).

## 5. Freigabepflichtige Schritte

DNS-Einträge, Firewall/Ports, ACME-Zertifikate, Serverinstallation/Units auf
Produktivhost, Produktiv-Secrets, Offsite-Ziel, Maildomäne/-server, Migrationen
und Deployments. Alles nur nach ausdrücklicher Freigabe.

## 6. Sicherheit und Datenschutz (Querschnitt)

- Härtung nach `SELF_HOSTED_SECURITY_HARDENING.md` (Sandbox, `no-new-privileges`, Cap-Drop, Loopback-Bindung der nativen App, `TRUST_PROXY=1` nur hinter Caddy).
- Kein Root für App; minimale Rechte; Logs rotiert und ohne Secrets; Backups verschlüsselt.
- Datenschutz: Datenminimierung, getrennte Umgebungen mit Testdaten, Löschkonzept, Verzeichnis der Verarbeitungstätigkeiten (Server/Mail) aktualisieren.

## 7. Abnahme und Tests

- Preflight 0 FAIL, `systemd-analyze verify` ok, Health/Ready 200, TLS-Ablauf und HTTPS-Redirect geprüft.
- Backup, Rotation, Restore-Drill, Vollrestore/Umbenennen, Ausfalltest DB, Neustart-Policy.
- Offsite extern: Kopie verifiziert, Manipulation erkannt.
- Mail: Testversand und -empfang, SPF/DKIM/DMARC „pass", Spam-/Missbrauchstest, Queue-Alarm.
- Monitoring 0 FAIL, Alarmweg getestet; Firewall-Scan zeigt nur erlaubte Ports.

## 8. Offene Punkte

Server/Domain/Zugänge (Betreiber), Entscheidung Mail-Host und MTA/IMAP-Stack,
externe Offsite-Zielwahl, Umstellung von Vercel (Zeitpunkt), Aktualisierung
von `REQUIREMENTS.md`, `DEPLOYMENT.md` und der Betriebsdokumentation.
