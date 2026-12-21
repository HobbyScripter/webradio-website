/**
 * @jest-environment node
 *
 * Route-level security tests for desktop linking routes. Database services are
 * mocked here; real PostgreSQL behaviour is covered by the integration suite.
 */
import { AuthError, ForbiddenError } from '@/lib/auth-service';
import { enforceRateLimits } from '@/lib/rate-limit-http';
import { consumeRateLimitSafely } from '@/lib/rate-limit';
import { requireUserSession } from '@/lib/server-auth';
import { getReauthVerification } from '@/lib/reauth';
import {
  decideDesktopAuthRequest,
  getDesktopMe,
  listDesktopDevices,
  revokeAllDesktopDevices,
  revokeDesktopDevice,
  revokeDesktopTokenByValue,
} from '@/lib/desktop/service';

jest.mock('@/lib/server-auth', () => ({
  requireUserSession: jest.fn(),
  getServerAuthSession: jest.fn(),
}));

jest.mock('@/lib/rate-limit-http', () => ({
  enforceRateLimits: jest.fn(),
  enforceIpRateLimit: jest.fn(),
  normalizedEmailIdentifier: (email: string) => email.trim().toLowerCase(),
}));

jest.mock('@/lib/rate-limit', () => ({
  ...jest.requireActual('@/lib/rate-limit'),
  consumeRateLimitSafely: jest.fn().mockResolvedValue({
    allowed: true,
    limit: 60,
    remaining: 59,
    retryAfterSeconds: 1,
    resetAtMs: Date.now() + 60_000,
  }),
}));

jest.mock('@/lib/reauth', () => ({
  getReauthVerification: jest.fn(),
  issueReauthCookie: jest.fn(),
}));

jest.mock('@/lib/desktop/service', () => ({
  DesktopOAuthError: class DesktopOAuthError extends Error {
    constructor(
      public readonly error: string,
      public readonly reason: string,
      public readonly status: number = 400,
    ) {
      super(error);
    }
  },
  decideDesktopAuthRequest: jest.fn(),
  listDesktopDevices: jest.fn(),
  revokeAllDesktopDevices: jest.fn(),
  revokeDesktopDevice: jest.fn(),
  exchangeDesktopAuthorizationCode: jest.fn(),
  rotateDesktopRefreshToken: jest.fn(),
  recordDesktopRejected: jest.fn(),
  getActiveDesktopClientForAuthorize: jest.fn(),
  createDesktopAuthRequest: jest.fn(),
  getDesktopMe: jest.fn(),
  revokeDesktopTokenByValue: jest.fn(),
  authenticateDesktopAccessToken: jest.fn(),
  cleanupExpiredDesktopData: jest.fn(),
}));

import { POST as authorizePost } from '@/app/api/account/desktop/authorize/route';
import { POST as reauthPost } from '@/app/api/account/reauth/route';
import {
  GET as devicesGet,
  DELETE as devicesDeleteAll,
} from '@/app/api/account/desktop/devices/route';
import { DELETE as deviceDelete } from '@/app/api/account/desktop/devices/[deviceId]/route';
import { GET as meGet } from '@/app/api/v1/desktop/me/route';
import { POST as tokenPost } from '@/app/api/v1/desktop/token/route';
import { POST as revokePost } from '@/app/api/v1/desktop/revoke/route';

const mockRequireUser = jest.mocked(requireUserSession);
const mockLimits = jest.mocked(enforceRateLimits);
const mockReauth = jest.mocked(getReauthVerification);
const mockDecide = jest.mocked(decideDesktopAuthRequest);
const mockList = jest.mocked(listDesktopDevices);
const mockRevokeAll = jest.mocked(revokeAllDesktopDevices);
const mockRevoke = jest.mocked(revokeDesktopDevice);
const mockRevokeByToken = jest.mocked(revokeDesktopTokenByValue);
const mockGetDesktopMe = jest.mocked(getDesktopMe);
const mockConsumeRateLimit = jest.mocked(consumeRateLimitSafely);

const USER = {
  id: 'user-1',
  email: 'user@example.test',
  name: 'User One',
  role: 'USER' as const,
  sessionId: 'web-session-1',
  emailVerified: null,
};

