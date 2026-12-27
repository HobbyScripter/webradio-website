import { Fragment } from 'react';
import Link from '@/i18n/navigation';
import { requireAdminSession } from '@/lib/server-auth';
import { getPermissionMatrix, getEffectivePermissions } from '@/lib/permission-service';
import {
  PERMISSION_DEFINITIONS,
  PERMISSION_MODULE_LABELS,
  PERMISSION_MODULES,
  hasPermissionKey,
  isProtectedPermission,
  type PermissionKey,
  type PermissionModule,
} from '@/lib/permissions';
import { updateRolePermissionAction } from '@/app/[locale]/(admin)/admin/actions';
import { roleLabel } from '@/lib/roles';
import { getI18n } from '@/i18n/server';
import { ArrowLeftIcon, ShieldIcon } from '@/components/ui/icons';

// Session- and permission-guarded page: renders on demand.
export const instant = false;

const EDITABLE_ROLES = ['USER', 'DEVELOPER', 'ADMIN'] as const;
type EditableRole = (typeof EDITABLE_ROLES)[number];

const ROLE_HEADERS: Record<EditableRole | 'SYSTEM_ADMIN', string> = {
  USER: 'USER',
  DEVELOPER: 'DEVELOPER',
  ADMIN: 'ADMIN',
  SYSTEM_ADMIN: 'SYSTEM_ADMIN',
};

export default async function AdminRolesPage({
  searchParams,
}: {
  searchParams: Promise<{ updated?: string; error?: string }>;
}) {
  const query = await searchParams;
  const admin = await requireAdminSession('roles.view');
  const { t } = await getI18n();

  const [matrix, effective] = await Promise.all([
    getPermissionMatrix(),
    getEffectivePermissions(admin),
  ]);

  const canManage = hasPermissionKey(effective, 'roles.manage');
  const actorIsSystemAdmin = admin.role === 'SYSTEM_ADMIN';

  const grouped = new Map<PermissionModule, typeof PERMISSION_DEFINITIONS>();
  for (const moduleKey of PERMISSION_MODULES) {
    grouped.set(
      moduleKey,
      PERMISSION_DEFINITIONS.filter((definition) => definition.module === moduleKey),
    );
  }

  return (
    <div className="space-y-6">
      <Link
        href="/admin"
        className="inline-flex items-center gap-2 text-sm font-medium text-zinc-400 transition-colors hover:text-white"
      >
        <ArrowLeftIcon className="h-4 w-4" />
        Zurück zur Übersicht
      </Link>

      {query.error ? (
        <p
          role="alert"
          className="rounded-xl border border-rose-500/20 bg-rose-500/[0.06] px-4 py-3 text-sm text-rose-200"
        >
          {query.error}
        </p>
      ) : null}
      {query.updated ? (
        <p
          role="status"
          className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] px-4 py-3 text-sm text-emerald-200"
        >
          Berechtigungsbündel geändert und auditiert.
        </p>
      ) : null}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="rounded-lg bg-zinc-800 p-2 text-zinc-300">
            <ShieldIcon className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Rollen und Berechtigungen
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-zinc-400">
              Rollen bündeln Berechtigungen. SYSTEM_ADMIN hält immer alle Rechte und ist nicht
              veränderbar. Geschützte Berechtigungen dürfen nur von SYSTEM_ADMIN geändert werden.
              Änderungen werden auditiert und erfordern einen Grund.
            </p>
          </div>
        </div>
      </div>

      {!canManage ? (
        <p className="rounded-xl border border-zinc-800 bg-zinc-900/60 px-4 py-3 text-sm text-zinc-400">
          Du kannst die Matrix ansehen, aber nicht ändern (Berechtigung „roles.manage“ fehlt).
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900/40">
        <table className="w-full min-w-[980px] text-left text-sm">
          <thead>
            <tr className="border-b border-zinc-800 text-xs uppercase tracking-wide text-zinc-500">
              <th className="px-4 py-3 font-medium">Berechtigung</th>
              {EDITABLE_ROLES.map((role) => (
                <th key={role} className="px-3 py-3 font-medium">
                  {roleLabel(t, role)}
                </th>
              ))}
              <th className="px-3 py-3 font-medium">{ROLE_HEADERS.SYSTEM_ADMIN}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70">
            {PERMISSION_MODULES.map((moduleKey) => {
              const definitions = grouped.get(moduleKey) ?? [];
              return (
                <Fragment key={`module-${moduleKey}`}>
                  <tr className="bg-zinc-900/70">
                    <td
                      colSpan={EDITABLE_ROLES.length + 2}
                      className="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-rose-300"
                    >
                      {PERMISSION_MODULE_LABELS[moduleKey]}
                    </td>
                  </tr>
                  {definitions.map((definition) => {
                    const key = definition.key as PermissionKey;
                    const protectedPermission = isProtectedPermission(key);
                    return (
                      <tr key={key}>
                        <td className="px-4 py-2.5 align-top">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs text-zinc-200">{key}</span>
                            {protectedPermission ? (
                              <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                                geschützt
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-0.5 text-xs text-zinc-500">
                            {definition.description}
                          </div>
                        </td>
                        {EDITABLE_ROLES.map((role) => {
                          const granted = matrix[role].includes(key);
                          const locked =
                            !canManage || (protectedPermission && !actorIsSystemAdmin);
                          return (
                            <td key={`${key}-${role}`} className="px-3 py-2.5 align-top">
                              <div className="flex items-center gap-2 text-xs">
                                <span
                                  className={
                                    granted
                                      ? 'rounded bg-emerald-500/10 px-1.5 py-0.5 font-semibold text-emerald-300'
                                      : 'rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-500'
                                  }
                                >
                                  {granted ? 'erteilt' : '—'}
                                </span>
                              </div>
                              {!locked ? (
                                <form
                                  action={updateRolePermissionAction}
                                  className="mt-1.5 flex flex-col gap-1"
                                >
                                  <input type="hidden" name="role" value={role} />
                                  <input type="hidden" name="permissionKey" value={key} />
                                  <input
                                    type="hidden"
                                    name="granted"
                                    value={granted ? 'false' : 'true'}
                                  />
                                  <input
                                    aria-label={`Grund für ${key} bei ${role}`}
                                    name="reason"
                                    required
                                    minLength={3}
                                    maxLength={500}
                                    placeholder="Grund"
                                    className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-white"
                                  />
                                  <button
                                    type="submit"
                                    className={
                                      granted
                                        ? 'rounded border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-xs font-semibold text-rose-200 transition-colors hover:bg-rose-500/20'
                                        : 'rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/20'
                                    }
                                  >
                                    {granted ? 'Entziehen' : 'Erteilen'}
                                  </button>
                                </form>
                              ) : protectedPermission && !actorIsSystemAdmin ? (
                                <p className="mt-1 text-[10px] text-amber-300/80">
                                  nur SYSTEM_ADMIN
                                </p>
                              ) : null}
                            </td>
                          );
                        })}
                        <td className="px-3 py-2.5 align-top">
                          <span className="rounded bg-rose-500/10 px-1.5 py-0.5 text-xs font-semibold text-rose-300">
                            immer
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
