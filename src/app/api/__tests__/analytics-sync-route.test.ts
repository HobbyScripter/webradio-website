/**
 * @jest-environment node
 *
 * Analytics sync endpoint: POST-only, strict same-origin check for the cookie
 * session and admin-session authorization. Scheduled runs use the private
 * analytics schedules, so a configured CRON_SECRET never opens this endpoint.
 */
import * as syncRoute from '../admin/analytics/sync/route';
import { POST } from '../admin/analytics/sync/route';
import { getServerAuthSession } from '@/lib/server-auth';
import { runAnalyticsSync } from '@/lib/analytics/sync';
import { assertPermission } from '@/lib/permission-service';

jest.mock('@/lib/analytics/sync', () => ({ runAnalyticsSync: jest.fn() }));
jest.mock('@/lib/server-auth', () => ({ getServerAuthSession: jest.fn() }));
jest.mock('@/lib/permission-service', () => ({ assertPermission: jest.fn() }));

const runMock = runAnalyticsSync as jest.MockedFunction<typeof runAnalyticsSync>;
const sessionMock = getServerAuthSession as jest.MockedFunction<typeof getServerAuthSession>;
const permissionMock = assertPermission as jest.MockedFunction<typeof assertPermission>;
const ORIGINAL_SECRET = process.env['CRON_SECRET'];
const ORIGINAL_URL = process.env['NEXTAUTH_URL'];

function adminSession() {
  return {
    user: { id: 'admin-1', email: 'admin@example.com', name: 'Admin', role: 'ADMIN' as const, sessionId: 'session-1', emailVerified: null },
    session: { id: 'session-1', expiresAt: {} as never },
  };
}
function syncRequest(origin?: string): Request {
  const headers: Record<string, string> = { host: 'localhost' };
  if (origin !== undefined) headers['origin'] = origin;
  return new Request('http://localhost/api/admin/analytics/sync', { method: 'POST', headers });
}
beforeEach(() => {
  process.env['CRON_SECRET'] = 'cron-secret';
  delete process.env['NEXTAUTH_URL'];
  runMock.mockReset();
  runMock.mockResolvedValue({
    ok: true, startedAt: '2026-11-14T03:15:00Z', completedAt: '2026-11-14T03:15:02Z', durationMs: 2000,
    jobs: [], errorCode: null, retention: { pageViewsDeleted: 0, downloadRequestsDeleted: 0, websiteDownloadStatsDeleted: 0, downloadEventsDeleted: 0 },
  });
  sessionMock.mockReset();
  sessionMock.mockResolvedValue(null);
  permissionMock.mockReset();
  permissionMock.mockResolvedValue(undefined);
});
afterAll(() => {
  if (ORIGINAL_SECRET === undefined) delete process.env['CRON_SECRET'];
  else process.env['CRON_SECRET'] = ORIGINAL_SECRET;
  if (ORIGINAL_URL === undefined) delete process.env['NEXTAUTH_URL'];
  else process.env['NEXTAUTH_URL'] = ORIGINAL_URL;
});

describe('/api/admin/analytics/sync', () => {
  it('exports no GET handler (state-changing sync is POST-only)', () => {
    expect('GET' in syncRoute).toBe(false);
  });
  it('rejects a mutation without an Origin header before authorization', async () => {
    const response = await POST(syncRequest());
    expect(response.status).toBe(403);
    expect(sessionMock).not.toHaveBeenCalled();
    expect(runMock).not.toHaveBeenCalled();
  });
  it('rejects a cross-origin mutation', async () => {
    sessionMock.mockResolvedValue(adminSession());
    const response = await POST(syncRequest('https://evil.example'));
    expect(response.status).toBe(403);
    expect(runMock).not.toHaveBeenCalled();
  });
  it('rejects unauthenticated requests even with a configured CRON_SECRET', async () => {
    const response = await POST(syncRequest('http://localhost'));
    expect(response.status).toBe(401);
    expect(runMock).not.toHaveBeenCalled();
  });
  it('accepts an admin session on POST from the same origin', async () => {
    sessionMock.mockResolvedValue(adminSession());
    const response = await POST(syncRequest('http://localhost'));
    expect(response.status).toBe(200);
    expect(runMock).toHaveBeenCalledTimes(1);
    expect(permissionMock).toHaveBeenCalledWith(expect.objectContaining({ id: 'admin-1' }), 'analytics.view');
    expect(await response.json()).toMatchObject({ ok: true, errorCode: null });
  });
  it('rejects a session without analytics.view', async () => {
    permissionMock.mockRejectedValue(new Error('Forbidden'));
    sessionMock.mockResolvedValue({
      user: { id: 'user-1', email: 'user@example.com', name: 'User', role: 'USER', sessionId: 'session-1', emailVerified: null },
      session: { id: 'session-1', expiresAt: {} as never },
    });
    const response = await POST(syncRequest('http://localhost'));
    expect(response.status).toBe(401);
    expect(runMock).not.toHaveBeenCalled();
  });
});
