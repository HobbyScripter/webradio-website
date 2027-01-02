/**
 * @jest-environment node
 *
 * API tests for the notification endpoints: session binding (no caller-supplied
 * user id), same-origin/CSRF checks, rate limits, validation, IDOR 404 mapping,
 * admin permission guard and cron/schedule authorization.
 */
import { NextRequest } from 'next/server';

jest.mock('@/lib/server-auth', () => ({
  requireUserSession: jest.fn(),
}));

jest.mock('@/lib/rate-limit-http', () => ({
  enforceRateLimits: jest.fn(),
}));

jest.mock('@/lib/notifications/service', () => ({
  listNotifications: jest.fn(),
  getUnreadNotificationCount: jest.fn(),
  markAllNotificationsRead: jest.fn(),
  markNotificationRead: jest.fn(),
  markNotificationArchived: jest.fn(),
  getNotificationPreferences: jest.fn(),
  updateNotificationPreferences: jest.fn(),
  sendSystemAnnouncement: jest.fn(),
  purgeExpiredNotifications: jest.fn(),
}));

jest.mock('@/lib/notifications/worker', () => ({
  processDueNotificationDeliveries: jest.fn(),
}));

jest.mock('@/lib/auth-data-cleanup', () => ({
  cleanupExpiredAuthData: jest.fn(),
}));

jest.mock('@/lib/admin-api', () => ({
  authorizePermissionMutation: jest.fn(),
}));

jest.mock('@/lib/cron-auth', () => ({
  verifyCronRequest: jest.fn(),
}));

jest.mock('@vercel/schedules', () => ({
  handleSchedule: (handler: (metadata: { name: string; executionId: string }) => Promise<void>) =>
    async () => {
      await handler({ name: 'notifications-worker', executionId: 'exec-test' });
      return new Response(null, { status: 200 });
    },
}));

import { UnauthorizedError, NotFoundError, AuthError } from '@/lib/auth-service';
import { requireUserSession } from '@/lib/server-auth';
import { enforceRateLimits } from '@/lib/rate-limit-http';
import {
  getNotificationPreferences,
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationArchived,
  markNotificationRead,
  purgeExpiredNotifications,
  sendSystemAnnouncement,
  updateNotificationPreferences,
} from '@/lib/notifications/service';
import { processDueNotificationDeliveries } from '@/lib/notifications/worker';
import { authorizePermissionMutation } from '@/lib/admin-api';
import { verifyCronRequest } from '@/lib/cron-auth';
import { cleanupExpiredAuthData } from '@/lib/auth-data-cleanup';
import { GET as listRoute } from '@/app/api/account/notifications/route';
import { GET as unreadRoute } from '@/app/api/account/notifications/unread-count/route';
import { POST as readAllRoute } from '@/app/api/account/notifications/read-all/route';
import { POST as readOneRoute } from '@/app/api/account/notifications/[id]/read/route';
import { POST as archiveOneRoute } from '@/app/api/account/notifications/[id]/archive/route';
import {
  GET as preferencesGetRoute,
  PATCH as preferencesPatchRoute,
} from '@/app/api/account/notifications/preferences/route';
import { POST as broadcastRoute } from '@/app/api/admin/notifications/broadcast/route';
import { GET as cronGetRoute, POST as cronPostRoute } from '@/app/api/cron/notifications/route';
import { POST as schedulePostRoute } from '@/app/api/schedules/notifications/route';

const mockRequireUser = jest.mocked(requireUserSession);
const mockEnforce = jest.mocked(enforceRateLimits);
const mockList = jest.mocked(listNotifications);
const mockUnread = jest.mocked(getUnreadNotificationCount);
const mockReadAll = jest.mocked(markAllNotificationsRead);
const mockReadOne = jest.mocked(markNotificationRead);
const mockArchiveOne = jest.mocked(markNotificationArchived);
const mockGetPrefs = jest.mocked(getNotificationPreferences);
const mockUpdatePrefs = jest.mocked(updateNotificationPreferences);
const mockBroadcast = jest.mocked(sendSystemAnnouncement);
const mockPurge = jest.mocked(purgeExpiredNotifications);
const mockCleanup = jest.mocked(cleanupExpiredAuthData);
const mockProcess = jest.mocked(processDueNotificationDeliveries);
const mockAuthorizePermission = jest.mocked(authorizePermissionMutation);
const mockVerifyCron = jest.mocked(verifyCronRequest);

