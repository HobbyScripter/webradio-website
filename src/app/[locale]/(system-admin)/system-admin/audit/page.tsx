import { requireSystemAdminSession } from '@/lib/server-auth';
import { db } from '@/lib/db';
import { BookIcon } from '@/components/ui/icons';
import { formatDateTime } from '@/lib/format';

export const instant = false;

export default async function SystemAdminAuditPage() {
  await requireSystemAdminSession('system.audit.view');

  const auditLogs = await db.orm.public.AuditLog.orderBy((log) => log.createdAt.desc()).limit(50).all();

  return (
    <div className="space-y-8">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-white">
          <BookIcon className="h-6 w-6" />
          Audit-Protokoll
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Vollständiges Audit-Protokoll für SYSTEM_ADMIN
        </p>
      </div>

      <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
        <h2 className="mb-4 text-sm font-semibold text-zinc-300">Letzte 50 Einträge</h2>
        {auditLogs.length === 0 ? (
          <p className="text-sm text-zinc-400">Keine Audit-Einträge vorhanden.</p>
        ) : (
          <ul className="divide-y divide-zinc-800 text-sm">
            {auditLogs.map((log) => (
              <li key={log.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
                <div className="flex-1 min-w-0">
                  <span className="text-zinc-200 block">{log.action}</span>
                  {log.details && (
                    <span className="text-xs text-zinc-500 block mt-1">{log.details.slice(0, 100)}...</span>
                  )}
                </div>
                <span className="text-xs text-zinc-500 whitespace-nowrap">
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
