/**
 * Unit tests for the pure permission catalog and resolution rules.
 */
import {
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_DEFINITIONS,
  PERMISSION_KEYS,
  PERMISSION_MODULES,
  ROLE_ALLOWED_PERMISSIONS,
  SYSTEM_ADMIN_ONLY_PERMISSIONS,
  canActorChangeRolePermission,
  canActorManageUserPermission,
  canActorModifyPermission,
  getPermissionDefinition,
  hasPermissionKey,
  isPermissionAllowedForRole,
  isPermissionKey,
  isSystemAdminOnlyPermission,
  isProtectedPermission,
  listManageableUserOverridePermissions,
  resolveEffectivePermissions,
} from '../permissions';

describe('permission catalog', () => {
  it('has unique, non-empty keys and valid modules', () => {
    expect(PERMISSION_DEFINITIONS.length).toBeGreaterThan(0);
    expect(new Set(PERMISSION_KEYS).size).toBe(PERMISSION_KEYS.length);
    for (const definition of PERMISSION_DEFINITIONS) {
      expect(definition.key.trim().length).toBeGreaterThan(0);
      expect(definition.description.trim().length).toBeGreaterThan(0);
      expect(PERMISSION_MODULES).toContain(definition.module);
      expect(getPermissionDefinition(definition.key)).toBe(definition);
    }
  });

  it('does not accept unknown permission keys', () => {
    expect(isPermissionKey('users.view')).toBe(true);
    expect(isPermissionKey('nope.unknown')).toBe(false);
  });

  it('keeps every existing role capability through default bundles', () => {
    // ADMIN keeps every non-exclusive catalog permission.
    expect(DEFAULT_ROLE_PERMISSIONS.ADMIN).toEqual(
      PERMISSION_KEYS.filter((key) => !isSystemAdminOnlyPermission(key)),
    );
    for (const key of SYSTEM_ADMIN_ONLY_PERMISSIONS) {
      expect(DEFAULT_ROLE_PERMISSIONS.ADMIN).not.toContain(key);
    }
    // system.audit.view stays available for ADMIN (read-only audit access).
    expect(DEFAULT_ROLE_PERMISSIONS.ADMIN).toContain('system.audit.view');
    expect(DEFAULT_ROLE_PERMISSIONS.DEVELOPER).toEqual(
      expect.arrayContaining(['developer.view', 'developer.manage', 'developer.publish', 'store.view']),
    );
    expect(DEFAULT_ROLE_PERMISSIONS.USER).toEqual([]);
    expect(DEFAULT_ROLE_PERMISSIONS.SYSTEM_ADMIN).toEqual(PERMISSION_KEYS);
  });

  it('prepares permissions for future modules', () => {
    for (const key of [
      'news.view',
      'news.publish',
      'store.manage',
      'heartbeat.manage',
      'discord.bot.manage',
      'system.notifications.manage',
    ] as const) {
      expect(isPermissionKey(key)).toBe(true);
    }
  });

  it('marks the protected system permissions', () => {
    expect(isProtectedPermission('roles.manage')).toBe(true);
    expect(isProtectedPermission('system.settings.manage')).toBe(true);
    expect(isProtectedPermission('system.notifications.manage')).toBe(true);
    expect(isProtectedPermission('heartbeat.manage')).toBe(true);
    expect(isProtectedPermission('discord.bot.manage')).toBe(true);
    expect(isProtectedPermission('users.view')).toBe(false);
  });
});