function jsonRequest(path: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request(`http://localhost${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost',
      host: 'localhost',
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockRequireUser.mockResolvedValue(USER);
  mockLimits.mockResolvedValue(null);
  mockReauth.mockResolvedValue({ valid: false, reason: 'missing' });
  process.env.NEXTAUTH_URL = 'http://localhost';
});

describe('POST /api/account/desktop/authorize', () => {
  it('rejects cross-origin requests before any service call', async () => {
    const response = await authorizePost(
      jsonRequest(
        '/api/account/desktop/authorize',
        { requestId: 'r1', state: 's', decision: 'approve' },
        { origin: 'http://evil.test' },
      ),
    );
    expect(response.status).toBe(403);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(mockDecide).not.toHaveBeenCalled();
  });

  it('returns 429 when the rate limit is exceeded', async () => {
    mockLimits.mockResolvedValueOnce(
      Response.json({ error: 'RATE_LIMITED' }, { status: 429 }) as never,
    );
    const response = await authorizePost(
      jsonRequest('/api/account/desktop/authorize', {
        requestId: 'r1',
        state: 's',
        decision: 'approve',
      }),
    );
    expect(response.status).toBe(429);
    expect(mockDecide).not.toHaveBeenCalled();
  });

  it('passes fresh reauth state only from the verified proof', async () => {
    mockReauth.mockResolvedValue({
      valid: true,
      payload: {
        v: 2,
        sid: USER.sessionId,
        uid: USER.id,
        sb: 'session-binding',
        lvl: 'password',
        iat: 1,
        exp: 9999999999,
      },
    });
    mockDecide.mockResolvedValue({ redirectUrl: 'http://127.0.0.1:5555/callback?code=x&state=s' });
    const response = await authorizePost(
      jsonRequest('/api/account/desktop/authorize', {
        requestId: 'r1',
        state: 'state-value',
        decision: 'approve',
      }),
    );
    expect(response.status).toBe(200);
    expect(mockDecide).toHaveBeenCalledWith(
      expect.objectContaining({
        requestId: 'r1',
        state: 'state-value',
        decision: 'approve',
        userId: USER.id,
        webSessionId: USER.sessionId,
        hasFreshReauth: true,
        authLevel: 'password',
      }),
    );
  });

  it('does not require reauth for denial but still passes false', async () => {
    mockDecide.mockResolvedValue({
      redirectUrl: 'http://127.0.0.1:5555/callback?error=access_denied&state=state-value',
    });
    const response = await authorizePost(
      jsonRequest('/api/account/desktop/authorize', {
        requestId: 'r1',
        state: 'state-value',
        decision: 'deny',
      }),
    );
    expect(response.status).toBe(200);
    expect(mockReauth).not.toHaveBeenCalled();
    expect(mockDecide).toHaveBeenCalledWith(
      expect.objectContaining({ decision: 'deny', hasFreshReauth: false }),
    );
  });

  it('rejects oversized consent bodies before parsing or calling the service', async () => {
    const oversized = JSON.stringify({
      requestId: 'r1',
      state: 's',
      decision: 'approve',
      padding: 'x'.repeat(17_000),
    });
    const response = await authorizePost(
      new Request('http://localhost/api/account/desktop/authorize', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'http://localhost', host: 'localhost' },
        body: oversized,
      }),
    );
    expect(response.status).toBe(413);
    expect(response.headers.get('cache-control')).toBe('no-store');
    await expect(response.json()).resolves.toMatchObject({ error: 'PAYLOAD_TOO_LARGE' });
    expect(mockDecide).not.toHaveBeenCalled();
  });

  it('rejects oversized consent bodies declared by content-length', async () => {
    const response = await authorizePost(
      new Request('http://localhost/api/account/desktop/authorize', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'content-length': '999999',
          origin: 'http://localhost',
          host: 'localhost',
        },
        body: '{}',
      }),
    );
    expect(response.status).toBe(413);
    expect(mockRequireUser).toHaveBeenCalled();
    expect(mockDecide).not.toHaveBeenCalled();
  });
});

describe('POST /api/account/reauth', () => {
  it('rejects oversized password bodies with 413 before verification', async () => {
    const oversized = JSON.stringify({ password: 'x'.repeat(17_000) });
    const response = await reauthPost(
      new Request('http://localhost/api/account/reauth', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'content-length': String(Buffer.byteLength(oversized)),
          origin: 'http://localhost',
          host: 'localhost',
        },
        body: oversized,
      }),
    );
    expect(response.status).toBe(413);
    expect(response.headers.get('cache-control')).toBe('no-store');
    await expect(response.json()).resolves.toMatchObject({ error: 'PAYLOAD_TOO_LARGE' });
  });

  it('returns 400 for invalid JSON in the password body', async () => {
    const response = await reauthPost(
      jsonRequest('/api/account/reauth', undefined as never),
    );
    expect(response.status).toBe(400);
  });
});

describe('desktop device management routes', () => {
  it('rejects cross-origin deletion and lists only through the session user', async () => {
    const crossOrigin = await devicesDeleteAll(
      new Request('http://localhost/api/account/desktop/devices', {
        method: 'DELETE',
        headers: { origin: 'http://evil.test', host: 'localhost' },
      }),
    );
    expect(crossOrigin.status).toBe(403);
    expect(mockRevokeAll).not.toHaveBeenCalled();

    mockList.mockResolvedValue([]);
    const listed = await devicesGet();
    expect(listed.status).toBe(200);
    expect(mockList).toHaveBeenCalledWith(USER.id);
    expect(listed.headers.get('cache-control')).toBe('no-store');
    await expect(listed.json()).resolves.toEqual({ devices: [], maxActiveDevices: 10 });
  });

  it('revokes a single device for the session user and returns the result', async () => {
    mockRevoke.mockResolvedValue({ success: true, alreadyRevoked: false, sessionsRevoked: 1 });
    const response = await deviceDelete(
      new Request('http://localhost/api/account/desktop/devices/device-1', {
        method: 'DELETE',
        headers: { origin: 'http://localhost', host: 'localhost' },
      }),
      { params: Promise.resolve({ deviceId: 'device-1' }) },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(mockRequireUser).toHaveBeenCalled();
    expect(mockLimits).toHaveBeenCalledWith([
      { scope: 'desktopDevicesWrite', identifier: USER.id },
    ]);
    expect(mockRevoke).toHaveBeenCalledWith(
      expect.objectContaining({ userId: USER.id, deviceId: 'device-1' }),
    );
    await expect(response.json()).resolves.toEqual({
      success: true,
      alreadyRevoked: false,
      sessionsRevoked: 1,
    });
  });

  it('rejects invalid or oversized device ids with 404 before calling the service', async () => {
    for (const deviceId of ['', 'x'.repeat(81)]) {
      const response = await deviceDelete(
        new Request(`http://localhost/api/account/desktop/devices/${deviceId || 'empty'}`, {
          method: 'DELETE',
          headers: { origin: 'http://localhost', host: 'localhost' },
        }),
        { params: Promise.resolve({ deviceId }) },
      );
      expect(response.status).toBe(404);
      expect(response.headers.get('cache-control')).toBe('no-store');
      await expect(response.json()).resolves.toMatchObject({ error: 'not_found' });
    }
    expect(mockRevoke).not.toHaveBeenCalled();
  });

  it('rejects cross-origin single-device deletion before authentication', async () => {
    const response = await deviceDelete(
      new Request('http://localhost/api/account/desktop/devices/device-1', {
        method: 'DELETE',
        headers: { origin: 'http://evil.test', host: 'localhost' },
      }),
      { params: Promise.resolve({ deviceId: 'device-1' }) },
    );
    expect(response.status).toBe(403);
    expect(mockRequireUser).not.toHaveBeenCalled();
    expect(mockRevoke).not.toHaveBeenCalled();
  });

  it('requires an authenticated session for single-device deletion', async () => {
    mockRequireUser.mockRejectedValueOnce(
      new AuthError('Anmeldung erforderlich.', 401, 'unauthorized'),
    );
    const response = await deviceDelete(
      new Request('http://localhost/api/account/desktop/devices/device-1', {
        method: 'DELETE',
        headers: { origin: 'http://localhost', host: 'localhost' },
      }),
      { params: Promise.resolve({ deviceId: 'device-1' }) },
    );
    expect(response.status).toBe(401);
    expect(mockRevoke).not.toHaveBeenCalled();
  });

  it('returns a generic 500 without leaking internals when listing fails', async () => {
    mockList.mockRejectedValueOnce(new Error('relation "DesktopDevice" does not exist'));
    const response = await devicesGet();
    expect(response.status).toBe(500);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const body = await response.json();
    expect(body).toMatchObject({ error: 'INTERNAL_ERROR' });
    expect(JSON.stringify(body)).not.toContain('DesktopDevice');
    expect(body).not.toHaveProperty('stack');
  });

  it('returns 404 for a foreign device without leaking details', async () => {
    mockRevoke.mockRejectedValue(new AuthError('Gerät nicht gefunden.', 404, 'not_found'));
    const response = await deviceDelete(
      new Request('http://localhost/api/account/desktop/devices/foreign', {
        method: 'DELETE',
        headers: { origin: 'http://localhost', host: 'localhost' },
      }),
      { params: Promise.resolve({ deviceId: 'foreign' }) },
    );
    expect(response.status).toBe(404);
    const body = await response.json();
    expect(body).toMatchObject({ error: 'not_found' });
    expect(body).not.toHaveProperty('stack');
  });

  it('requires an authenticated web session for device listing', async () => {
    mockRequireUser.mockRejectedValueOnce(new ForbiddenError());
    mockList.mockResolvedValue([]);
    const response = await devicesGet();
    expect(response.status).toBe(403);
    expect(mockList).not.toHaveBeenCalled();
  });
});

