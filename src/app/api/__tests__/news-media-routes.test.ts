/**
 * @jest-environment node
 *
 * Route-level tests for the news media endpoints.
 *
 * The services are mocked; the real upload validation runs in
 * `src/lib/news/__tests__/media-validation.test.ts` and the real database path
 * in the integration suite.
 */
import { NextResponse } from 'next/server';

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
      return { status: 500, body: { error: 'INTERNAL_ERROR', message: 'Unexpected.' } };
    },
  };
});

jest.mock('@/lib/server-auth', () => ({
  requireAdminSession: jest.fn(),
  getServerAuthSession: jest.fn(),
  sessionHasPermission: jest.fn(),
}));

jest.mock('@/lib/admin-api', () => ({
  authorizeAdminMutation: jest.fn(),
}));

jest.mock('@/lib/news/media-service', () => ({
  MAX_UPLOAD_BYTES: 8 * 1024 * 1024,
  createNewsMedia: jest.fn(),
  listNewsMedia: jest.fn(),
  isNewsMediaPublic: jest.fn(),
  readNewsMediaObject: jest.fn(),
  getNewsMedia: jest.fn(),
  updateNewsMedia: jest.fn(),
  deleteNewsMedia: jest.fn(),
}));

jest.mock('@/lib/news/storage', () => ({
  resolveMediaStorage: jest.fn(),
  mediaStorageRoot: jest.fn(() => '.local-db/news-media'),
}));

// The GET route reads the media row (storage key and provider) before it
// streams or redirects, so the database is mocked like the services.
jest.mock('@/lib/db', () => ({
  db: { orm: { public: { NewsMedia: { first: jest.fn() } } } },
}));

import { getServerAuthSession, requireAdminSession, sessionHasPermission } from '@/lib/server-auth';
import { authorizeAdminMutation } from '@/lib/admin-api';
import {
  createNewsMedia,
  isNewsMediaPublic,
  readNewsMediaObject,
} from '@/lib/news/media-service';
import { resolveMediaStorage } from '@/lib/news/storage';
import { db } from '@/lib/db';
import { GET as getPublicMedia } from '@/app/api/news/media/[id]/route';
import { POST as uploadMedia } from '@/app/api/admin/news/media/route';

const mockSession = getServerAuthSession as jest.Mock;
const mockHasPermission = sessionHasPermission as jest.Mock;
const mockRequireAdmin = requireAdminSession as jest.Mock;
const mockAuthorize = authorizeAdminMutation as jest.Mock;
const mockIsPublic = isNewsMediaPublic as jest.Mock;
const mockReadObject = readNewsMediaObject as jest.Mock;
const mockCreate = createNewsMedia as jest.Mock;
const mockStorage = resolveMediaStorage as jest.Mock;
const mockMediaFirst = (
  db as unknown as { orm: { public: { NewsMedia: { first: jest.Mock } } } }
).orm.public.NewsMedia.first;

const MEDIA_ID = '0192f0aa-1111-7000-8000-000000000001';

function params(id: string) {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockSession.mockResolvedValue(null);
  mockHasPermission.mockResolvedValue(false);
  mockRequireAdmin.mockResolvedValue({ id: 'admin-1', role: 'ADMIN' });
  mockStorage.mockReturnValue({ driver: 'local' });
  mockMediaFirst.mockResolvedValue({
    storageKey: 'news/2026/01/00000000-0000-4000-8000-000000000000.webp',
    storageProvider: 's3',
    fileName: 'bild.webp',
    mimeType: 'image/webp',
  });
});

