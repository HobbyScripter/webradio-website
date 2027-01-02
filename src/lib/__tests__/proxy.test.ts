/**
 * @jest-environment node
 *
 * Regression tests for the proxy's detail-route 404 handling and the
 * dashboard access pre-check (real 403 before protected content renders).
 *
 * The database is mocked: these tests pin down the HTTP behaviour that matters
 * for caching, not the SQL itself (the real publication filters are covered by
 * `db.integration.test.ts`).
 */
import { NextRequest } from 'next/server';
import { proxy } from '@/proxy';

const mockFirst = jest.fn();
const mockSessionFirst = jest.fn();
const mockUserFirst = jest.fn();
const mockGetToken = jest.fn();
const mockRecordDenied = jest.fn();

jest.mock('next-auth/jwt', () => ({
  getToken: (...args: unknown[]) => mockGetToken(...args),
}));

jest.mock('@/lib/audit-log', () => ({
  recordPrivilegedActionDenied: (...args: unknown[]) => mockRecordDenied(...args),
}));

jest.mock('@/lib/db', () => {
  const query = {
    select: () => ({ first: mockFirst }),
  };

  return {
    db: {
      orm: {
        public: {
          Plugin: { where: jest.fn(() => query) },
          Theme: { where: jest.fn(() => query) },
          News: { where: jest.fn(() => query) },
          Session: { first: (...args: unknown[]) => mockSessionFirst(...args) },
          User: { first: (...args: unknown[]) => mockUserFirst(...args) },
        },
      },
    },
  };
});

function request(
  path: string,
  method = 'GET',
  options: { cookies?: Record<string, string>; headers?: Record<string, string> } = {},
): NextRequest {
  const headers = new Headers(options.headers);
  if (options.cookies) {
    headers.set(
      'cookie',
      Object.entries(options.cookies)
        .map(([name, value]) => `${name}=${value}`)
        .join('; '),
    );
  }
  return new NextRequest(`http://localhost${path}`, { method, headers });
}

function mockSession(role: 'USER' | 'DEVELOPER' | 'ADMIN' | 'SYSTEM_ADMIN', overrides: Record<string, unknown> = {}) {
  mockGetToken.mockResolvedValue({ sessionId: 'session-1', userId: 'user-1', role: 'SYSTEM_ADMIN' });
  mockSessionFirst.mockResolvedValue({
    id: 'session-1',
    userId: 'user-1',
    expiresAt: Temporal.Now.instant().add({ hours: 1 }),
  });
  mockUserFirst.mockResolvedValue({
    id: 'user-1',
    email: 'actor@example.com',
    name: 'Actor',
    role,
    status: 'ACTIVE',
    suspendedUntil: null,
    emailVerified: null,
    ...overrides,
  });
}

beforeEach(() => {
  mockFirst.mockReset();
  mockSessionFirst.mockReset();
  mockUserFirst.mockReset();
  mockGetToken.mockReset();
  mockRecordDenied.mockReset();
});

describe('proxy: unknown or unpublished detail slug', () => {
  it('returns a real 404 that no browser, CDN or provider cache may store', async () => {
    mockFirst.mockResolvedValue(null);

    const response = await proxy(request('/de/plugins/never-published'));

    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(response.headers.get('cdn-cache-control')).toBe('no-store');
    expect(response.headers.get('vercel-cdn-cache-control')).toBe('no-store');
    expect(response.headers.get('x-robots-tag')).toContain('noindex');
    expect(response.headers.get('content-type')).toContain('text/html');

    const html = await response.text();
    expect(html).toContain('Seite nicht gefunden');
    expect(html).toContain('<meta name="robots" content="noindex, nofollow">');
    // A negative answer must not echo the requested slug or any record data.
    expect(html).not.toContain('never-published');
  });

  it('does not render a framework 404 page with a prerender cache header', async () => {
    mockFirst.mockResolvedValue(null);

    const response = await proxy(request('/de/themes/never-published'));

    expect(response.status).toBe(404);
    expect(response.headers.get('x-nextjs-prerender')).toBeNull();
    expect(response.headers.get('x-middleware-rewrite')).toBeNull();
  });

  it('answers HEAD without a body but with the same cache protections', async () => {
    mockFirst.mockResolvedValue(null);

    const response = await proxy(request('/de/plugins/never-published', 'HEAD'));

    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(await response.text()).toBe('');
  });

  it('queries only published, approved WebRadio entries', async () => {
    mockFirst.mockResolvedValue(null);

    await proxy(request('/de/plugins/never-published'));

    const { db } = await import('@/lib/db');
    expect(db.orm.public.Plugin.where).toHaveBeenCalledWith({
      slug: 'never-published',
      isPublished: true,
      status: 'APPROVED',
      product: 'WEBRADIO',
    });
  });

  it('does not turn a database outage into a cached negative answer', async () => {
    mockFirst.mockRejectedValue(new Error('database unavailable'));

    const response = await proxy(request('/de/plugins/temporarily-unknown'));

    expect(response.status).toBe(200);
    expect(response.headers.get('x-middleware-next')).toBe('1');
  });
});

