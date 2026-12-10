/**
 * @jest-environment node
 */
jest.mock('@/lib/server-auth', () => ({ getServerAuthSession: jest.fn() }));
jest.mock('@/i18n/server', () => ({ getRequestLocale: jest.fn(async () => 'de') }));
jest.mock('@/lib/rate-limit-http', () => ({
  enforceRateLimits: jest.fn(async () => null),
}));
jest.mock('@/lib/radio-stations/service', () => {
  const actual = jest.requireActual('@/lib/radio-stations/service');
  return {
    ...actual,
    RadioStationService: {
      getUserOverview: jest.fn(),
      createStation: jest.fn(),
      withdrawStation: jest.fn(),
    },
  };
});

import { NextRequest } from 'next/server';
import { GET, PATCH, POST } from '@/app/api/radio-stations/my/route';
import {
  RadioStationService,
  StationForbiddenError,
} from '@/lib/radio-stations/service';
import { getServerAuthSession } from '@/lib/server-auth';

const service = RadioStationService as unknown as {
  getUserOverview: jest.Mock;
  createStation: jest.Mock;
  withdrawStation: jest.Mock;
};
const session = getServerAuthSession as jest.Mock;

const stationRow = {
  id: 'station-1',
  name: 'Radio Nordsee',
  slug: 'radio-nordsee',
  country: 'DE',
  status: 'SUBMITTED',
  submittedAsSelf: true,
  createdAt: '2026-11-01T10:00:00Z',
  publishedAt: null,
  suspendedUntil: null,
};

function request(method: string, body?: unknown) {
  return new NextRequest('http://localhost/api/radio-stations/my', {
    method,
    ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  session.mockResolvedValue(null);
});

describe('authentication', () => {
  it('returns 401 without a session for GET, POST and PATCH', async () => {
    expect((await GET()).status).toBe(401);
    expect((await POST(request('POST', { name: 'X', country: 'DE' }))).status).toBe(401);
    expect((await PATCH(request('PATCH', { stationId: 's', action: 'WITHDRAW' }))).status).toBe(
      401,
    );
    expect(service.getUserOverview).not.toHaveBeenCalled();
    expect(service.withdrawStation).not.toHaveBeenCalled();
  });
});

describe('GET own stations', () => {
  it('returns the account’s stations without internal fields', async () => {
    session.mockResolvedValue({ user: { id: 'user-1', role: 'USER' } });
    service.getUserOverview.mockResolvedValue([
      {
        station: stationRow,
        submission: {
          id: 'sub-1',
          stationId: 'station-1',
          status: 'SUBMITTED',
          rejectionReason: null,
          submittedAsSelf: true,
          createdAt: '2026-11-01T10:00:00Z',
          messages: [{ id: 'm1', sender: 'MODERATOR', message: 'Bitte ergänzen.', createdAt: null }],
        },
      },
    ]);

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.stations[0].name).toBe('Radio Nordsee');
    expect(body.stations[0].submission.messages[0].message).toBe('Bitte ergänzen.');
    expect(JSON.stringify(body)).not.toContain('internalNote');
    expect(service.getUserOverview).toHaveBeenCalledWith('user-1');
    expect(response.headers.get('cache-control')).toBe('no-store');
  });
});

describe('PATCH withdraw', () => {
  it('withdraws an owned station', async () => {
    session.mockResolvedValue({ user: { id: 'user-1', role: 'USER' } });
    service.withdrawStation.mockResolvedValue({ ...stationRow, status: 'WITHDRAWN' });

    const response = await PATCH(request('PATCH', { stationId: 'station-1', action: 'WITHDRAW' }));

    expect(response.status).toBe(200);
    expect(service.withdrawStation).toHaveBeenCalledWith('station-1', 'user-1');
  });

  it('rejects an unknown action before touching the database', async () => {
    session.mockResolvedValue({ user: { id: 'user-1', role: 'USER' } });

    const response = await PATCH(request('PATCH', { stationId: 'station-1', action: 'DELETE' }));

    expect(response.status).toBe(400);
    expect(service.withdrawStation).not.toHaveBeenCalled();
  });

  it('maps a foreign station to 403', async () => {
    session.mockResolvedValue({ user: { id: 'user-1', role: 'USER' } });
    service.withdrawStation.mockRejectedValue(new StationForbiddenError());

    const response = await PATCH(request('PATCH', { stationId: 'other', action: 'WITHDRAW' }));

    expect(response.status).toBe(403);
  });
});
