/**
 * Server-side permission resolution and permission administration (Phase 2).
 *
 * All authorization decisions are resolved from PostgreSQL:
 *   - a SYSTEM_ADMIN always holds every catalog permission (never lockout-able),
 *   - every other role holds its role bundle (`RolePermission`) plus active
 *     `GRANT` overrides minus active `DENY` overrides (DENY wins),
 *   - expired overrides are ignored.
 *
 * Permission and role-bundle changes run in one transaction, lock the
 * privileged accounts (the same lock `changeUserRole` uses), re-check the
 * actor's effective permissions from the database and write exactly one
 * audit entry for every actual change. Audit details never contain secrets.
 */
import { db } from './db';
import {
  AuthError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from './auth-service';
import { lockPrivilegedUsers } from './privileged-locks';
import {
  PERMISSION_KEYS,
  canActorChangeRolePermission,
  canActorManageUserPermission,
  getPermissionDefinition,
  hasPermissionKey,
  isPermissionAllowedForRole,
  isPermissionKey,
  isProtectedPermission,
  isSystemAdminOnlyPermission,
  type PermissionEffect,
  type PermissionKey,
} from './permissions';
import { getEffectivePermissions, getEffectivePermissionsWithOrm } from './permission-resolver';
import { verifyReauthProofAgainstSession, type ReauthProof } from './reauth';
import { isAccountAccessible } from './roles';
import { recordPrivilegedActionDenied } from './audit-log';
import type { Role } from './validations';

export { getEffectivePermissions, getEffectivePermissionsWithOrm } from './permission-resolver';

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type PermissionActor = {
  id: string;
  role: Role;
  emailVerified: Temporal.Instant | null;
};

export type PermissionChangeMeta = {
  ipAddress?: string | null;
  userAgent?: string | null;
};

export type PermissionMatrix = Record<Role, PermissionKey[]>;

const ROLES: readonly Role[] = ['USER', 'DEVELOPER', 'ADMIN', 'SYSTEM_ADMIN'];

function requireReason(reason: string | null | undefined): string {
  const trimmed = (reason ?? '').trim();
  if (trimmed.length < 3 || trimmed.length > 500) {
    throw new AuthError(
      'Bitte einen Grund angeben (3 bis 500 Zeichen).',
      400,
      'VALIDATION_ERROR',
    );
  }
  return trimmed;
}

function requirePermissionKey(key: string): PermissionKey {
  if (!isPermissionKey(key)) {
    throw new AuthError('Unbekannte Berechtigung.', 400, 'VALIDATION_ERROR');
  }
  return key;
}

function permissionKeyMap(rows: readonly { id: string; key: string }[]) {
  return new Map(rows.map((row) => [row.id, row.key as string]));
}

export async function hasPermission(
  user: { id: string; role: Role },
  permission: PermissionKey,
): Promise<boolean> {
  const effective = await getEffectivePermissions(user);
  return hasPermissionKey(effective, permission);
}

/** Throws `ForbiddenError` when the user does not hold the permission. */
export async function assertPermission(
  user: { id: string; role: Role },
  permission: PermissionKey,
): Promise<void> {
  if (!(await hasPermission(user, permission))) {
    await recordPrivilegedActionDenied({
      actorId: user.id,
      action: 'PERMISSION_DENIED',
      resourceType: permission.split('.')[0] || 'permission',
      requestedAction: `permission:${permission}`,
      reason: 'missing_permission',
      permissionKey: permission,
      extra: { actorRole: user.role },
    });
    throw new ForbiddenError(
      'Zugriff verweigert. Die erforderliche Berechtigung fehlt.',
    );
  }
}

/** Throws `ForbiddenError` when the user holds none of the permissions. */
export async function assertAnyPermission(
  user: { id: string; role: Role },
  permissions: readonly PermissionKey[],
): Promise<void> {
  const effective = await getEffectivePermissions(user);
  if (!permissions.some((permission) => hasPermissionKey(effective, permission))) {
    await recordPrivilegedActionDenied({
      actorId: user.id,
      action: 'PERMISSION_DENIED',
      resourceType: permissions[0]?.split('.')[0] || 'permission',
      requestedAction: `any_permission:${permissions.join(',')}`,
      reason: 'missing_permission',
      permissionKey: permissions.join(','),
      extra: { actorRole: user.role, requiredPermissions: permissions },
    });
    throw new ForbiddenError(
      'Zugriff verweigert. Die erforderliche Berechtigung fehlt.',
    );
  }
}

/** Role bundles for the administration UI. SYSTEM_ADMIN always shows all. */
export async function getPermissionMatrix(): Promise<PermissionMatrix> {
  const rows = await db.orm.public.RolePermission.all();
  const permissions = await db.orm.public.Permission.all();
  const keyById = permissionKeyMap(permissions);

  const matrix = {} as PermissionMatrix;
  for (const role of ROLES) {
    if (role === 'SYSTEM_ADMIN') {
      matrix[role] = [...PERMISSION_KEYS];
      continue;
    }
    const keys = rows
      .filter((row) => row.role === role)
      .map((row) => keyById.get(row.permissionId))
      .filter((key): key is string => Boolean(key))
      .filter(isPermissionKey)
      // Role-forbidden legacy rows are never presented as active permissions.
      .filter((key) => isPermissionAllowedForRole(role, key));
    matrix[role] = keys;
  }
  return matrix;
}

export type UserPermissionOverrideView = {
  id: string;
  permissionKey: PermissionKey;
  effect: PermissionEffect;
  reason: string | null;
  grantedById: string | null;
  expiresAt: Temporal.Instant | null;
  createdAt: Temporal.Instant;
};

export async function listUserPermissionOverrides(
  userId: string,
): Promise<UserPermissionOverrideView[]> {
  const [overrides, permissions] = await Promise.all([
    db.orm.public.UserPermissionOverride.where({ userId }).all(),
    db.orm.public.Permission.all(),
  ]);
  const keyById = permissionKeyMap(permissions);
  const result: UserPermissionOverrideView[] = [];
  for (const row of overrides) {
    const key = keyById.get(row.permissionId);
    if (key && isPermissionKey(key)) {
      result.push({
        id: row.id,
        permissionKey: key,
        effect: row.effect as PermissionEffect,
        reason: row.reason,
        grantedById: row.grantedById,
        expiresAt: row.expiresAt,
        createdAt: row.createdAt,
      });
    }
  }
  return result.sort((a, b) => a.permissionKey.localeCompare(b.permissionKey));
}

async function requireVerifiedActor(
  tx: Transaction,
  actorId: string,
): Promise<PermissionActor> {
  const actor = await tx.orm.public.User.first({ id: actorId });
  if (!actor) {
    throw new UnauthorizedError();
  }
  if (actor.emailVerified === null) {
    throw new ForbiddenError(
      'Berechtigungsänderungen erfordern eine verifizierte E-Mail-Adresse.',
    );
  }
  if (!isAccountAccessible(actor.status, actor.suspendedUntil)) {
    throw new ForbiddenError(
      'Ein gesperrtes Konto kann keine Berechtigungen ändern.',
    );
  }
  return {
    id: actor.id,
    role: actor.role as Role,
    emailVerified: actor.emailVerified,
  };
}

export type SetRolePermissionInput = {
  actorId: string;
  role: Role;
  permissionKey: string;
  granted: boolean;
  reason: string;
  reauth?: ReauthProof;
} & PermissionChangeMeta;

export type PermissionChangeResult = {
  changed: boolean;
  role?: Role;
  targetUserId?: string;
  permissionKey: PermissionKey;
  granted?: boolean;
  effect?: PermissionEffect | 'NONE';
};

/**
 * Grant or revoke one permission in a role bundle.
 *
 * SYSTEM_ADMIN is immutable (implicitly all permissions). Protected
 * permissions (e.g. `roles.manage`, `system.settings.manage`) can only be
 * changed by a SYSTEM_ADMIN. A normal ADMIN can manage non-protected
 * permissions, but never SYSTEM_ADMIN accounts.
 */
async function setRolePermissionInternal(
  input: SetRolePermissionInput,
): Promise<PermissionChangeResult> {
  const permissionKey = requirePermissionKey(input.permissionKey);
  const definition = getPermissionDefinition(permissionKey);
  if (!definition) {
    throw new AuthError('Unbekannte Berechtigung.', 400, 'VALIDATION_ERROR');
  }
  const reason = requireReason(input.reason);

  if (!ROLES.includes(input.role)) {
    throw new AuthError('Unbekannte Rolle.', 400, 'VALIDATION_ERROR');
  }
  if (input.role === 'SYSTEM_ADMIN') {
    throw new ForbiddenError(
      'Die Berechtigungen von Systemadministratoren sind unveränderlich.',
      'SYSTEM_ADMIN_IMMUTABLE',
    );
  }

  return db.transaction(async (tx) => {
    // Serialises permission changes with role changes and suspensions.
    await lockPrivilegedUsers(tx);

    const actor = await requireVerifiedActor(tx, input.actorId);
    const actorPermissions = await getEffectivePermissionsWithOrm(tx.orm, {
      id: actor.id,
      role: actor.role,
    });

    if (actor.role === 'SYSTEM_ADMIN') {
      if (!hasPermissionKey(actorPermissions, 'roles.manage')) {
        throw new ForbiddenError(
          'Für Änderungen an Berechtigungsbündeln ist die Berechtigung „roles.manage“ erforderlich.',
          'MISSING_PERMISSION',
        );
      }
    } else {
      if (actor.role !== 'ADMIN' || input.role === 'ADMIN') {
        throw new ForbiddenError(
          'Nur ein Systemadministrator darf das Administrator-Bündel ändern.',
          'PRIVILEGED_TARGET',
        );
      }
      const required: PermissionKey = input.granted ? 'roles.assign' : 'roles.revoke';
      if (!hasPermissionKey(actorPermissions, required)) {
        throw new ForbiddenError(
          `Für diese Änderung ist die Berechtigung „${required}“ erforderlich.`,
          'MISSING_PERMISSION',
        );
      }
      if (!isPermissionAllowedForRole(input.role, permissionKey)) {
        throw new ForbiddenError(
          'Diese Berechtigung ist für die Zielrolle nicht zulässig.',
          'FORBIDDEN_PERMISSION',
        );
      }
      if (isProtectedPermission(permissionKey) || isSystemAdminOnlyPermission(permissionKey)) {
        throw new ForbiddenError(
          'Geschützte Systemberechtigungen dürfen nur von Systemadministratoren geändert werden.',
          'PROTECTED_PERMISSION',
        );
      }
      if (
        !canActorChangeRolePermission({
          actorRole: actor.role,
          actorPermissions,
          targetRole: input.role,
          permissionKey,
        })
      ) {
        throw new ForbiddenError(
          'Berechtigungen dürfen nur vergeben werden, wenn der eigene Account sie besitzt.',
          'MISSING_PERMISSION',
        );
      }
    }

    if (!isPermissionAllowedForRole(input.role, permissionKey)) {
      throw new ForbiddenError(
        'Diese Berechtigung ist für die Zielrolle nicht zulässig.',
        'FORBIDDEN_PERMISSION',
      );
    }

    const permission = await tx.orm.public.Permission.first({ key: permissionKey });
    if (!permission) {
      throw new NotFoundError('Berechtigung nicht gefunden.');
    }

    const existing = await tx.orm.public.RolePermission.where({
      role: input.role,
      permissionId: permission.id,
    }).first();

    if (input.granted && existing) {
      return { changed: false, role: input.role, permissionKey, granted: true };
    }
    if (!input.granted && !existing) {
      return { changed: false, role: input.role, permissionKey, granted: false };
    }

    const reauthSession = input.reauth?.sessionId
      ? await tx.orm.public.Session.first({ id: input.reauth.sessionId })
      : null;
    if (
      !verifyReauthProofAgainstSession(input.reauth, reauthSession, { userId: actor.id }).valid
    ) {
      throw new ForbiddenError(
        'Für Berechtigungsänderungen ist eine erneute Bestätigung deines Passworts erforderlich.',
        'REAUTH_REQUIRED',
      );
    }

    if (input.granted) {
      await tx.orm.public.RolePermission.create({
        role: input.role,
        permissionId: permission.id,
      });
    } else if (existing) {
      await tx.orm.public.RolePermission.where({ id: existing.id }).delete();
    }

    await tx.orm.public.AuditLog.create({
      userId: actor.id,
      action: 'ROLE_PERMISSION_CHANGED',
      details: JSON.stringify({
        targetRole: input.role,
        actorRole: actor.role,
        permissionKey,
        granted: input.granted,
        previousGranted: !input.granted,
        reason,
        reauthVerified: true,
      }),
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
    });

    return { changed: true, role: input.role, permissionKey, granted: input.granted };
  });
}

export async function setRolePermission(
  input: SetRolePermissionInput,
): Promise<PermissionChangeResult> {
  try {
    return await setRolePermissionInternal(input);
  } catch (error) {
    if (error instanceof ForbiddenError) {
      await recordPrivilegedActionDenied({
        actorId: input.actorId,
        action: 'ROLE_PERMISSION_CHANGE_DENIED',
        resourceType: 'role_permission',
        requestedAction: 'set_role_permission',
        reason: error.code,
        targetRole: input.role,
        permissionKey: input.permissionKey,
        extra: { granted: input.granted },
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      });
    }
    throw error;
  }
}

export type SetUserPermissionOverrideInput = {
  actorId: string;
  targetUserId: string;
  permissionKey: string;
  effect: PermissionEffect | 'NONE';
  reason: string;
  expiresAt?: Temporal.Instant | null;
  reauth?: ReauthProof;
} & PermissionChangeMeta;

/**
 * Create, change or remove a per-user override (GRANT / DENY / NONE).
 *
 * Users can never change their own permissions. Overrides cannot target
 * SYSTEM_ADMIN accounts; protected permissions require a SYSTEM_ADMIN actor.
 */
async function setUserPermissionOverrideInternal(
  input: SetUserPermissionOverrideInput,
): Promise<PermissionChangeResult> {
  const permissionKey = requirePermissionKey(input.permissionKey);
  const reason = requireReason(input.reason);

  if (!['GRANT', 'DENY', 'NONE'].includes(input.effect)) {
    throw new AuthError('Unbekannte Wirkung.', 400, 'VALIDATION_ERROR');
  }
  if (input.actorId === input.targetUserId) {
    throw new ForbiddenError('Eigene Berechtigungen können nicht geändert werden.');
  }
  const expiresAt = input.expiresAt ?? null;
  if (expiresAt && Temporal.Instant.compare(expiresAt, Temporal.Now.instant()) <= 0) {
    throw new AuthError('Das Ablaufdatum muss in der Zukunft liegen.', 400, 'VALIDATION_ERROR');
  }

  return db.transaction(async (tx) => {
    const privileged = await lockPrivilegedUsers(tx);

    const actor = await requireVerifiedActor(tx, input.actorId);
    const actorPermissions = await getEffectivePermissionsWithOrm(tx.orm, {
      id: actor.id,
      role: actor.role,
    });
    const required: PermissionKey =
      input.effect === 'DENY' || input.effect === 'NONE' ? 'roles.revoke' : 'roles.assign';
    if (!hasPermissionKey(actorPermissions, required)) {
      throw new ForbiddenError(
        `Für diese Änderung ist die Berechtigung „${required}“ erforderlich.`,
        'MISSING_PERMISSION',
      );
    }

    const target =
      privileged.find((user) => user.id === input.targetUserId) ??
      (await tx.orm.public.User.first({ id: input.targetUserId }));
    if (!target) {
      throw new NotFoundError('Benutzerkonto nicht gefunden.');
    }
    const targetRole = target.role as Role;
    if (targetRole === 'SYSTEM_ADMIN') {
      throw new ForbiddenError(
        'Berechtigungen von Systemadministratoren können nicht geändert werden.',
        'SYSTEM_ADMIN_IMMUTABLE',
      );
    }
    if (actor.role !== 'SYSTEM_ADMIN' && targetRole === 'ADMIN') {
      throw new ForbiddenError(
        'Nur ein Systemadministrator darf Berechtigungen von Administrator-Konten ändern.',
        'PRIVILEGED_TARGET',
      );
    }

    if (input.effect === 'GRANT' && !isPermissionAllowedForRole(targetRole, permissionKey)) {
      throw new ForbiddenError(
        'Diese Berechtigung ist für die Zielrolle nicht zulässig.',
        'FORBIDDEN_PERMISSION',
      );
    }
    if (
      !canActorManageUserPermission({
        actorRole: actor.role,
        actorPermissions,
        targetRole,
        permissionKey,
        effect: input.effect,
      })
    ) {
      if (isProtectedPermission(permissionKey) || isSystemAdminOnlyPermission(permissionKey)) {
        throw new ForbiddenError(
          'Geschützte Systemberechtigungen dürfen nur von Systemadministratoren geändert werden.',
          'PROTECTED_PERMISSION',
        );
      }
      throw new ForbiddenError(
        'Berechtigungen dürfen nur vergeben werden, wenn der eigene Account sie besitzt und sie für die Zielrolle zulässig sind.',
        'MISSING_PERMISSION',
      );
    }

    const permission = await tx.orm.public.Permission.first({ key: permissionKey });
    if (!permission) {
      throw new NotFoundError('Berechtigung nicht gefunden.');
    }

    const existing = await tx.orm.public.UserPermissionOverride.where({
      userId: target.id,
      permissionId: permission.id,
    }).first();
    const previousEffect: PermissionEffect | null = existing
      ? (existing.effect as PermissionEffect)
      : null;

    if (input.effect === 'NONE') {
      if (!existing) {
        return { changed: false, targetUserId: target.id, permissionKey, effect: 'NONE' };
      }
    } else {
      const sameExpiry =
        (existing?.expiresAt ?? null) === null && expiresAt === null
          ? true
          : existing?.expiresAt && expiresAt
            ? Temporal.Instant.compare(existing.expiresAt, expiresAt) === 0
            : false;

      if (existing && existing.effect === input.effect && sameExpiry) {
        return {
          changed: false,
          targetUserId: target.id,
          permissionKey,
          effect: input.effect,
        };
      }
    }

    const reauthSession = input.reauth?.sessionId
      ? await tx.orm.public.Session.first({ id: input.reauth.sessionId })
      : null;
    if (
      !verifyReauthProofAgainstSession(input.reauth, reauthSession, { userId: actor.id }).valid
    ) {
      throw new ForbiddenError(
        'Für Berechtigungsänderungen ist eine erneute Bestätigung deines Passworts erforderlich.',
        'REAUTH_REQUIRED',
      );
    }

    if (input.effect === 'NONE') {
      if (existing) {
        await tx.orm.public.UserPermissionOverride.where({ id: existing.id }).delete();
      }
    } else if (existing) {
      await tx.orm.public.UserPermissionOverride.where({ id: existing.id }).update({
        effect: input.effect,
        reason,
        grantedById: actor.id,
        expiresAt,
      });
    } else {
      await tx.orm.public.UserPermissionOverride.create({
        userId: target.id,
        permissionId: permission.id,
        effect: input.effect,
        reason,
        grantedById: actor.id,
        expiresAt,
      });
    }

    await tx.orm.public.AuditLog.create({
      userId: actor.id,
      action: 'USER_PERMISSION_CHANGED',
      details: JSON.stringify({
        targetUserId: target.id,
        targetRole,
        actorRole: actor.role,
        permissionKey,
        effect: input.effect,
        previousEffect,
        reason,
        expiresAt: expiresAt ? expiresAt.toString() : null,
        reauthVerified: true,
      }),
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
    });

    return {
      changed: true,
      targetUserId: target.id,
      permissionKey,
      effect: input.effect,
    };
  });
}

export async function setUserPermissionOverride(
  input: SetUserPermissionOverrideInput,
): Promise<PermissionChangeResult> {
  try {
    return await setUserPermissionOverrideInternal(input);
  } catch (error) {
    if (error instanceof ForbiddenError) {
      await recordPrivilegedActionDenied({
        actorId: input.actorId,
        action: 'USER_PERMISSION_CHANGE_DENIED',
        resourceType: 'user_permission',
        requestedAction: 'set_user_permission_override',
        reason: error.code,
        targetId: input.targetUserId,
        permissionKey: input.permissionKey,
        extra: { effect: input.effect },
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      });
    }
    throw error;
  }
}