describe('proxy: publishing after a negative lookup', () => {
  it('serves the route as soon as the entry becomes published, with no stale 404', async () => {
    mockFirst.mockResolvedValueOnce(null);

    const before = await proxy(request('/de/plugins/later-published'));
    expect(before.status).toBe(404);

    mockFirst.mockResolvedValueOnce({ id: 'plugin-1' });
    const after = await proxy(request('/de/plugins/later-published'));

    expect(after.status).toBe(200);
    expect(after.headers.get('x-middleware-next')).toBe('1');
  });
});

describe('proxy: unrelated routes', () => {
  it('passes non-detail routes through without a 404 response', async () => {
    const response = await proxy(request('/de/plugins'));

    expect(response.status).toBe(200);
    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(mockFirst).not.toHaveBeenCalled();
  });
});

describe('proxy: dashboard access pre-check', () => {
  it('redirects anonymous users to login and keeps the callback URL', async () => {
    const response = await proxy(request('/de/admin/reports?status=OPEN'));

    expect(response.status).toBe(307);
    const location = response.headers.get('location') ?? '';
    expect(location).toContain('/de/auth/login');
    expect(location).toContain('callbackUrl=%2Fde%2Fadmin%2Freports%3Fstatus%3DOPEN');
    expect(mockGetToken).not.toHaveBeenCalled();
  });

  it('redirects tampered or undecodable session cookies to login', async () => {
    mockGetToken.mockResolvedValue(null);
    const response = await proxy(
      request('/de/admin', 'GET', { cookies: { 'next-auth.session-token': 'forged.cookie' } }),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toContain('/de/auth/login');
  });

  it.each([
    ['missing session row', null, null],
    ['expired session row', { id: 'session-1', userId: 'user-1', expiresAt: Temporal.Now.instant().subtract({ minutes: 1 }) }, { id: 'user-1', role: 'ADMIN', status: 'ACTIVE', suspendedUntil: null }],
    ['mismatched token user', { id: 'session-1', userId: 'user-2', expiresAt: Temporal.Now.instant().add({ hours: 1 }) }, { id: 'user-1', role: 'ADMIN', status: 'ACTIVE', suspendedUntil: null }],
    ['suspended account', { id: 'session-1', userId: 'user-1', expiresAt: Temporal.Now.instant().add({ hours: 1 }) }, { id: 'user-1', role: 'ADMIN', status: 'SUSPENDED', suspendedUntil: null }],
  ])('fails closed with a login redirect for %s', async (_label, session, user) => {
    mockGetToken.mockResolvedValue({ sessionId: 'session-1', userId: 'user-1', role: 'SYSTEM_ADMIN' });
    mockSessionFirst.mockResolvedValue(session);
    mockUserFirst.mockResolvedValue(user);

    const response = await proxy(
      request('/de/admin', 'GET', { cookies: { 'next-auth.session-token': 'cookie' } }),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toContain('/de/auth/login');
    expect(mockRecordDenied).not.toHaveBeenCalled();
  });

  it('fails closed when the database cannot validate the session', async () => {
    mockSessionFirst.mockRejectedValue(new Error('database unavailable'));

    const response = await proxy(
      request('/de/admin', 'GET', { cookies: { 'next-auth.session-token': 'cookie' } }),
    );

    expect(response.status).toBe(307);
  });

  it.each([
    ['USER', '/de/admin', 403, 'admin'],
    ['USER', '/de/system-admin', 403, 'system-admin'],
    ['USER', '/de/developer', 403, 'developer'],
    ['DEVELOPER', '/de/admin', 403, 'admin'],
    ['DEVELOPER', '/de/system-admin', 403, 'system-admin'],
    ['DEVELOPER', '/de/developer', 200, null],
    ['ADMIN', '/de/admin', 200, null],
    ['ADMIN', '/de/system-admin', 403, 'system-admin'],
    ['ADMIN', '/de/developer', 403, 'developer'],
    ['SYSTEM_ADMIN', '/de/admin', 200, null],
    ['SYSTEM_ADMIN', '/de/system-admin', 200, null],
    ['SYSTEM_ADMIN', '/de/developer', 200, null],
  ] as const)('%s on %s returns %i', async (role, path, expectedStatus, deniedArea) => {
    mockSession(role);

    const response = await proxy(
      request(path, 'GET', { cookies: { 'next-auth.session-token': 'valid-cookie' } }),
    );

    expect(response.status).toBe(expectedStatus);
    if (deniedArea) {
      expect(response.status).toBe(403);
      expect(response.headers.get('cache-control')).toContain('no-store');
      expect(response.headers.get('cdn-cache-control')).toBe('no-store');
      expect(response.headers.get('x-robots-tag')).toContain('noindex');
      const html = await response.text();
      expect(html).toContain('403');
      expect(html).toContain('Zugriff verweigert');
      expect(html).not.toContain('http-equiv="refresh"');
      expect(mockRecordDenied).toHaveBeenCalledWith(
        expect.objectContaining({
          actorId: 'user-1',
          action: 'ROLE_ACCESS_DENIED',
          requestedAction: `dashboard:${deniedArea}`,
          extra: { actorRole: role },
        }),
      );
    } else {
      expect(response.headers.get('x-middleware-next')).toBe('1');
      expect(mockRecordDenied).not.toHaveBeenCalled();
    }
  });

  it('localizes the 403 and answers HEAD without a body', async () => {
    mockSession('USER');

    const enHead = await proxy(
      request('/en/admin', 'HEAD', { cookies: { 'next-auth.session-token': 'valid-cookie' } }),
    );
    expect(enHead.status).toBe(403);
    expect(await enHead.text()).toBe('');

    const deGet = await proxy(
      request('/de/admin', 'GET', { cookies: { 'next-auth.session-token': 'valid-cookie' } }),
    );
    expect(await deGet.text()).toContain('Zugriff verweigert');
  });

  it('does not treat a public path with a matching prefix as a dashboard', async () => {
    const response = await proxy(request('/de/admin-guide'));

    expect(response.status).toBe(200);
    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(mockGetToken).not.toHaveBeenCalled();
  });
});

describe('proxy: start page locale redirect', () => {
  it('redirects / by Accept-Language and stores the detected locale in the cookie', async () => {
    const response = await proxy(
      request('/', 'GET', { headers: { 'accept-language': 'fr-FR,fr;q=0.9' } }),
    );

    expect(response.status).toBe(307);
    expect(new URL(response.headers.get('location') ?? '').pathname).toBe('/fr');
    expect(response.headers.get('set-cookie')).toContain('webradio-locale=fr');
  });

  it('falls back to English when Accept-Language has no supported language', async () => {
    const response = await proxy(
      request('/', 'GET', { headers: { 'accept-language': 'pt-BR,pt;q=0.9' } }),
    );

    expect(response.status).toBe(307);
    expect(new URL(response.headers.get('location') ?? '').pathname).toBe('/en');
    expect(response.headers.get('set-cookie')).toContain('webradio-locale=en');
  });

  it('redirects / without Accept-Language to /en', async () => {
    const response = await proxy(request('/'));

    expect(response.status).toBe(307);
    expect(new URL(response.headers.get('location') ?? '').pathname).toBe('/en');
  });

  it('keeps a stored locale cookie over the browser language', async () => {
    const response = await proxy(
      request('/', 'GET', {
        cookies: { 'webradio-locale': 'nl' },
        headers: { 'accept-language': 'de-DE' },
      }),
    );

    expect(response.status).toBe(307);
    expect(new URL(response.headers.get('location') ?? '').pathname).toBe('/nl');
    expect(response.headers.get('set-cookie')).toBeNull();
  });
});
