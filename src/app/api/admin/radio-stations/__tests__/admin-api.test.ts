/**
 * @jest-environment node
 */
jest.mock('@/lib/server-auth', () => ({ getServerAuthSession: jest.fn() }));
jest.mock('@/lib/permission-service', () => ({ assertPermission: jest.fn() }));
jest.mock('@/lib/radio-stations/service', () => {
  const actual = jest.requireActual('@/lib/radio-stations/service');
  return {
    ...actual,
    RadioStationService: {
      getAdminStations: jest.fn(),
      moderateStation: jest.fn(),
      getStationHistory: jest.fn(),
    },
  };
});
jest.mock('@/lib/radio-stations/partner-service', () => {
  const actual = jest.requireActual('@/lib/radio-stations/partner-service');
  return {
    ...actual,
    PartnerService: {
      listForAdmin: jest.fn(),
      setPartnerStatus: jest.fn(),
    },
  };
});
jest.mock('@/lib/radio-stations/datasource-service', () => {
  const actual = jest.requireActual('@/lib/radio-stations/datasource-service');
  return {
    ...actual,
    DataSourceService: {
      getSources: jest.fn(),
      createSource: jest.fn(),
      updateSource: jest.fn(),
    },
  };
});

import { NextRequest } from 'next/server';
import { GET, PATCH } from '@/app/api/admin/radio-stations/route';
import { GET as historyGET } from '@/app/api/admin/radio-stations/[id]/route';
import { GET as partnersGET, PATCH as partnersPATCH } from '@/app/api/admin/radio-stations/partners/route';
import {
  GET as sourcesGET,
  POST as sourcesPOST,
  PATCH as sourcesPATCH,
} from '@/app/api/admin/data-sources/route';
import { RadioStationService } from '@/lib/radio-stations/service';
import { PartnerService } from '@/lib/radio-stations/partner-service';
import { DataSourceService } from '@/lib/radio-stations/datasource-service';
import { getServerAuthSession } from '@/lib/server-auth';
import { assertPermission } from '@/lib/permission-service';
import { DEFAULT_ROLE_PERMISSIONS } from '@/lib/permissions';

const service = RadioStationService as unknown as {
  getAdminStations: jest.Mock;
  moderateStation: jest.Mock;
  getStationHistory: jest.Mock;
};
const partners = PartnerService as unknown as {
  listForAdmin: jest.Mock;
  setPartnerStatus: jest.Mock;
};
const sources = DataSourceService as unknown as {
  getSources: jest.Mock;
  createSource: jest.Mock;
  updateSource: jest.Mock;
};
const session = getServerAuthSession as jest.Mock;
const assertPermissionMock = assertPermission as jest.Mock;

function patchRequest(url: string, body: unknown) {
  return new NextRequest(url, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
    body: JSON.stringify(body),
  });
}

function postRequest(url: string, body: unknown) {
  return new NextRequest(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  session.mockResolvedValue(null);
  assertPermissionMock.mockReset();
  assertPermissionMock.mockResolvedValue(undefined);
});

