/**
 * @jest-environment node
 *
 * Download event tracking is data-minimized: only product and entry-point
 * dimensions are stored. Client details (user agent, browser, OS, device
 * class, referrer, country) must never reach the per-request event table.
 */
import {
  DOWNLOAD_ENTRY_POINTS,
  recordDownloadEvent,
  sanitizeEntryPoint,
} from '../download-tracking';
import * as dbModule from '@/lib/db';

jest.mock('@/lib/db', () => {
  const state: { created: Record<string, unknown>[]; fail: boolean } = {
    created: [],
    fail: false,
  };
  return {
    __trackingState: state,
    db: {
      orm: {
        public: {
          DownloadEvent: {
            create: async (data: Record<string, unknown>) => {
              if (state.fail) throw new Error('database unavailable');
              state.created.push(data);
              return { id: `ev-${state.created.length}`, ...data };
            },
          },
        },
      },
    },
  };
});

const state = (
  dbModule as unknown as {
    __trackingState: { created: Record<string, unknown>[]; fail: boolean };
  }
).__trackingState;

beforeEach(() => {
  state.created.length = 0;
  state.fail = false;
});

describe('entry point', () => {
  it('accepts only allowlisted entry points, including home', () => {
    expect(DOWNLOAD_ENTRY_POINTS).toEqual(
      expect.arrayContaining(['home', 'releases', 'download-button']),
    );
    expect(sanitizeEntryPoint('releases')).toBe('releases');
    expect(sanitizeEntryPoint('home')).toBe('home');
    expect(sanitizeEntryPoint(' HOME ')).toBe('home');
    expect(sanitizeEntryPoint('https://evil.example')).toBe('unknown');
    expect(sanitizeEntryPoint('<script>')).toBe('unknown');
    expect(sanitizeEntryPoint(null)).toBe('unknown');
  });
});

describe('recordDownloadEvent', () => {
  const baseInput = {
    assetRecordId: 'asset-1',
    githubAssetId: 123456,
    releaseTag: 'v1.4.0',
    releaseChannel: 'stable',
    fileName: 'WebRadio-1.4.0-win-x64.exe',
    platform: 'windows',
    format: 'Installer (EXE)',
    entryPoint: 'releases',
    now: new Date('2026-12-27T10:00:00Z'),
  };

  it('stores only product and entry-point dimensions', async () => {
    await recordDownloadEvent(baseInput);

    expect(state.created).toHaveLength(1);
    const stored = state.created[0]!;
    expect(Object.keys(stored).sort()).toEqual(
      [
        'assetId',
        'entryPoint',
        'entrySource',
        'fileName',
        'format',
        'githubAssetId',
        'occurredAt',
        'platform',
        'releaseChannel',
        'releaseTag',
      ].sort(),
    );
    expect(stored).toMatchObject({
      releaseTag: 'v1.4.0',
      releaseChannel: 'stable',
      githubAssetId: BigInt(123456),
      assetId: 'asset-1',
      fileName: 'WebRadio-1.4.0-win-x64.exe',
      platform: 'windows',
      format: 'Installer (EXE)',
      entrySource: 'website',
      entryPoint: 'releases',
    });
    expect(String(stored.occurredAt)).toBe('2026-12-27T10:00:00Z');
  });

  it('has no fields for user agent, browser, OS, device class, referrer or country', async () => {
    await recordDownloadEvent(baseInput);

    for (const forbidden of [
      'os',
      'browser',
      'browserVersion',
      'deviceClass',
      'referrerHost',
      'countryCode',
      'ipAddress',
      'userAgent',
    ]) {
      expect(state.created[0]).not.toHaveProperty(forbidden);
    }
    const serialized = JSON.stringify(state.created[0], (_key, value) =>
      typeof value === 'bigint' ? value.toString() : value,
    );
    expect(serialized).not.toContain('http');
    expect(serialized).not.toContain('Mozilla');
  });

  it('stores unknown values for missing optional fields', async () => {
    await recordDownloadEvent({
      ...baseInput,
      platform: null,
      format: null,
      entryPoint: null,
      assetRecordId: null,
    });

    expect(state.created[0]).toMatchObject({
      platform: 'unknown',
      format: 'unknown',
      entryPoint: 'unknown',
      assetId: '',
    });
  });

  it('normalizes and length-limits free-text fields', async () => {
    await recordDownloadEvent({
      ...baseInput,
      releaseTag: `  ${'v'.repeat(200)}  `,
      fileName: '  file.exe  ',
      platform: '   ',
    });

    expect((state.created[0]?.releaseTag as string).length).toBe(60);
    expect(state.created[0]?.fileName).toBe('file.exe');
    expect(state.created[0]?.platform).toBe('unknown');
  });

  it('propagates a database error so the caller can keep the redirect alive', async () => {
    state.fail = true;

    await expect(recordDownloadEvent(baseInput)).rejects.toThrow('database unavailable');
  });
});
