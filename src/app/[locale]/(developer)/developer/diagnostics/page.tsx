import { requireDeveloperOrSystemAdminSession } from '@/lib/server-auth';
import { db } from '@/lib/db';
import { formatDateTime } from '@/lib/format';
import { BugIcon, CheckIcon, AlertIcon } from '@/components/ui/icons';

export const instant = false;

/**
 * Developer-scoped diagnostics.
 *
 * Shows only the signed-in developer's own profile state, catalog counts by
 * workflow status, and their own recent audit actions (no IP addresses, no
 * user agents, no raw details, and no data belonging to other accounts).
 */
export default async function DeveloperDiagnosticsPage() {
  const user = await requireDeveloperOrSystemAdminSession();

  const [profile, auditLogs] = await Promise.all([
    db.orm.public.DeveloperProfile.where({ userId: user.id }).first(),
    db.orm.public.AuditLog.where({ userId: user.id })
      .orderBy((log) => log.createdAt.desc())
      .limit(15)
      .all(),
  ]);

  const [plugins, themes] = profile
    ? await Promise.all([
        db.orm.public.Plugin.where({ developerId: profile.id }).all(),
        db.orm.public.Theme.where({ developerId: profile.id }).all(),
      ])
    : [[], []];

  const allEntries = [...plugins, ...themes];
  const byStatus = {
    DRAFT: allEntries.filter((e) => e.status === 'DRAFT').length,
    PENDING_REVIEW: allEntries.filter((e) => e.status === 'PENDING_REVIEW').length,
    CHANGES_REQUESTED: allEntries.filter((e) => e.status === 'CHANGES_REQUESTED').length,
    APPROVED: allEntries.filter((e) => e.status === 'APPROVED').length,
    REJECTED: allEntries.filter((e) => e.status === 'REJECTED').length,
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-white">
          <BugIcon className="h-6 w-6 text-violet-400" />
          Diagnose
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Konto- und Katalogstatus für dein Entwicklerprofil (nur eigene Einträge).
        </p>
      </div>

      <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
        <h2 className="mb-3 text-sm font-semibold text-zinc-300">Profilstatus</h2>
        {profile ? (
          <div className="flex items-center gap-2 text-sm text-emerald-300">
            <CheckIcon className="h-4 w-4 shrink-0" />
            <span>Entwicklerprofil aktiv: {profile.displayName}</span>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-sm text-amber-300">
            <AlertIcon className="h-4 w-4 shrink-0" />
            <span>Noch kein Entwicklerprofil angelegt.</span>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
        <h2 className="mb-4 text-sm font-semibold text-zinc-300">
          Eigene Katalog-Einträge nach Status
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
            <div className="text-xs text-zinc-500">Entwurf</div>
            <div className="mt-1 text-xl font-bold text-white">{byStatus.DRAFT}</div>
          </div>
          <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
            <div className="text-xs text-zinc-500">In Prüfung</div>
            <div className="mt-1 text-xl font-bold text-white">{byStatus.PENDING_REVIEW}</div>
          </div>
          <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
            <div className="text-xs text-zinc-500">Änderungen offen</div>
            <div className="mt-1 text-xl font-bold text-amber-300">{byStatus.CHANGES_REQUESTED}</div>
          </div>
          <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
            <div className="text-xs text-zinc-500">Freigegeben</div>
            <div className="mt-1 text-xl font-bold text-emerald-300">{byStatus.APPROVED}</div>
          </div>
          <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
            <div className="text-xs text-zinc-500">Abgelehnt</div>
            <div className="mt-1 text-xl font-bold text-rose-300">{byStatus.REJECTED}</div>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
        <h2 className="mb-4 text-sm font-semibold text-zinc-300">
          Letzte eigene Aktivitäten
        </h2>
        {auditLogs.length === 0 ? (
          <p className="text-sm text-zinc-400">Keine eigenen Audit-Einträge vorhanden.</p>
        ) : (
          <ul className="divide-y divide-zinc-800 text-sm">
            {auditLogs.map((log) => (
              <li key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="font-mono text-xs text-zinc-200">{log.action}</span>
                <span className="text-xs text-zinc-500">
                  {formatDateTime(log.createdAt) ?? '—'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
        <h2 className="mb-2 text-sm font-semibold text-zinc-300">Einschränkung</h2>
        <p className="text-sm text-zinc-400">
          Zentrale Anwendungs-Fehlerlogs oder Tracing-Daten sind derzeit nicht an das
          Entwicklerportal angebunden. Es werden ausschließlich deine eigenen Katalog- und
          Aktivitätsdaten angezeigt.
        </p>
      </section>
    </div>
  );
}
