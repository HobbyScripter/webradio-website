/**
 * Effective-permission resolution alone, with no dependency on auth-service.
 *
 * Split out so auth-service, account-suspension and permission-service can all
 * resolve the actor's effective permissions inside their own transaction
 * without creating an import cycle.
 */
import { db } from './db';
import {
  PERMISSION_KEYS,
  isPermissionKey,
  resolveEffectivePermissions,
  type PermissionEffect,
  type PermissionKey,
  type PermissionOverride,
} from './permissions';
import type { Role } from './validations';

export type PermissionOrm = typeof db.orm;

function permissionKeyMap(rows: readonly { id: string; key: string }[]) {
  return new Map(rows.map((row) => [row.id, row.key as string]));
}

async function resolveEffectivePermissionsWith(
  orm: PermissionOrm,
  userId: string,
  role: Role,
  now: Temporal.Instant = Temporal.Now.instant(),
): Promise<Set<PermissionKey>> {
  if (role === 'SYSTEM_ADMIN') {
    return new Set(PERMISSION_KEYS);
  }

  const permissions = await orm.public.Permission.all();
  const keyById = permissionKeyMap(permissions);

  const roleRows = await orm.public.RolePermission.where({ role }).all();
  const rolePermissions: PermissionKey[] = [];
  for (const row of roleRows) {
    const key = keyById.get(row.permissionId);
    if (key && isPermissionKey(key)) {
      rolePermissions.push(key);
    }
  }

  const overrideRows = await orm.public.UserPermissionOverride.where({ userId }).all();
  const overrides: PermissionOverride[] = [];
  for (const row of overrideRows) {
    const key = keyById.get(row.permissionId);
    if (key && isPermissionKey(key)) {
      overrides.push({
        key,
        effect: row.effect as PermissionEffect,
        expiresAt: row.expiresAt ?? null,
      });
    }
  }

  return resolveEffectivePermissions({
    role,
    rolePermissions,
    overrides,
    now,
  });
}

/** Effective permissions using an explicit ORM/transaction client. */
export async function getEffectivePermissionsWithOrm(
  orm: PermissionOrm,
  user: { id: string; role: Role },
): Promise<Set<PermissionKey>> {
  return resolveEffectivePermissionsWith(orm, user.id, user.role);
}

/** Effective permissions of a live user (from PostgreSQL). */
export async function getEffectivePermissions(user: {
  id: string;
  role: Role;
}): Promise<Set<PermissionKey>> {
  return resolveEffectivePermissionsWith(db.orm, user.id, user.role);
}
