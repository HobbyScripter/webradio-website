/**
 * @jest-environment node
 *
 * Real PostgreSQL regression tests for:
 *   - protection of the last active ADMIN / SYSTEM_ADMIN,
 *   - ADMIN limits on privileged targets, SYSTEM_ADMIN-only paths,
 *   - concurrent role changes, suspensions and login (row-lock serialisation),
 *   - audit rows for rejected privileged actions (no secrets / free text).
 *
 * Runs only against a disposable loopback `_test` database.
 */
import { db } from '../db';
import {
  AuthError,
  ForbiddenError,
  changeUserRole,
  createDatabaseSession,
  ensureTestDatabase,
  hashPassword,
} from '../auth-service';
import { liftSuspension, suspendAccount } from '../account-suspension';
import { verifyUserEmailManually } from '../account-service';
import { assertPermission, setRolePermission } from '../permission-service';
import type { Role } from '../validations';
import { createTestReauthProof } from '../../test-support/reauth';

const RUN = `roleprotect_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
const PASSWORD = 'RoleProtection2026!';
const REASON = 'Testgrund fuer Rollenschutz und Sperrschutz';
let passwordHash = '';

async function createUser(
  role: Role,
  label: string,
  status: 'ACTIVE' | 'SUSPENDED' = 'ACTIVE',
  verified = true,
) {
  const user = await db.orm.public.User.create({
    email: `${label}_${RUN}@webradio.test`,
    passwordHash,
    role,
    emailVerified: verified ? Temporal.Now.instant() : null,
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
    const { proof } = await createTestReauthProof(systemAdminId);

    await expect(
      changeUserRole({
        actorId: systemAdminId,
        targetUserId: activeAdminId,
        newRole: 'USER',
        reauth: proof,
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

  it('never suspends both of the last active ADMINs when suspensions run concurrently', async () => {
    const systemAdminId = await createUser('SYSTEM_ADMIN', 'sysadmin-concurrent-suspend');
    const firstId = await createUser('ADMIN', 'admin-concurrent-a');
    const secondId = await createUser('ADMIN', 'admin-concurrent-b');

    const results = await Promise.allSettled([
      suspendAccount({
        actorId: systemAdminId,
        targetUserId: firstId,
        reason: 'Parallele Sperre des ersten Administrators.',
      }),
      suspendAccount({
        actorId: systemAdminId,
        targetUserId: secondId,
        reason: 'Parallele Sperre des zweiten Administrators.',
      }),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect(await activeUsers('ADMIN')).toHaveLength(1);
  });
});

describe('SYSTEM_ADMIN immutability and last SYSTEM_ADMIN protection', () => {
  it('normal role management can never demote, promote or suspend the last SYSTEM_ADMIN', async () => {
    const systemAdminId = await createUser('SYSTEM_ADMIN', 'sys-active');
    const secondSystemAdminId = await createUser('SYSTEM_ADMIN', 'sys-second');
    const { proof } = await createTestReauthProof(systemAdminId);

    // Normal role management never touches SYSTEM_ADMIN at all — even with a
    // valid SYSTEM_ADMIN actor and reauthentication.
    await expect(
      changeUserRole({
        actorId: systemAdminId,
        targetUserId: secondSystemAdminId,
        newRole: 'ADMIN',
        reauth: proof,
      }),
    ).rejects.toMatchObject({ code: 'SYSTEM_ADMIN_IMMUTABLE' });

    await expect(
      changeUserRole({
        actorId: systemAdminId,
        targetUserId: secondSystemAdminId,
        newRole: 'SYSTEM_ADMIN' as never,
        reauth: proof,
      }),
    ).rejects.toMatchObject({ code: 'SYSTEM_ADMIN_IMMUTABLE' });

    expect((await db.orm.public.User.first({ id: secondSystemAdminId }))?.role).toBe(
      'SYSTEM_ADMIN',
    );
    const denied = await db.orm.public.AuditLog.where({ action: 'ROLE_CHANGE_DENIED' }).all();
    expect(denied.length).toBeGreaterThanOrEqual(1);
    for (const log of denied) {
      const details = JSON.parse(log.details ?? '{}');
      expect(details).toMatchObject({
        resourceType: 'user_role',
        requestedAction: 'change_user_role',
        result: 'denied',
      });
      expect(details).not.toHaveProperty('reasonText');
    }
  });

  it('a just-suspended SYSTEM_ADMIN cannot keep acting on the last active SYSTEM_ADMIN', async () => {
    const activeSystemAdminId = await createUser('SYSTEM_ADMIN', 'sys-active-race');
    const suspendedSystemAdminId = await createUser('SYSTEM_ADMIN', 'sys-suspended-race');

    await suspendAccount({
      actorId: activeSystemAdminId,
      targetUserId: suspendedSystemAdminId,
      reason: REASON,
    });

    await expect(
      suspendAccount({
        actorId: suspendedSystemAdminId,
        targetUserId: activeSystemAdminId,
        reason: REASON,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    expect((await db.orm.public.User.first({ id: activeSystemAdminId }))?.status).toBe('ACTIVE');
    expect((await activeUsers('SYSTEM_ADMIN')).map((user) => user.id)).toEqual([
      activeSystemAdminId,
    ]);
    const logs = await db.orm.public.AuditLog.where({
      userId: suspendedSystemAdminId,
      action: 'ACCOUNT_SUSPENSION_DENIED',
    }).all();
    expect(logs.length).toBeGreaterThanOrEqual(1);
    expect(JSON.parse(logs[0]!.details ?? '{}')).toMatchObject({
      result: 'denied',
      reason: 'FORBIDDEN',
    });
  });

  it('parallel mutual suspensions of two SYSTEM_ADMINs leave exactly one active', async () => {
    const firstId = await createUser('SYSTEM_ADMIN', 'sys-concurrent-a');
    const secondId = await createUser('SYSTEM_ADMIN', 'sys-concurrent-b');

    const results = await Promise.allSettled([
      suspendAccount({
        actorId: secondId,
        targetUserId: firstId,
        reason: 'Parallele Sperre des ersten Systemadministrators.',
      }),
      suspendAccount({
        actorId: firstId,
        targetUserId: secondId,
        reason: 'Parallele Sperre des zweiten Systemadministrators.',
      }),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect(await activeUsers('SYSTEM_ADMIN')).toHaveLength(1);
  });
});

describe('race-safe login, suspensions and role changes', () => {
  it('never leaves a database session behind when a login races a suspension', async () => {
    const systemAdminId = await createUser('SYSTEM_ADMIN', 'sysadmin-login-race');
    const targetId = await createUser('USER', 'user-login-race');

    const results = await Promise.allSettled([
      suspendAccount({
        actorId: systemAdminId,
        targetUserId: targetId,
        reason: 'Sperre waehrend paralleler Anmeldung.',
      }),
      createDatabaseSession(targetId),
    ]);

    expect(results[0]?.status).toBe('fulfilled');
    expect((await db.orm.public.User.first({ id: targetId }))?.status).toBe('SUSPENDED');
    expect(await db.orm.public.Session.where({ userId: targetId }).all()).toHaveLength(0);
  });

  it('serialises two ADMIN role changes of the same target without duplicate side effects', async () => {
    const firstAdminId = await createUser('ADMIN', 'admin-role-race-a');
    const secondAdminId = await createUser('ADMIN', 'admin-role-race-b');
    const targetId = await createUser('USER', 'target-role-race');
    const firstProof = (await createTestReauthProof(firstAdminId)).proof;
    const secondProof = (await createTestReauthProof(secondAdminId)).proof;

    const results = await Promise.allSettled([
      changeUserRole({
        actorId: firstAdminId,
        targetUserId: targetId,
        newRole: 'DEVELOPER',
        reauth: firstProof,
      }),
      changeUserRole({
        actorId: secondAdminId,
        targetUserId: targetId,
        newRole: 'DEVELOPER',
        reauth: secondProof,
      }),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(2);
    expect((await db.orm.public.User.first({ id: targetId }))?.role).toBe('DEVELOPER');
    const changed = await db.orm.public.AuditLog.where({ action: 'ADMIN_ROLE_CHANGED' }).all();
    expect(changed).toHaveLength(1);
  });
});

describe('ADMIN may not manage ADMIN or SYSTEM_ADMIN accounts', () => {
  it('blocks ADMIN from suspending, lifting or verifying privileged accounts; SYSTEM_ADMIN may', async () => {
    const adminId = await createUser('ADMIN', 'admin-manager');
    const secondAdminId = await createUser('ADMIN', 'admin-target');
    const suspendedAdminId = await createUser('ADMIN', 'admin-target-suspended', 'SUSPENDED');
    const unverifiedAdminId = await createUser('ADMIN', 'admin-target-unverified', 'ACTIVE', false);
    const systemAdminId = await createUser('SYSTEM_ADMIN', 'sysadmin-manager');

    await expect(
      suspendAccount({ actorId: adminId, targetUserId: secondAdminId, reason: REASON }),
    ).rejects.toMatchObject({ code: 'PRIVILEGED_TARGET' });
    await expect(
      suspendAccount({ actorId: adminId, targetUserId: systemAdminId, reason: REASON }),
    ).rejects.toMatchObject({ code: 'PRIVILEGED_TARGET' });
    await expect(
      liftSuspension({ actorId: adminId, targetUserId: suspendedAdminId, reason: REASON }),
    ).rejects.toMatchObject({ code: 'PRIVILEGED_TARGET' });
    await expect(
      verifyUserEmailManually({ actorId: adminId, targetUserId: unverifiedAdminId }),
    ).rejects.toMatchObject({ code: 'PRIVILEGED_TARGET' });

    expect((await db.orm.public.User.first({ id: secondAdminId }))?.status).toBe('ACTIVE');
    expect((await db.orm.public.User.first({ id: suspendedAdminId }))?.status).toBe('SUSPENDED');
    expect((await db.orm.public.User.first({ id: unverifiedAdminId }))?.emailVerified).toBeNull();

    // SYSTEM_ADMIN is allowed to manage ADMIN accounts.
    const verified = await verifyUserEmailManually({
      actorId: systemAdminId,
      targetUserId: unverifiedAdminId,
    });
    expect(verified.alreadyVerified).toBe(false);
    const lifted = await liftSuspension({
      actorId: systemAdminId,
      targetUserId: suspendedAdminId,
      reason: REASON,
    });
    expect(lifted.id).toBe(suspendedAdminId);
    expect((await db.orm.public.User.first({ id: suspendedAdminId }))?.status).toBe('ACTIVE');

    const suspended = await suspendAccount({
      actorId: systemAdminId,
      targetUserId: secondAdminId,
      reason: REASON,
    });
    expect(suspended.id).toBe(secondAdminId);
    expect((await db.orm.public.User.first({ id: secondAdminId }))?.status).toBe('SUSPENDED');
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
      reason: 'FORBIDDEN_PERMISSION',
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

    await expect(
      suspendAccount({
        actorId: adminId,
        targetUserId: secondAdminId,
        reason: REASON,
      }),
    ).rejects.toBeInstanceOf(AuthError);

    const logs = await db.orm.public.AuditLog.where({
      userId: adminId,
      action: 'ACCOUNT_SUSPENSION_DENIED',
    }).all();
    expect(logs).toHaveLength(1);
    expect(JSON.parse(logs[0]!.details ?? '{}')).toMatchObject({
      resourceType: 'account_suspension',
      requestedAction: 'suspend_account',
      result: 'denied',
      targetId: secondAdminId,
      reason: 'PRIVILEGED_TARGET',
    });
    expect(logs[0]!.details ?? '').not.toContain(REASON);
  });
});


describe('no-op role changes still enforce permission and reauth', () => {
  it('rejects an unchanged role without a fresh reauthentication and succeeds with one', async () => {
    const adminId = await createUser('ADMIN', 'admin-noop');
    const targetId = await createUser('USER', 'target-noop');

    await expect(
      changeUserRole({
        actorId: adminId,
        targetUserId: targetId,
        newRole: 'USER',
      }),
    ).rejects.toMatchObject({ code: 'REAUTH_REQUIRED' });

    const { proof } = await createTestReauthProof(adminId);
    const unchanged = await changeUserRole({
      actorId: adminId,
      targetUserId: targetId,
      newRole: 'USER',
      reauth: proof,
    });
    expect(unchanged).toMatchObject({ id: targetId, role: 'USER', previousRole: 'USER' });
    const changedLogs = await db.orm.public.AuditLog.where({ action: 'ADMIN_ROLE_CHANGED' }).all();
    expect(changedLogs).toHaveLength(0);
  });

  it('rejects an unchanged role when the actor lacks the required concrete permission', async () => {
    const adminId = await createUser('ADMIN', 'admin-noop-perm');
    const targetId = await createUser('USER', 'target-noop-perm');
    const permission = await db.orm.public.Permission.first({ key: 'roles.revoke' });
    expect(permission).not.toBeNull();
    const existing = await db.orm.public.RolePermission.where({
      role: 'ADMIN',
      permissionId: permission!.id,
    }).first();
    expect(existing).not.toBeNull();
    await db.orm.public.RolePermission.where({ id: existing!.id }).delete();
    try {
      const { proof } = await createTestReauthProof(adminId);
      await expect(
        changeUserRole({
          actorId: adminId,
          targetUserId: targetId,
          newRole: 'USER',
          reauth: proof,
        }),
      ).rejects.toMatchObject({ code: 'MISSING_PERMISSION' });
    } finally {
      await db.orm.public.RolePermission.create({
        role: 'ADMIN',
        permissionId: permission!.id,
      });
    }
  });
});
