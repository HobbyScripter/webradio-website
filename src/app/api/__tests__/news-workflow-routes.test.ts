/**
 * @jest-environment node
 *
 * Route-level tests for the Phase 3 news management API and the category API.
 * Services and session guards are mocked; the real permission/workflow logic is
 * covered by `news-workflow.integration.test.ts`.
 */
jest.mock('next/cache', () => ({
  revalidateTag: jest.fn(),
  revalidatePath: jest.fn(),
}));

jest.mock('@/lib/rate-limit-http', () => ({
  enforceRateLimits: jest.fn(),
}));

jest.mock('@/lib/server-auth', () => ({
  requireAdminSession: jest.fn(),
  requireDeveloperSession: jest.fn(),
  requirePermissionSession: jest.fn(),
  requireAnyPermissionSession: jest.fn(),
}));

jest.mock('@/lib/auth-service', () => {
  class AuthError extends Error {
    statusCode: number;
    code: string;
    constructor(message: string, statusCode = 400, code = 'AUTH_ERROR') {
      super(message);
      this.statusCode = statusCode;
      this.code = code;
    }
  }
  return {
    AuthError,
    UnauthorizedError: class UnauthorizedError extends AuthError {
      constructor(message = 'Authentication required.') {
        super(message, 401, 'UNAUTHORIZED');
      }
    },
    ForbiddenError: class ForbiddenError extends AuthError {
      constructor(message = 'Insufficient permissions.') {
        super(message, 403, 'FORBIDDEN');
      }
    },
    NotFoundError: class NotFoundError extends AuthError {
      constructor(message = 'Not found.') {
        super(message, 404, 'NOT_FOUND');
      }
    },
    logServerError: jest.fn(),
    toPublicError: (error: unknown) => {
      if (error instanceof AuthError) {
        return { status: error.statusCode, body: { error: error.code, message: error.message } };
      }
      return {
        status: 500,
        body: { error: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' },
      };
    },
  };
});

jest.mock('@/lib/news-service', () => ({
  listAdminNews: jest.fn(),
  getAdminNewsById: jest.fn(),
  createNews: jest.fn(),
  updateNews: jest.fn(),
  transitionNews: jest.fn(),
  setNewsPublished: jest.fn(),
  deleteNews: jest.fn(),
}));

jest.mock('@/lib/news/categories', () => ({
  listNewsCategories: jest.fn(),
  createNewsCategory: jest.fn(),
  updateNewsCategory: jest.fn(),
  NewsCategoryConflictError: class NewsCategoryConflictError extends Error {
    code = 'SLUG_EXISTS';
  },
}));

import {
  GET as listCategories,
  POST as createCategory,
  PATCH as updateCategory,
} from '@/app/api/admin/news/categories/route';
import {
  DELETE as deleteNewsRoute,
  PATCH as patchNews,
  PUT as putNews,
} from '@/app/api/admin/news/[id]/route';
import {
  requireAnyPermissionSession,
  requirePermissionSession,
} from '@/lib/server-auth';
import { enforceRateLimits } from '@/lib/rate-limit-http';
import {
  createNewsCategory,
  listNewsCategories,
  updateNewsCategory,
} from '@/lib/news/categories';
import {
  deleteNews,
  getAdminNewsById,
  transitionNews,
  updateNews,
} from '@/lib/news-service';

const AUTHOR = {
  id: 'author-1',
  email: 'author@webradio.test',
  name: 'Author',
  role: 'ADMIN' as const,
  sessionId: 'session-author',
  emailVerified: null,
};

const mockPermissionSession = jest.mocked(requirePermissionSession);
const mockAnyPermissionSession = jest.mocked(requireAnyPermissionSession);
const mockLimits = jest.mocked(enforceRateLimits);
const mockListCategories = jest.mocked(listNewsCategories);
const mockCreateCategory = jest.mocked(createNewsCategory);
const mockUpdateCategory = jest.mocked(updateNewsCategory);
const mockUpdateNews = jest.mocked(updateNews);
const mockTransitionNews = jest.mocked(transitionNews);
const mockDeleteNews = jest.mocked(deleteNews);
const mockGetAdminNews = jest.mocked(getAdminNewsById);

function params(id: string) {
  return { params: Promise.resolve({ id }) };
}

function jsonRequest(path: string, method: string, body: unknown): Request {
  return new Request(`http://localhost${path}`, {
    method,
    headers: { origin: 'http://localhost:3000',  'content-type': 'application/json', host: 'localhost'  },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockLimits.mockResolvedValue(null);
  mockPermissionSession.mockResolvedValue(AUTHOR);
  mockAnyPermissionSession.mockResolvedValue(AUTHOR);
});

describe('admin news edit and workflow routes', () => {
  it('allows editing with either news.edit_any or news.edit_own and uses the session actor', async () => {
    mockUpdateNews.mockResolvedValue({
      id: 'news-1',
      slug: 'artikel',
      status: 'DRAFT',
      title: 'Neu',
    } as never);

    const response = await putNews(
      jsonRequest('/api/admin/news/news-1', 'PUT', {
        slug: 'artikel',
        title: 'Neu',
        content: 'Ein langer Text für den Bearbeitungstest.',
        actorId: 'forged',
      }),
      params('news-1'),
    );

    expect(response.status).toBe(200);
    expect(mockAnyPermissionSession).toHaveBeenCalledWith(['news.edit_any', 'news.edit_own']);
    expect(mockUpdateNews).toHaveBeenCalledWith(
      expect.objectContaining({ actorId: 'author-1', newsId: 'news-1' }),
    );
  });

  it('rejects a cross-origin edit before touching the service', async () => {
    const request = new Request('http://evil.example/api/admin/news/news-1', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', origin: 'http://evil.example', host: 'localhost' },
      body: JSON.stringify({ slug: 'artikel', title: 'Neu', content: 'Inhalt lang genug.' }),
    });
    const response = await putNews(request, params('news-1'));
    expect(response.status).toBe(403);
    expect(mockUpdateNews).not.toHaveBeenCalled();
  });

  it('forwards an editorial action to the service and returns the changed flag', async () => {
    mockTransitionNews.mockResolvedValue({
      article: { id: 'news-1', slug: 'artikel', status: 'IN_REVIEW' },
      action: 'submit',
      changed: true,
    } as never);

    const response = await patchNews(
      jsonRequest('/api/admin/news/news-1', 'PATCH', { action: 'submit', actorId: 'forged' }),
      params('news-1'),
    );

    expect(response.status).toBe(200);
    expect(mockAnyPermissionSession).toHaveBeenCalledWith([
      'news.submit',
      'news.review',
      'news.publish',
      'news.archive',
    ]);
    expect(mockTransitionNews).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'author-1',
        newsId: 'news-1',
        raw: expect.objectContaining({ action: 'submit' }),
      }),
    );
    const body = await response.json();
    expect(body).toMatchObject({ action: 'submit', changed: true });
  });

  it('rejects an unknown action with 400 before calling the workflow service', async () => {
    const response = await patchNews(
      jsonRequest('/api/admin/news/news-1', 'PATCH', { action: 'magic' }),
      params('news-1'),
    );
    expect(response.status).toBe(400);
    expect(mockTransitionNews).not.toHaveBeenCalled();
  });

  it('requires one of the edit permissions for DELETE and uses the service actor', async () => {
    mockGetAdminNews.mockResolvedValue({ id: 'news-1', slug: 'artikel' } as never);
    mockDeleteNews.mockResolvedValue(undefined as never);

    const response = await deleteNewsRoute(
      jsonRequest('/api/admin/news/news-1', 'DELETE', {}),
      params('news-1'),
    );

    expect(response.status).toBe(200);
    expect(mockAnyPermissionSession).toHaveBeenCalledWith(['news.edit_any', 'news.edit_own']);
    expect(mockDeleteNews).toHaveBeenCalledWith(
      expect.objectContaining({ actorId: 'author-1', newsId: 'news-1' }),
    );
  });
});

