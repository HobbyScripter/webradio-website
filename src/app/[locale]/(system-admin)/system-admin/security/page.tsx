import { requireSystemAdminSession } from '@/lib/server-auth';
import { db } from '@/lib/db';
import { countAllActiveWebSessions } from '@/lib/account-sessions';
import { AlertIcon, ShieldIcon } from '@/components/ui/icons';
import { formatDateTime } from '@/lib/format';

export const instant = false;

export default async function SystemAdminSecurityPage() {
  await requireSystemAdminSession('system.audit.view');

  const [auditLogs, users, activeSessions] = await Promise.all([
    db.orm.public.AuditLog.orderBy((log) => log.createdAt.desc()).limit(20).all(),
    db.orm.public.User.all(),
    countAllActiveWebSessions(),
  ]);

  const PRIVILEGED_AUDIT_ACTIONS = new Set([
    'ADMIN_ROLE_CHANGED',
    'ROLE_PERMISSION_CHANGED',
    'USER_PERMISSION_CHANGED',
    'SYSTEM_ADMIN_BOOTSTRAPPED',
    'SYSTEM_ADMIN_RECOVERED',
    'ACCOUNT_SUSPENDED',
    'ACCOUNT_SUSPENSION_LIFTED',
    'DEVELOPER_GRANTED_UNVERIFIED_EMAIL',
  ]);

  const privilegedActions = auditLogs.filter((log) =>
    PRIVILEGED_AUDIT_ACTIONS.has(log.action),
  );

  return (
    <div className="space-y-8">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-white">
          <AlertIcon className="h-6 w-6" />
          Sicherheit
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Sicherheitsübersicht und privilegierte Aktionen
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-xl border border-red-900/50 bg-red-950/20 p-5">
          <ShieldIcon className="h-5 w-5 text-red-400" />
          <div className="mt-3 text-sm text-zinc-400">System-Admins</div>
          <div className="text-2xl font-bold text-white">
            {users.filter((u) => u.role === 'SYSTEM_ADMIN').length}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
          <AlertIcon className="h-5 w-5 text-amber-400" />
          <div className="mt-3 text-sm text-zinc-400">Aktive Sitzungen</div>
          <div className="text-2xl font-bold text-white">{activeSessions}</div>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
          <ShieldIcon className="h-5 w-5 text-zinc-400" />
          <div className="mt-3 text-sm text-zinc-400">Privilegierte Aktionen</div>
          <div className="text-2xl font-bold text-white">{privilegedActions.length}</div>
        </div>
      </div>

      <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
        <h2 className="mb-4 text-sm font-semibold text-zinc-300">Letzte privilegierte Aktionen</h2>
        {privilegedActions.length === 0 ? (
          <p className="text-sm text-zinc-400">Keine privilegierten Aktionen.</p>
        ) : (
          <ul className="divide-y divide-zinc-800 text-sm">
            {privilegedActions.map((log) => (
              <li key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="text-zinc-200">{log.action}</span>
                <span className="text-xs text-zinc-500">
                  {formatDateTime(log.createdAt) ?? '—'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
