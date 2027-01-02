import Link from '@/i18n/navigation';
import { requireSystemAdminSession } from '@/lib/server-auth';
import { db } from '@/lib/db';
import { countAllActiveWebSessions } from '@/lib/account-sessions';
import {
  ShieldIcon,
  UserIcon,
  BookIcon,
  CheckIcon,
  AlertIcon,
  ServerIcon,
  MailIcon,
  LockIcon,
  SettingsIcon,
  DatabaseIcon,
} from '@/components/ui/icons';

// Authenticated dashboard: the session, role and statistics are request data,
// so this route must render on demand instead of being prerendered. The
// `instant = false` opt-out covers this segment itself; a parent layout's
// opt-out does not silence the validation of a child page.
export const instant = false;

export default async function SystemAdminDashboardPage() {
  await requireSystemAdminSession('system.audit.view');

  const [users, plugins, themes, news, auditLogs, activeSessions, rateLimitBuckets] =
    await Promise.all([
      db.orm.public.User.all(),
      db.orm.public.Plugin.all(),
      db.orm.public.Theme.all(),
      db.orm.public.News.all(),
      db.orm.public.AuditLog.orderBy((log) => log.createdAt.desc()).limit(10).all(),
      countAllActiveWebSessions(),
      db.orm.public.RateLimitBucket.all(),
    ]);

  const admins = users.filter((user) => user.role === 'ADMIN').length;
  const systemAdmins = users.filter((user) => user.role === 'SYSTEM_ADMIN').length;
  const verified = users.filter((user) => user.emailVerified !== null).length;
  const pendingCatalog =
    plugins.filter((plugin) => plugin.status === 'PENDING_REVIEW').length +
    themes.filter((theme) => theme.status === 'PENDING_REVIEW').length;

  // Operational checks that can be answered without contacting external
  // systems. Anything that would need a real mail provider is only reported as
  // configured/not configured, never as "working".
  const smtpConfigured = Boolean(process.env['EMAIL_SERVER_HOST']);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-white">
          <ShieldIcon className="h-6 w-6 text-red-400" />
          Systemverwaltung
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Höchste Berechtigungsstufe. Änderungen an dieser Rolle sind nur über den auditierten
          CLI-Bootstrap/Recovery-Weg möglich.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-red-900/50 bg-red-950/20 p-5">
          <UserIcon className="h-5 w-5 text-red-400" />
          <div className="mt-3 text-sm text-zinc-400">Benutzerkonten</div>
          <div className="text-2xl font-bold text-white">{users.length}</div>
          <div className="mt-1 text-xs text-red-300">
            {admins} Admins • {systemAdmins} System-Admins
          </div>
        </div>

        <div className="rounded-2xl border border-red-900/50 bg-red-950/20 p-5">
          <ServerIcon className="h-5 w-5 text-red-400" />
          <div className="mt-3 text-sm text-zinc-400">Katalog</div>
          <div className="text-2xl font-bold text-white">{plugins.length + themes.length}</div>
          <div className="mt-1 text-xs text-red-300">
            {plugins.length} Plugins • {themes.length} Themes • {pendingCatalog} offen
          </div>
        </div>

        <div className="rounded-2xl border border-red-900/50 bg-red-950/20 p-5">
          <BookIcon className="h-5 w-5 text-red-400" />
          <div className="mt-3 text-sm text-zinc-400">News</div>
          <div className="text-2xl font-bold text-white">{news.length}</div>
          <div className="mt-1 text-xs text-red-300">
            {news.filter((article) => article.isPublished).length} veröffentlicht
          </div>
        </div>

        <div className="rounded-2xl border border-red-900/50 bg-red-950/20 p-5">
          <ShieldIcon className="h-5 w-5 text-red-400" />
          <div className="mt-3 text-sm text-zinc-400">Aktive Sitzungen</div>
          <div className="text-2xl font-bold text-white">{activeSessions}</div>
          <div className="mt-1 text-xs text-red-300">
            {rateLimitBuckets.length} Rate-Limit-Buckets
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
          <h2 className="mb-3 text-sm font-semibold text-zinc-300">System-Verwaltung</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Link
              href="/system-admin/roles"
              className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 text-sm text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-white"
            >
              <ShieldIcon className="h-4 w-4" />
              Rollenverwaltung
            </Link>
            <Link
              href="/system-admin/permissions"
              className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 text-sm text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-white"
            >
              <LockIcon className="h-4 w-4" />
              Berechtigungen
            </Link>
            <Link
              href="/system-admin/security"
              className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 text-sm text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-white"
            >
              <AlertIcon className="h-4 w-4" />
              Sicherheit
            </Link>
            <Link
              href="/system-admin/audit"
              className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 text-sm text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-white"
            >
              <BookIcon className="h-4 w-4" />
              Audit-Protokoll
            </Link>
            <Link
              href="/system-admin/configuration"
              className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 text-sm text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-white"
            >
              <SettingsIcon className="h-4 w-4" />
              Konfiguration
            </Link>
            <Link
              href="/system-admin/infrastructure"
              className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 text-sm text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-white"
            >
              <DatabaseIcon className="h-4 w-4" />
              Infrastruktur
            </Link>
          </div>
        </section>

        <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
          <h2 className="mb-3 text-sm font-semibold text-zinc-300">Betriebsstatus</h2>
          <ul className="space-y-3 text-sm">
            <li className="flex items-start gap-2">
              <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span className="text-zinc-300">
                Datenbank erreichbar; Rollen werden bei jeder Anfrage neu aus PostgreSQL gelesen.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span className="text-zinc-300">
                {verified} von {users.length} Konten haben eine bestätigte E-Mail-Adresse.
              </span>
            </li>
            <li className="flex items-start gap-2">
              {smtpConfigured ? (
                <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              )}
              <span className="text-zinc-300">
                {smtpConfigured
                  ? 'SMTP ist konfiguriert. Der tatsächliche Versand ist damit noch nicht nachgewiesen.'
                  : 'SMTP ist nicht konfiguriert. E-Mail-Verifizierung und Passwort-Zurücksetzen können keine Nachrichten zustellen.'}
              </span>
            </li>
            <li className="flex items-start gap-2">
              <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <span className="text-zinc-300">
                Es muss immer mindestens ein Systemadministrator bestehen bleiben; die
                Herabstufung des letzten Kontos wird serverseitig abgelehnt.
              </span>
            </li>
          </ul>
          <p className="mt-4 flex items-center gap-2 text-xs text-zinc-500">
            <MailIcon className="h-4 w-4" />
            Bootstrap und Recovery laufen ausschließlich über die auditierte CLI, nie über HTTP.
          </p>
        </section>
      </div>
    </div>
  );
}