describe('resolveEffectivePermissions', () => {
  it('gives SYSTEM_ADMIN every permission regardless of bundles', () => {
    const effective = resolveEffectivePermissions({
      role: 'SYSTEM_ADMIN',
      rolePermissions: [],
    });
    expect(effective.size).toBe(PERMISSION_KEYS.length);
    expect(hasPermissionKey(effective, 'roles.manage')).toBe(true);
  });

  it('merges role bundle and active GRANT overrides', () => {
    const effective = resolveEffectivePermissions({
      role: 'USER',
      rolePermissions: ['news.view', 'users.view'],
      overrides: [
        { key: 'store.view', effect: 'GRANT' },
        { key: 'users.manage', effect: 'GRANT', expiresAt: null },
      ],
      now: { epochMilliseconds: 1_000 },
    });
    expect([...effective].sort()).toEqual(['news.view', 'store.view']);
    expect(hasPermissionKey(effective, 'users.view')).toBe(false);
    expect(hasPermissionKey(effective, 'users.manage')).toBe(false);
  });

  it('filters forbidden legacy rows and overrides for USER and DEVELOPER', () => {
    const user = resolveEffectivePermissions({
      role: 'USER',
      rolePermissions: ['users.view', 'roles.manage', 'system.audit.view', 'news.view'],
      overrides: [
        { key: 'users.suspend', effect: 'GRANT' },
        { key: 'system.settings.manage', effect: 'GRANT' },
        { key: 'heartbeat.manage', effect: 'GRANT' },
      ],
      now: { epochMilliseconds: 1_000 },
    });
    expect([...user]).toEqual(['news.view']);

    const developer = resolveEffectivePermissions({
      role: 'DEVELOPER',
      rolePermissions: ['developer.view', 'analytics.view', 'roles.assign', 'moderation.decide'],
      overrides: [{ key: 'discord.bot.manage', effect: 'GRANT' }],
      now: { epochMilliseconds: 1_000 },
    });
    expect([...developer].sort()).toEqual(['developer.view']);
  });

  it('never gives ADMIN a SYSTEM_ADMIN-exclusive permission through bundle or override', () => {
    const effective = resolveEffectivePermissions({
      role: 'ADMIN',
      rolePermissions: ['roles.manage', 'system.settings.manage', 'heartbeat.manage', 'discord.bot.manage', 'users.view', 'system.audit.view'],
      overrides: [
        { key: 'roles.manage', effect: 'GRANT' },
        { key: 'heartbeat.manage', effect: 'GRANT' },
      ],
      now: { epochMilliseconds: 1_000 },
    });
    for (const key of SYSTEM_ADMIN_ONLY_PERMISSIONS) {
      expect(hasPermissionKey(effective, key)).toBe(false);
    }
    expect(hasPermissionKey(effective, 'users.view')).toBe(true);
    expect(hasPermissionKey(effective, 'system.audit.view')).toBe(true);
  });

  it('lets DENY win over role bundle and GRANT', () => {
    const effective = resolveEffectivePermissions({
      role: 'DEVELOPER',
      rolePermissions: ['developer.view', 'developer.manage'],
      overrides: [
        { key: 'developer.manage', effect: 'DENY' },
        { key: 'store.view', effect: 'GRANT' },
        { key: 'store.view', effect: 'DENY' },
      ],
      now: { epochMilliseconds: 1_000 },
    });
    expect(hasPermissionKey(effective, 'developer.view')).toBe(true);
    expect(hasPermissionKey(effective, 'developer.manage')).toBe(false);
    expect(hasPermissionKey(effective, 'store.view')).toBe(false);
  });

  it('lets DENY win even when a GRANT is listed after it', () => {
    const effective = resolveEffectivePermissions({
      role: 'ADMIN',
      rolePermissions: ['users.view'],
      overrides: [
        { key: 'users.view', effect: 'DENY' },
        { key: 'users.view', effect: 'GRANT' },
      ],
      now: { epochMilliseconds: 1_000 },
    });
    expect(hasPermissionKey(effective, 'users.view')).toBe(false);
  });

  it('ignores expired overrides (both GRANT and DENY)', () => {
    const effective = resolveEffectivePermissions({
      role: 'USER',
      rolePermissions: [],
      overrides: [
        { key: 'news.view', effect: 'GRANT', expiresAt: { epochMilliseconds: 999 } },
        { key: 'news.create', effect: 'GRANT', expiresAt: { epochMilliseconds: 1_001 } },
      ],
      now: { epochMilliseconds: 1_000 },
    });
    expect(hasPermissionKey(effective, 'news.view')).toBe(false);
    expect(hasPermissionKey(effective, 'news.create')).toBe(true);
  });

  it('ignores unknown permission keys', () => {
    const effective = resolveEffectivePermissions({
      role: 'USER',
      rolePermissions: ['unknown.key' as never],
      overrides: [{ key: 'unknown.override' as never, effect: 'GRANT' }],
      now: { epochMilliseconds: 1_000 },
    });
    expect(effective.size).toBe(0);
  });
});

