/**
 * @jest-environment node
 */
import {
  detectClient,
  parseBrowser,
  parseDeviceClass,
  parseOs,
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

describe('User-Agent detection', () => {
  it('detects Windows with Chrome and a desktop device', () => {
    const client = detectClient(
      new Headers({
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      }),
    );
    expect(client).toEqual({
      os: 'windows',
      browser: 'Chrome',
      browserVersion: '131.0.0.0',
      deviceClass: 'desktop',
    });
  });

  it('detects macOS Safari, Linux Firefox, iOS and Android correctly', () => {
    expect(
      parseBrowser(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15',
      ),
    ).toEqual({ browser: 'Safari', browserVersion: '17.2' });
    expect(parseOs('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe('macos');

    const linuxFirefox = detectClient(
      new Headers({ 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0' }),
    );
    expect(linuxFirefox).toEqual({
      os: 'linux',
      browser: 'Firefox',
      browserVersion: '130.0',
      deviceClass: 'desktop',
    });

    const iphone = detectClient(
      new Headers({
        'user-agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
      }),
    );
    expect(iphone.os).toBe('ios');
    expect(iphone.browser).toBe('Safari');
    expect(iphone.deviceClass).toBe('mobile');

    const androidPhone = detectClient(
      new Headers({
        'user-agent':
          'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
      }),
    );
    expect(androidPhone.os).toBe('android');
    expect(androidPhone.browser).toBe('Chrome');
    expect(androidPhone.deviceClass).toBe('mobile');

    const androidTablet = detectClient(
      new Headers({
        'user-agent':
          'Mozilla/5.0 (Linux; Android 14; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      }),
    );
    expect(androidTablet.deviceClass).toBe('tablet');
  });

  it('recognises Edge and Opera before Chrome', () => {
    expect(
      parseBrowser(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.70',
      ),
    ).toEqual({ browser: 'Edge', browserVersion: '131.0.2903.70' });
    expect(
      parseBrowser(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36 OPR/115.0.0.0',
      ),
    ).toEqual({ browser: 'Opera', browserVersion: '115.0.0.0' });
  });

  it('uses Client Hints for the OS platform when the user agent is frozen', () => {
    const client = detectClient(
      new Headers({
        'user-agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'sec-ch-ua-platform': '"Windows"',
      }),
    );
    expect(client.os).toBe('windows');
    expect(client.browser).toBe('Chrome');
  });

  it('reports unknown for missing or unrecognisable user agents', () => {
    expect(detectClient(new Headers())).toEqual({
      os: 'unknown',
      browser: 'unknown',
      browserVersion: 'unknown',
      deviceClass: 'unknown',
    });
    expect(parseOs('')).toBe('unknown');
    expect(parseDeviceClass('something completely different')).toBe('unknown');
    expect(parseBrowser('curl/8.0')).toEqual({ browser: 'unknown', browserVersion: 'unknown' });
  });
});

describe('entry point', () => {
  it('accepts only allowlisted entry points', () => {
    expect(sanitizeEntryPoint('releases')).toBe('releases');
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
    countryCode: 'de',
    now: new Date('2026-12-27T10:00:00Z'),
  };

  it('stores the parsed client fields without the raw user agent or IP', async () => {
    const headers = new Headers({
      'user-agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
      referer: 'https://webradio.example/de/releases?x=1',
      'x-forwarded-for': '203.0.113.9',
      'x-real-ip': '203.0.113.9',
    });

    await recordDownloadEvent({ ...baseInput, headers });

    expect(state.created).toHaveLength(1);
    expect(state.created[0]).toMatchObject({
      releaseTag: 'v1.4.0',
      releaseChannel: 'stable',
      githubAssetId: BigInt(123456),
      assetId: 'asset-1',
      fileName: 'WebRadio-1.4.0-win-x64.exe',
      platform: 'windows',
      format: 'Installer (EXE)',
      os: 'windows',
      browser: 'Chrome',
      browserVersion: '131.0.0.0',
      deviceClass: 'desktop',
      referrerHost: 'webradio.example',
      countryCode: 'DE',
      entrySource: 'website',
      entryPoint: 'releases',
    });
    const stored = JSON.stringify(state.created[0], (_key, value) =>
      typeof value === 'bigint' ? value.toString() : value,
    );
    expect(stored).not.toContain('Mozilla');
    expect(stored).not.toContain('203.0.113.9');
  });

  it('stores unknown values when user agent and referrer are missing', async () => {
    await recordDownloadEvent({
      ...baseInput,
      countryCode: null,
      entryPoint: null,
      headers: new Headers(),
    });

    expect(state.created[0]).toMatchObject({
      os: 'unknown',
      browser: 'unknown',
      browserVersion: 'unknown',
      deviceClass: 'unknown',
      referrerHost: '',
      entryPoint: 'unknown',
      countryCode: 'XX',
    });
  });

  it('propagates a database error so the caller can keep the redirect alive', async () => {
    state.fail = true;

    await expect(recordDownloadEvent({ ...baseInput, headers: new Headers() })).rejects.toThrow(
      'database unavailable',
    );
  });
});
