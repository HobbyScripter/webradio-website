/**
 * @jest-environment node
 *
 * Real-database tests for the Phase 2/Phase 1B permission system: migrated
 * seed data, role bundles, user overrides, protection rules, reauthentication
 * and audit logging. Only runs against the local loopback `_test` database.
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
import {
  PERMISSION_DEFINITIONS,
  PERMISSION_KEYS,
  SYSTEM_ADMIN_ONLY_PERMISSIONS,
  hasPermissionKey,
} from '../permissions';
import type { Role } from '../validations';
import { createTestReauthProof } from '../../test-support/reauth';

const RUN = `perm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
const PASSWORD = 'PermIntegration2026!';

let adminId = '';
let secondAdminId = '';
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

async function expectForbiddenCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ code });
}

beforeAll(async () => {
  ensureTestDatabase();
  await db.orm.public.Session.where({}).deleteAll();
  await db.orm.public.AuditLog.where({}).deleteAll();
  await db.orm.public.User.where({}).deleteAll();

  adminId = await createUser('ADMIN', true, 'admin');
  secondAdminId = await createUser('ADMIN', true, 'secondadmin');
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

  it('filters forbidden rights: ADMIN has every non-exclusive permission, DEVELOPER keeps its bundle', async () => {
    const matrix = await getPermissionMatrix();
    const adminAllowed = PERMISSION_KEYS.filter(
      (key) => !(SYSTEM_ADMIN_ONLY_PERMISSIONS as readonly string[]).includes(key),
    );
    expect(new Set(matrix.ADMIN)).toEqual(new Set(adminAllowed));
    expect(matrix.SYSTEM_ADMIN).toEqual([...PERMISSION_KEYS]);
    expect(new Set(matrix.DEVELOPER)).toEqual(
      new Set(['developer.view', 'developer.manage', 'developer.publish', 'store.view']),
    );
    expect(matrix.USER).toEqual([]);

    const adminEffective = await getEffectivePermissions({ id: adminId, role: 'ADMIN' });
    expect(adminEffective.size).toBe(adminAllowed.length);
    for (const exclusive of SYSTEM_ADMIN_ONLY_PERMISSIONS) {
      expect(hasPermissionKey(adminEffective, exclusive)).toBe(false);
    }
    expect(await hasPermission({ id: adminId, role: 'ADMIN' }, 'roles.manage')).toBe(false);
    expect(await hasPermission({ id: systemAdminId, role: 'SYSTEM_ADMIN' }, 'roles.manage')).toBe(true);
  });
});

describe('role bundles', () => {
  it('grants and revokes a permission with exactly one audit entry per change', async () => {
    const proof = (await createTestReauthProof(adminId)).proof;
    const before = await auditCount(adminId, 'ROLE_PERMISSION_CHANGED');

    const granted = await setRolePermission({
      actorId: adminId,
      role: 'USER',
      permissionKey: 'news.view',
      granted: true,
      reason: 'Testfreigabe News',
      reauth: proof,
    });
    expect(granted.changed).toBe(true);
    expect(await auditCount(adminId, 'ROLE_PERMISSION_CHANGED')).toBe(before + 1);

    const target = { id: userId, role: 'USER' as Role };
    expect(await hasPermission(target, 'news.view')).toBe(true);

    // Repeating the same state is a no-op without audit entry, but it still
    // requires the fresh reauthentication.
    await expect(
      setRolePermission({
        actorId: adminId,
        role: 'USER',
        permissionKey: 'news.view',
        granted: true,
        reason: 'Testfreigabe News',
      }),
    ).rejects.toMatchObject({ code: 'REAUTH_REQUIRED' });
    const repeat = await setRolePermission({
      actorId: adminId,
      role: 'USER',
      permissionKey: 'news.view',
      granted: true,
      reason: 'Testfreigabe News',
      reauth: proof,
    });
    expect(repeat.changed).toBe(false);
    expect(await auditCount(adminId, 'ROLE_PERMISSION_CHANGED')).toBe(before + 1);

    const revoked = await setRolePermission({
      actorId: adminId,
      role: 'USER',
      permissionKey: 'news.view',
      granted: false,
      reason: 'Testfreigabe News zurückgenommen',
      reauth: proof,
    });
    expect(revoked.changed).toBe(true);
    expect(await hasPermission(target, 'news.view')).toBe(false);
    expect(await auditCount(adminId, 'ROLE_PERMISSION_CHANGED')).toBe(before + 2);
  });

  it('requires a fresh reauthentication proof bound to the acting session', async () => {
    const owner = await createTestReauthProof(adminId);
    const foreign = await createTestReauthProof(secondAdminId);

    await expectForbiddenCode(
      setRolePermission({
        actorId: adminId,
        role: 'USER',
        permissionKey: 'news.view',
        granted: true,
        reason: 'Ohne Reauth',
      }),
      'REAUTH_REQUIRED',
    );
    await expectForbiddenCode(
      setRolePermission({
        actorId: adminId,
        role: 'USER',
        permissionKey: 'news.view',
        granted: true,
        reason: 'Fremde Session',
        reauth: foreign.proof,
      }),
      'REAUTH_REQUIRED',
    );

    await db.orm.public.Session.where({ id: owner.sessionId }).deleteAll();
    await expectForbiddenCode(
      setRolePermission({
        actorId: adminId,
        role: 'USER',
        permissionKey: 'news.view',
        granted: true,
        reason: 'Widerrufene Session',
        reauth: owner.proof,
      }),
      'REAUTH_REQUIRED',
    );

    const denied = await auditCount(adminId, 'ROLE_PERMISSION_CHANGE_DENIED');
    expect(denied).toBeGreaterThanOrEqual(3);
  });

  it('keeps the SYSTEM_ADMIN bundle immutable', async () => {
    const proof = (await createTestReauthProof(systemAdminId)).proof;
    await expectForbiddenCode(
      setRolePermission({
        actorId: systemAdminId,
        role: 'SYSTEM_ADMIN',
        permissionKey: 'users.view',
        granted: false,
        reason: 'Darf nicht gehen',
        reauth: proof,
      }),
      'SYSTEM_ADMIN_IMMUTABLE',
    );
  });

  it('blocks ADMIN from changing protected permissions; SYSTEM_ADMIN may change allowed ADMIN rights', async () => {
    const adminProof = (await createTestReauthProof(adminId)).proof;
    const systemProof = (await createTestReauthProof(systemAdminId)).proof;

    await expectForbiddenCode(
      setRolePermission({
        actorId: adminId,
        role: 'DEVELOPER',
        permissionKey: 'roles.manage',
        granted: true,
        reason: 'Admin versucht geschütztes Recht',
        reauth: adminProof,
      }),
      'FORBIDDEN_PERMISSION',
    );

    // Protected but not SYSTEM_ADMIN-exclusive: SYSTEM_ADMIN may manage the
    // ADMIN bundle; restore the seeded state in any case.
    let revoked = false;
    try {
      const revoke = await setRolePermission({
        actorId: systemAdminId,
        role: 'ADMIN',
        permissionKey: 'system.notifications.manage',
        granted: false,
        reason: 'Kontrollierte Freigabe',
        reauth: systemProof,
      });
      expect(revoke.changed).toBe(true);
      revoked = true;
      const effective = await getEffectivePermissions({ id: adminId, role: 'ADMIN' });
      expect(hasPermissionKey(effective, 'system.notifications.manage')).toBe(false);

      // ADMIN may not touch its own bundle.
      await expectForbiddenCode(
        setRolePermission({
          actorId: adminId,
          role: 'ADMIN',
          permissionKey: 'users.view',
          granted: false,
          reason: 'Eigenes Bündel',
          reauth: adminProof,
        }),
        'PRIVILEGED_TARGET',
      );
    } finally {
      if (revoked) {
        await setRolePermission({
          actorId: systemAdminId,
          role: 'ADMIN',
          permissionKey: 'system.notifications.manage',
          granted: true,
          reason: 'Seed-Zustand wiederhergestellt',
          reauth: systemProof,
        });
      }
    }
    const restored = await getEffectivePermissions({ id: adminId, role: 'ADMIN' });
    expect(hasPermissionKey(restored, 'system.notifications.manage')).toBe(true);
  });

  it('rejects SYSTEM_ADMIN-exclusive and role-forbidden permissions even for SYSTEM_ADMIN', async () => {
    const proof = (await createTestReauthProof(systemAdminId)).proof;
    await expectForbiddenCode(
      setRolePermission({
        actorId: systemAdminId,
        role: 'USER',
        permissionKey: 'heartbeat.manage',
        granted: true,
        reason: 'Nicht für USER erlaubt',
        reauth: proof,
      }),
      'FORBIDDEN_PERMISSION',
    );
    await expectForbiddenCode(
      setRolePermission({
        actorId: systemAdminId,
        role: 'ADMIN',
        permissionKey: 'heartbeat.manage',
        granted: true,
        reason: 'System-Admin-exklusiv',
        reauth: proof,
      }),
      'FORBIDDEN_PERMISSION',
    );
  });
});

describe('ADMIN role-bundle management limits', () => {
  it('lets ADMIN manage USER and DEVELOPER bundles with its own permission', async () => {
    const proof = (await createTestReauthProof(adminId)).proof;

    const userGrant = await setRolePermission({
      actorId: adminId,
      role: 'USER',
      permissionKey: 'news.view',
      granted: true,
      reason: 'Admin verwaltet USER',
      reauth: proof,
    });
    expect(userGrant.changed).toBe(true);
    expect(await hasPermission({ id: userId, role: 'USER' }, 'news.view')).toBe(true);
    await setRolePermission({
      actorId: adminId,
      role: 'USER',
      permissionKey: 'news.view',
      granted: false,
      reason: 'Aufräumen',
      reauth: proof,
    });

    const devGrant = await setRolePermission({
      actorId: adminId,
      role: 'DEVELOPER',
      permissionKey: 'news.edit_own',
      granted: true,
      reason: 'Admin verwaltet DEVELOPER',
      reauth: proof,
    });
    expect(devGrant.changed).toBe(true);
    await setRolePermission({
      actorId: adminId,
      role: 'DEVELOPER',
      permissionKey: 'news.edit_own',
      granted: false,
      reason: 'Aufräumen',
      reauth: proof,
    });
  });

  it('requires the ADMIN actor to hold the permission it grants', async () => {
    const adminProof = (await createTestReauthProof(adminId)).proof;
    const systemProof = (await createTestReauthProof(systemAdminId)).proof;

    await setUserPermissionOverride({
      actorId: systemAdminId,
      targetUserId: adminId,
      permissionKey: 'news.edit_own',
      effect: 'DENY',
      reason: 'Temporärer Testentzug',
      reauth: systemProof,
    });
    try {
      await expectForbiddenCode(
        setRolePermission({
          actorId: adminId,
          role: 'USER',
          permissionKey: 'news.edit_own',
          granted: true,
          reason: 'Ohne eigenes Recht',
          reauth: adminProof,
        }),
        'MISSING_PERMISSION',
      );
      await expectForbiddenCode(
        setUserPermissionOverride({
          actorId: adminId,
          targetUserId: userId,
          permissionKey: 'news.edit_own',
          effect: 'GRANT',
          reason: 'Ohne eigenes Recht',
          reauth: adminProof,
        }),
        'MISSING_PERMISSION',
      );
    } finally {
      await setUserPermissionOverride({
        actorId: systemAdminId,
        targetUserId: adminId,
        permissionKey: 'news.edit_own',
        effect: 'NONE',
        reason: 'Testentzug aufgehoben',
        reauth: systemProof,
      });
    }
  });

  it('requires a reason and rejects unknown keys/roles', async () => {
    const proof = (await createTestReauthProof(adminId)).proof;
    await expect(
      setRolePermission({
        actorId: adminId,
        role: 'USER',
        permissionKey: 'news.view',
        granted: true,
        reason: ' ',
        reauth: proof,
      }),
    ).rejects.toBeInstanceOf(AuthError);

    await expect(
      setRolePermission({
        actorId: adminId,
        role: 'USER',
        permissionKey: 'nope.unknown',
        granted: true,
        reason: 'Unbekannt',
        reauth: proof,
      }),
    ).rejects.toBeInstanceOf(AuthError);
  });

  it('requires a verified actor e-mail', async () => {
    const proof = (await createTestReauthProof(unverifiedAdminId)).proof;
    await expect(
      setRolePermission({
        actorId: unverifiedAdminId,
        role: 'USER',
        permissionKey: 'news.view',
        granted: true,
        reason: 'Unverifiziert',
        reauth: proof,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe('user permission overrides', () => {
  it('supports GRANT, DENY and NONE with one audit entry per change', async () => {
    const proof = (await createTestReauthProof(adminId)).proof;
    const before = await auditCount(adminId, 'USER_PERMISSION_CHANGED');
    const target = { id: userId, role: 'USER' as Role };

    const grant = await setUserPermissionOverride({
      actorId: adminId,
      targetUserId: userId,
      permissionKey: 'news.view',
      effect: 'GRANT',
      reason: 'Kurzfristige Einsicht',
      expiresAt: Temporal.Now.instant().add({ hours: 1 }),
      reauth: proof,
    });
    expect(grant.changed).toBe(true);
    expect(await hasPermission(target, 'news.view')).toBe(true);

    const deny = await setUserPermissionOverride({
      actorId: adminId,
      targetUserId: userId,
      permissionKey: 'news.view',
      effect: 'DENY',
      reason: 'Doch gesperrt',
      reauth: proof,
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
      reauth: proof,
    });
    expect(remove.changed).toBe(true);
    expect(await listUserPermissionOverrides(userId)).toHaveLength(0);
    expect(await auditCount(adminId, 'USER_PERMISSION_CHANGED')).toBe(before + 3);

    // Repeating a removed override is a no-op only with fresh reauthentication.
    await expect(
      setUserPermissionOverride({
        actorId: adminId,
        targetUserId: userId,
        permissionKey: 'news.view',
        effect: 'NONE',
        reason: 'Aufhebung',
      }),
    ).rejects.toMatchObject({ code: 'REAUTH_REQUIRED' });
    const repeatRemove = await setUserPermissionOverride({
      actorId: adminId,
      targetUserId: userId,
      permissionKey: 'news.view',
      effect: 'NONE',
      reason: 'Aufhebung',
      reauth: proof,
    });
    expect(repeatRemove.changed).toBe(false);
    expect(await auditCount(adminId, 'USER_PERMISSION_CHANGED')).toBe(before + 3);
  });

  it('requires a fresh reauthentication proof for overrides', async () => {
    const owner = await createTestReauthProof(adminId);
    const foreign = await createTestReauthProof(secondAdminId);

    await expectForbiddenCode(
      setUserPermissionOverride({
        actorId: adminId,
        targetUserId: userId,
        permissionKey: 'news.view',
        effect: 'GRANT',
        reason: 'Ohne Reauth',
      }),
      'REAUTH_REQUIRED',
    );
    await expectForbiddenCode(
      setUserPermissionOverride({
        actorId: adminId,
        targetUserId: userId,
        permissionKey: 'news.view',
        effect: 'GRANT',
        reason: 'Fremde Session',
        reauth: foreign.proof,
      }),
      'REAUTH_REQUIRED',
    );
    await db.orm.public.Session.where({ id: owner.sessionId }).deleteAll();
    await expectForbiddenCode(
      setUserPermissionOverride({
        actorId: adminId,
        targetUserId: userId,
        permissionKey: 'news.view',
        effect: 'GRANT',
        reason: 'Widerrufene Session',
        reauth: owner.proof,
      }),
      'REAUTH_REQUIRED',
    );
    expect(await listUserPermissionOverrides(userId)).toHaveLength(0);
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

  it('blocks self changes, ADMIN targets for ADMIN, and every SYSTEM_ADMIN target', async () => {
    const adminProof = (await createTestReauthProof(adminId)).proof;
    const systemProof = (await createTestReauthProof(systemAdminId)).proof;

    await expectForbiddenCode(
      setUserPermissionOverride({
        actorId: adminId,
        targetUserId: adminId,
        permissionKey: 'news.view',
        effect: 'GRANT',
        reason: 'Selbständerung',
        reauth: adminProof,
      }),
      'FORBIDDEN',
    );
    await expectForbiddenCode(
      setUserPermissionOverride({
        actorId: adminId,
        targetUserId: secondAdminId,
        permissionKey: 'news.view',
        effect: 'DENY',
        reason: 'Admin gegen Admin',
        reauth: adminProof,
      }),
      'PRIVILEGED_TARGET',
    );
    await expectForbiddenCode(
      setUserPermissionOverride({
        actorId: adminId,
        targetUserId: systemAdminId,
        permissionKey: 'users.view',
        effect: 'DENY',
        reason: 'Admin gegen Systemadmin',
        reauth: adminProof,
      }),
      'SYSTEM_ADMIN_IMMUTABLE',
    );
    await expectForbiddenCode(
      setUserPermissionOverride({
        actorId: systemAdminId,
        targetUserId: systemAdminId,
        permissionKey: 'users.view',
        effect: 'DENY',
        reason: 'Eigene Systemadmin-Rechte',
        reauth: systemProof,
      }),
      'FORBIDDEN',
    );
  });
});

describe('forbidden permission filtering and validation', () => {
  it('never lets ADMIN grant or deny protected/system-only permissions to USER/DEVELOPER', async () => {
    const proof = (await createTestReauthProof(adminId)).proof;

    await expectForbiddenCode(
      setUserPermissionOverride({
        actorId: adminId,
        targetUserId: userId,
        permissionKey: 'roles.manage',
        effect: 'GRANT',
        reason: 'Geschütztes Recht',
        reauth: proof,
      }),
      'FORBIDDEN_PERMISSION',
    );
    await expectForbiddenCode(
      setUserPermissionOverride({
        actorId: adminId,
        targetUserId: userId,
        permissionKey: 'system.notifications.manage',
        effect: 'GRANT',
        reason: 'Geschütztes Recht',
        reauth: proof,
      }),
      'FORBIDDEN_PERMISSION',
    );
    await expectForbiddenCode(
      setUserPermissionOverride({
        actorId: adminId,
        targetUserId: userId,
        permissionKey: 'roles.manage',
        effect: 'DENY',
        reason: 'Geschütztes Recht',
        reauth: proof,
      }),
      'PROTECTED_PERMISSION',
    );
  });

  it('requires a future expiry when one is supplied', async () => {
    const proof = (await createTestReauthProof(adminId)).proof;
    await expect(
      setUserPermissionOverride({
        actorId: adminId,
        targetUserId: userId,
        permissionKey: 'news.view',
        effect: 'GRANT',
        reason: 'Vergangenheit',
        expiresAt: Temporal.Now.instant().subtract({ hours: 1 }),
        reauth: proof,
      }),
    ).rejects.toBeInstanceOf(AuthError);
  });

  it('DENY override beats a granted role bundle permission', async () => {
    const permission = await db.orm.public.Permission.first({ key: 'developer.view' });
    if (!permission) throw new Error('permission missing');
    const developerId = await createUser('DEVELOPER', true, 'devtarget');
    const proof = (await createTestReauthProof(adminId)).proof;

    await setUserPermissionOverride({
      actorId: adminId,
      targetUserId: developerId,
      permissionKey: 'developer.view',
      effect: 'DENY',
      reason: 'Testwiderruf',
      reauth: proof,
    });
    expect(await hasPermission({ id: developerId, role: 'DEVELOPER' }, 'developer.view')).toBe(false);
    expect(
      await hasPermission({ id: developerId, role: 'DEVELOPER' }, 'developer.manage'),
    ).toBe(true);
  });

  it('filters legacy forbidden role-bundle rows and overrides when resolving permissions', async () => {
    const rolesManage = await db.orm.public.Permission.first({ key: 'roles.manage' });
    const settingsManage = await db.orm.public.Permission.first({ key: 'system.settings.manage' });
    if (!rolesManage || !settingsManage) throw new Error('permissions missing');

    const legacyRoleRow = await db.orm.public.RolePermission.create({
      role: 'USER',
      permissionId: rolesManage.id,
    });
    await db.orm.public.UserPermissionOverride.create({
      userId,
      permissionId: settingsManage.id,
      effect: 'GRANT',
      reason: 'Legacy-Zeile',
      grantedById: adminId,
    });
    try {
      const effective = await getEffectivePermissions({ id: userId, role: 'USER' });
      expect(hasPermissionKey(effective, 'roles.manage')).toBe(false);
      expect(hasPermissionKey(effective, 'system.settings.manage')).toBe(false);
      expect(await hasPermission({ id: userId, role: 'USER' }, 'roles.manage')).toBe(false);
      expect(await hasPermission({ id: userId, role: 'USER' }, 'system.settings.manage')).toBe(false);
    } finally {
      await db.orm.public.RolePermission.where({ id: legacyRoleRow.id }).delete();
      await db.orm.public.UserPermissionOverride.where({ userId }).deleteAll();
    }
  });

  it('lets SYSTEM_ADMIN manage overrides on ADMIN accounts but never on SYSTEM_ADMIN accounts', async () => {
    const proof = (await createTestReauthProof(systemAdminId)).proof;
    const secondSystemAdmin = await createUser('SYSTEM_ADMIN', true, 'sysadmin2');

    const deny = await setUserPermissionOverride({
      actorId: systemAdminId,
      targetUserId: secondAdminId,
      permissionKey: 'news.view',
      effect: 'DENY',
      reason: 'Admin-Einschränkung',
      reauth: proof,
    });
    expect(deny.changed).toBe(true);
    expect(await hasPermission({ id: secondAdminId, role: 'ADMIN' }, 'news.view')).toBe(false);
    await setUserPermissionOverride({
      actorId: systemAdminId,
      targetUserId: secondAdminId,
      permissionKey: 'news.view',
      effect: 'NONE',
      reason: 'Aufhebung',
      reauth: proof,
    });

    await expectForbiddenCode(
      setUserPermissionOverride({
        actorId: systemAdminId,
        targetUserId: secondSystemAdmin,
        permissionKey: 'users.view',
        effect: 'DENY',
        reason: 'Systemadmin-Ziel',
        reauth: proof,
      }),
      'SYSTEM_ADMIN_IMMUTABLE',
    );
  });
});