describe('OAuth token endpoint input handling', () => {
  it('rejects unsupported content types, duplicate fields and unknown grant types', async () => {
    const wrongType = await tokenPost(
      new Request('http://localhost/api/v1/desktop/token', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      }),
    );
    expect(wrongType.status).toBe(400);
    expect(await wrongType.json()).toMatchObject({ error: 'invalid_request' });

    const duplicate = await tokenPost(
      new Request('http://localhost/api/v1/desktop/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: 'grant_type=authorization_code&grant_type=refresh_token',
      }),
    );
    expect(duplicate.status).toBe(400);
    expect(await duplicate.json()).toMatchObject({ error: 'invalid_request' });

    const unsupported = await tokenPost(
      new Request('http://localhost/api/v1/desktop/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: 'grant_type=password&client_id=webradio-desktop',
      }),
    );
    expect(unsupported.status).toBe(400);
    expect(await unsupported.json()).toMatchObject({ error: 'unsupported_grant_type' });
    expect(unsupported.headers.get('cache-control')).toBe('no-store');
  });

  it('scopes the client token rate limit per IP and client', async () => {
    const previousVercel = process.env.VERCEL;
    process.env.VERCEL = '1';
    mockConsumeRateLimit.mockClear();
    try {
      for (const ip of ['203.0.113.10', '203.0.113.11']) {
        const response = await tokenPost(
          new Request('http://localhost/api/v1/desktop/token', {
            method: 'POST',
            headers: {
              'content-type': 'application/x-www-form-urlencoded',
              'x-forwarded-for': ip,
            },
            body: 'grant_type=password&client_id=webradio-desktop',
          }),
        );
        expect(response.status).toBe(400);
      }
      const clientCalls = mockConsumeRateLimit.mock.calls
        .map(([check]) => check)
        .filter((check) => check.scope === 'desktopTokenClient');
      expect(clientCalls).toEqual([
        expect.objectContaining({ identifier: 'webradio-desktop:203.0.113.10' }),
        expect.objectContaining({ identifier: 'webradio-desktop:203.0.113.11' }),
      ]);
    } finally {
      if (previousVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = previousVercel;
    }
  });

  it('rejects oversized token and revoke bodies before parsing', async () => {
    const oversizedToken = await tokenPost(
      new Request('http://localhost/api/v1/desktop/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: 'grant_type=password&client_id=webradio-desktop&pad=' + 'a'.repeat(17_000),
      }),
    );
    expect(oversizedToken.status).toBe(400);
    expect(await oversizedToken.json()).toMatchObject({ error: 'invalid_request' });

    mockRevokeByToken.mockClear();
    const oversizedRevoke = await revokePost(
      new Request('http://localhost/api/v1/desktop/revoke', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: 'wbr_dr_x.y', pad: 'a'.repeat(17_000) }),
      }),
    );
    expect(oversizedRevoke.status).toBe(400);
    expect(await oversizedRevoke.json()).toMatchObject({ error: 'invalid_request' });
    expect(mockRevokeByToken).not.toHaveBeenCalled();
  });

  it('scopes the me rate limit by IP so fake session ids cannot rotate the bucket', async () => {
    const previousVercel = process.env.VERCEL;
    process.env.VERCEL = '1';
    mockConsumeRateLimit.mockClear();
    mockGetDesktopMe.mockRejectedValue(
      new AuthError('Ungültiges Zugriffstoken.', 401, 'invalid_token'),
    );
    try {
      for (const sessionId of ['fake_A', 'fake_B']) {
        const response = await meGet(
          new Request('http://localhost/api/v1/desktop/me', {
            headers: {
              authorization: `Bearer wbr_da_${sessionId}.${'A'.repeat(43)}`,
              'x-forwarded-for': '203.0.113.50',
            },
          }),
        );
        expect(response.status).toBe(401);
      }
      const meCalls = mockConsumeRateLimit.mock.calls
        .map(([check]) => check)
        .filter((check) => check.scope === 'desktopMe');
      expect(meCalls).toEqual([
        expect.objectContaining({ identifier: '203.0.113.50' }),
        expect.objectContaining({ identifier: '203.0.113.50' }),
      ]);
    } finally {
      if (previousVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = previousVercel;
    }
  });

  it('uses one shared fallback bucket for me when no trusted IP is available', async () => {
    const previousVercel = process.env.VERCEL;
    const previousTrustProxy = process.env.TRUST_PROXY;
    delete process.env.VERCEL;
    delete process.env.TRUST_PROXY;
    mockConsumeRateLimit.mockClear();
    mockGetDesktopMe.mockRejectedValue(
      new AuthError('Ungültiges Zugriffstoken.', 401, 'invalid_token'),
    );
    try {
      for (const sessionId of ['fake_A', 'fake_B']) {
        const response = await meGet(
          new Request('http://localhost/api/v1/desktop/me', {
            headers: {
              authorization: `Bearer wbr_da_${sessionId}.${'A'.repeat(43)}`,
            },
          }),
        );
        expect(response.status).toBe(401);
      }
      const meCalls = mockConsumeRateLimit.mock.calls
        .map(([check]) => check)
        .filter((check) => check.scope === 'desktopMe');
      expect(meCalls).toEqual([
        expect.objectContaining({ identifier: 'unknown-ip' }),
        expect.objectContaining({ identifier: 'unknown-ip' }),
      ]);
    } finally {
      if (previousVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = previousVercel;
      if (previousTrustProxy === undefined) delete process.env.TRUST_PROXY;
      else process.env.TRUST_PROXY = previousTrustProxy;
    }
  });

  it('uses one shared fallback bucket for revoke when no trusted IP is available', async () => {
    const previousVercel = process.env.VERCEL;
    const previousTrustProxy = process.env.TRUST_PROXY;
    delete process.env.VERCEL;
    delete process.env.TRUST_PROXY;
    mockConsumeRateLimit.mockClear();
    mockRevokeByToken.mockClear();
    try {
      for (const sessionId of ['fake_A', 'fake_B']) {
        const response = await revokePost(
          new Request('http://localhost/api/v1/desktop/revoke', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ token: `wbr_dr_${sessionId}.${'A'.repeat(43)}` }),
          }),
        );
        expect(response.status).toBe(200);
      }
      const revokeCalls = mockConsumeRateLimit.mock.calls
        .map(([check]) => check)
        .filter((check) => check.scope === 'desktopRevoke');
      expect(revokeCalls).toEqual([
        expect.objectContaining({ identifier: 'unknown-ip' }),
        expect.objectContaining({ identifier: 'unknown-ip' }),
      ]);
    } finally {
      if (previousVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = previousVercel;
      if (previousTrustProxy === undefined) delete process.env.TRUST_PROXY;
      else process.env.TRUST_PROXY = previousTrustProxy;
    }
  });

  it('never reveals whether a revoke token existed', async () => {
    const response = await revokePost(
      new Request('http://localhost/api/v1/desktop/revoke', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: 'not-a-token' }),
      }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(response.headers.get('cache-control')).toBe('no-store');
  });
});
