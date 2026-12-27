/**
 * @jest-environment node
 *
 * Security tests for the Phase 2 permission administration endpoints:
 * authorization failures, CSRF (cross-origin), missing reason and permission
 * mapping (GRANT -> roles.assign, DENY/NONE -> roles.revoke).
 */
jest.mock('@/lib/server-auth', () => ({
  requirePermissionSession: jest.fn(),
  requireAdminSession: jest.fn(),
  requireAnyPermissionSession: jest.fn(),
}));

jest.mock('@/lib/permission-service', () => ({
  getPermissionMatrix: jest.fn(),
  setRolePermission: jest.fn(),
  setUserPermissionOverride: jest.fn(),
  listUserPermissionOverrides: jest.fn(),
  getEffectivePermissions: jest.fn(),
}));

jest.mock('@/lib/rate-limit-http', () => ({
  enforceRateLimits: jest.fn().mockResolvedValue(null),
}));

jest.mock('@/lib/db', () => ({
  db: {
    orm: {
      public: {
        User: { first: jest.fn() },
      },
    },
  },
}));

import { ForbiddenError } from '@/lib/auth-service';
import {
  requireAdminSession,
  requireAnyPermissionSession,
  requirePermissionSession,
} from '@/lib/server-auth';
import {
  getEffectivePermissions,
  getPermissionMatrix,
  listUserPermissionOverrides,
  setRolePermission,
  setUserPermissionOverride,
} from '@/lib/permission-service';
import { db } from '@/lib/db';
import { GET as getRoles, PATCH as patchRoles } from '@/app/api/admin/roles/route';
import {
  GET as getUserPermissions,
  PUT as putUserPermissions,
} from '@/app/api/admin/users/[id]/permissions/route';

const requirePermissionMock = jest.mocked(requirePermissionSession);
const requireAdminMock = jest.mocked(requireAdminSession);
const requireAnyMock = jest.mocked(requireAnyPermissionSession);
const matrixMock = jest.mocked(getPermissionMatrix);
const setRoleMock = jest.mocked(setRolePermission);
const setOverrideMock = jest.mocked(setUserPermissionOverride);
const listOverridesMock = jest.mocked(listUserPermissionOverrides);
const effectiveMock = jest.mocked(getEffectivePermissions);
const userFirstMock = jest.mocked(db.orm.public.User.first);

const ADMIN = { id: 'admin-1', role: 'ADMIN' as const } as never;
const context = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  jest.clearAllMocks();
  requirePermissionMock.mockResolvedValue(ADMIN);
  requireAdminMock.mockResolvedValue(ADMIN);
  requireAnyMock.mockResolvedValue(ADMIN);
  matrixMock.mockResolvedValue({
    USER: [],
    DEVELOPER: ['developer.view'],
    ADMIN: ['users.view'],
    SYSTEM_ADMIN: ['users.view'],
  } as never);
  setRoleMock.mockResolvedValue({ changed: true } as never);
  setOverrideMock.mockResolvedValue({ changed: true } as never);
  listOverridesMock.mockResolvedValue([]);
  effectiveMock.mockResolvedValue(new Set(['users.view']) as never);
  userFirstMock.mockResolvedValue({ id: 'user-1', role: 'USER' } as never);
});

