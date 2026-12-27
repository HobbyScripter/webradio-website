/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET } from '../downloads/[assetId]/route';

const githubUrl =
  'https://github.com/YourEliteSystems/WebRadio/releases/download/v1.4.0/WebRadio-1.4.0-win-x64.exe';

const assetRow = {
  id: '0190a000-0000-7000-8000-000000000001',
  githubAssetId: BigInt(123456),
  releaseId: BigInt(99),
  releaseTag: 'v1.4.0',
  releaseChannel: 'stable',
  fileName: 'WebRadio-1.4.0-win-x64.exe',
  platform: 'windows',
  format: 'Installer (EXE)',
  downloadUrl: githubUrl,
};

const state = {
  rateLimited: false as false | Response,
  dbAsset: null as typeof assetRow | null,
  dbThrows: false,
  liveAssets: [] as { id?: number; name: string; downloadUrl: string; platform: string; format: string }[],
  liveThrows: false,
};

const recordDownloadEvent = jest.fn();
const trackWebsiteDownload = jest.fn();
const recordDownloadRequest = jest.fn();

jest.mock('@/lib/rate-limit-http', () => ({
  enforceIpRateLimit: async () =>
    state.rateLimited ? new Response('rate limited', { status: 429 }) : null,
}));

jest.mock('@/lib/db', () => ({
  db: {
    orm: {
      public: {
        GitHubReleaseAsset: {
          first: async () => {
            if (state.dbThrows) throw new Error('db down');
            return state.dbAsset;
          },
        },
      },
    },
  },
}));

jest.mock('@/lib/download-tracking', () => ({
  recordDownloadEvent: (...args: unknown[]) => recordDownloadEvent(...args),
}));

jest.mock('@/lib/download-analytics-service', () => ({
  trackWebsiteDownload: (...args: unknown[]) => trackWebsiteDownload(...args),
}));

jest.mock('@/lib/analytics/website', () => ({
  countryCodeFromHeaders: () => 'DE',
  recordDownloadRequest: (...args: unknown[]) => recordDownloadRequest(...args),
}));

jest.mock('@/lib/github', () => ({
  GITHUB_REPOSITORY: 'YourEliteSystems/WebRadio',
  getReleases: async () => {
    if (state.liveThrows) throw new Error('github down');
    return {
      data: [
        {
          id: 1,
          tagName: 'v1.4.0',
          isPrerelease: false,
          assets: state.liveAssets.map((asset) => ({
            ...asset,
            size: 1024,
            digest: null,
            platformLabel: 'Windows (x64)',
          })),
        },
      ],
    };
  },
}));

function makeRequest(url: string, headers: Record<string, string> = {}) {
  return new NextRequest(url, { headers });
}

function call(assetId: string, search = '', headers: Record<string, string> = {}) {
  return GET(makeRequest(`https://webradio.example/api/downloads/${assetId}${search}`, headers), {
    params: Promise.resolve({ assetId }),
  });
}

beforeEach(() => {
  state.rateLimited = false;
  state.dbAsset = assetRow;
  state.dbThrows = false;
  state.liveAssets = [];
  state.liveThrows = false;
  recordDownloadEvent.mockReset().mockResolvedValue(undefined);
  trackWebsiteDownload.mockReset().mockResolvedValue(undefined);
  recordDownloadRequest.mockReset().mockResolvedValue(undefined);
});

describe('GET /api/downloads/[assetId]', () => {
  it('tracks the request and redirects to the validated GitHub asset', async () => {
    const response = await call(
      '123456',
      '?src=releases',
      {
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
        referer: 'https://webradio.example/de/releases',
      },
    );

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(githubUrl);
    expect(response.headers.get('cache-control')).toContain('no-store');

    expect(recordDownloadEvent).toHaveBeenCalledTimes(1);
    expect(recordDownloadEvent.mock.calls[0]?.[0]).toMatchObject({
      assetRecordId: assetRow.id,
      githubAssetId: assetRow.githubAssetId,
      releaseTag: 'v1.4.0',
      fileName: 'WebRadio-1.4.0-win-x64.exe',
      entryPoint: 'releases',
      countryCode: 'DE',
    });
    expect(trackWebsiteDownload).toHaveBeenCalledWith(assetRow.id, 'DE');
    expect(recordDownloadRequest).toHaveBeenCalledTimes(1);
  });

  it('resolves internal UUIDs as well as numeric GitHub asset ids', async () => {
    const response = await call(assetRow.id);

    expect(response.status).toBe(307);
    expect(recordDownloadEvent).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid asset ids with 400', async () => {
    const response = await call('not-a-valid-id');
    expect(response.status).toBe(400);
    expect(recordDownloadEvent).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown asset', async () => {
    state.dbAsset = null;
    const response = await call('999999');
    expect(response.status).toBe(404);
    expect(recordDownloadEvent).not.toHaveBeenCalled();
  });

  it('refuses to redirect when the stored URL is not an official GitHub asset URL', async () => {
    state.dbAsset = { ...assetRow, downloadUrl: 'https://evil.example/WebRadio-1.4.0-win-x64.exe' };

    const response = await call('123456');

    expect(response.status).toBe(403);
    expect(recordDownloadEvent).not.toHaveBeenCalled();
  });

  it('refuses to redirect when the stored file name does not match the URL', async () => {
    state.dbAsset = { ...assetRow, fileName: 'WebRadio-1.4.0-linux-x86_64.AppImage' };

    const response = await call('123456');

    expect(response.status).toBe(403);
  });

  it('still redirects when tracking the event fails', async () => {
    recordDownloadEvent.mockRejectedValue(new Error('tracking table missing'));
    trackWebsiteDownload.mockRejectedValue(new Error('aggregate failed'));
    recordDownloadRequest.mockRejectedValue(new Error('aggregate failed'));

    const response = await call('123456');

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(githubUrl);
  });

  it('falls back to the live release feed when the database is unavailable', async () => {
    state.dbThrows = true;
    state.liveAssets = [
      {
        id: 123456,
        name: 'WebRadio-1.4.0-win-x64.exe',
        downloadUrl: githubUrl,
        platform: 'windows',
        format: 'Installer (EXE)',
      },
    ];

    const response = await call('123456');

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(githubUrl);
    expect(recordDownloadEvent).toHaveBeenCalledWith(
      expect.objectContaining({ assetRecordId: null, githubAssetId: BigInt(123456) }),
    );
  });

  it('returns 404 when neither the database nor GitHub can resolve the asset', async () => {
    state.dbAsset = null;
    state.liveThrows = true;

    const response = await call('123456');
    expect(response.status).toBe(404);
  });

  it('honours the rate limit before any lookup or tracking', async () => {
    state.rateLimited = new Response('rate limited', { status: 429 });

    const response = await call('123456');
    expect(response.status).toBe(429);
    expect(recordDownloadEvent).not.toHaveBeenCalled();
  });
});
