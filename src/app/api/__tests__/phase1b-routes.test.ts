/**
 * @jest-environment node
 *
 * Phase 1B route tests: cookie-authenticated mutations on account and report
 * endpoints reject a missing Origin header before any session, rate-limit or
 * database work happens.
 */
jest.mock('@/lib/server-auth', () => ({
  requireUserSession: jest.fn(),
}));

jest.mock('@/lib/rate-limit-http', () => ({
  enforceRateLimits: jest.fn(),
  enforceIpRateLimit: jest.fn(),
  normalizedEmailIdentifier: (email: string) => email.trim().toLowerCase(),
}));

jest.mock('@/lib/report-service', () => ({
  listOwnReports: jest.fn(),
  submitReport: jest.fn(),
}));

jest.mock('@/lib/developer-application-service', () => ({
  listOwnApplications: jest.fn(),
  requestDeveloperAccess: jest.fn(),
  withdrawDeveloperApplication: jest.fn(),
}));

jest.mock('@/lib/account-service', () => ({
  requestEmailVerification: jest.fn(),
}));

jest.mock('@/lib/reauth', () => ({
  getReauthVerification: jest.fn(),
  issueReauthCookie: jest.fn(),
}));

jest.mock('@/lib/auth-service', () => ({
  AuthError: class AuthError extends Error {},
  logServerError: jest.fn(),
  verifyPassword: jest.fn(),
}));

import { requireUserSession } from '@/lib/server-auth';
import { enforceRateLimits, enforceIpRateLimit } from '@/lib/rate-limit-http';
import { submitReport } from '@/lib/report-service';
import {
  requestDeveloperAccess,
  withdrawDeveloperApplication,
} from '@/lib/developer-application-service';
import { requestEmailVerification } from '@/lib/account-service';
import { POST as reportPost } from '@/app/api/reports/route';
import {
  DELETE as developerApplicationDelete,
  POST as developerApplicationPost,
} from '@/app/api/account/developer-application/route';
import { POST as resendVerificationPost } from '@/app/api/auth/verify-email/resend/route';
import { POST as reauthPost } from '@/app/api/account/reauth/route';

const mockRequireUser = jest.mocked(requireUserSession);
const mockLimits = jest.mocked(enforceRateLimits);
const mockIpLimit = jest.mocked(enforceIpRateLimit);
const mockSubmitReport = jest.mocked(submitReport);
const mockRequestAccess = jest.mocked(requestDeveloperAccess);
const mockWithdraw = jest.mocked(withdrawDeveloperApplication);
const mockRequestVerification = jest.mocked(requestEmailVerification);

beforeEach(() => {
  jest.clearAllMocks();
});

describe('cookie-authenticated mutation routes require a strict Origin header', () => {
  it('rejects POST /api/reports without an Origin header', async () => {
    const response = await reportPost(
      new Request('http://localhost/api/reports', {
        method: 'POST',
        headers: { 'content-type': 'application/json', host: 'localhost' },
        body: JSON.stringify({ targetType: 'PLUGIN', targetId: 'p1', reason: 'SPAM' }),
      }),
    );
    expect(response.status).toBe(403);
    expect(mockRequireUser).not.toHaveBeenCalled();
    expect(mockLimits).not.toHaveBeenCalled();
    expect(mockSubmitReport).not.toHaveBeenCalled();
  });

  it('rejects developer-application POST and DELETE without an Origin header', async () => {
    const post = await developerApplicationPost(
      new Request('http://localhost/api/account/developer-application', {
        method: 'POST',
        headers: { 'content-type': 'application/json', host: 'localhost' },
        body: JSON.stringify({ motivation: 'x'.repeat(40) }),
      }),
    );
    expect(post.status).toBe(403);

    const del = await developerApplicationDelete(
      new Request('http://localhost/api/account/developer-application', {
        method: 'DELETE',
        headers: { host: 'localhost' },
      }),
    );
    expect(del.status).toBe(403);
    expect(mockRequireUser).not.toHaveBeenCalled();
    expect(mockRequestAccess).not.toHaveBeenCalled();
    expect(mockWithdraw).not.toHaveBeenCalled();
  });

  it('rejects verify-email resend and reauth without an Origin header', async () => {
    const resend = await resendVerificationPost(
      new Request('http://localhost/api/auth/verify-email/resend', {
        method: 'POST',
        headers: { host: 'localhost' },
      }),
    );
    expect(resend.status).toBe(403);

    const reauth = await reauthPost(
      new Request('http://localhost/api/account/reauth', {
        method: 'POST',
        headers: { 'content-type': 'application/json', host: 'localhost' },
        body: JSON.stringify({ password: 'secret' }),
      }),
    );
    expect(reauth.status).toBe(403);
    expect(mockRequireUser).not.toHaveBeenCalled();
    expect(mockIpLimit).not.toHaveBeenCalled();
    expect(mockLimits).not.toHaveBeenCalled();
    expect(mockRequestVerification).not.toHaveBeenCalled();
  });
});
