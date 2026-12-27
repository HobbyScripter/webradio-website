/**
 * @jest-environment node
 *
 * Desktop cleanup triggers:
 * - portable POST /api/cron/desktop-cleanup with CRON_SECRET authentication,
 * - private Vercel Schedule /api/schedules/desktop-cleanup with the real
 *   @vercel/schedules wrapper (CloudEvent headers),
 * - the matching vercel.json deployment contract.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { cleanupExpiredDesktopData } from '@/lib/desktop/service';
import { GET as cronGet, POST as cronPost } from '../cron/desktop-cleanup/route';
import { POST as schedulePost } from '../schedules/desktop-cleanup/route';

jest.mock('@/lib/desktop/service', () => ({
  cleanupExpiredDesktopData: jest.fn(),
}));

const cleanupMock = jest.mocked(cleanupExpiredDesktopData);

const SECRET = 'desktop-cleanup-cron-secret-9f4a';
const CRON_URL = 'http://localhost/api/cron/desktop-cleanup';
const CLEANUP_RESULT = {
  requestsDeleted: 3,
  sessionsExpired: 2,
  devicesDeleted: 1,
};

function cronRequest(headers: Record<string, string> = {}): Request {
  return new Request(CRON_URL, { method: 'POST', headers });
}

function authorized(secret = SECRET): Record<string, string> {
  return { authorization: `Bearer ${secret}` };
}

const SCHEDULE_HEADERS: Record<string, string> = {
  'ce-specversion': '1.0',
  'ce-type': 'com.vercel.schedule.v1beta',
  'ce-source': '/vercel/schedules',
  'ce-id': 'exec-desktop-1',
  'ce-vssscheduledat': '2026-12-20T02:30:00.000Z',
  'ce-vssscheduleid': 'sched-desktop-cleanup',
  'ce-vssschedulename': 'desktop-cleanup',
  'ce-vssnamespace': 'default',
  'ce-vssschedulesource': 'static',
  'ce-vssexpression': '30 2 * * *',
};

function scheduleRequest(headers: Record<string, string> = SCHEDULE_HEADERS): Request {
  return new Request('https://webradio.example/api/schedules/desktop-cleanup', {
    method: 'POST',
    headers,
  });
}

function logEntries(): string {
  return [
    ...(console.info as jest.Mock).mock.calls.flat(),
    ...(console.warn as jest.Mock).mock.calls.flat(),
    ...(console.error as jest.Mock).mock.calls.flat(),
  ]
    .map((entry) => String(entry))
    .join('\n');
}

beforeEach(() => {
  process.env['CRON_SECRET'] = SECRET;
  cleanupMock.mockReset();
  cleanupMock.mockResolvedValue(CLEANUP_RESULT);
  jest.spyOn(console, 'info').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  delete process.env['CRON_SECRET'];
  jest.restoreAllMocks();
});

describe('POST /api/cron/desktop-cleanup – authentication', () => {
  it('fails closed with 503 when CRON_SECRET is not configured', async () => {
    delete process.env['CRON_SECRET'];

    const response = await cronPost(cronRequest(authorized()));

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: 'CRON_DISABLED' });
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(cleanupMock).not.toHaveBeenCalled();
  });

  it('rejects a missing or wrong bearer token with 401 and runs nothing', async () => {
    const missing = await cronPost(cronRequest());
    const wrong = await cronPost(cronRequest(authorized('wrong-secret')));

    expect(missing.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(await wrong.json()).toMatchObject({ error: 'UNAUTHORIZED' });
    expect(wrong.headers.get('cache-control')).toBe('no-store');
    expect(cleanupMock).not.toHaveBeenCalled();
  });

  it('never logs or returns the configured or supplied secret', async () => {
    await cronPost(cronRequest(authorized('supplied-wrong-secret')));
    await cronPost(cronRequest(authorized()));

    const response = await cronPost(cronRequest(authorized()));
    const bodyText = JSON.stringify(await response.json());
    const logs = logEntries();
    for (const secret of [SECRET, 'supplied-wrong-secret']) {
      expect(bodyText).not.toContain(secret);
      expect(logs).not.toContain(secret);
    }
  });
});

describe('POST /api/cron/desktop-cleanup – execution', () => {
  it('runs the cleanup once and returns counts with no-store headers', async () => {
    const response = await cronPost(cronRequest(authorized()));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, cleanup: CLEANUP_RESULT });
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(cleanupMock).toHaveBeenCalledTimes(1);

    const logged = JSON.parse((console.info as jest.Mock).mock.calls[0][0] as string);
    expect(logged).toMatchObject({
      event: 'cron.desktop.done',
      ok: true,
      requestsDeleted: CLEANUP_RESULT.requestsDeleted,
      sessionsExpired: CLEANUP_RESULT.sessionsExpired,
      devicesDeleted: CLEANUP_RESULT.devicesDeleted,
    });
  });

  it('answers 500 with structured JSON when cleanup fails and hides raw error details', async () => {
    cleanupMock.mockRejectedValueOnce(
      new Error('database password=super-secret-db-detail failed'),
    );

    const response = await cronPost(cronRequest(authorized()));
    const body = await response.json();
    const bodyText = JSON.stringify(body);

    expect(response.status).toBe(500);
    expect(body).toEqual({
      error: 'INTERNAL_ERROR',
      message: 'Cleanup fehlgeschlagen.',
    });
    expect(bodyText).not.toContain('super-secret-db-detail');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');

    const logged = JSON.parse((console.error as jest.Mock).mock.calls[0][0] as string);
    expect(logged).toMatchObject({
      event: 'cron.desktop.failed',
      ok: false,
      errorName: 'Error',
      level: 'error',
    });
    expect(JSON.stringify(logged)).not.toContain('super-secret-db-detail');
    expect(JSON.stringify(logged)).not.toContain('password=');
  });

  it('rejects GET with 405, an Allow header and never runs cleanup', async () => {
    const response = cronGet();

    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('POST');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toMatchObject({ error: 'METHOD_NOT_ALLOWED' });
    expect(cleanupMock).not.toHaveBeenCalled();
  });
});

describe('POST /api/schedules/desktop-cleanup – private Vercel schedule', () => {
  it('parses the schedule dispatch, runs cleanup once and logs counts only', async () => {
    const response = await schedulePost(scheduleRequest());

    expect(response.status).toBe(200);
    expect(cleanupMock).toHaveBeenCalledTimes(1);

    const logged = JSON.parse((console.info as jest.Mock).mock.calls[0][0] as string);
    expect(logged).toMatchObject({
      event: 'desktop-cleanup.schedule',
      schedule: 'desktop-cleanup',
      executionId: 'exec-desktop-1',
      source: 'static',
      ok: true,
      requestsDeleted: CLEANUP_RESULT.requestsDeleted,
      sessionsExpired: CLEANUP_RESULT.sessionsExpired,
      devicesDeleted: CLEANUP_RESULT.devicesDeleted,
    });
  });

  it('throws on cleanup failure so the schedule run is not reported green', async () => {
    cleanupMock.mockRejectedValueOnce(new Error('raw-db-failure-detail'));

    await expect(schedulePost(scheduleRequest())).rejects.toThrow(
      'Desktop cleanup schedule desktop-cleanup failed',
    );

    const logged = JSON.parse((console.error as jest.Mock).mock.calls[0][0] as string);
    expect(logged).toMatchObject({
      event: 'desktop-cleanup.schedule',
      schedule: 'desktop-cleanup',
      executionId: 'exec-desktop-1',
      ok: false,
      errorName: 'Error',
    });
    expect(JSON.stringify(logged)).not.toContain('raw-db-failure-detail');
  });

  it('rejects a request without schedule headers with 400 and runs nothing', async () => {
    const response = await schedulePost(scheduleRequest({ 'ce-specversion': '1.0' }));

    expect(response.status).toBe(400);
    expect(cleanupMock).not.toHaveBeenCalled();
  });
});

describe('vercel.json desktop cleanup contract', () => {
  const config = JSON.parse(
    readFileSync(path.join(process.cwd(), 'vercel.json'), 'utf8'),
  ) as {
    functions?: Record<string, { experimentalTriggers?: { type: string }[] }>;
    schedules?: Record<string, { schedule?: string; timezone?: string; function?: string }>;
  };

  it('declares the private schedule trigger and keeps existing schedules', () => {
    expect(
      config.functions?.['src/app/api/schedules/desktop-cleanup/route.ts']?.experimentalTriggers,
    ).toContainEqual({ type: 'schedule/v1beta' });

    expect(config.schedules?.['desktop-cleanup']).toEqual({
      schedule: '30 2 * * *',
      timezone: 'UTC',
      function: 'api/schedules/desktop-cleanup',
    });

    expect(Object.keys(config.schedules ?? {})).toEqual(
      expect.arrayContaining([
        'analytics-traffic',
        'analytics-repo-stats',
        'analytics-releases',
        'analytics-retention',
        'analytics-watchdog',
        'translations-worker',
        'news-publish',
        'notifications-worker',
        'desktop-cleanup',
      ]),
    );
  });

  it('keeps the cron function public for CRON_SECRET and the schedule private', () => {
    expect(config.functions?.['src/app/api/cron/desktop-cleanup/route.ts']).toBeUndefined();
    expect(config.schedules?.['desktop-cleanup']?.function).not.toBe(
      'api/cron/desktop-cleanup',
    );
  });
});

describe('desktop service cleanup boundaries (static guard)', () => {
  const source = readFileSync(
    path.join(process.cwd(), 'src/lib/desktop/service.ts'),
    'utf8',
  );

  it('does not invoke cleanup from listDesktopDevices or createDesktopAuthRequest', () => {
    const listStart = source.indexOf('export async function listDesktopDevices');
    const listEnd = source.indexOf('export async function revokeDesktopDevice');
    expect(listStart).toBeGreaterThanOrEqual(0);
    expect(listEnd).toBeGreaterThan(listStart);
    expect(source.slice(listStart, listEnd)).not.toContain('cleanupExpiredDesktopData');

    const createStart = source.indexOf('export async function createDesktopAuthRequest');
    const createEnd = source.indexOf('export async function decideDesktopAuthRequest');
    expect(createStart).toBeGreaterThanOrEqual(0);
    expect(createEnd).toBeGreaterThan(createStart);
    expect(source.slice(createStart, createEnd)).not.toContain('cleanupExpiredDesktopData');
  });

  it('does not end refresh sessions because of an expired access token', () => {
    const cleanupStart = source.indexOf('export async function cleanupExpiredDesktopData');
    expect(cleanupStart).toBeGreaterThanOrEqual(0);
    const cleanupSource = source.slice(cleanupStart);
    expect(cleanupSource).not.toContain('accessTokenExpiresAt');
  });
});
