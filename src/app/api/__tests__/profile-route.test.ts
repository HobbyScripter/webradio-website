/**
 * @jest-environment node
 *
 * Profile PUT: rate limit before password verification, e-mail change revokes
 * other web sessions and desktop sessions atomically, rotates the current
 * session hash and clears the reauth cookie. Name-only edits keep sessions.
 */
jest.mock('@/lib/server-auth', () => ({
  getServerAuthSession: jest.fn(),
}));

jest.mock('@/lib/rate-limit-http', () => ({
  enforceRateLimits: jest.fn(),
}));

jest.mock('@/lib/rate-limit', () => ({
  getClientIp: jest.fn(),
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
  generateSessionTokenHash: jest.fn(() => 'rotated-session-hash'),
}));

jest.mock('@/lib/notifications/service', () => ({ notifySafely: jest.fn() }));
jest.mock('@/lib/reauth', () => ({ clearReauthCookie: jest.fn() }));
jest.mock('@/lib/desktop/revocation', () => ({ revokeAllDesktopInTransaction: jest.fn() }));

jest.mock('@/lib/db', () => ({
  db: {
    orm: {
      public: {
        User: { first: jest.fn() },
        Session: { first: jest.fn() },
      },
    },
    transaction: jest.fn(),
  },
}));

import { NextResponse } from 'next/server';
import { getServerAuthSession } from '@/lib/server-auth';
import { enforceRateLimits } from '@/lib/rate-limit-http';
import { getClientIp } from '@/lib/rate-limit';
import { generateSessionTokenHash, verifyPassword } from '@/lib/auth-service';
import { notifySafely } from '@/lib/notifications/service';
import { clearReauthCookie } from '@/lib/reauth';
import { revokeAllDesktopInTransaction } from '@/lib/desktop/revocation';
import { db } from '@/lib/db';
import { PUT } from '@/app/api/account/profile/route';

const mockSession = jest.mocked(getServerAuthSession);
const mockLimits = jest.mocked(enforceRateLimits);
const mockIp = jest.mocked(getClientIp);
const mockVerify = jest.mocked(verifyPassword);
const mockRotate = jest.mocked(generateSessionTokenHash);
const mockNotify = jest.mocked(notifySafely);
const mockClearReauth = jest.mocked(clearReauthCookie);
const mockRevokeDesktop = jest.mocked(revokeAllDesktopInTransaction);
const mockTransaction = jest.mocked(db.transaction);
const mockUserFirst = jest.mocked(db.orm.public.User.first);
const mockSessionFirst = jest.mocked(db.orm.public.Session.first);

