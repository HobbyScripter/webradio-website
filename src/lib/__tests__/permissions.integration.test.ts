/**
 * @jest-environment node
 *
 * Real-database tests for the Phase 2 permission system: migrated seed data,
 * role bundles, user overrides, protection rules and audit logging.
 * Only runs against the local loopback `_test` database.
 */
import { db } from '../db';
import {
  ForbiddenError,
  AuthError,
  ensureTestDatabase,
  hashPassword,
} from '../auth-service';
import {
  getEffectivePermissions,
  getPermissionMatrix,
  hasPermission,
  listUserPermissionOverrides,
  setRolePermission,
  setUserPermissionOverride,
} from '../permission-service';
import { PERMISSION_DEFINITIONS, PERMISSION_KEYS, hasPermissionKey } from '../permissions';
import type { Role } from '../validations';

const RUN = `perm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
const PASSWORD = 'PermIntegration2026!';

let adminId = '';
let unverifiedAdminId = '';
let systemAdminId = '';
let userId = '';

async function createUser(role: Role, verified: boolean, label: string) {
  const user = await db.orm.public.User.create({
    email: `${label}_${RUN}@webradio.test`,
    passwordHash: await hashPassword(PASSWORD),
    role,
    emailVerified: verified ? Temporal.Now.instant() : null,
    name: label,
  });
  return user.id;
}

async function auditCount(actorId: string, action: string) {
  const logs = await db.orm.public.AuditLog.where({ userId: actorId }).all();
  return logs.filter((log) => log.action === action).length;
}

beforeAll(async () => {
  ensureTestDatabase();
  await db.orm.public.Session.where({}).deleteAll();
  await db.orm.public.AuditLog.where({}).deleteAll();
  await db.orm.public.User.where({}).deleteAll();

  adminId = await createUser('ADMIN', true, 'admin');
  unverifiedAdminId = await createUser('ADMIN', false, 'unverifiedadmin');
  systemAdminId = await createUser('SYSTEM_ADMIN', true, 'sysadmin');
  userId = await createUser('USER', true, 'user');
});

afterAll(async () => {
  // Restore the seeded state: no USER bundle rows, DEVELOPER/ADMIN untouched.
  const userRoleRows = await db.orm.public.RolePermission.where({ role: 'USER' }).all();
  for (const row of userRoleRows) {
    await db.orm.public.RolePermission.where({ id: row.id }).delete();
  }
  await db.orm.public.UserPermissionOverride.where({}).deleteAll();
  await db.orm.public.AuditLog.where({}).deleteAll();
  await db.orm.public.Session.where({}).deleteAll();
  await db.orm.public.User.where({}).deleteAll();
  await db.close();
});

describe('migrated permission seed', () => {
  it('contains every catalog permission exactly once', async () => {
    const rows = await db.orm.public.Permission.all();
    expect(rows.length).toBe(PERMISSION_DEFINITIONS.length);
    expect(new Set(rows.map((row) => row.key))).toEqual(new Set(PERMISSION_KEYS));
  });

  it('preserves existing rights: ADMIN has all, DEVELOPER has its bundle', async () => {
    const matrix = await getPermissionMatrix();
    expect(new Set(matrix.ADMIN)).toEqual(new Set(PERMISSION_KEYS));
    expect(matrix.SYSTEM_ADMIN).toEqual([...PERMISSION_KEYS]);
    expect(new Set(matrix.DEVELOPER)).toEqual(
      new Set(['developer.view', 'developer.manage', 'developer.publish', 'store.view']),
    );
    expect(matrix.USER).toEqual([]);

    const adminEffective = await getEffectivePermissions({ id: adminId, role: 'ADMIN' });
    expect(adminEffective.size).toBe(PERMISSION_KEYS.length);
    expect(await hasPermission({ id: systemAdminId, role: 'SYSTEM_ADMIN' }, 'roles.manage')).toBe(true);
  });
});

describe('role bundles', () => {
  it('grants and revokes a permission with exactly one audit entry per change', async () => {
    const before = await auditCount(adminId, 'ROLE_PERMISSION_CHANGED');

    const granted = await setRolePermission({
      actorId: adminId,
      role: 'USER',
      permissionKey: 'news.view',
      granted: true,
      reason: 'Testfreigabe News',
    });
    expect(granted.changed).toBe(true);
    expect(await auditCount(adminId, 'ROLE_PERMISSION_CHANGED')).toBe(before + 1);

    const target = { id: userId, role: 'USER' as Role };
    expect(await hasPermission(target, 'news.view')).toBe(true);

    // Repeating the same state is a no-op without audit entry.
    const repeat = await setRolePermission({
      actorId: adminId,
      role: 'USER',
      permissionKey: 'news.view',
      granted: true,
      reason: 'Testfreigabe News',
    });
    expect(repeat.changed).toBe(false);
    expect(await auditCount(adminId, 'ROLE_PERMISSION_CHANGED')).toBe(before + 1);

    const revoked = await setRolePermission({
      actorId: adminId,
      role: 'USER',
      permissionKey: 'news.view',
      granted: false,
      reason: 'Testfreigabe News zurückgenommen',
    });
    expect(revoked.changed).toBe(true);
    expect(await hasPermission(target, 'news.view')).toBe(false);
    expect(await auditCount(adminId, 'ROLE_PERMISSION_CHANGED')).toBe(before + 2);
  });

  it('keeps the SYSTEM_ADMIN bundle immutable', async () => {
    await expect(
      setRolePermission({
        actorId: systemAdminId,
        role: 'SYSTEM_ADMIN',
        permissionKey: 'users.view',
        granted: false,
        reason: 'Darf nicht gehen',
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('blocks ADMIN from changing protected permissions, SYSTEM_ADMIN may', async () => {
    await expect(
      setRolePermission({
        actorId: adminId,
        role: 'DEVELOPER',
        permissionKey: 'roles.manage',
        granted: true,
        reason: 'Admin versucht geschütztes Recht',
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const granted = await setRolePermission({
      actorId: systemAdminId,
      role: 'USER',
      permissionKey: 'heartbeat.manage',
      granted: true,
      reason: 'Kontrollierte Freigabe',
    });
    expect(granted.changed).toBe(true);
    const effective = await getEffectivePermissions({ id: userId, role: 'USER' });
    expect(hasPermissionKey(effective, 'heartbeat.manage')).toBe(true);

    await setRolePermission({
      actorId: systemAdminId,
      role: 'USER',
      permissionKey: 'heartbeat.manage',
      granted: false,
      reason: 'Freigabe beendet',
    });
  });

  it('requires a reason and rejects unknown keys/roles', async () => {
    await expect(
      setRolePermission({
        actorId: adminId,
        role: 'USER',
        permissionKey: 'news.view',
        granted: true,
        reason: ' ',
      }),
    ).rejects.toBeInstanceOf(AuthError);

    await expect(
      setRolePermission({
        actorId: adminId,
        role: 'USER',
        permissionKey: 'nope.unknown',
        granted: true,
        reason: 'Unbekannt',
      }),
    ).rejects.toBeInstanceOf(AuthError);
  });

  it('requires a verified actor e-mail', async () => {
    await expect(
      setRolePermission({
        actorId: unverifiedAdminId,
        role: 'USER',
        permissionKey: 'news.view',
        granted: true,
        reason: 'Unverifiziert',
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe('user permission overrides', () => {
  it('supports GRANT, DENY and NONE with one audit entry per change', async () => {
    const before = await auditCount(adminId, 'USER_PERMISSION_CHANGED');
    const target = { id: userId, role: 'USER' as Role };

    const grant = await setUserPermissionOverride({
      actorId: adminId,
      targetUserId: userId,
      permissionKey: 'news.view',
      effect: 'GRANT',
      reason: 'Kurzfristige Einsicht',
      expiresAt: Temporal.Now.instant().add({ hours: 1 }),
    });
    expect(grant.changed).toBe(true);
    expect(await hasPermission(target, 'news.view')).toBe(true);

    const deny = await setUserPermissionOverride({
      actorId: adminId,
      targetUserId: userId,
      permissionKey: 'news.view',
      effect: 'DENY',
      reason: 'Doch gesperrt',
    });
    expect(deny.changed).toBe(true);
    expect(await hasPermission(target, 'news.view')).toBe(false);
    expect(await auditCount(adminId, 'USER_PERMISSION_CHANGED')).toBe(before + 2);

    const overrides = await listUserPermissionOverrides(userId);
    expect(overrides).toHaveLength(1);
    expect(overrides[0]?.effect).toBe('DENY');

    const remove = await setUserPermissionOverride({
      actorId: adminId,
      targetUserId: userId,
      permissionKey: 'news.view',
      effect: 'NONE',
      reason: 'Aufhebung',
    });
    expect(remove.changed).toBe(true);
    expect(await listUserPermissionOverrides(userId)).toHaveLength(0);
    expect(await auditCount(adminId, 'USER_PERMISSION_CHANGED')).toBe(before + 3);
  });

  it('ignores expired overrides when resolving permissions', async () => {
    const permission = await db.orm.public.Permission.first({ key: 'news.view' });
    if (!permission) throw new Error('permission missing');
    await db.orm.public.UserPermissionOverride.create({
      userId,
      permissionId: permission.id,
      effect: 'GRANT',
      reason: 'abgelaufen',
      grantedById: adminId,
      expiresAt: Temporal.Now.instant().subtract({ hours: 1 }),
    });

    const effective = await getEffectivePermissions({ id: userId, role: 'USER' });
    expect(hasPermissionKey(effective, 'news.view')).toBe(false);
    expect(await listUserPermissionOverrides(userId)).toHaveLength(1);
    await db.orm.public.UserPermissionOverride.where({ userId }).deleteAll();
  });

  it('blocks self changes and changes on SYSTEM_ADMIN accounts', async () => {
    await expect(
      setUserPermissionOverride({
        actorId: adminId,
        targetUserId: adminId,
        permissionKey: 'news.view',
        effect: 'GRANT',
        reason: 'Selbständerung',
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    await expect(
      setUserPermissionOverride({
        actorId: adminId,
        targetUserId: systemAdminId,
        permissionKey: 'users.view',
        effect: 'DENY',
        reason: 'Admin gegen Systemadmin',
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    await expect(
      setUserPermissionOverride({
        actorId: systemAdminId,
        targetUserId: systemAdminId,
        permissionKey: 'users.view',
        effect: 'DENY',
        reason: 'Eigene Systemadmin-Rechte',
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('blocks ADMIN from overriding protected permissions', async () => {
    await expect(
      setUserPermissionOverride({
        actorId: adminId,
        targetUserId: userId,
        permissionKey: 'roles.manage',
        effect: 'GRANT',
        reason: 'Geschütztes Recht',
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('requires a future expiry when one is supplied', async () => {
    await expect(
      setUserPermissionOverride({
        actorId: adminId,
        targetUserId: userId,
        permissionKey: 'news.view',
        effect: 'GRANT',
        reason: 'Vergangenheit',
        expiresAt: Temporal.Now.instant().subtract({ hours: 1 }),
      }),
    ).rejects.toBeInstanceOf(AuthError);
  });

  it('DENY override beats a granted role bundle permission', async () => {
    const permission = await db.orm.public.Permission.first({ key: 'developer.view' });
    if (!permission) throw new Error('permission missing');
    const developerId = await createUser('DEVELOPER', true, 'devtarget');

    await setUserPermissionOverride({
      actorId: adminId,
      targetUserId: developerId,
      permissionKey: 'developer.view',
      effect: 'DENY',
      reason: 'Testwiderruf',
    });
    expect(await hasPermission({ id: developerId, role: 'DEVELOPER' }, 'developer.view')).toBe(false);
    expect(
      await hasPermission({ id: developerId, role: 'DEVELOPER' }, 'developer.manage'),
    ).toBe(true);
  });
});
