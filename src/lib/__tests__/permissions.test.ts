/**
 * Unit tests for the pure permission catalog and resolution rules.
 */
import {
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_DEFINITIONS,
  PERMISSION_KEYS,
  PERMISSION_MODULES,
  canActorModifyPermission,
  getPermissionDefinition,
  hasPermissionKey,
  isPermissionKey,
  isProtectedPermission,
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
    // ADMIN keeps every catalog permission, DEVELOPER keeps its portal rights.
    expect(DEFAULT_ROLE_PERMISSIONS.ADMIN).toEqual(PERMISSION_KEYS);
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
      rolePermissions: ['users.view'],
      overrides: [
        { key: 'news.view', effect: 'GRANT' },
        { key: 'store.view', effect: 'GRANT', expiresAt: null },
      ],
      now: { epochMilliseconds: 1_000 },
    });
    expect([...effective].sort()).toEqual(['news.view', 'store.view', 'users.view']);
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
