/**
 * @jest-environment node
 *
 * Phase 1B regression tests for the remaining cookie-authenticated mutations:
 * a missing or foreign Origin header must be rejected before session, rate
 * limit, database or service work.
 */
jest.mock('@/lib/server-auth', () => ({
  getServerAuthSession: jest.fn(),
  requireUserSession: jest.fn(),
}));
jest.mock('@/lib/db', () => ({
  db: { transaction: jest.fn(), orm: { public: {} } },
}));
jest.mock('@/lib/auth-service', () => ({
  AuthError: class AuthError extends Error {
    code: string;
    statusCode: number;
    constructor(message = 'error', status = 400, code = 'ERROR') {
      super(message);
      this.code = code;
      this.statusCode = status;
    }
  },
  logServerError: jest.fn(),
  toPublicError: jest.fn(() => ({ status: 500, body: { error: 'INTERNAL_ERROR' } })),
  verifyPassword: jest.fn(),
  generateSessionTokenHash: jest.fn(() => 'hash'),
}));
jest.mock('@/lib/rate-limit-http', () => ({ enforceRateLimits: jest.fn() }));
jest.mock('@/lib/reauth', () => ({ clearReauthCookie: jest.fn() }));
jest.mock('@/lib/desktop/revocation', () => ({ revokeAllDesktopInTransaction: jest.fn() }));
jest.mock('@/lib/notifications/service', () => ({ notifySafely: jest.fn() }));
jest.mock('@/lib/legal-document-service', () => ({
  getPublishedLegalDocument: jest.fn(),
  recordLegalConsent: jest.fn(),
}));
jest.mock('@/lib/locale-preference', () => ({ saveAccountLocale: jest.fn() }));

import { NextRequest } from 'next/server';
import { getServerAuthSession, requireUserSession } from '@/lib/server-auth';
import { enforceRateLimits } from '@/lib/rate-limit-http';
import { saveAccountLocale } from '@/lib/locale-preference';
import { recordLegalConsent } from '@/lib/legal-document-service';
import { DELETE as sessionsDelete } from '@/app/api/account/sessions/route';
import { DELETE as sessionDelete } from '@/app/api/account/sessions/[sessionId]/route';
import { PUT as passwordPut } from '@/app/api/account/password/route';
import { PUT as profilePut } from '@/app/api/account/profile/route';
import { POST as legalConsentPost } from '@/app/api/legal/consent/route';
import { POST as localePost } from '@/app/api/locale/route';
import { POST as localeSyncPost } from '@/app/api/locale/sync/route';

const mockSession = jest.mocked(getServerAuthSession);
const mockRequireUser = jest.mocked(requireUserSession);
const mockLimits = jest.mocked(enforceRateLimits);
const mockSaveLocale = jest.mocked(saveAccountLocale);
const mockRecordConsent = jest.mocked(recordLegalConsent);

function request(url: string, method: string, headers: Record<string, string> = {}, body?: string) {
  return new Request(`http://localhost${url}`, { method, headers, ...(body ? { body } : {}) });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockSession.mockResolvedValue(null as never);
});

describe('remaining cookie-authenticated mutations reject missing or foreign origins', () => {
  it('rejects account session, password and profile mutations', async () => {
    const missing = [
      await sessionsDelete(request('/api/account/sessions', 'DELETE', { host: 'localhost' })),
      await sessionDelete(
        request('/api/account/sessions/s1', 'DELETE', { host: 'localhost' }),
        { params: Promise.resolve({ sessionId: 's1' }) },
      ),
      await passwordPut(
        request('/api/account/password', 'PUT', { host: 'localhost', 'content-type': 'application/json' }, '{}'),
      ),
      await profilePut(
        request('/api/account/profile', 'PUT', { host: 'localhost', 'content-type': 'application/json' }, '{}'),
      ),
    ];
    expect(missing.map((r) => r.status)).toEqual([403, 403, 403, 403]);

    const foreign = [
      await sessionsDelete(request('/api/account/sessions', 'DELETE', { host: 'localhost', origin: 'https://evil.example' })),
      await passwordPut(
        request('/api/account/password', 'PUT', { host: 'localhost', origin: 'https://evil.example', 'content-type': 'application/json' }, '{}'),
      ),
      await profilePut(
        request('/api/account/profile', 'PUT', { host: 'localhost', origin: 'https://evil.example', 'content-type': 'application/json' }, '{}'),
      ),
    ];
    expect(foreign.map((r) => r.status)).toEqual([403, 403, 403]);
    expect(mockSession).not.toHaveBeenCalled();
    expect(mockLimits).not.toHaveBeenCalled();
  });

  it('rejects legal consent and locale mutations', async () => {
    const consent = await legalConsentPost(request('/api/legal/consent', 'POST', { host: 'localhost' }));
    expect(consent.status).toBe(403);
    expect(mockRequireUser).not.toHaveBeenCalled();
    expect(mockRecordConsent).not.toHaveBeenCalled();

    mockSession.mockResolvedValue({ user: { id: 'user-1' } } as never);
    const locale = await localePost(
      new NextRequest('http://localhost/api/locale', {
        method: 'POST',
        headers: { host: 'localhost', 'content-type': 'application/x-www-form-urlencoded' },
        body: 'locale=en&next=%2F',
      }),
    );
    expect(locale.status).toBe(403);
    expect(mockSaveLocale).not.toHaveBeenCalled();

    const sync = await localeSyncPost(request('/api/locale/sync', 'POST', { host: 'localhost' }));
    expect(sync.status).toBe(403);
  });
});
