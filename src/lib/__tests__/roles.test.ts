import {
  canAccessDashboard,
  getAccountNavItems,
  hasRole,
  isDeveloperOrSystemAdmin,
  ROLE_LABEL_KEYS,
  ROLE_ORDER,
} from '../roles';

describe('role hierarchy', () => {
  it('orders USER < DEVELOPER < ADMIN < SYSTEM_ADMIN', () => {
    expect(hasRole('USER', 'USER')).toBe(true);
    expect(hasRole('USER', 'DEVELOPER')).toBe(false);
    expect(hasRole('DEVELOPER', 'DEVELOPER')).toBe(true);
    expect(hasRole('DEVELOPER', 'ADMIN')).toBe(false);
    expect(hasRole('ADMIN', 'ADMIN')).toBe(true);
    expect(hasRole('ADMIN', 'SYSTEM_ADMIN')).toBe(false);
    expect(hasRole('SYSTEM_ADMIN', 'SYSTEM_ADMIN')).toBe(true);
    expect(hasRole('SYSTEM_ADMIN', 'ADMIN')).toBe(true);
    expect(hasRole('SYSTEM_ADMIN', 'DEVELOPER')).toBe(true);
  });

  it('ranks every role exactly once', () => {
    expect(new Set(ROLE_ORDER).size).toBe(4);
    for (const role of ROLE_ORDER) {
      expect(ROLE_LABEL_KEYS[role]).toMatch(/^roles\./);
    }
  });

  it('enforces the exact dashboard access matrix', () => {
    expect(canAccessDashboard('USER', 'admin')).toBe(false);
    expect(canAccessDashboard('USER', 'system-admin')).toBe(false);
    expect(canAccessDashboard('USER', 'developer')).toBe(false);

    expect(canAccessDashboard('DEVELOPER', 'admin')).toBe(false);
    expect(canAccessDashboard('DEVELOPER', 'system-admin')).toBe(false);
    expect(canAccessDashboard('DEVELOPER', 'developer')).toBe(true);

    expect(canAccessDashboard('ADMIN', 'admin')).toBe(true);
    expect(canAccessDashboard('ADMIN', 'system-admin')).toBe(false);
    expect(canAccessDashboard('ADMIN', 'developer')).toBe(false);

    expect(canAccessDashboard('SYSTEM_ADMIN', 'admin')).toBe(true);
    expect(canAccessDashboard('SYSTEM_ADMIN', 'system-admin')).toBe(true);
    expect(canAccessDashboard('SYSTEM_ADMIN', 'developer')).toBe(true);

    expect(isDeveloperOrSystemAdmin('USER')).toBe(false);
    expect(isDeveloperOrSystemAdmin('DEVELOPER')).toBe(true);
    expect(isDeveloperOrSystemAdmin('ADMIN')).toBe(false);
    expect(isDeveloperOrSystemAdmin('SYSTEM_ADMIN')).toBe(true);
  });
});

describe('account navigation', () => {
  it('shows account pages and the developer-access entry to USER', () => {
    const keys = getAccountNavItems('USER').map((item) => item.key);
    // `developer-access` is the application page, not the developer dashboard:
    // it is open to every account and grants nothing by itself.
    expect(keys).toEqual([
      'account',
      'notifications',
      'radio-stations',
      'profile',
      'security',
      'language',
      'developer-access',
    ]);
    expect(keys).not.toContain('developer');
    expect(keys).not.toContain('admin');
    expect(keys).not.toContain('system-admin');
  });

  it('adds the developer dashboard for DEVELOPER but no admin links', () => {
    const keys = getAccountNavItems('DEVELOPER').map((item) => item.key);
    expect(keys).toContain('developer');
    expect(keys).not.toContain('admin');
    expect(keys).not.toContain('system-admin');
  });

  it('adds only the admin dashboard for ADMIN (not developer or system administration)', () => {
    const keys = getAccountNavItems('ADMIN').map((item) => item.key);
    expect(keys).not.toContain('developer');
    expect(keys).toContain('admin');
    expect(keys).not.toContain('system-admin');
  });

  it('gives SYSTEM_ADMIN every section', () => {
    const keys = getAccountNavItems('SYSTEM_ADMIN').map((item) => item.key);
    expect(keys).toEqual([
      'account',
      'notifications',
      'radio-stations',
      'profile',
      'security',
      'language',
      'developer-access',
      'developer',
      'admin',
      'system-admin',
    ]);
  });

  it('treats a missing or unknown role as USER', () => {
    expect(getAccountNavItems(null).map((item) => item.key)).toEqual([
      'account',
      'notifications',
      'radio-stations',
      'profile',
      'security',
      'language',
      'developer-access',
    ]);
    expect(getAccountNavItems(undefined).map((item) => item.key)).toEqual([
      'account',
      'notifications',
      'radio-stations',
      'profile',
      'security',
      'language',
      'developer-access',
    ]);
  });
});