function request(body: unknown): Request {
  return new Request('http://localhost/api/account/profile', {
    method: 'PUT',
    headers: {
      host: 'localhost',
      origin: 'http://localhost:3000',
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

function setupSession() {
  mockSession.mockResolvedValue({
    user: { id: 'user-1', email: 'old@example.test', name: 'Alt', role: 'USER' },
    session: { id: 'session-1', expiresAt: Temporal.Now.instant().add({ hours: 1 }) },
  } as never);
}

const userRow = {
  id: 'user-1',
  email: 'old@example.test',
  name: 'Alt',
  role: 'USER',
  status: 'ACTIVE',
  suspendedUntil: null,
  passwordHash: 'stored-hash',
  emailVerified: Temporal.Instant.from('2026-01-01T00:00:00Z'),
};

const sessionRow = {
  id: 'session-1',
  userId: 'user-1',
  token: 'original-session-hash',
  expiresAt: Temporal.Now.instant().add({ hours: 1 }),
};

beforeEach(() => {
  jest.clearAllMocks();
  setupSession();
  mockIp.mockReturnValue('203.0.113.5');
  mockLimits.mockResolvedValue(null);
  mockUserFirst.mockResolvedValue(userRow as never);
  mockSessionFirst.mockResolvedValue(sessionRow as never);
  mockVerify.mockResolvedValue(true);
  mockRotate.mockReturnValue('rotated-session-hash');
  mockRevokeDesktop.mockResolvedValue({
    sessionsRevoked: 1,
    devicesRevoked: 2,
    authRequestsInvalidated: 0,
  });
});

describe('PUT /api/account/profile rate limit', () => {
  it('applies per-account and per-IP limits before reading the user or verifying the password', async () => {
    mockLimits.mockResolvedValue(
      NextResponse.json({ error: 'RATE_LIMITED' }, { status: 429, headers: { 'Retry-After': '60' } }),
    );

    const response = await PUT(request({ email: 'new@example.test', currentPassword: 'pw' }));

    expect(response.status).toBe(429);
    expect(mockLimits).toHaveBeenCalledWith([
      { scope: 'profileUpdate', identifier: 'user-1' },
      { scope: 'profileUpdateIp', identifier: '203.0.113.5' },
    ]);
    expect(mockUserFirst).not.toHaveBeenCalled();
    expect(mockVerify).not.toHaveBeenCalled();
    expect(mockTransaction).not.toHaveBeenCalled();
  });

  it('omits the IP bucket when no trusted proxy address is available', async () => {
    mockIp.mockReturnValue(null);

    const response = await PUT(request({}));

    expect(response.status).toBe(400);
    expect(mockLimits).toHaveBeenCalledWith([{ scope: 'profileUpdate', identifier: 'user-1' }]);
    expect(mockVerify).not.toHaveBeenCalled();
  });
});

describe('PUT /api/account/profile e-mail change', () => {
  function installTransaction() {
    const userUpdate = jest.fn().mockResolvedValue(true);
    const userFirst = jest.fn().mockResolvedValue(null);
    const sessionUpdate = jest.fn().mockResolvedValue(true);
    const sessionDelete = jest.fn().mockResolvedValue(undefined);
    const auditCreate = jest.fn().mockResolvedValue(undefined);
    const authTokenUpdateAll = jest.fn().mockResolvedValue(undefined);
    const authTokenWhere = jest.fn().mockReturnValue({ updateAll: authTokenUpdateAll });
    const tx = {
      orm: {
        public: {
          User: {
            where: () => ({
              forNoKeyUpdate: () => ({ all: async () => [userRow] }),
              update: userUpdate,
            }),
            first: userFirst,
          },
          Session: {
            where: () => ({
              forUpdate: () => ({ first: async () => sessionRow }),
              update: sessionUpdate,
              deleteAll: sessionDelete,
            }),
          },
          AuthToken: { where: authTokenWhere },
          AuditLog: { create: auditCreate },
        },
      },
    };
    mockTransaction.mockImplementation(((fn: (arg: typeof tx) => unknown) => fn(tx)) as never);
    return { tx, userUpdate, userFirst, sessionUpdate, sessionDelete, auditCreate, authTokenWhere, authTokenUpdateAll };
  }

  it('revokes other web sessions and desktop sessions, rotates the session hash and clears reauth', async () => {
    const spies = installTransaction();
    mockUserFirst.mockResolvedValueOnce(userRow as never).mockResolvedValueOnce(null as never);

    const response = await PUT(
      request({ name: 'Neu', email: 'New@Example.test', currentPassword: 'pw' }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ success: true, emailChanged: true, emailVerified: false });
    expect(mockVerify).toHaveBeenCalledWith('pw', 'stored-hash');
    expect(spies.userUpdate).toHaveBeenCalledWith({
      name: 'Neu',
      email: 'new@example.test',
      emailVerified: null,
    });
    expect(spies.sessionUpdate).toHaveBeenCalledWith({ token: 'rotated-session-hash' });
    expect(mockRotate).toHaveBeenCalledTimes(1);
    expect(spies.sessionDelete).toHaveBeenCalledTimes(1);
    expect(spies.authTokenWhere).toHaveBeenCalledWith({
      userId: 'user-1',
      type: 'EMAIL_VERIFICATION',
      usedAt: null,
    });
    expect(spies.authTokenWhere).toHaveBeenCalledWith({
      userId: 'user-1',
      type: 'PASSWORD_RESET',
      usedAt: null,
    });
    expect(spies.authTokenUpdateAll).toHaveBeenCalledTimes(2);
    expect(spies.authTokenUpdateAll).toHaveBeenCalledWith({ usedAt: expect.anything() });
    expect(mockRevokeDesktop).toHaveBeenCalledWith(spies.tx, 'user-1', 'email_changed');
    expect(spies.auditCreate).toHaveBeenCalledTimes(1);
    const audit = spies.auditCreate.mock.calls[0]?.[0] as { details: string; action: string };
    expect(audit.action).toBe('PROFILE_UPDATED');
    expect(JSON.parse(audit.details)).toMatchObject({
      fieldsChanged: { name: true, email: true },
      otherSessionsRevoked: true,
      desktopSessionsRevoked: 1,
      desktopDevicesRevoked: 2,
    });
    expect(JSON.parse(audit.details)).not.toHaveProperty('email');
    expect(mockClearReauth).toHaveBeenCalledTimes(1);
    expect(mockNotify).toHaveBeenCalledWith(
      expect.objectContaining({ templateKey: 'security.email_changed' }),
      'account.profile.notify',
    );
  });

  it('does not revoke sessions or clear reauth when only the name changes', async () => {
    const spies = installTransaction();

    const response = await PUT(request({ name: 'Neu', email: 'OLD@example.test', currentPassword: 'pw' }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ success: true, emailChanged: false, emailVerified: true });
    expect(spies.userUpdate).toHaveBeenCalledWith({
      name: 'Neu',
      email: 'old@example.test',
    });
    expect(spies.sessionUpdate).not.toHaveBeenCalled();
    expect(spies.sessionDelete).not.toHaveBeenCalled();
    expect(spies.authTokenWhere).not.toHaveBeenCalled();
    expect(mockRevokeDesktop).not.toHaveBeenCalled();
    expect(mockRotate).not.toHaveBeenCalled();
    expect(mockClearReauth).not.toHaveBeenCalled();
    expect(mockNotify).not.toHaveBeenCalled();
  });

  it('rejects a wrong current password without touching sessions', async () => {
    mockVerify.mockResolvedValue(false);

    const response = await PUT(request({ email: 'new@example.test', currentPassword: 'wrong' }));

    expect(response.status).toBe(401);
    expect(mockTransaction).not.toHaveBeenCalled();
    expect(mockClearReauth).not.toHaveBeenCalled();
  });

  it('rejects an e-mail address that already belongs to another account', async () => {
    mockUserFirst
      .mockResolvedValueOnce(userRow as never)
      .mockResolvedValueOnce({ id: 'other-user' } as never);

    const response = await PUT(request({ email: 'taken@example.test', currentPassword: 'pw' }));

    expect(response.status).toBe(409);
    expect(mockTransaction).not.toHaveBeenCalled();
  });
});
