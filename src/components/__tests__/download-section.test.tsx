/**
 * @jest-environment node
 *
 * The homepage download section must use tracked website download URLs with
 * the `home` entry point instead of bare `/api/downloads/<id>` links.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import DownloadSection from '@/components/public/home/DownloadSection';
import type { GitHubRelease } from '@/lib/github';

const release: GitHubRelease = {
  id: 1,
  tagName: 'v1.0.7',
  name: 'WebRadio 1.0.7',
  channel: 'stable',
  notes: '',
  publishedAt: '2026-12-01T10:00:00Z',
  isPrerelease: false,
  htmlUrl: 'https://github.com/YourEliteSystems/WebRadio/releases/tag/v1.0.7',
  assets: [
    {
      id: 123456,
      name: 'WebRadio-1.0.7-win-x64.exe',
      size: 136_641_014,
      digest: null,
      downloadUrl:
        'https://github.com/YourEliteSystems/WebRadio/releases/download/v1.0.7/WebRadio-1.0.7-win-x64.exe',
      platform: 'windows',
      platformLabel: 'Windows (x64)',
      format: 'Installer (EXE)',
    },
  ],
};

jest.mock('next/cache', () => ({
  io: async () => undefined,
}));

jest.mock('@/lib/github', () => ({
  getGitHubSnapshot: jest.fn(async () => ({
    latestStable: release,
    latestBeta: null,
    latestAlpha: null,
  })),
}));

const t = (key: string, values?: Record<string, string | number>) =>
  values ? `${key}:${JSON.stringify(values)}` : key;

describe('DownloadSection', () => {
  it('links homepage downloads through the tracked endpoint with src=home', async () => {
    const markup = renderToStaticMarkup(
      await DownloadSection({ t, locale: 'de' }),
    );

    expect(markup).toContain('/api/downloads/123456?src=home');
    expect(markup).not.toMatch(/\/api\/downloads\/123456(?![?])/);
  });
});