describe('admin news categories API', () => {
  it('lists categories with news.view or news.categories.manage', async () => {
    mockListCategories.mockResolvedValue([
      {
        id: 'cat-1',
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
        sortOrder: 1,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ]);

    const response = await listCategories();
    expect(response.status).toBe(200);
    expect(mockAnyPermissionSession).toHaveBeenCalledWith([
      'news.view',
      'news.categories.manage',
    ]);
    const body = await response.json();
    expect(body.categories[0].slug).toBe('technik');
  });

  it('requires news.categories.manage to create and update categories', async () => {
    mockCreateCategory.mockResolvedValue({
      id: 'cat-1',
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
      sortOrder: 0,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    });
    const created = await createCategory(
      jsonRequest('/api/admin/news/categories', 'POST', {
        name: 'Technik',
        slug: 'technik',
        description: 'Technikthemen',
        icon: 'code',
        color: '#123456',
        imageId: null,
        seoTitle: 'Technik SEO',
        seoDescription: 'Technik SEO Beschreibung',
        sortOrder: 0,
        isActive: true,
      }),
    );
    expect(created.status).toBe(201);
    expect(mockAnyPermissionSession).toHaveBeenCalledWith(['news.categories.manage']);
    expect(mockCreateCategory).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'author-1',
        raw: expect.objectContaining({
          description: 'Technikthemen',
          icon: 'code',
          color: '#123456',
          seoTitle: 'Technik SEO',
          seoDescription: 'Technik SEO Beschreibung',
        }),
      }),
    );

    mockUpdateCategory.mockResolvedValue({
      id: 'cat-1',
      slug: 'technik',
      name: 'Technik',
      description: null,
      icon: null,
      color: null,
      imageId: null,
      imageUrl: null,
      seoTitle: null,
      seoDescription: null,
      isActive: false,
      sortOrder: 2,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    });
    const updated = await updateCategory(
      jsonRequest('/api/admin/news/categories', 'PATCH', {
        id: 'cat-1',
        name: 'Technik',
        slug: 'technik',
        sortOrder: 2,
        isActive: false,
      }),
    );
    expect(updated.status).toBe(200);
    expect(mockAnyPermissionSession).toHaveBeenLastCalledWith(['news.categories.manage']);
  });
});
