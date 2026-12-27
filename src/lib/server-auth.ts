/**
 * Server-Side Authentication & Authorization Helpers
 *
 * Use these helpers in Server Components, Server Actions, and Route Handlers.
 *
 * The NextAuth JWT is only transport: it carries the opaque database session
 * id. Every call here re-validates that session against PostgreSQL, so:
 *   - revoked sessions stop working immediately,
 *   - expired sessions are rejected and cleaned up,
 *   - the role used for authorization is the current database value (never a
 *     client-supplied field and never a stale token claim).
 */
import { getServerSession } from 'next-auth';
import { connection } from 'next/server';
import { authOptions } from './auth';
import {
  UnauthorizedError,
  ForbiddenError,
  hasRole,
  validateDatabaseSessionById,
} from './auth-service';
import { isDeveloperOrSystemAdmin } from './roles';
import type { Role } from './validations';
import type { PermissionKey } from './permissions';
import { hasPermissionKey } from './permissions';
import { assertAnyPermission, assertPermission, getEffectivePermissions } from './permission-service';
import { recordPrivilegedActionDenied } from './audit-log';

export type ServerAuthUser = {
  id: string;
  email: string;
  name: string | null;
  role: Role;
  sessionId: string;
  emailVerified: Temporal.Instant | null;
};

export type ServerAuthSession = {
  user: ServerAuthUser;
  session: {
    id: string;
    expiresAt: Temporal.Instant;
  };
};

/**
 * Resolve the current session from the JWT cookie and the database.
 *
 * Returns null when there is no session or when the linked database session
 * is missing, expired or revoked.
 */
export async function getServerAuthSession(): Promise<ServerAuthSession | null> {
  // next-auth derives a CSRF token from crypto randomness on every session
  // read. That value is only valid at request time, so without this marker a
  // Cache Components prerender of an authenticated route fails with
  // "encountered the unstable value crypto.randomBytes while prerendering".
  await connection();

  const session = await getServerSession(authOptions);

  if (!session?.user?.id || !session.user.sessionId) {
    return null;
  }

  const validated = await validateDatabaseSessionById(session.user.sessionId);
  if (!validated || validated.user.id !== session.user.id) {
    return null;
  }

  return {
    user: {
      id: validated.user.id,
      email: validated.user.email,
      name: validated.user.name,
      role: validated.user.role,
      sessionId: validated.session.id,
      emailVerified: validated.user.emailVerified,
    },
    session: validated.session,
  };
}

/**
 * Require any authenticated user with a live database session.
 */
export async function requireUserSession(): Promise<ServerAuthUser> {
  const session = await getServerAuthSession();
  if (!session) {
    throw new UnauthorizedError(
      'Sie müssen angemeldet sein, um auf diesen Bereich zuzugreifen.',
    );
  }
  return session.user;
}

/**
 * Require a specific minimum role, resolved from the database.
 */
export async function requireRoleSession(requiredRole: Role): Promise<ServerAuthUser> {
  const user = await requireUserSession();
  if (!hasRole(user.role, requiredRole)) {
    await recordPrivilegedActionDenied({
      actorId: user.id,
      action: 'ROLE_ACCESS_DENIED',
      resourceType: 'dashboard',
      requestedAction: `role:${requiredRole}`,
      reason: 'insufficient_role',
      targetRole: requiredRole,
      extra: { actorRole: user.role },
    });
    throw new ForbiddenError(
      `Zugriff verweigert. Die Rolle "${requiredRole}" ist erforderlich (aktuelle Rolle: "${user.role}").`,
    );
  }
  return user;
}

/**
 * Require DEVELOPER or SYSTEM_ADMIN role for Developer Dashboard access.
 * ADMIN is explicitly NOT allowed in the Developer Dashboard.
 */
export async function requireDeveloperOrSystemAdminSession(): Promise<ServerAuthUser> {
  const user = await requireUserSession();
  if (!isDeveloperOrSystemAdmin(user.role)) {
    await recordPrivilegedActionDenied({
      actorId: user.id,
      action: 'ROLE_ACCESS_DENIED',
      resourceType: 'developer_dashboard',
      requestedAction: 'dashboard:developer',
      reason: 'role_not_allowed',
      extra: { actorRole: user.role },
    });
    throw new ForbiddenError(
      `Zugriff verweigert. Die Rolle DEVELOPER oder SYSTEM_ADMIN ist erforderlich (aktuelle Rolle: "${user.role}").`,
    );
  }
  return user;
}

/**
 * Central granular-permission guard for pages, route handlers and server
 * actions. The session and the effective permissions are always resolved from
 * PostgreSQL. `SYSTEM_ADMIN` implicitly holds every permission.
 */
export async function requirePermissionSession(
  permission: PermissionKey,
): Promise<ServerAuthUser> {
  const user = await requireUserSession();
  await assertPermission(user, permission);
  return user;
}

/** Requires any one of the given permissions. */
export async function requireAnyPermissionSession(
  permissions: readonly PermissionKey[],
): Promise<ServerAuthUser> {
  const user = await requireUserSession();
  await assertAnyPermission(user, permissions);
  return user;
}

/** True when the signed-in user holds the permission (for UI hints only). */
export async function sessionHasPermission(permission: PermissionKey): Promise<boolean> {
  const session = await getServerAuthSession();
  if (!session) {
    return false;
  }
  const effective = await getEffectivePermissions(session.user);
  return hasPermissionKey(effective, permission);
}

/**
 * Require DEVELOPER or SYSTEM_ADMIN role (never ADMIN). When a permission is
 * supplied, it is additionally enforced from the database (e.g. `developer.view`).
 */
export async function requireDeveloperSession(
  permission?: PermissionKey,
): Promise<ServerAuthUser> {
  const user = await requireDeveloperOrSystemAdminSession();
  if (permission) {
    await assertPermission(user, permission);
  }
  return user;
}

/**
 * Require Admin role. When a permission is supplied, it is additionally
 * enforced from the database (e.g. `users.view`).
 */
export async function requireAdminSession(
  permission?: PermissionKey,
): Promise<ServerAuthUser> {
  const user = await requireRoleSession('ADMIN');
  if (permission) {
    await assertPermission(user, permission);
  }
  return user;
}

/**
 * Require the exact SYSTEM_ADMIN role AND a concrete granular permission from
 * the database. Used by every /system-admin page so the role check alone is
 * never the only server-side gate.
 */
export async function requireSystemAdminSession(
  permission: PermissionKey,
): Promise<ServerAuthUser> {
  const user = await requireRoleSession('SYSTEM_ADMIN');
  await assertPermission(user, permission);
  return user;
}
