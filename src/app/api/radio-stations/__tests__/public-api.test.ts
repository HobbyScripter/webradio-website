/**
 * @jest-environment node
 */
jest.mock('@/lib/server-auth', () => ({ getServerAuthSession: jest.fn() }));
jest.mock('@/i18n/server', () => ({ getRequestLocale: jest.fn(async () => 'de') }));
jest.mock('@/lib/rate-limit', () => ({ getClientIp: jest.fn(() => null) }));
jest.mock('@/lib/rate-limit-http', () => ({
  enforceRateLimits: jest.fn(async () => null),
}));
jest.mock('@/lib/radio-stations/service', () => {
  const actual = jest.requireActual('@/lib/radio-stations/service');
  return {
    ...actual,
    RadioStationService: {
      getPublicStations: jest.fn(),
      createStation: jest.fn(),
    },
  };
});

import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/radio-stations/route';
import {
  RadioStationService,
  StationValidationError,
} from '@/lib/radio-stations/service';
import { getServerAuthSession } from '@/lib/server-auth';
import { enforceRateLimits } from '@/lib/rate-limit-http';
import { getClientIp } from '@/lib/rate-limit';

const service = RadioStationService as unknown as {
  getPublicStations: jest.Mock;
  createStation: jest.Mock;
};
const session = getServerAuthSession as jest.Mock;
const limit = enforceRateLimits as jest.Mock;
const clientIp = getClientIp as jest.Mock;

const stationDto = {
  id: 'station-1',
  name: 'Radio Nordsee',
  slug: 'radio-nordsee',
  description: null,
  country: 'DE',
  language: 'de',
  genre: 'Rock',
  streamUrl: 'https://example.com/live.mp3',
  streamFormat: 'audio/mpeg',
  websiteUrl: null,
  publicEmail: null,
  socialMedia: null,
  logoUrl: null,
  type: 'PIRATE',
  isVerifiedPartner: false,
  submittedAsSelf: true,
  publishedAt: '2026-11-01T10:00:00Z',
};

function submitRequest(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest('http://localhost/api/radio-stations', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'http://localhost:3000', ...headers },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  session.mockResolvedValue(null);
  clientIp.mockReturnValue(null);
  limit.mockResolvedValue(null);
});

describe('GET /api/radio-stations', () => {
  it('returns published stations from the public DTO', async () => {
    service.getPublicStations.mockResolvedValue([stationDto]);

    const response = await GET(
      new NextRequest('http://localhost/api/radio-stations?country=de&q=fm'),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.stations).toHaveLength(1);
    expect(body.stations[0].name).toBe('Radio Nordsee');
    expect(response.headers.get('cache-control')).toContain('public');
    expect(service.getPublicStations).toHaveBeenCalledWith(
      expect.objectContaining({ country: 'de', q: 'fm' }),
    );
  });

  it('does not leak an internal error', async () => {
    service.getPublicStations.mockRejectedValue(
      new Error('relation "RadioStation" does not exist'),
    );

    const response = await GET(new NextRequest('http://localhost/api/radio-stations'));
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body.error).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(body)).not.toContain('RadioStation');
  });
});

describe('POST /api/radio-stations (anonymous)', () => {
  it('accepts a submission without a session', async () => {
    service.createStation.mockResolvedValue({
      station: { id: 's1', slug: 'radio-x', status: 'SUBMITTED' },
      submission: { id: 'sub1' },
    });

    const response = await POST(
      submitRequest({ name: 'Radio X', country: 'DE', contactEmail: 'anon@example.com' }),
    );
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body).toMatchObject({ success: true, status: 'SUBMITTED' });
    expect(service.createStation).toHaveBeenCalledWith(expect.any(Object), {
      userId: null,
      locale: 'de',
    });
    // Without a trustworthy proxy header no IP bucket is applied.
    expect(limit).toHaveBeenCalledWith([]);
  });

  it('applies the per-IP bucket when a client IP is available', async () => {
    clientIp.mockReturnValue('198.51.100.7');
    service.createStation.mockResolvedValue({
      station: { id: 's1', slug: 'radio-x', status: 'SUBMITTED' },
    });

    await POST(submitRequest({ name: 'Radio X', country: 'DE', contactEmail: 'a@b.de' }));

    expect(limit).toHaveBeenCalledWith([
      { scope: 'stationSubmissionIp', identifier: '198.51.100.7' },
    ]);
  });

  it('passes a rate-limit response through', async () => {
    const { NextResponse } = require('next/server');
    limit.mockResolvedValue(
      NextResponse.json({ error: 'RATE_LIMITED' }, { status: 429 }),
    );

    const response = await POST(
      submitRequest({ name: 'Radio X', country: 'DE', contactEmail: 'a@b.de' }),
    );

    expect(response.status).toBe(429);
    expect(service.createStation).not.toHaveBeenCalled();
  });

  it('returns a readable validation error', async () => {
    service.createStation.mockRejectedValue(
      new StationValidationError(
        'Für eine Einreichung ohne Benutzerkonto wird eine Kontakt-E-Mail-Adresse benötigt.',
      ),
    );

    const response = await POST(submitRequest({ name: 'Radio X', country: 'DE' }));
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.message).toContain('Kontakt-E-Mail');
  });
});

describe('POST /api/radio-stations (signed in)', () => {
  it('rejects a signed-in submission without a trusted Origin', async () => {
    session.mockResolvedValue({ user: { id: 'user-1', role: 'USER' } });
    const missing = await POST(submitRequest({ name: 'Radio X', country: 'DE' }, { origin: '' }));
    const foreign = await POST(submitRequest({ name: 'Radio X', country: 'DE' }, { origin: 'https://evil.example' }));
    expect(missing.status).toBe(403);
    expect(foreign.status).toBe(403);
    expect(service.createStation).not.toHaveBeenCalled();
  });

  it('uses the session user id, never a body field', async () => {
    session.mockResolvedValue({ user: { id: 'user-1', role: 'USER' } });
    service.createStation.mockResolvedValue({
      station: { id: 's1', slug: 'radio-x', status: 'SUBMITTED' },
    });

    await POST(
      submitRequest({
        name: 'Radio X',
        country: 'DE',
        submittedBy: 'attacker',
      }),
    );

    expect(service.createStation).toHaveBeenCalledWith(expect.any(Object), {
      userId: 'user-1',
      locale: 'de',
    });
    expect(limit).toHaveBeenCalledWith([
      { scope: 'stationSubmissionAccount', identifier: 'user-1' },
    ]);
  });
});