describe('/api/admin/roles', () => {
  it('rejects reads without roles.view', async () => {
    requirePermissionMock.mockRejectedValue(new ForbiddenError('keine Rechte'));

    const response = await getRoles();

    expect(response.status).toBe(403);
    expect(matrixMock).not.toHaveBeenCalled();
  });

  it('returns matrix for roles.view', async () => {
    const response = await getRoles();

    expect(response.status).toBe(200);
    expect(requirePermissionMock).toHaveBeenCalledWith('roles.view');
    const body = await response.json();
    expect(body.matrix.DEVELOPER).toEqual(['developer.view']);
  });

  it('rejects cross-origin mutations before touching the service', async () => {
    const request = new Request('http://localhost/api/admin/roles', {
      method: 'PATCH',
      headers: { origin: 'https://evil.example', host: 'localhost' },
      body: JSON.stringify({
        role: 'USER',
        permissionKey: 'news.view',
        granted: true,
        reason: 'Testgrund',
      }),
    });

    const response = await patchRoles(request);

    expect(response.status).toBe(403);
    expect(requireAnyMock).not.toHaveBeenCalled();
    expect(setRoleMock).not.toHaveBeenCalled();
  });

  it('rejects a mutation without an Origin header', async () => {
    const request = new Request('http://localhost/api/admin/roles', {
      method: 'PATCH',
      headers: { host: 'localhost' },
      body: JSON.stringify({ role: 'USER', permissionKey: 'news.view', granted: true, reason: 'Testgrund' }),
    });
    const response = await patchRoles(request);
    expect(response.status).toBe(403);
    expect(setRoleMock).not.toHaveBeenCalled();
  });

  it('rejects a mutation without a reason', async () => {
    const request = new Request('http://localhost/api/admin/roles', {
      method: 'PATCH',
      headers: { origin: 'http://localhost:3000',  host: 'localhost'  },
      body: JSON.stringify({
        role: 'USER',
        permissionKey: 'news.view',
        granted: true,
        reason: 'x',
      }),
    });

    const response = await patchRoles(request);

    expect(response.status).toBe(400);
    expect(setRoleMock).not.toHaveBeenCalled();
  });

  it('passes the verified actor to the service for allowed changes', async () => {
    const request = new Request('http://localhost/api/admin/roles', {
      method: 'PATCH',
      headers: { origin: 'http://localhost:3000',  host: 'localhost', 'user-agent': 'jest'  },
      body: JSON.stringify({
        role: 'DEVELOPER',
        permissionKey: 'news.view',
        granted: true,
        reason: 'Redaktionelle Einsicht',
      }),
    });

    const response = await patchRoles(request);

    expect(response.status).toBe(200);
    expect(requireAnyMock).toHaveBeenCalledWith(['roles.manage', 'roles.assign', 'roles.revoke']);
    expect(setRoleMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'admin-1',
        role: 'DEVELOPER',
        permissionKey: 'news.view',
        granted: true,
        reason: 'Redaktionelle Einsicht',
      }),
    );
  });

  it('does not allow SYSTEM_ADMIN as editable bundle', async () => {
    const request = new Request('http://localhost/api/admin/roles', {
      method: 'PATCH',
      headers: { origin: 'http://localhost:3000',  host: 'localhost'  },
      body: JSON.stringify({
        role: 'SYSTEM_ADMIN',
        permissionKey: 'news.view',
        granted: false,
        reason: 'Versuch',
      }),
    });

    const response = await patchRoles(request);

    expect(response.status).toBe(400);
    expect(setRoleMock).not.toHaveBeenCalled();
  });
});

describe('/api/admin/users/[id]/permissions', () => {
  it('requires users.view or roles.view for reads', async () => {
    requireAnyMock.mockRejectedValue(new ForbiddenError('keine Rechte'));

    const response = await getUserPermissions(new Request('http://localhost'), context('user-1'));

    expect(response.status).toBe(403);
    expect(requireAnyMock).toHaveBeenCalledWith(['users.view', 'roles.view']);
    expect(listOverridesMock).not.toHaveBeenCalled();
  });

  it('returns 404 for unknown users', async () => {
    userFirstMock.mockResolvedValue(null);

    const response = await getUserPermissions(new Request('http://localhost'), context('missing'));

    expect(response.status).toBe(404);
  });

  it('requires roles.assign for GRANT', async () => {
    const request = new Request('http://localhost/api/admin/users/user-1/permissions', {
      method: 'PUT',
      headers: { origin: 'http://localhost:3000',  host: 'localhost'  },
      body: JSON.stringify({
        permissionKey: 'news.view',
        effect: 'GRANT',
        reason: 'Freigabe',
      }),
    });

    const response = await putUserPermissions(request, context('user-1'));

    expect(response.status).toBe(200);
    expect(requireAdminMock).toHaveBeenCalledWith('roles.assign');
    expect(setOverrideMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'admin-1',
        targetUserId: 'user-1',
        effect: 'GRANT',
      }),
    );
  });

  it('requires roles.revoke for DENY and NONE', async () => {
    for (const effect of ['DENY', 'NONE'] as const) {
      requireAdminMock.mockClear();
      const request = new Request('http://localhost/api/admin/users/user-1/permissions', {
        method: 'PUT',
        headers: { origin: 'http://localhost:3000',  host: 'localhost'  },
        body: JSON.stringify({ permissionKey: 'news.view', effect, reason: 'Entzug' }),
      });

      const response = await putUserPermissions(request, context('user-1'));

      expect(response.status).toBe(200);
      expect(requireAdminMock).toHaveBeenCalledWith('roles.revoke');
    }
  });

  it('rejects cross-origin mutation', async () => {
    const request = new Request('http://localhost/api/admin/users/user-1/permissions', {
      method: 'PUT',
      headers: { origin: 'https://evil.example', host: 'localhost' },
      body: JSON.stringify({ permissionKey: 'news.view', effect: 'GRANT', reason: 'Freigabe' }),
    });

    const response = await putUserPermissions(request, context('user-1'));

    expect(response.status).toBe(403);
    expect(setOverrideMock).not.toHaveBeenCalled();
  });

  it('maps service protection errors to 403', async () => {
    setOverrideMock.mockRejectedValue(new ForbiddenError('Eigene Rechte gesperrt'));
    const request = new Request('http://localhost/api/admin/users/admin-1/permissions', {
      method: 'PUT',
      headers: { origin: 'http://localhost:3000',  host: 'localhost'  },
      body: JSON.stringify({ permissionKey: 'news.view', effect: 'GRANT', reason: 'Selbst' }),
    });

    const response = await putUserPermissions(request, context('admin-1'));

    expect(response.status).toBe(403);
  });
});
