import { requireSystemAdminSession } from '@/lib/server-auth';
import { db } from '@/lib/db';
import { ShieldIcon, UserIcon } from '@/components/ui/icons';
import Link from '@/i18n/navigation';

export const instant = false;

export default async function SystemAdminRolesPage() {
  await requireSystemAdminSession('roles.view');

  const [users, rolePermissions] = await Promise.all([
    db.orm.public.User.all(),
    db.orm.public.RolePermission.all(),
  ]);

  const roleCounts = {
    USER: users.filter((u) => u.role === 'USER').length,
    DEVELOPER: users.filter((u) => u.role === 'DEVELOPER').length,
    ADMIN: users.filter((u) => u.role === 'ADMIN').length,
    SYSTEM_ADMIN: users.filter((u) => u.role === 'SYSTEM_ADMIN').length,
  };

  const permissionCounts = {
    USER: rolePermissions.filter((rp) => rp.role === 'USER').length,
    DEVELOPER: rolePermissions.filter((rp) => rp.role === 'DEVELOPER').length,
    ADMIN: rolePermissions.filter((rp) => rp.role === 'ADMIN').length,
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-white">
          <ShieldIcon className="h-6 w-6 text-red-400" />
          Rollenverwaltung
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Erweiterte Rollenverwaltung mit SYSTEM_ADMIN-Zugriff
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
          <UserIcon className="h-5 w-5 text-zinc-400" />
          <div className="mt-3 text-sm text-zinc-400">USER</div>
          <div className="text-2xl font-bold text-white">{roleCounts.USER}</div>
          <div className="mt-1 text-xs text-zinc-500">{permissionCounts.USER} Berechtigungen</div>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
          <UserIcon className="h-5 w-5 text-violet-400" />
          <div className="mt-3 text-sm text-zinc-400">DEVELOPER</div>
          <div className="text-2xl font-bold text-white">{roleCounts.DEVELOPER}</div>
          <div className="mt-1 text-xs text-zinc-500">{permissionCounts.DEVELOPER} Berechtigungen</div>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
          <UserIcon className="h-5 w-5 text-rose-400" />
          <div className="mt-3 text-sm text-zinc-400">ADMIN</div>
          <div className="text-2xl font-bold text-white">{roleCounts.ADMIN}</div>
          <div className="mt-1 text-xs text-zinc-500">{permissionCounts.ADMIN} Berechtigungen</div>
        </div>
        <div className="rounded-xl border border-red-900/50 bg-red-950/20 p-5">
          <ShieldIcon className="h-5 w-5 text-red-400" />
          <div className="mt-3 text-sm text-zinc-400">SYSTEM_ADMIN</div>
          <div className="text-2xl font-bold text-white">{roleCounts.SYSTEM_ADMIN}</div>
          <div className="mt-1 text-xs text-red-300">alle Berechtigungen</div>
        </div>
      </div>

      <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
        <h2 className="mb-4 text-sm font-semibold text-zinc-300">Hinweise</h2>
        <ul className="space-y-2 text-sm text-zinc-400">
          <li>• SYSTEM_ADMIN kann nur über den auditierten CLI-Bootstrap/Recovery-Weg vergeben werden</li>
          <li>• Der letzte SYSTEM_ADMIN darf nicht entfernt werden</li>
          <li>• Rollenänderungen werden im Audit-Protokoll protokolliert</li>
          <li>• Normale Administratoren können ihre eigene Rolle nicht ändern</li>
        </ul>
      </section>

      <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
        <h2 className="mb-4 text-sm font-semibold text-zinc-300">Aktionen</h2>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/admin/roles"
            className="rounded-lg bg-zinc-800 px-4 py-2 text-sm font-medium text-zinc-300 transition-colors hover:bg-zinc-700"
          >
            Normale Rollenverwaltung
          </Link>
        </div>
      </section>
    </div>
  );
}