describe('canActorModifyPermission', () => {
  it('allows only SYSTEM_ADMIN to change protected permissions', () => {
    expect(canActorModifyPermission('ADMIN', 'roles.manage')).toBe(false);
    expect(canActorModifyPermission('ADMIN', 'users.view')).toBe(true);
    expect(canActorModifyPermission('SYSTEM_ADMIN', 'roles.manage')).toBe(true);
    expect(canActorModifyPermission('USER', 'heartbeat.manage')).toBe(false);
  });
});

describe('permission-management helpers', () => {
  it('lets ADMIN manage only allowed non-protected permissions for USER/DEVELOPER that ADMIN holds itself', () => {
    const adminPermissions = new Set(['users.view', 'news.view', 'developer.manage'] as const);
    expect(canActorChangeRolePermission({ actorRole: 'ADMIN', actorPermissions: adminPermissions, targetRole: 'DEVELOPER', permissionKey: 'news.view' })).toBe(true);
    expect(canActorChangeRolePermission({ actorRole: 'ADMIN', actorPermissions: new Set(['news.view'] as const), targetRole: 'DEVELOPER', permissionKey: 'developer.manage' })).toBe(false);
    expect(canActorChangeRolePermission({ actorRole: 'ADMIN', actorPermissions: adminPermissions, targetRole: 'USER', permissionKey: 'developer.manage' })).toBe(false);
    expect(canActorChangeRolePermission({ actorRole: 'ADMIN', actorPermissions: adminPermissions, targetRole: 'ADMIN', permissionKey: 'news.view' })).toBe(false);
    expect(canActorChangeRolePermission({ actorRole: 'ADMIN', actorPermissions: adminPermissions, targetRole: 'SYSTEM_ADMIN', permissionKey: 'news.view' })).toBe(false);
    expect(canActorChangeRolePermission({ actorRole: 'ADMIN', actorPermissions: new Set(['system.notifications.manage'] as const), targetRole: 'DEVELOPER', permissionKey: 'system.notifications.manage' })).toBe(false);
  });

  it('lets SYSTEM_ADMIN manage every allowed permission of non-SYSTEM_ADMIN roles', () => {
    expect(canActorChangeRolePermission({ actorRole: 'SYSTEM_ADMIN', actorPermissions: new Set(), targetRole: 'ADMIN', permissionKey: 'users.view' })).toBe(true);
    expect(canActorChangeRolePermission({ actorRole: 'SYSTEM_ADMIN', actorPermissions: new Set(), targetRole: 'ADMIN', permissionKey: 'roles.manage' })).toBe(false);
    expect(canActorChangeRolePermission({ actorRole: 'SYSTEM_ADMIN', actorPermissions: new Set(), targetRole: 'ADMIN', permissionKey: 'heartbeat.manage' })).toBe(false);
    expect(canActorChangeRolePermission({ actorRole: 'SYSTEM_ADMIN', actorPermissions: new Set(), targetRole: 'SYSTEM_ADMIN', permissionKey: 'news.view' })).toBe(false);
  });

  it('offers overrides for ADMIN actors only where the server permits them', () => {
    const adminPermissions = new Set(['users.view', 'news.view', 'developer.manage', 'roles.manage', 'store.view'] as const);

    const forUser = listManageableUserOverridePermissions({
      actorRole: 'ADMIN',
      actorPermissions: adminPermissions,
      targetRole: 'USER',
    });
    expect(forUser).toEqual(expect.arrayContaining(['news.view']));
    expect(forUser).toContain('store.view');
    expect(forUser).not.toContain('users.view');
    expect(forUser).not.toContain('developer.manage');

    const forDeveloper = listManageableUserOverridePermissions({
      actorRole: 'ADMIN',
      actorPermissions: adminPermissions,
      targetRole: 'DEVELOPER',
    });
    expect(forDeveloper).toContain('developer.manage');
    expect(forDeveloper).not.toContain('news.publish');
    expect(forDeveloper).not.toContain('users.view');

    // ADMIN may not touch ADMIN targets, SYSTEM_ADMIN targets or protected keys.
    expect(
      listManageableUserOverridePermissions({
        actorRole: 'ADMIN',
        actorPermissions: adminPermissions,
        targetRole: 'ADMIN',
      }),
    ).toEqual([]);
    expect(
      listManageableUserOverridePermissions({
        actorRole: 'ADMIN',
        actorPermissions: adminPermissions,
        targetRole: 'SYSTEM_ADMIN',
      }),
    ).toEqual([]);
    const withoutHeldPermission = listManageableUserOverridePermissions({
      actorRole: 'ADMIN',
      actorPermissions: new Set(['users.view'] as const),
      targetRole: 'USER',
    });
    expect(withoutHeldPermission).not.toContain('news.view');
    expect(withoutHeldPermission).not.toContain('store.view');
    for (const key of withoutHeldPermission) {
      expect(isProtectedPermission(key)).toBe(false);
      expect(isSystemAdminOnlyPermission(key)).toBe(false);
    }
  });

  it('offers nothing to DEVELOPER actors and only target-allowed keys to SYSTEM_ADMIN', () => {
    expect(
      listManageableUserOverridePermissions({
        actorRole: 'DEVELOPER',
        actorPermissions: new Set(PERMISSION_KEYS),
        targetRole: 'USER',
      }),
    ).toEqual([]);
    expect(
      listManageableUserOverridePermissions({
        actorRole: 'DEVELOPER',
        actorPermissions: new Set(PERMISSION_KEYS),
        targetRole: 'DEVELOPER',
      }),
    ).toEqual([]);

    const forAdminTarget = listManageableUserOverridePermissions({
      actorRole: 'SYSTEM_ADMIN',
      actorPermissions: new Set(),
      targetRole: 'ADMIN',
    });
    for (const key of SYSTEM_ADMIN_ONLY_PERMISSIONS) {
      expect(forAdminTarget).not.toContain(key);
    }
    expect(forAdminTarget).toContain('users.view');
    expect(forAdminTarget).toContain('news.view');

    const forUserTarget = listManageableUserOverridePermissions({
      actorRole: 'SYSTEM_ADMIN',
      actorPermissions: new Set(),
      targetRole: 'USER',
    });
    expect(forUserTarget.sort()).toEqual([...ROLE_ALLOWED_PERMISSIONS.USER].sort());
    expect(
      listManageableUserOverridePermissions({
        actorRole: 'SYSTEM_ADMIN',
        actorPermissions: new Set(),
        targetRole: 'SYSTEM_ADMIN',
      }),
    ).toEqual([]);
  });

  it('offers only target-role-allowed permissions the server would accept', () => {
    const roles = ['USER', 'DEVELOPER', 'ADMIN', 'SYSTEM_ADMIN'] as const;
    for (const actorRole of roles) {
      const actorPermissions = new Set(PERMISSION_KEYS);
      for (const targetRole of roles) {
        const offered = listManageableUserOverridePermissions({
          actorRole,
          actorPermissions,
          targetRole,
        });
        for (const permissionKey of offered) {
          // Every offered key is allowed for the target role and the server
          // accepts at least one effect for it (GRANT is the default option).
          expect(isPermissionAllowedForRole(targetRole, permissionKey)).toBe(true);
          expect(
            canActorManageUserPermission({
              actorRole,
              actorPermissions,
              targetRole,
              permissionKey,
              effect: 'GRANT',
            }),
          ).toBe(true);
        }
        if (actorRole === 'SYSTEM_ADMIN' && targetRole !== 'SYSTEM_ADMIN') {
          const expected = PERMISSION_KEYS.filter((key) =>
            isPermissionAllowedForRole(targetRole, key),
          );
          expect([...offered].sort()).toEqual([...expected].sort());
        }
        if (actorRole === 'ADMIN') {
          const expected = PERMISSION_KEYS.filter(
            (key) =>
              isPermissionAllowedForRole(targetRole, key) &&
              !isProtectedPermission(key) &&
              !isSystemAdminOnlyPermission(key) &&
              targetRole !== 'ADMIN' &&
              targetRole !== 'SYSTEM_ADMIN',
          );
          expect([...offered].sort()).toEqual([...expected].sort());
        }
        if (actorRole === 'DEVELOPER' || targetRole === 'SYSTEM_ADMIN') {
          expect(offered).toEqual([]);
        }
      }
    }
  });

  it('governs user overrides by target role, own permission and protection', () => {
    const adminPermissions = new Set(['users.view', 'news.view'] as const);
    expect(canActorManageUserPermission({ actorRole: 'ADMIN', actorPermissions: adminPermissions, targetRole: 'USER', permissionKey: 'news.view', effect: 'GRANT' })).toBe(true);
    expect(canActorManageUserPermission({ actorRole: 'ADMIN', actorPermissions: adminPermissions, targetRole: 'ADMIN', permissionKey: 'news.view', effect: 'GRANT' })).toBe(false);
    expect(canActorManageUserPermission({ actorRole: 'ADMIN', actorPermissions: adminPermissions, targetRole: 'SYSTEM_ADMIN', permissionKey: 'news.view', effect: 'DENY' })).toBe(false);
    expect(canActorManageUserPermission({ actorRole: 'ADMIN', actorPermissions: new Set(['developer.manage'] as const), targetRole: 'USER', permissionKey: 'developer.manage', effect: 'GRANT' })).toBe(false);
    expect(canActorManageUserPermission({ actorRole: 'SYSTEM_ADMIN', actorPermissions: new Set(), targetRole: 'ADMIN', permissionKey: 'roles.manage', effect: 'GRANT' })).toBe(false);
    expect(canActorManageUserPermission({ actorRole: 'SYSTEM_ADMIN', actorPermissions: new Set(), targetRole: 'ADMIN', permissionKey: 'users.view', effect: 'GRANT' })).toBe(true);
    expect(canActorManageUserPermission({ actorRole: 'SYSTEM_ADMIN', actorPermissions: new Set(), targetRole: 'ADMIN', permissionKey: 'heartbeat.manage', effect: 'GRANT' })).toBe(false);
  });
});