const USER = {
  id: 'user-session-id',
  email: 'user@webradio.test',
  name: 'Test',
  role: 'USER' as const,
  permissions: [],
  sessionId: 'session-id',
  emailVerified: Temporal.Now.instant(),
};

function sameOriginPost(url: string, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method: 'POST',
    headers: {
      origin: 'http://localhost:3000',
      host: 'localhost:3000',
      'content-type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function crossOriginPost(url: string): NextRequest {
  return new NextRequest(url, {
    method: 'POST',
    headers: {
      origin: 'https://evil.example',
      host: 'localhost:3000',
      'content-type': 'application/json',
    },
    body: '{}',
  });
}

function patchRequest(url: string, body: unknown): NextRequest {
  return new NextRequest(url, {
    method: 'PATCH',
    headers: {
      origin: 'http://localhost:3000',
      host: 'localhost:3000',
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockRequireUser.mockResolvedValue(USER);
  mockEnforce.mockResolvedValue(null);
  mockPurge.mockResolvedValue({ deleted: 0 });
  mockCleanup.mockResolvedValue({ sessionsDeleted: 0, authTokensDeleted: 0, rateLimitsDeleted: 0 });
  mockProcess.mockResolvedValue({ scanned: 0, sent: 0, retry: 0, failed: 0, skipped: 0, processed: 0 } as never);
  mockVerifyCron.mockReturnValue({ status: 'authorized' });
});

describe('GET /api/account/notifications', () => {
  it('uses only the session user id and forwards validated filters', async () => {
    mockList.mockResolvedValue({
      items: [],
      nextCursor: null,
      unreadCount: 2,
      total: 0,
    });
    const response = await listRoute(
      new NextRequest(
        'http://localhost:3000/api/account/notifications?userId=victim&category=NEWS&status=unread&locale=en&limit=10',
      ),
    );
    expect(response.status).toBe(200);
    expect(mockList).toHaveBeenCalledWith({
      userId: USER.id,
      locale: 'en',
      category: 'NEWS',
      status: 'unread',
      cursor: null,
      limit: 10,
    });
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  it('returns 401 for unauthenticated requests', async () => {
    mockRequireUser.mockRejectedValue(new UnauthorizedError());
    const response = await listRoute(
      new NextRequest('http://localhost:3000/api/account/notifications'),
    );
    expect(response.status).toBe(401);
    expect(mockList).not.toHaveBeenCalled();
  });

  it('rejects invalid category/status filters', async () => {
    mockList.mockRejectedValue(new AuthError('Ungültiger Filter.', 400, 'VALIDATION_ERROR'));
    const response = await listRoute(
      new NextRequest('http://localhost:3000/api/account/notifications?category=HACK'),
    );
    expect(response.status).toBe(400);
  });
});

describe('unread counter and read mutations', () => {
  it('returns the unread count for the session user', async () => {
    mockUnread.mockResolvedValue(4);
    const response = await unreadRoute();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ unreadCount: 4 });
    expect(mockUnread).toHaveBeenCalledWith(USER.id);
  });

  it('rejects cross-origin mutations before touching the session or service', async () => {
    const response = await readAllRoute(crossOriginPost('http://localhost:3000/api/account/notifications/read-all'));
    expect(response.status).toBe(403);
    expect(mockRequireUser).not.toHaveBeenCalled();
    expect(mockReadAll).not.toHaveBeenCalled();
  });

  it('rejects a mutation without an Origin header before touching the session', async () => {
    const response = await readAllRoute(
      new NextRequest('http://localhost/api/account/notifications/read-all', {
        method: 'POST',
        headers: { host: 'localhost' },
      }),
    );
    expect(response.status).toBe(403);
    expect(mockRequireUser).not.toHaveBeenCalled();
    expect(mockReadAll).not.toHaveBeenCalled();
  });

  it('returns the rate limit response when the limiter blocks', async () => {
    mockEnforce.mockResolvedValue(
      new Response(JSON.stringify({ error: 'RATE_LIMITED' }), {
        status: 429,
        headers: { origin: 'http://localhost:3000',  'content-type': 'application/json'  },
      }) as never,
    );
    const response = await readAllRoute(
      sameOriginPost('http://localhost:3000/api/account/notifications/read-all'),
    );
    expect(response.status).toBe(429);
    expect(mockEnforce).toHaveBeenCalledWith([{ scope: 'notificationRead', identifier: USER.id }]);
    expect(mockReadAll).not.toHaveBeenCalled();
  });

  it('marks all notifications of the session user as read', async () => {
    mockReadAll.mockResolvedValue({ updated: 3 });
    const response = await readAllRoute(
      sameOriginPost('http://localhost:3000/api/account/notifications/read-all'),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ updated: 3 });
    expect(mockReadAll).toHaveBeenCalledWith({ userId: USER.id });
  });

  it('marks one own notification as read and maps foreign ids to 404', async () => {
    mockReadOne.mockResolvedValueOnce({ id: 'notif-1' } as never);
    const ok = await readOneRoute(
      sameOriginPost('http://localhost:3000/api/account/notifications/notif-1/read?locale=de'),
      { params: Promise.resolve({ id: 'notif-1' }) },
    );
    expect(ok.status).toBe(200);
    expect(mockReadOne).toHaveBeenCalledWith({
      userId: USER.id,
      notificationId: 'notif-1',
      locale: 'de',
    });

    mockReadOne.mockRejectedValueOnce(new NotFoundError('Notification not found.'));
    const foreign = await readOneRoute(
      sameOriginPost('http://localhost:3000/api/account/notifications/notif-victim/read'),
      { params: Promise.resolve({ id: 'notif-victim' }) },
    );
    expect(foreign.status).toBe(404);
    const body = await foreign.json();
    expect(JSON.stringify(body)).not.toContain('notif-victim');
    expect(JSON.stringify(body)).not.toMatch(/stack|at |postgres|sql/i);
  });

  it('archives one own notification with same-origin protection', async () => {
    mockArchiveOne.mockResolvedValue({ id: 'notif-1' } as never);
    const ok = await archiveOneRoute(
      sameOriginPost('http://localhost:3000/api/account/notifications/notif-1/archive'),
      { params: Promise.resolve({ id: 'notif-1' }) },
    );
    expect(ok.status).toBe(200);
    expect(mockArchiveOne).toHaveBeenCalledWith({
      userId: USER.id,
      notificationId: 'notif-1',
      locale: undefined,
    });
    const blocked = await archiveOneRoute(
      crossOriginPost('http://localhost:3000/api/account/notifications/notif-1/archive'),
      { params: Promise.resolve({ id: 'notif-1' }) },
    );
    expect(blocked.status).toBe(403);
  });
});

describe('notification preferences API', () => {
  it('returns preferences for the session user', async () => {
    mockGetPrefs.mockResolvedValue({
      categories: [],
      channels: [],
      preferences: [{ category: 'NEWS', channel: 'IN_APP', enabled: true, defaultEnabled: true, available: true, locked: false }],
      newsCategories: [],
    });
    const response = await preferencesGetRoute();
    expect(response.status).toBe(200);
    expect(mockGetPrefs).toHaveBeenCalledWith(USER.id);
  });

  it('validates and updates preferences only for the session user', async () => {
    mockUpdatePrefs.mockResolvedValue({
      categories: [],
      channels: [],
      preferences: [{ category: 'NEWS', channel: 'IN_APP', enabled: false, defaultEnabled: true, available: true, locked: false }],
      newsCategories: [],
    });
    const response = await preferencesPatchRoute(
      patchRequest('http://localhost:3000/api/account/notifications/preferences', {
        userId: 'victim',
        preferences: [{ category: 'NEWS', channel: 'IN_APP', enabled: false }],
      }),
    );
    expect(response.status).toBe(200);
    expect(mockUpdatePrefs).toHaveBeenCalledWith({
      userId: USER.id,
      preferences: [{ category: 'NEWS', channel: 'IN_APP', enabled: false }],
    });
    expect(mockEnforce).toHaveBeenCalledWith([
      { scope: 'notificationPreference', identifier: USER.id },
    ]);
  });

  it('forwards per-news-category opt-outs and locale for the session user', async () => {
    mockUpdatePrefs.mockResolvedValue({ categories: [], channels: [], preferences: [], newsCategories: [] });
    const response = await preferencesPatchRoute(
      patchRequest('http://localhost:3000/api/account/notifications/preferences', {
        preferences: [],
        newsCategories: [{ categoryId: 'cat-1', enabled: false }],
        locale: 'en',
      }),
    );
    expect(response.status).toBe(200);
    expect(mockUpdatePrefs).toHaveBeenCalledWith({
      userId: USER.id,
      preferences: [],
      newsCategories: [{ categoryId: 'cat-1', enabled: false }],
      locale: 'en',
    });
  });

  it('rejects invalid preference payloads with 400', async () => {
    const response = await preferencesPatchRoute(
      patchRequest('http://localhost:3000/api/account/notifications/preferences', {
        preferences: [{ category: 'UNKNOWN', channel: 'IN_APP', enabled: true }],
      }),
    );
    expect(response.status).toBe(400);
    expect(mockUpdatePrefs).not.toHaveBeenCalled();
  });

  it('rejects cross-origin PATCH before validation', async () => {
    const response = await preferencesPatchRoute(
      new NextRequest('http://localhost:3000/api/account/notifications/preferences', {
        method: 'PATCH',
        headers: {
          origin: 'https://evil.example',
          host: 'localhost:3000',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ preferences: [] }),
      }),
    );
    expect(response.status).toBe(403);
    expect(mockRequireUser).not.toHaveBeenCalled();
  });
});

describe('admin broadcast API', () => {
  it('requires system.notifications.manage, same origin and rate limit via the guard', async () => {
    mockAuthorizePermission.mockResolvedValue({
      response: new Response(JSON.stringify({ error: 'FORBIDDEN' }), { status: 403 }) as never,
    });
    const response = await broadcastRoute(
      sameOriginPost('http://localhost:3000/api/admin/notifications/broadcast', {
        message: 'Wartung',
        audience: { type: 'ALL' },
      }),
    );
    expect(response.status).toBe(403);
    expect(mockAuthorizePermission).toHaveBeenCalledWith(
      expect.any(NextRequest),
      'notificationBroadcast',
      'system.notifications.manage',
    );
    expect(mockBroadcast).not.toHaveBeenCalled();
  });

  it('sends a valid broadcast as the authenticated admin', async () => {
    mockAuthorizePermission.mockResolvedValue({ user: { ...USER, id: 'admin-id' } });
    mockBroadcast.mockResolvedValue({ recipients: 5, created: 5, deduplicated: 0, skipped: 0 });
    const response = await broadcastRoute(
      sameOriginPost('http://localhost:3000/api/admin/notifications/broadcast', {
        message: 'Geplante Wartung am Samstag',
        audience: { type: 'PERMISSION', permission: 'news.view' },
        priority: 'WARNING',
        linkPath: '/news',
        dedupeKey: 'maint-1',
      }),
    );
    expect(response.status).toBe(200);
    expect(mockBroadcast).toHaveBeenCalledWith({
      actorId: 'admin-id',
      message: 'Geplante Wartung am Samstag',
      audience: { type: 'PERMISSION', permission: 'news.view' },
      priority: 'WARNING',
      linkPath: '/news',
      dedupeKey: 'maint-1',
    });
  });

  it('rejects unknown permissions and too-short messages', async () => {
    mockAuthorizePermission.mockResolvedValue({ user: { ...USER, id: 'admin-id' } });
    const unknown = await broadcastRoute(
      sameOriginPost('http://localhost:3000/api/admin/notifications/broadcast', {
        message: 'Wartung',
        audience: { type: 'PERMISSION', permission: 'evil.permission' },
      }),
    );
    expect(unknown.status).toBe(400);
    const short = await broadcastRoute(
      sameOriginPost('http://localhost:3000/api/admin/notifications/broadcast', {
        message: 'x',
        audience: { type: 'ALL' },
      }),
    );
    expect(short.status).toBe(400);
    expect(mockBroadcast).not.toHaveBeenCalled();
  });
});

describe('cron and schedule maintenance endpoints', () => {
  it('rejects GET with 405 and unauthorized POST with 401', async () => {
    expect(cronGetRoute().status).toBe(405);
    mockVerifyCron.mockReturnValue({ status: 'unauthorized' });
    const response = await cronPostRoute(new Request('http://localhost:3000/api/cron/notifications', { method: 'POST' }));
    expect(response.status).toBe(401);
    expect(mockProcess).not.toHaveBeenCalled();
  });

  it('returns 503 when the cron secret is not configured', async () => {
    mockVerifyCron.mockReturnValue({ status: 'misconfigured' });
    const response = await cronPostRoute(new Request('http://localhost:3000/api/cron/notifications', { method: 'POST' }));
    expect(response.status).toBe(503);
  });

  it('runs retries and retention and returns counts only', async () => {
    mockProcess.mockResolvedValue({ scanned: 2, sent: 1, retry: 1, failed: 0, skipped: 0, processed: 2 } as never);
    mockPurge.mockResolvedValue({ deleted: 4 });
    const response = await cronPostRoute(
      new Request('http://localhost:3000/api/cron/notifications?limit=10', { method: 'POST' }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(mockProcess).toHaveBeenCalledWith({ limit: 10 });
    const body = await response.json();
    expect(body).toEqual({
      ok: true,
      deliveries: { scanned: 2, sent: 1, retry: 1, failed: 0, skipped: 0, processed: 2 },
      retention: { deleted: 4 },
      maintenance: { sessionsDeleted: 0, authTokensDeleted: 0, rateLimitsDeleted: 0 },
    });
    expect(JSON.stringify(body)).not.toMatch(/@|email|bearer|secret/i);
  });

  it('returns a generic 500 without internal details when processing fails', async () => {
    mockProcess.mockRejectedValueOnce(new Error('secret provider failure body'));
    const errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
    const response = await cronPostRoute(
      new Request('http://localhost:3000/api/cron/notifications', { method: 'POST' }),
    );
    expect(response.status).toBe(500);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const body = await response.json();
    expect(body).toEqual({ error: 'PROCESSING_FAILED' });
    expect(JSON.stringify(body)).not.toMatch(/secret|provider|stack|postgres/i);
    expect(mockPurge).not.toHaveBeenCalled();
    expect(mockCleanup).not.toHaveBeenCalled();
    expect(errorLog).toHaveBeenCalled();
    errorLog.mockRestore();
  });

  it('returns a generic 500 when maintenance cleanup fails', async () => {
    mockCleanup.mockRejectedValueOnce(new Error('cleanup failed'));
    const errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
    const response = await cronPostRoute(
      new Request('http://localhost:3000/api/cron/notifications', { method: 'POST' }),
    );
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'PROCESSING_FAILED' });
    expect(mockPurge).toHaveBeenCalled();
    errorLog.mockRestore();
  });

  it('runs the private schedule target through the same worker and cleanup', async () => {
    const log = jest.spyOn(console, 'info').mockImplementation(() => {});
    const response = await schedulePostRoute(new Request('http://localhost:3000/api/schedules/notifications', { method: 'POST' }));
    expect(response.status).toBe(200);
    expect(mockProcess).toHaveBeenCalled();
    expect(mockPurge).toHaveBeenCalled();
    expect(mockCleanup).toHaveBeenCalled();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
