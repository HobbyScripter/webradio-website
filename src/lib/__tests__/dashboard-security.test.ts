/**
 * Security tests for dashboard authorization guards, role matrix enforcement,
 * and privilege-escalation protections.
 */
import type { Role } from '@/lib/validations';

const mockGetServerSession = jest.fn();
const mockValidateDatabaseSessionById = jest.fn();
const mockAssertPermission = jest.fn();

jest.mock('next/server', () => ({
  connection: jest.fn(() => Promise.resolve()),
}));

jest.mock('next-auth', () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}));

jest.mock('@/lib/auth', () => ({
  authOptions: {},
}));

jest.mock('@/lib/auth-service', () => {
  const actual = jest.requireActual('@/lib/auth-service');
  return {
    ...actual,
    validateDatabaseSessionById: (...args: unknown[]) =>
      mockValidateDatabaseSessionById(...args),
  };
});

jest.mock('@/lib/permission-service', () => ({
  assertPermission: (...args: unknown[]) => mockAssertPermission(...args),
  assertAnyPermission: jest.fn(),
  getEffectivePermissions: jest.fn(() => Promise.resolve(new Set())),
}));

jest.mock('@/lib/audit-log', () => ({
  recordAuditEvent: jest.fn().mockResolvedValue(undefined),
  recordPrivilegedActionDenied: jest.fn().mockResolvedValue(undefined),
}));

import {
  requireDeveloperOrSystemAdminSession,
  requireDeveloperSession,
  requireRoleSession,
} from '@/lib/server-auth';
import { ForbiddenError } from '@/lib/auth-service';
import { assignableRoleSchema } from '@/lib/validations';
import {
  PERMISSION_DEFINITIONS,
  canActorModifyPermission,
  isProtectedPermission,
} from '@/lib/permissions';

function mockSessionAs(role: Role) {
  mockGetServerSession.mockResolvedValue({
    user: { id: `user-${role}`, sessionId: `session-${role}` },
  });
  mockValidateDatabaseSessionById.mockResolvedValue({
    user: {
      id: `user-${role}`,
      email: `${role.toLowerCase()}@webradio.test`,
      name: role,
      role,
      emailVerified: null,
    },
    session: {
      id: `session-${role}`,
      expiresAt: Temporal.Now.instant().add({ hours: 1 }),
    },
  });
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('Dashboard server-side authorization matrix', () => {
  const developerMatrix: Array<[Role, boolean]> = [
    ['USER', false],
    ['DEVELOPER', true],
    ['ADMIN', false], // Critical: ADMIN must NOT access Developer Dashboard
    ['SYSTEM_ADMIN', true],
  ];

  it.each(developerMatrix)(
    'requireDeveloperOrSystemAdminSession(%s) allowed=%s',
    async (role, allowed) => {
      mockSessionAs(role);
      if (allowed) {
        await expect(requireDeveloperOrSystemAdminSession()).resolves.toMatchObject({ role });
      } else {
        await expect(requireDeveloperOrSystemAdminSession()).rejects.toBeInstanceOf(ForbiddenError);
      }
    },
  );

  it.each(developerMatrix)(
    'requireDeveloperSession(%s) allowed=%s',
    async (role, allowed) => {
      mockSessionAs(role);
      if (allowed) {
        await expect(requireDeveloperSession('developer.view')).resolves.toMatchObject({ role });
        expect(mockAssertPermission).toHaveBeenCalledWith(
          expect.objectContaining({ role }),
          'developer.view',
        );
      } else {
        await expect(requireDeveloperSession('developer.view')).rejects.toBeInstanceOf(
          ForbiddenError,
        );
        expect(mockAssertPermission).not.toHaveBeenCalled();
      }
    },
  );

  const adminMatrix: Array<[Role, boolean]> = [
    ['USER', false],
    ['DEVELOPER', false],
    ['ADMIN', true],
    ['SYSTEM_ADMIN', true],
  ];

  it.each(adminMatrix)('requireRoleSession(ADMIN) as %s allowed=%s', async (role, allowed) => {
    mockSessionAs(role);
    if (allowed) {
      await expect(requireRoleSession('ADMIN')).resolves.toMatchObject({ role });
    } else {
      await expect(requireRoleSession('ADMIN')).rejects.toBeInstanceOf(ForbiddenError);
    }
  });

  const systemAdminMatrix: Array<[Role, boolean]> = [
    ['USER', false],
    ['DEVELOPER', false],
    ['ADMIN', false],
    ['SYSTEM_ADMIN', true],
  ];

  it.each(systemAdminMatrix)(
    'requireRoleSession(SYSTEM_ADMIN) as %s allowed=%s',
    async (role, allowed) => {
      mockSessionAs(role);
      if (allowed) {
        await expect(requireRoleSession('SYSTEM_ADMIN')).resolves.toMatchObject({ role });
      } else {
        await expect(requireRoleSession('SYSTEM_ADMIN')).rejects.toBeInstanceOf(ForbiddenError);
      }
    },
  );
});

describe('Privilege escalation defenses', () => {
  it('never allows SYSTEM_ADMIN to be assigned through HTTP schemas', () => {
    expect(assignableRoleSchema.safeParse('SYSTEM_ADMIN').success).toBe(false);
    expect(assignableRoleSchema.safeParse('ADMIN').success).toBe(true);
    expect(assignableRoleSchema.safeParse('DEVELOPER').success).toBe(true);
    expect(assignableRoleSchema.safeParse('USER').success).toBe(true);
  });

  it('blocks ADMIN from modifying any protected permission while allowing SYSTEM_ADMIN', () => {
    const protectedDefs = PERMISSION_DEFINITIONS.filter((def) => def.protected);
    expect(protectedDefs.length).toBeGreaterThan(0);

    for (const def of protectedDefs) {
      expect(isProtectedPermission(def.key)).toBe(true);
      expect(canActorModifyPermission('USER', def.key)).toBe(false);
      expect(canActorModifyPermission('DEVELOPER', def.key)).toBe(false);
      expect(canActorModifyPermission('ADMIN', def.key)).toBe(false);
      expect(canActorModifyPermission('SYSTEM_ADMIN', def.key)).toBe(true);
    }
  });
});
