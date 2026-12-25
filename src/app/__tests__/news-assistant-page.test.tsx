/**
 * Server-side guard coverage for the news assistant page and its metadata.
 */
import type { ReactElement } from 'react';
import { MESSAGES } from '@/i18n/messages';
import { lookupPath } from '@/i18n/translate';

jest.mock('@/lib/server-auth', () => ({
  requirePermissionSession: jest.fn(),
}));

jest.mock('@/lib/news/categories', () => ({
  listActiveNewsCategories: jest.fn(),
}));

import NewsAssistantPage, {
  generateMetadata,
} from '@/app/[locale]/(admin)/admin/news/assistant/page';
import { requirePermissionSession } from '@/lib/server-auth';
import { listActiveNewsCategories } from '@/lib/news/categories';

const mockPermissionSession = jest.mocked(requirePermissionSession);
const mockListCategories = jest.mocked(listActiveNewsCategories);

const USER = {
  id: 'editor-1',
  email: 'editor@webradio.test',
  name: 'Editor',
  role: 'ADMIN' as const,
  sessionId: 'session-editor',
  emailVerified: null,
};

beforeEach(() => {
  jest.clearAllMocks();
  mockPermissionSession.mockResolvedValue(USER);
  mockListCategories.mockResolvedValue([
    {
      id: 'cat-1',
      slug: 'releases',
      name: 'Releases',
      description: null,
      icon: null,
      color: null,
      imageId: null,
      imageUrl: null,
      seoTitle: null,
      seoDescription: null,
      isActive: true,
      sortOrder: 1,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
    {
      id: 'cat-2',
      slug: 'technik',
      name: 'Technik',
      description: null,
      icon: null,
      color: null,
      imageId: null,
      imageUrl: null,
      seoTitle: null,
      seoDescription: null,
      isActive: true,
      sortOrder: 2,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
  ]);
});

describe('NewsAssistantPage', () => {
  it('requires news.create on the server and passes only active category names to the form', async () => {
    const element = (await NewsAssistantPage({
      params: Promise.resolve({ locale: 'de' }),
    })) as ReactElement<{
      userId: string;
      categories: { id: string; name: string }[];
    }>;

    expect(mockPermissionSession).toHaveBeenCalledWith('news.create');
    expect(mockListCategories).toHaveBeenCalledTimes(1);
    expect(element.props.userId).toBe('editor-1');
    expect(element.props.categories).toEqual([
      { id: 'cat-1', name: 'Releases' },
      { id: 'cat-2', name: 'Technik' },
    ]);
    expect(JSON.stringify(element.props)).not.toContain('editor@webradio.test');
    expect(JSON.stringify(element.props)).not.toContain('session-editor');
  });

  it('propagates a forbidden session and loads no categories in that case', async () => {
    mockPermissionSession.mockRejectedValue(new Error('Forbidden'));

    await expect(
      NewsAssistantPage({ params: Promise.resolve({ locale: 'de' }) }),
    ).rejects.toThrow('Forbidden');
    expect(mockPermissionSession).toHaveBeenCalledWith('news.create');
    expect(mockListCategories).not.toHaveBeenCalled();
  });

  it('propagates an unauthenticated session', async () => {
    mockPermissionSession.mockRejectedValue(new Error('Unauthorized'));

    await expect(
      NewsAssistantPage({ params: Promise.resolve({ locale: 'en' }) }),
    ).rejects.toThrow('Unauthorized');
    expect(mockListCategories).not.toHaveBeenCalled();
  });

  it('localizes page metadata in every supported locale', async () => {
    for (const locale of ['de', 'en', 'nl', 'fr', 'es', 'it', 'pl'] as const) {
      const metadata = await generateMetadata({
        params: Promise.resolve({ locale }),
      });
      expect(metadata.title).toBe(lookupPath(MESSAGES[locale], 'newsAssistant.title'));
      expect(String(metadata.title).length).toBeGreaterThan(0);
    }
  });
});
