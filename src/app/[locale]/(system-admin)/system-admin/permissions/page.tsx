import { requireSystemAdminSession } from '@/lib/server-auth';
import { PERMISSION_DEFINITIONS } from '@/lib/permissions';
import { LockIcon } from '@/components/ui/icons';
import Link from '@/i18n/navigation';

export const instant = false;

export default async function SystemAdminPermissionsPage() {
  await requireSystemAdminSession('roles.view');

  const protectedPermissions = PERMISSION_DEFINITIONS.filter((def) => def.protected);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-white">
          <LockIcon className="h-6 w-6 text-red-400" />
          Berechtigungen
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Vollständige Berechtigungsverwaltung inkl. geschützter System-Permissions
        </p>
      </div>

      <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
        <h2 className="mb-4 text-sm font-semibold text-zinc-300">Geschützte Permissions</h2>
        <ul className="space-y-2 text-sm text-zinc-400">
          {protectedPermissions.map((permission) => (
            <li key={permission.key}>
              • <code className="rounded bg-zinc-800 px-1.5 py-0.5 text-red-300">{permission.key}</code>{' '}
              – {permission.description}
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
        <h2 className="mb-4 text-sm font-semibold text-zinc-300">Aktionen</h2>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/admin/roles"
            className="rounded-lg bg-zinc-800 px-4 py-2 text-sm font-medium text-zinc-300 transition-colors hover:bg-zinc-700"
          >
            Rollen- und Berechtigungsmatrix öffnen
          </Link>
        </div>
      </section>
    </div>
  );
}