describe('GET /api/news/media/[id]', () => {
  it('serves a public image with an immutable cache header', async () => {
    mockIsPublic.mockResolvedValue(true);
    mockReadObject.mockResolvedValue({
      body: new Uint8Array([1, 2, 3]),
      mimeType: 'image/webp',
      fileName: 'bild.webp',
    });

    const response = await getPublicMedia(new Request('http://localhost/api/news/media/x'), params(MEDIA_ID));

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/webp');
    expect(response.headers.get('Cache-Control')).toContain('immutable');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  it('answers 404 for a draft image without a session', async () => {
    mockIsPublic.mockResolvedValue(false);

    const response = await getPublicMedia(new Request('http://localhost/api/news/media/x'), params(MEDIA_ID));

    expect(response.status).toBe(404);
    expect(response.headers.get('Cache-Control')).toContain('no-store');
    expect(mockReadObject).not.toHaveBeenCalled();
  });

  it('serves a draft image to an administrator, uncached', async () => {
    mockIsPublic.mockResolvedValue(false);
    mockSession.mockResolvedValue({ user: { id: 'admin-1', role: 'ADMIN' } });
    mockHasPermission.mockResolvedValue(true);
    mockReadObject.mockResolvedValue({
      body: new Uint8Array([1]),
      mimeType: 'image/webp',
      fileName: 'entwurf.webp',
    });

    const response = await getPublicMedia(new Request('http://localhost/api/news/media/x'), params(MEDIA_ID));

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toContain('no-store');
  });

  it('does not serve a draft image to a normal user', async () => {
    mockIsPublic.mockResolvedValue(false);
    mockSession.mockResolvedValue({ user: { id: 'user-1', role: 'USER' } });

    const response = await getPublicMedia(new Request('http://localhost/api/news/media/x'), params(MEDIA_ID));

    expect(response.status).toBe(404);
  });

  it('rejects an id with an invalid shape', async () => {
    const response = await getPublicMedia(
      new Request('http://localhost/api/news/media/x'),
      params('../../etc/passwd'),
    );
    expect(response.status).toBe(404);
    expect(mockIsPublic).not.toHaveBeenCalled();
  });
});

describe('POST /api/admin/news/media', () => {
  function uploadRequest(file: File | null, fields: Record<string, string> = {}) {
    const form = new FormData();
    if (file) {
      form.set('file', file);
    }
    for (const [key, value] of Object.entries(fields)) {
      form.set(key, value);
    }
    return new Request('http://localhost/api/admin/news/media', {
      method: 'POST',
      body: form,
    });
  }

  it('rejects a request without an administrator session', async () => {
    mockAuthorize.mockResolvedValue({
      response: NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 }),
    });

    const response = await uploadMedia(uploadRequest(new File(['x'], 'a.png')));
    expect(response.status).toBe(401);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('answers 503 when no object storage is configured', async () => {
    mockAuthorize.mockResolvedValue({ user: { id: 'admin-1' } });
    mockStorage.mockReturnValue(null);

    const response = await uploadMedia(uploadRequest(new File(['x'], 'a.png')));
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.error).toBe('STORAGE_NOT_CONFIGURED');
  });

  it('rejects a request without a file', async () => {
    mockAuthorize.mockResolvedValue({ user: { id: 'admin-1' } });

    const response = await uploadMedia(uploadRequest(null));
    expect(response.status).toBe(400);
  });

  it('stores a valid upload and returns the media row', async () => {
    mockAuthorize.mockResolvedValue({ user: { id: 'admin-1' } });
    mockCreate.mockResolvedValue({
      id: MEDIA_ID,
      url: `/api/news/media/${MEDIA_ID}`,
      fileName: 'bild.png',
      width: 200,
      height: 120,
    });

    const response = await uploadMedia(
      uploadRequest(new File([new Uint8Array([0xff, 0xd8, 0xff])], 'bild.png', { type: 'image/png' }), {
        altText: 'Ein Bild',
      }),
    );

    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.media.id).toBe(MEDIA_ID);
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({ actorId: 'admin-1', fileName: 'bild.png', altText: 'Ein Bild' }),
    );
  });

  it('rejects an oversized body before reading it', async () => {
    mockAuthorize.mockResolvedValue({ user: { id: 'admin-1' } });

    const request = new Request('http://localhost/api/admin/news/media', {
      method: 'POST',
      headers: { 'content-length': String(9 * 1024 * 1024) },
      body: 'x',
    });

    const response = await uploadMedia(request);
    expect(response.status).toBe(413);
  });
});
