/**
 * @jest-environment node
 *
 * Real PostgreSQL regression tests for:
 *   - protection of the last active ADMIN / SYSTEM_ADMIN,
 *   - concurrent role changes and suspensions (row-lock serialisation),
 *   - audit rows for rejected privileged actions (no secrets / free text).
 *
 * Runs only against a disposable loopback `_test` database.
 */
import { db } from '../db';
import {
  AuthError,
  ForbiddenError,
  changeUserRole,
  ensureTestDatabase,
  hashPassword,
} from '../auth-service';
import { suspendAccount } from '../account-suspension';
import { assertPermission, setRolePermission } from '../permission-service';
import type { Role } from '../validations';

const RUN = `roleprotect_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
const PASSWORD = 'RoleProtection2026!';
const REASON = 'Testgrund fuer Rollenschutz und Sperrschutz';
let passwordHash = '';

async function createUser(role: Role, label: string, status: 'ACTIVE' | 'SUSPENDED' = 'ACTIVE') {
  const user = await db.orm.public.User.create({
    email: `${label}_${RUN}@webradio.test`,
    passwordHash,
    role,
    emailVerified: Temporal.Now.instant(),
    name: label,
    status,
  });
  return user.id;
}

async function activeUsers(role: Role) {
  return db.orm.public.User.where({ role }).all().then((rows) =>
    rows.filter((user) => user.status === 'ACTIVE'),
  );
}

async function resetDatabase() {
  await db.orm.public.Session.where({}).deleteAll();
  await db.orm.public.AuditLog.where({}).deleteAll();
  await db.orm.public.User.where({}).deleteAll();
}

beforeAll(async () => {
  ensureTestDatabase();
  passwordHash = await hashPassword(PASSWORD);
});

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await resetDatabase();
  await db.close();
});

describe('last administrator protection', () => {
  it('refuses to demote or suspend the last active ADMIN even when a suspended ADMIN exists', async () => {
    const systemAdminId = await createUser('SYSTEM_ADMIN', 'sysadmin-lastadmin');
    const activeAdminId = await createUser('ADMIN', 'admin-active');
    const suspendedAdminId = await createUser('ADMIN', 'admin-suspended', 'SUSPENDED');

    await expect(
      changeUserRole({
        actorId: systemAdminId,
        targetUserId: activeAdminId,
        newRole: 'USER',
      }),
    ).rejects.toMatchObject({ code: 'LAST_ADMIN' });

    await expect(
      suspendAccount({
        actorId: systemAdminId,
        targetUserId: activeAdminId,
        reason: REASON,
      }),
    ).rejects.toMatchObject({ code: 'LAST_ADMIN' });

    expect((await db.orm.public.User.first({ id: activeAdminId }))?.role).toBe('ADMIN');
    expect((await activeUsers('ADMIN')).map((user) => user.id)).toEqual([activeAdminId]);
    expect((await db.orm.public.User.first({ id: suspendedAdminId }))?.role).toBe('ADMIN');
  });

  it('does not count a suspended ADMIN as a usable replacement for the last active ADMIN', async () => {
    const systemAdminId = await createUser('SYSTEM_ADMIN', 'sysadmin-lastadmin2');
    const activeAdminId = await createUser('ADMIN', 'admin-active2');
    await createUser('ADMIN', 'admin-suspended2', 'SUSPENDED');

    await expect(
      changeUserRole({
        actorId: systemAdminId,
        targetUserId: activeAdminId,
        newRole: 'USER',
      }),
    ).rejects.toMatchObject({ code: 'LAST_ADMIN' });
    expect(await activeUsers('ADMIN')).toHaveLength(1);
  });
});

describe('last SYSTEM_ADMIN protection', () => {
  it('a suspended SYSTEM_ADMIN cannot demote the last active SYSTEM_ADMIN', async () => {
    const activeSystemAdminId = await createUser('SYSTEM_ADMIN', 'sys-active');
    const suspendedSystemAdminId = await createUser('SYSTEM_ADMIN', 'sys-suspended');

    await suspendAccount({
      actorId: activeSystemAdminId,
      targetUserId: suspendedSystemAdminId,
      reason: REASON,
    });

    // Simulates an already running request from the account that was just
    // suspended. Before the hardening this could leave zero usable SYSTEM_ADMIN.
    await expect(
      changeUserRole({
        actorId: suspendedSystemAdminId,
        targetUserId: activeSystemAdminId,
        newRole: 'ADMIN',
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    expect((await db.orm.public.User.first({ id: activeSystemAdminId }))?.role).toBe('SYSTEM_ADMIN');
    expect((await activeUsers('SYSTEM_ADMIN')).map((user) => user.id)).toEqual([
      activeSystemAdminId,
    ]);
  });

  it('serialises concurrent suspension and demotion without leaving zero usable SYSTEM_ADMINs', async () => {
    const firstId = await createUser('SYSTEM_ADMIN', 'sys-concurrent-a');
    const secondId = await createUser('SYSTEM_ADMIN', 'sys-concurrent-b');

    const results = await Promise.allSettled([
      suspendAccount({
        actorId: secondId,
        targetUserId: firstId,
        reason: 'Parallele Sperre des ersten Systemadministrators.',
      }),
      changeUserRole({
        actorId: firstId,
        targetUserId: secondId,
        newRole: 'ADMIN',
      }),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect(await activeUsers('SYSTEM_ADMIN')).toHaveLength(1);
  });

  it('serialises reciprocal demotions and records the rejected role change', async () => {
    const firstId = await createUser('SYSTEM_ADMIN', 'sys-reciprocal-a');
    const secondId = await createUser('SYSTEM_ADMIN', 'sys-reciprocal-b');

    const results = await Promise.allSettled([
      changeUserRole({ actorId: firstId, targetUserId: secondId, newRole: 'ADMIN' }),
      changeUserRole({ actorId: secondId, targetUserId: firstId, newRole: 'ADMIN' }),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect(await activeUsers('SYSTEM_ADMIN')).toHaveLength(1);

    const denied = await db.orm.public.AuditLog.where({ action: 'ROLE_CHANGE_DENIED' }).all();
    expect(denied.length).toBeGreaterThanOrEqual(1);
    const details = JSON.parse(denied[0]!.details ?? '{}');
    expect(details).toMatchObject({
      resourceType: 'user_role',
      requestedAction: 'change_user_role',
      result: 'denied',
      reason: 'FORBIDDEN',
    });
    expect(details).not.toHaveProperty('reasonText');
  });
});

describe('concurrent ADMIN suspensions', () => {
  it('never suspends both of the last active ADMINs at once', async () => {
    const firstId = await createUser('ADMIN', 'admin-concurrent-a');
    const secondId = await createUser('ADMIN', 'admin-concurrent-b');

    const results = await Promise.allSettled([
      suspendAccount({
        actorId: firstId,
        targetUserId: secondId,
        reason: 'Parallele Sperre des zweiten Administrators.',
      }),
      suspendAccount({
        actorId: secondId,
        targetUserId: firstId,
        reason: 'Parallele Sperre des ersten Administrators.',
      }),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect(await activeUsers('ADMIN')).toHaveLength(1);
  });
});

describe('audit logging of rejected privileged actions', () => {
  it('logs a protected permission change attempt without the free-text reason', async () => {
    const adminId = await createUser('ADMIN', 'admin-audit-perm');
    const secretReason = 'SECRET_FREE_TEXT_SHOULD_NOT_BE_LOGGED';

    await expect(
      setRolePermission({
        actorId: adminId,
        role: 'DEVELOPER',
        permissionKey: 'roles.manage',
        granted: true,
        reason: secretReason,
        ipAddress: '127.0.0.1',
        userAgent: 'jest-integration',
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const logs = await db.orm.public.AuditLog.where({
      userId: adminId,
      action: 'ROLE_PERMISSION_CHANGE_DENIED',
    }).all();
    expect(logs).toHaveLength(1);
    const details = logs[0]!.details ?? '';
    expect(details).not.toContain(secretReason);
    expect(JSON.parse(details)).toMatchObject({
      resourceType: 'role_permission',
      requestedAction: 'set_role_permission',
      result: 'denied',
      targetRole: 'DEVELOPER',
      permissionKey: 'roles.manage',
      granted: true,
      reason: 'FORBIDDEN',
    });
    expect(logs[0]!.createdAt).toBeTruthy();
  });

  it('logs missing permission checks with actor, resource type, result and time', async () => {
    const userId = await createUser('USER', 'user-audit-permission');

    await expect(
      assertPermission({ id: userId, role: 'USER' }, 'users.view'),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const logs = await db.orm.public.AuditLog.where({
      userId,
      action: 'PERMISSION_DENIED',
    }).all();
    expect(logs).toHaveLength(1);
    expect(JSON.parse(logs[0]!.details ?? '{}')).toMatchObject({
      resourceType: 'users',
      requestedAction: 'permission:users.view',
      result: 'denied',
      reason: 'missing_permission',
      permissionKey: 'users.view',
      actorRole: 'USER',
    });
    expect(logs[0]!.createdAt).toBeTruthy();
  });

  it('logs a denied suspension attempt with a stable reason code', async () => {
    const adminId = await createUser('ADMIN', 'admin-audit-suspend');
    const secondAdminId = await createUser('ADMIN', 'admin-audit-suspend-2');

    await suspendAccount({
      actorId: adminId,
      targetUserId: secondAdminId,
      reason: REASON,
    });

    await expect(
      suspendAccount({
        actorId: secondAdminId,
        targetUserId: adminId,
        reason: REASON,
      }),
    ).rejects.toBeInstanceOf(AuthError);

    const logs = await db.orm.public.AuditLog.where({
      userId: secondAdminId,
      action: 'ACCOUNT_SUSPENSION_DENIED',
    }).all();
    expect(logs).toHaveLength(1);
    expect(JSON.parse(logs[0]!.details ?? '{}')).toMatchObject({
      resourceType: 'account_suspension',
      requestedAction: 'suspend_account',
      result: 'denied',
      targetId: adminId,
      reason: 'FORBIDDEN',
    });
  });
});