describe('authorization', () => {
  it('answers 401 without a session', async () => {
    expect((await GET(new NextRequest('http://localhost/api/admin/radio-stations'))).status).toBe(
      401,
    );
    expect((await partnersGET()).status).toBe(401);
    expect((await sourcesGET()).status).toBe(401);
  });

  it('rejects cookie mutations without an Origin header before session lookup', async () => {
    const headers = { 'content-type': 'application/json', host: 'localhost' };
    const raw = (url: string, method: string, body: unknown) =>
      new NextRequest(url, { method, headers, body: JSON.stringify(body) });

    expect(
      (
        await PATCH(
          raw('http://localhost/api/admin/radio-stations', 'PATCH', {
            stationId: 's1',
            action: 'APPROVE',
          }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await partnersPATCH(
          raw('http://localhost/api/admin/radio-stations/partners', 'PATCH', {
            partnerId: 'p1',
            status: 'ACTIVE',
          }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await sourcesPOST(
          raw('http://localhost/api/admin/data-sources', 'POST', { name: 'Quelle' }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await sourcesPATCH(
          raw('http://localhost/api/admin/data-sources', 'PATCH', { id: 'd1', name: 'Neu' }),
        )
      ).status,
    ).toBe(403);
    expect(session).not.toHaveBeenCalled();
    expect(service.moderateStation).not.toHaveBeenCalled();
    expect(partners.setPartnerStatus).not.toHaveBeenCalled();
    expect(sources.createSource).not.toHaveBeenCalled();
    expect(sources.updateSource).not.toHaveBeenCalled();
  });

  it('answers 403 for an authenticated non-admin', async () => {
    session.mockResolvedValue({ user: { id: 'user-1', role: 'USER' } });
    assertPermissionMock.mockRejectedValue(new Error('Forbidden'));

    expect((await GET(new NextRequest('http://localhost/api/admin/radio-stations'))).status).toBe(
      403,
    );
    expect((await partnersGET()).status).toBe(403);
    expect((await sourcesGET()).status).toBe(403);
    expect(
      (
        await PATCH(
          patchRequest('http://localhost/api/admin/radio-stations', {
            stationId: 's1',
            action: 'APPROVE',
          }),
        )
      ).status,
    ).toBe(403);
    expect(service.moderateStation).not.toHaveBeenCalled();
  });
});

describe('moderation endpoint', () => {
  beforeEach(() => {
    session.mockResolvedValue({ user: { id: 'admin-1', role: 'ADMIN' } });
  });

  it('lists stations for admins', async () => {
    service.getAdminStations.mockResolvedValue([{ id: 's1', name: 'A' }]);

    const response = await GET(
      new NextRequest('http://localhost/api/admin/radio-stations?status=SUBMITTED'),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.stations).toHaveLength(1);
    expect(service.getAdminStations).toHaveBeenCalledWith('SUBMITTED');
  });

  it('ignores an unknown status filter', async () => {
    service.getAdminStations.mockResolvedValue([]);
    await GET(new NextRequest('http://localhost/api/admin/radio-stations?status=HACKED'));
    expect(service.getAdminStations).toHaveBeenCalledWith(undefined);
  });

  it('applies a moderation decision with the actor from the session', async () => {
    service.moderateStation.mockResolvedValue({ id: 's1', status: 'PUBLISHED' });

    const response = await PATCH(
      patchRequest('http://localhost/api/admin/radio-stations', {
        stationId: 's1',
        action: 'APPROVE',
        reason: 'Vollständig',
        internalNote: 'Geprüft',
      }),
    );

    expect(response.status).toBe(200);
    expect(service.moderateStation).toHaveBeenCalledWith(
      expect.objectContaining({
        stationId: 's1',
        action: 'APPROVE',
        reason: 'Vollständig',
        internalNote: 'Geprüft',
        performedBy: 'admin-1',
      }),
    );
  });

  it('converts a suspension end date to a Temporal instant', async () => {
    service.moderateStation.mockResolvedValue({ id: 's1' });

    await PATCH(
      patchRequest('http://localhost/api/admin/radio-stations', {
        stationId: 's1',
        action: 'SUSPEND',
        reason: 'Verstoß',
        suspendedUntil: '2027-01-31T12:00:00Z',
      }),
    );

    const call = service.moderateStation.mock.calls[0][0];
    expect(call.suspendedUntil).toBeDefined();
    expect(call.suspendedUntil.toString()).toContain('2027-01-31');
  });

  it('rejects an unknown action and an invalid date', async () => {
    const unknown = await PATCH(
      patchRequest('http://localhost/api/admin/radio-stations', {
        stationId: 's1',
        action: 'DELETE_EVERYTHING',
      }),
    );
    expect(unknown.status).toBe(400);

    const invalidDate = await PATCH(
      patchRequest('http://localhost/api/admin/radio-stations', {
        stationId: 's1',
        action: 'SUSPEND',
        reason: 'x',
        suspendedUntil: 'not-a-date',
      }),
    );
    expect(invalidDate.status).toBe(400);
    expect(service.moderateStation).not.toHaveBeenCalled();
  });

  it('serves the history with internal notes to admins', async () => {
    service.getStationHistory.mockResolvedValue({
      id: 's1',
      moderation: [{ action: 'REJECT', internalNote: 'intern' }],
    });

    const response = await historyGET(new Request('http://localhost/x'), {
      params: Promise.resolve({ id: 's1' }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ station: { id: 's1' } });
  });

  it('answers 404 for an unknown station history', async () => {
    service.getStationHistory.mockResolvedValue(null);
    const response = await historyGET(new Request('http://localhost/x'), {
      params: Promise.resolve({ id: 'missing' }),
    });
    expect(response.status).toBe(404);
  });
});

describe('partner endpoint', () => {
  beforeEach(() => {
    session.mockResolvedValue({ user: { id: 'admin-1', role: 'ADMIN' } });
  });

  it('lists stations and changes a valid partner status', async () => {
    partners.listForAdmin.mockResolvedValue([
      {
        id: 's1',
        name: 'A',
        country: 'DE',
        status: 'PUBLISHED',
        partnerStatus: 'NONE',
        isVerifiedPartner: false,
        publishedAt: null,
      },
    ]);
    const list = await partnersGET();
    expect((await list.json()).stations[0].partnerStatus).toBe('NONE');

    const response = await partnersPATCH(
      patchRequest('http://localhost/api/admin/radio-stations/partners', {
        stationId: 's1',
        status: 'PARTNER',
      }),
    );
    expect(response.status).toBe(200);
    expect(partners.setPartnerStatus).toHaveBeenCalledWith('s1', 'PARTNER', 'admin-1');
  });

  it('rejects an unknown partner status before the service call', async () => {
    const response = await partnersPATCH(
      patchRequest('http://localhost/api/admin/radio-stations/partners', {
        stationId: 's1',
        status: 'VIP',
      }),
    );
    expect(response.status).toBe(400);
    expect(partners.setPartnerStatus).not.toHaveBeenCalled();
  });
});

describe('data source endpoint', () => {
  beforeEach(() => {
    session.mockResolvedValue({ user: { id: 'admin-1', role: 'ADMIN' } });
  });

  it('lists sources', async () => {
    sources.getSources.mockResolvedValue([{ id: 'src1', name: 'Quelle' }]);
    const response = await sourcesGET();
    expect((await response.json()).sources).toHaveLength(1);
  });

  it('creates a source', async () => {
    sources.createSource.mockResolvedValue({
      id: 'src1',
      name: 'Quelle',
      websiteUrl: 'https://example.com',
      country: 'DE',
      sourceType: 'DIRECTORY',
      termsOfUse: null,
      contactEmail: null,
      canImport: true,
      lastImportAt: null,
      lastImportStatus: null,
      errorLog: null,
    });

    const response = await sourcesPOST(
      postRequest('http://localhost/api/admin/data-sources', {
        name: 'Quelle',
        websiteUrl: 'https://example.com',
        sourceType: 'DIRECTORY',
      }),
    );

    expect(response.status).toBe(201);
    expect((await response.json()).source.name).toBe('Quelle');
  });

  it('requires an id when updating and reports a missing source', async () => {
    const missingId = await sourcesPATCH(
      patchRequest('http://localhost/api/admin/data-sources', { name: 'X' }),
    );
    expect(missingId.status).toBe(400);

    sources.updateSource.mockResolvedValue(null);
    const notFound = await sourcesPATCH(
      patchRequest('http://localhost/api/admin/data-sources', { id: 'missing', name: 'X' }),
    );
    expect(notFound.status).toBe(404);
  });
});

describe('data source endpoint permission keys (B-06)', () => {
  const sourceDto = {
    id: 'src1',
    name: 'Quelle',
    websiteUrl: 'https://example.com',
    country: 'DE',
    sourceType: 'DIRECTORY',
    termsOfUse: null,
    contactEmail: null,
    canImport: true,
    lastImportAt: null,
    lastImportStatus: null,
    errorLog: null,
  };

  function enforceRolePermissions() {
    assertPermissionMock.mockImplementation(
      async (user: { role: string }, permission: string) => {
        const role = user.role as keyof typeof DEFAULT_ROLE_PERMISSIONS;
        const allowed: readonly string[] = DEFAULT_ROLE_PERMISSIONS[role] ?? [];
        if (!allowed.includes(permission)) {
          throw new Error('Forbidden');
        }
      },
    );
  }

  beforeEach(() => {
    enforceRolePermissions();
    sources.getSources.mockResolvedValue([{ id: 'src1', name: 'Quelle' }]);
    sources.createSource.mockResolvedValue(sourceDto);
    sources.updateSource.mockResolvedValue(sourceDto);
  });

  it('checks the exact key analytics.view for GET for SYSTEM_ADMIN and ADMIN', async () => {
    session.mockResolvedValue({ user: { id: 'sys-1', role: 'SYSTEM_ADMIN' } });
    expect((await sourcesGET()).status).toBe(200);
    expect(assertPermissionMock).toHaveBeenCalledWith(
      { id: 'sys-1', role: 'SYSTEM_ADMIN' },
      'analytics.view',
    );

    assertPermissionMock.mockClear();
    session.mockResolvedValue({ user: { id: 'admin-1', role: 'ADMIN' } });
    expect((await sourcesGET()).status).toBe(200);
    expect(assertPermissionMock).toHaveBeenCalledWith({ id: 'admin-1', role: 'ADMIN' }, 'analytics.view');
  });

  it('denies GET to DEVELOPER and USER and asserts the analytics.view key', async () => {
    for (const role of ['DEVELOPER', 'USER'] as const) {
      const id = `actor-${role}`;
      session.mockResolvedValue({ user: { id, role } });
      const response = await sourcesGET();
      expect(response.status).toBe(403);
      expect(assertPermissionMock).toHaveBeenCalledWith({ id, role }, 'analytics.view');
    }
    expect(sources.getSources).not.toHaveBeenCalled();
  });

  it('allows POST and PATCH for SYSTEM_ADMIN only with the exact key system.settings.manage', async () => {
    session.mockResolvedValue({ user: { id: 'sys-1', role: 'SYSTEM_ADMIN' } });

    const create = await sourcesPOST(
      postRequest('http://localhost/api/admin/data-sources', {
        name: 'Quelle',
        websiteUrl: 'https://example.com',
        sourceType: 'DIRECTORY',
      }),
    );
    expect(create.status).toBe(201);
    expect(assertPermissionMock).toHaveBeenLastCalledWith(
      { id: 'sys-1', role: 'SYSTEM_ADMIN' },
      'system.settings.manage',
    );

    const update = await sourcesPATCH(
      patchRequest('http://localhost/api/admin/data-sources', { id: 'src1', name: 'Neu' }),
    );
    expect(update.status).toBe(200);
    expect(assertPermissionMock).toHaveBeenLastCalledWith(
      { id: 'sys-1', role: 'SYSTEM_ADMIN' },
      'system.settings.manage',
    );
  });

  it('denies POST and PATCH to ADMIN, DEVELOPER and USER even with forged role fields', async () => {
    for (const role of ['ADMIN', 'DEVELOPER', 'USER'] as const) {
      const id = `actor-${role}`;
      session.mockResolvedValue({ user: { id, role } });
      const forged = {
        id: 'src1',
        name: 'Quelle',
        websiteUrl: 'https://example.com',
        sourceType: 'DIRECTORY',
        role: 'SYSTEM_ADMIN',
        actorId: 'sys-1',
        permissions: ['system.settings.manage'],
      };

      const create = await sourcesPOST(
        postRequest('http://localhost/api/admin/data-sources', forged),
      );
      expect(create.status).toBe(403);
      expect(assertPermissionMock).toHaveBeenLastCalledWith(
        { id, role },
        'system.settings.manage',
      );

      const update = await sourcesPATCH(
        patchRequest('http://localhost/api/admin/data-sources', forged),
      );
      expect(update.status).toBe(403);
      expect(assertPermissionMock).toHaveBeenLastCalledWith(
        { id, role },
        'system.settings.manage',
      );
    }
    expect(sources.createSource).not.toHaveBeenCalled();
    expect(sources.updateSource).not.toHaveBeenCalled();
  });

  it('rejects cross-origin and missing-session requests before any permission check or service call', async () => {
    session.mockResolvedValue({ user: { id: 'sys-1', role: 'SYSTEM_ADMIN' } });
    const crossOrigin = new NextRequest('http://localhost/api/admin/data-sources', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://evil.example',
        host: 'localhost',
      },
      body: JSON.stringify({ name: 'Quelle' }),
    });
    expect((await sourcesPOST(crossOrigin)).status).toBe(403);
    expect(assertPermissionMock).not.toHaveBeenCalled();

    session.mockResolvedValue(null);
    expect(
      (await sourcesPOST(postRequest('http://localhost/api/admin/data-sources', { name: 'Quelle' }))).status,
    ).toBe(401);
    expect(
      (await sourcesPATCH(patchRequest('http://localhost/api/admin/data-sources', { id: 'src1' }))).status,
    ).toBe(401);
    expect(assertPermissionMock).not.toHaveBeenCalled();
    expect(sources.createSource).not.toHaveBeenCalled();
    expect(sources.updateSource).not.toHaveBeenCalled();
  });
});