describe('role allowlists', () => {
  it('restricts USER and DEVELOPER to permitted modules and keeps system.audit.view read-only for ADMIN', () => {
    for (const key of ROLE_ALLOWED_PERMISSIONS.USER) {
      expect(key.startsWith('news.') || key === 'store.view').toBe(true);
    }
    for (const key of ROLE_ALLOWED_PERMISSIONS.DEVELOPER) {
      expect(key.startsWith('developer.') || key.startsWith('news.') || key === 'store.view').toBe(true);
    }
    for (const key of ['users.view', 'users.suspend', 'roles.assign', 'roles.manage', 'analytics.view']) {
      expect(isPermissionAllowedForRole('USER', key)).toBe(false);
      expect(isPermissionAllowedForRole('DEVELOPER', key)).toBe(false);
    }
    for (const key of SYSTEM_ADMIN_ONLY_PERMISSIONS) {
      expect(isSystemAdminOnlyPermission(key)).toBe(true);
      expect(isPermissionAllowedForRole('ADMIN', key)).toBe(false);
      expect(isPermissionAllowedForRole('SYSTEM_ADMIN', key)).toBe(true);
    }
    expect(isPermissionAllowedForRole('ADMIN', 'system.audit.view')).toBe(true);
    expect(isPermissionAllowedForRole('ADMIN', 'users.view')).toBe(true);
  });
});
