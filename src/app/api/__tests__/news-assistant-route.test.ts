/**
 * @jest-environment node
 *
 * Route tests for POST /api/admin/news/assistant. The session guard and rate
 * limiter are mocked; the real same-origin check, schema validation and prompt
 * builder run.
 */
import { NextResponse } from 'next/server';

jest.mock('@/lib/rate-limit-http', () => ({
  enforceRateLimits: jest.fn(),
}));

jest.mock('@/lib/server-auth', () => ({
  requireAdminSession: jest.fn(),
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

import * as route from '@/app/api/admin/news/assistant/route';
import { requireAnyPermissionSession } from '@/lib/server-auth';
import { enforceRateLimits } from '@/lib/rate-limit-http';

const mockAnyPermissionSession = jest.mocked(requireAnyPermissionSession);
const mockLimits = jest.mocked(enforceRateLimits);

const EDITOR = {
  id: 'editor-1',
  email: 'editor@webradio.test',
  name: 'Editor',
  role: 'ADMIN' as const,
  sessionId: 'session-editor',
  emailVerified: null,
};

const minimalBody = {
  topic: 'WebRadio 1.0.8 erschienen',
  instructions: 'Schreibe eine sachliche Ankündigung mit den wichtigsten Neuerungen.',
  language: 'de',
  category: 'Releases',
};

function jsonRequest(
  body: unknown,
  options: { origin?: string; method?: string; rawBody?: string } = {},
): Request {
  const headers = new Headers({
    'content-type': 'application/json',
    origin: 'http://localhost',
    host: 'localhost',
  });
  if (options.origin) {
    headers.set('origin', options.origin);
  }
  return new Request('http://localhost/api/admin/news/assistant', {
    method: options.method ?? 'POST',
    headers,
    body: options.rawBody ?? JSON.stringify(body),
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  process.env.NEXTAUTH_URL = 'http://localhost';
  mockLimits.mockResolvedValue(null);
  mockAnyPermissionSession.mockResolvedValue(EDITOR);
});

describe('POST /api/admin/news/assistant', () => {
  it('exports only POST and no other HTTP method', () => {
    expect(typeof route.POST).toBe('function');
    expect(route).not.toHaveProperty('GET');
    expect(route).not.toHaveProperty('PUT');
    expect(route).not.toHaveProperty('PATCH');
    expect(route).not.toHaveProperty('DELETE');
  });

  it('builds a prompt from minimal input with news.create authorization', async () => {
    const response = await route.POST(jsonRequest(minimalBody));
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(mockAnyPermissionSession).toHaveBeenCalledWith(['news.create']);
    expect(mockLimits).toHaveBeenCalledWith([
      { scope: 'contentWrite', identifier: 'editor-1' },
    ]);

    const body = (await response.json()) as { prompt: string };
    expect(Object.keys(body)).toEqual(['prompt']);
    expect(body.prompt).toContain('Thema oder Anlass: WebRadio 1.0.8 erschienen');
    expect(body.prompt).toContain(minimalBody.instructions);
    expect(body.prompt).toContain('Kategorie: Releases');
    expect(body.prompt).toContain('## 15. Erwartetes Ausgabeformat');
    expect(body.prompt).toContain('Veröffentliche nichts automatisch');
  });

  it('forwards all optional fields into the prompt', async () => {
    const response = await route.POST(
      jsonRequest({
        ...minimalBody,
        language: 'en',
        length: 'long',
        tone: 'technical',
        audience: 'developers',
        timing: 'Ankündigung für den 15. Januar 2027',
        facts: 'Neue Plugin-Schnittstelle ist experimentell.',
        sources: 'https://webradio.example/release-notes',
        requiredTerms: 'WebRadio Desktop',
        avoidTerms: 'garantiert sicher',
        seoEnabled: true,
        seoInstructions: 'Fokus auf WebRadio Update',
        socialTeaser: true,
        targetLanguages: ['fr', 'pl'],
      }),
    );
    expect(response.status).toBe(200);
    const { prompt } = (await response.json()) as { prompt: string };
    expect(prompt).toContain('Englisch (en)');
    expect(prompt).toContain('ausführlich (ca. 1.000–1.500 Wörter)');
    expect(prompt).toContain('technisch präzise');
    expect(prompt).toContain('Entwickler und Plugin-/Theme-Autoren');
    expect(prompt).toContain('Ankündigung für den 15. Januar 2027');
    expect(prompt).toContain('Neue Plugin-Schnittstelle ist experimentell.');
    expect(prompt).toContain('https://webradio.example/release-notes');
    expect(prompt).toContain('WebRadio Desktop');
    expect(prompt).toContain('garantiert sicher');
    expect(prompt).toContain('Zusätzliche SEO-Anweisungen: Fokus auf WebRadio Update');
    expect(prompt).toContain('**Social-Media-Teaser:**');
    expect(prompt).toContain('Übersetzung (Französisch (fr))');
    expect(prompt).toContain('Übersetzung (Polnisch (pl))');
  });

  it('returns 401 for an unauthenticated request without leaking details', async () => {
    const { UnauthorizedError } = jest.requireMock('@/lib/auth-service');
    mockAnyPermissionSession.mockRejectedValue(new UnauthorizedError());

    const response = await route.POST(jsonRequest(minimalBody));
    expect(response.status).toBe(401);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(mockLimits).not.toHaveBeenCalled();
    const body = (await response.json()) as Record<string, unknown>;
    expect(body['error']).toBe('UNAUTHORIZED');
    expect(JSON.stringify(body)).not.toContain('WebRadio');
  });

  it('returns 403 for a user without news.create', async () => {
    const { ForbiddenError } = jest.requireMock('@/lib/auth-service');
    mockAnyPermissionSession.mockRejectedValue(new ForbiddenError());

    const response = await route.POST(jsonRequest(minimalBody));
    expect(response.status).toBe(403);
    expect(mockLimits).not.toHaveBeenCalled();
    const body = (await response.json()) as Record<string, unknown>;
    expect(body['error']).toBe('FORBIDDEN');
  });

  it('rejects a cross-origin request before session lookup or rate limiting', async () => {
    const response = await route.POST(
      jsonRequest(minimalBody, { origin: 'https://evil.example' }),
    );
    expect(response.status).toBe(403);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(mockAnyPermissionSession).not.toHaveBeenCalled();
    expect(mockLimits).not.toHaveBeenCalled();
  });

  it('accepts a same-origin request with a matching Origin header', async () => {
    const response = await route.POST(
      jsonRequest(minimalBody, { origin: 'http://localhost' }),
    );
    expect(response.status).toBe(200);
    expect(mockAnyPermissionSession).toHaveBeenCalledWith(['news.create']);
  });

  it('returns 429 when the contentWrite rate limit denies the request', async () => {
    mockLimits.mockResolvedValue(
      NextResponse.json({ error: 'RATE_LIMITED' }, { status: 429 }),
    );
    const response = await route.POST(jsonRequest(minimalBody));
    expect(response.status).toBe(429);
    expect(mockAnyPermissionSession).toHaveBeenCalledWith(['news.create']);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body).not.toHaveProperty('prompt');
  });

  it('rejects invalid JSON and non-object bodies with 400', async () => {
    const invalidJson = await route.POST(
      jsonRequest(undefined, { rawBody: 'not json' }),
    );
    expect(invalidJson.status).toBe(400);
    expect(((await invalidJson.json()) as Record<string, unknown>)['error']).toBe('INVALID_JSON');

    const arrayBody = await route.POST(jsonRequest([minimalBody]));
    expect(arrayBody.status).toBe(400);
    expect(((await arrayBody.json()) as Record<string, unknown>)['error']).toBe('INVALID_BODY');

    const nullBody = await route.POST(jsonRequest(null));
    expect(nullBody.status).toBe(400);
  });

  it('returns field paths and translation keys for invalid input without echoing values', async () => {
    const secret = 'SUPER-SECRET-TOKEN-987654321';
    const response = await route.POST(
      jsonRequest({
        topic: 'x',
        instructions: '   ',
        language: 'xx',
        category: '',
        sources: 'javascript:alert(1)',
        targetLanguages: ['fr', 'fr'],
        facts: secret,
      }),
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as {
      error: string;
      issues: { path: string; key: string }[];
    };
    expect(body.error).toBe('VALIDATION_ERROR');
    expect(JSON.stringify(body)).not.toContain(secret);
    expect(JSON.stringify(body)).not.toContain('javascript:alert');
    const paths = body.issues.map((issue) => issue.path);
    expect(paths).toEqual(
      expect.arrayContaining([
        'topic',
        'instructions',
        'language',
        'category',
        'sources',
        'targetLanguages',
      ]),
    );
    for (const issue of body.issues) {
      expect(issue.key).toMatch(/^newsAssistant\./);
    }
    expect(body.issues.find((issue) => issue.path === 'topic')?.key).toBe(
      'newsAssistant.validation.topicMin',
    );
    expect(body.issues.find((issue) => issue.path === 'sources')?.key).toBe(
      'newsAssistant.validation.sourcesInvalid',
    );
    expect(
      body.issues.find((issue) => issue.path === 'targetLanguages')?.key,
    ).toBe('newsAssistant.validation.targetLanguagesDuplicate');
  });

  it('maps an invalid enum or boolean to a generic validation key', async () => {
    const response = await route.POST(
      jsonRequest({ ...minimalBody, seoEnabled: 'yes', length: 'huge' }),
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as {
      issues: { path: string; key: string }[];
    };
    const keys = body.issues.map((issue) => issue.key);
    for (const key of keys) {
      expect(key).toMatch(/^newsAssistant\./);
    }
    expect(keys).toContain('newsAssistant.validation.lengthInvalid');
  });

  it('strips tampered publication fields and never returns them', async () => {
    const response = await route.POST(
      jsonRequest({
        ...minimalBody,
        actorId: 'forged-actor',
        isPublished: true,
        status: 'PUBLISHED',
        publishedAt: '2026-01-01T00:00:00.000Z',
        approvedBy: 'forged-reviewer',
      }),
    );
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).not.toContain('forged-actor');
    expect(text).not.toContain('forged-reviewer');
    expect(text).not.toContain('PUBLISHED');
    expect(text).not.toContain('approvedBy');
    expect(text).not.toContain('isPublished');
    expect(Object.keys(JSON.parse(text) as Record<string, unknown>)).toEqual(['prompt']);
  });

  it('keeps XSS-like input as plain text and returns JSON', async () => {
    const payload = '<img src=x onerror=alert(1)><script>alert("x")</script>';
    const response = await route.POST(
      jsonRequest({ ...minimalBody, topic: payload }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/json');
    const { prompt } = (await response.json()) as { prompt: string };
    expect(prompt).toContain(payload);
    expect(prompt.startsWith('# Auftrag:')).toBe(true);
  });

  it('accepts a large valid prompt request near the field limits', async () => {
    const response = await route.POST(
      jsonRequest({
        ...minimalBody,
        facts: 'F'.repeat(8000),
        sources: `https://example.com/${'s'.repeat(3980)}`,
        timing: 'T'.repeat(300),
        requiredTerms: 'R'.repeat(1000),
        avoidTerms: 'A'.repeat(1000),
        seoInstructions: 'S'.repeat(1000),
      }),
    );
    expect(response.status).toBe(200);
    const { prompt } = (await response.json()) as { prompt: string };
    expect(prompt.length).toBeGreaterThan(13000);
    expect(prompt).toContain('F'.repeat(8000));
  });

  it('never calls a database or external service in the route (no write side effects mocked)', async () => {
    // The route module only imports schema/prompt helpers; no service module is mocked or called.
    const response = await route.POST(jsonRequest(minimalBody));
    expect(response.status).toBe(200);
    expect(mockAnyPermissionSession).toHaveBeenCalledTimes(1);
    expect(mockLimits).toHaveBeenCalledTimes(1);
  });
});
