/**
 * @jest-environment node
 */
jest.mock('next/headers', () => {
  const set = jest.fn();
  const get = jest.fn();
  return {
    __cookieSet: set,
    __cookieGet: get,
    __requestHeaders: new Map<string, string>(),
    cookies: jest.fn(async () => ({ set, get })),
    headers: jest.fn(async () => ({
      get: (name: string) => {
        const headersMock = jest.requireMock('next/headers') as {
          __requestHeaders: Map<string, string>;
        };
        return headersMock.__requestHeaders.get(name.toLowerCase()) ?? null;
      },
    })),
  };
});

jest.mock('../db', () => ({
  db: { orm: { public: { Session: { first: jest.fn() } } } },
}));

import {
  REAUTH_COOKIE_NAME,
  REAUTH_TTL_SECONDS,
  clearReauthCookie,
  computeReauthSessionBinding,
  createReauthToken,
  isSecureReauthCookieConfig,
  issueReauthCookie,
  verifyReauthToken,
} from '../reauth';
import { db } from '../db';

type HeadersMock = {
  __cookieSet: jest.Mock;
  __requestHeaders: Map<string, string>;
};

const headersMock = jest.requireMock('next/headers') as HeadersMock;
const sessionFirst = (db.orm.public.Session as unknown as { first: jest.Mock }).first;

const mutableEnv = process.env as Record<string, string | undefined>;

function setNodeEnv(value: string | undefined): void {
  if (value === undefined) {
    delete mutableEnv['NODE_ENV'];
    return;
  }
  mutableEnv['NODE_ENV'] = value;
}

describe('reauth cookie lifecycle', () => {
  const originalNextAuthUrl = process.env['NEXTAUTH_URL'];
  const originalNodeEnv = process.env['NODE_ENV'];

  beforeEach(() => {
    headersMock.__cookieSet.mockClear();
    headersMock.__requestHeaders.clear();
    sessionFirst.mockReset();
    sessionFirst.mockResolvedValue({
      id: 'session-1',
      userId: 'user-1',
      token: 'session-token-hash-1',
      expiresAt: Temporal.Now.instant().add({ hours: 1 }),
    });
    process.env['NEXTAUTH_URL'] = 'https://webradio-weld.vercel.app';
    setNodeEnv('test');
  });

  afterAll(() => {
    if (originalNextAuthUrl === undefined) {
      delete process.env['NEXTAUTH_URL'];
    } else {
      process.env['NEXTAUTH_URL'] = originalNextAuthUrl;
    }
    setNodeEnv(originalNodeEnv);
  });

  it('issues an HttpOnly, SameSite=Lax, Secure cookie bound to session, user and session credential', async () => {
    const result = await issueReauthCookie({
      sessionId: 'session-1',
      userId: 'user-1',
    });

    expect(result.expiresAt).toBeTruthy();
    expect(sessionFirst).toHaveBeenCalledWith({ id: 'session-1' });
    expect(headersMock.__cookieSet).toHaveBeenCalledTimes(1);
    const [name, token, options] = headersMock.__cookieSet.mock.calls[0] as [
      string,
      string,
      Record<string, unknown>,
    ];
    expect(name).toBe(REAUTH_COOKIE_NAME);
    expect(token).toMatch(/^v2\./);
    expect(options).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      secure: true,
      path: '/',
      maxAge: REAUTH_TTL_SECONDS,
    });
    const binding = computeReauthSessionBinding('session-token-hash-1');
    const verification = verifyReauthToken(token, {
      sessionId: 'session-1',
      userId: 'user-1',
      sessionBinding: binding,
    });
    expect(verification).toMatchObject({ valid: true });
    if (verification.valid) {
      expect(verification.payload.sb).toBe(binding);
    }
    expect(
      verifyReauthToken(token, {
        sessionId: 'session-2',
        userId: 'user-1',
        sessionBinding: binding,
      }),
    ).toMatchObject({ valid: false, reason: 'session_mismatch' });
    expect(
      verifyReauthToken(token, {
        sessionId: 'session-1',
        userId: 'user-1',
        sessionBinding: computeReauthSessionBinding('rotated-session-token-hash'),
      }),
    ).toMatchObject({ valid: false, reason: 'session_binding_mismatch' });
  });

  it('refuses to issue a proof when the database session is missing or expired', async () => {
    sessionFirst.mockResolvedValueOnce(null);
    await expect(
      issueReauthCookie({ sessionId: 'session-1', userId: 'user-1' }),
    ).rejects.toThrow(/active database session/);

    sessionFirst.mockResolvedValueOnce({
      id: 'session-1',
      userId: 'user-1',
      token: 'session-token-hash-1',
      expiresAt: Temporal.Now.instant().subtract({ minutes: 1 }),
    });
    await expect(
      issueReauthCookie({ sessionId: 'session-1', userId: 'user-1' }),
    ).rejects.toThrow(/active database session/);
    expect(headersMock.__cookieSet).not.toHaveBeenCalled();
  });

  it('clears the cookie with empty value, maxAge 0 and an epoch expiry', async () => {
    await clearReauthCookie();

    expect(headersMock.__cookieSet).toHaveBeenCalledTimes(1);
    expect(headersMock.__cookieSet).toHaveBeenCalledWith(REAUTH_COOKIE_NAME, '', {
      httpOnly: true,
      sameSite: 'lax',
      secure: true,
      path: '/',
      maxAge: 0,
      expires: new Date(0),
    });
  });

  it('treats production as Secure even when NEXTAUTH_URL is missing or stale', () => {
    expect(isSecureReauthCookieConfig({ nodeEnv: 'production' })).toBe(true);
    expect(
      isSecureReauthCookieConfig({
        nodeEnv: 'production',
        nextAuthUrl: 'http://webradio-website.vercel.app',
      }),
    ).toBe(true);
    expect(isSecureReauthCookieConfig({ nodeEnv: 'test' })).toBe(false);
    expect(
      isSecureReauthCookieConfig({ nodeEnv: 'test', nextAuthUrl: 'https://webradio-weld.vercel.app' }),
    ).toBe(true);
    expect(
      isSecureReauthCookieConfig({
        nodeEnv: 'test',
        nextAuthUrl: 'http://127.0.0.1:3000',
        forwardedProto: 'https, http',
      }),
    ).toBe(true);
  });

  it('uses x-forwarded-proto=https outside production and omits Secure on plain HTTP', async () => {
    process.env['NEXTAUTH_URL'] = 'http://127.0.0.1:3000';
    headersMock.__requestHeaders.set('x-forwarded-proto', 'https');
    await clearReauthCookie();
    expect(headersMock.__cookieSet.mock.calls[0]?.[2]).toMatchObject({ secure: true });

    headersMock.__cookieSet.mockClear();
    headersMock.__requestHeaders.clear();
    await clearReauthCookie();
    expect(headersMock.__cookieSet.mock.calls[0]?.[2]).toMatchObject({ secure: false });
  });

  it('rejects a token from a revoked session when checked against the new session', () => {
    const { token } = createReauthToken(
      {
        sessionId: 'revoked-session',
        userId: 'user-1',
        sessionBinding: 'session-binding-1',
      },
      { secret: 'unit-test-secret' },
    );

    expect(
      verifyReauthToken(
        token,
        { sessionId: 'new-session', userId: 'user-1', sessionBinding: 'session-binding-1' },
        { secret: 'unit-test-secret' },
      ),
    ).toEqual({ valid: false, reason: 'session_mismatch' });
  });
});
