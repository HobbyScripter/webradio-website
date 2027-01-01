/**
 * @jest-environment node
 *
 * Real PostgreSQL integration tests for desktop account linking (Phase 6).
 * Run through `npm run test:integration` against a disposable `_test` database.
 */
import { db } from '@/lib/db';
import {
  AuthError,
  InvalidCredentialsError,
  authenticateUser,
  createDatabaseSession,
  ensureTestDatabase,
  hashPassword,
  changeUserRole,
  loginWithCredentials,
  validateDatabaseSessionById,
} from '@/lib/auth-service';
import { createTestReauthProof } from '../../test-support/reauth';
import {
  DESKTOP_CLIENT_ID,
  DESKTOP_SCOPE,
  computePkceChallenge,
  generateOpaqueSecret,
  hashDesktopToken,
  isValidLoopbackRedirectUri,
  parseDesktopToken,
} from '@/lib/desktop/validation';
import {
  DesktopOAuthError,
  cleanupExpiredDesktopData,
  createDesktopAuthRequest,
  decideDesktopAuthRequest,
  exchangeDesktopAuthorizationCode,
  getActiveDesktopClientForAuthorize,
  getDesktopMe,
  listDesktopDevices,
  revokeAllDesktopDevices,
  revokeDesktopDevice,
  revokeDesktopTokenByValue,
  rotateDesktopRefreshToken,
} from '@/lib/desktop/service';
import { consumeRateLimit } from '@/lib/rate-limit';
import {
  consumeEmailVerificationToken,
  findValidAuthToken,
  issueAuthToken,
} from '@/lib/auth-tokens';
import { resetPasswordWithToken } from '@/lib/account-service';
import { suspendAccount } from '@/lib/account-suspension';
import { getServerAuthSession } from '@/lib/server-auth';
import { PUT as passwordPut } from '@/app/api/account/password/route';
import { DELETE as sessionsDelete } from '@/app/api/account/sessions/route';
import { DELETE as sessionDelete } from '@/app/api/account/sessions/[sessionId]/route';
import { PUT as profilePut } from '@/app/api/account/profile/route';
import {
  REAUTH_COOKIE_NAME,
  clearReauthCookie,
  computeReauthSessionBinding,
  createReauthToken,
  getReauthVerification,
} from '@/lib/reauth';
import { cookies } from 'next/headers';
import { POST as tokenPost } from '@/app/api/v1/desktop/token/route';
import { POST as revokePost } from '@/app/api/v1/desktop/revoke/route';

jest.mock('next/headers', () => ({
  cookies: jest.fn(),
  headers: jest.fn(async () => new Headers()),
}));

jest.mock('@/lib/server-auth', () => ({
  getServerAuthSession: jest.fn(),
  requireUserSession: jest.fn(),
  requireAdminSession: jest.fn(),
}));

jest.mock('@/lib/reauth', () => {
  const actual = jest.requireActual('@/lib/reauth');
  return { ...actual, clearReauthCookie: jest.fn().mockResolvedValue(undefined) };
});

const mockGetServerAuthSession = jest.mocked(getServerAuthSession);
const mockClearReauthCookie = jest.mocked(clearReauthCookie);
const mockCookies = jest.mocked(cookies);

function useReauthCookie(token: string | undefined): void {
  mockCookies.mockResolvedValue({
    get: (name: string) =>
      name === REAUTH_COOKIE_NAME && token ? { name, value: token } : undefined,
    set: jest.fn(),
  } as never);
}

async function reauthTokenFor(sessionId: string, userId: string): Promise<string> {
  const sessionRow = await db.orm.public.Session.first({ id: sessionId });
  if (!sessionRow) throw new Error('Expected database session for reauth test');
  return createReauthToken({
    sessionId,
    userId,
    sessionBinding: computeReauthSessionBinding(sessionRow.token),
  }).token;
}
const RUN = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const PASSWORD = 'DesktopPassword2026!';
let sequence = 0;
const createdUserIds: string[] = [];

async function createUser(role: 'USER' | 'ADMIN' = 'USER') {
  sequence += 1;
  const user = await db.orm.public.User.create({
    email: `desktop_${RUN}_${sequence}@webradio.test`,
    passwordHash: await hashPassword(PASSWORD),
    name: role === 'ADMIN' ? 'Desktop Admin' : 'Desktop Tester',
    role,
    status: 'ACTIVE',
    ...(role === 'ADMIN' ? { emailVerified: Temporal.Now.instant() } : {}),
  });
  createdUserIds.push(user.id);
  const webSession = await createDatabaseSession(user.id);
  return { user, webSession };
}

type UserFixture = Awaited<ReturnType<typeof createUser>>;

async function beginLink(
  fixture: UserFixture,
  overrides: Partial<{
    state: string;
    verifier: string;
    redirectUri: string;
    deviceName: string;
    clientId: string;
  }> = {},
) {
  sequence += 1;
  const verifier = overrides.verifier ?? generateOpaqueSecret();
  const state = overrides.state ?? generateOpaqueSecret();
  const redirectUri = overrides.redirectUri ?? `http://127.0.0.1:${42000 + sequence}/callback`;
  const request = await createDesktopAuthRequest({
    userId: fixture.user.id,
    webSessionId: fixture.webSession.id,
    clientId: overrides.clientId ?? DESKTOP_CLIENT_ID,
    redirectUri,
    scope: DESKTOP_SCOPE,
    state,
    codeChallenge: computePkceChallenge(verifier),
    deviceName: overrides.deviceName ?? 'Test-PC',
    platform: 'win32',
    appVersion: '1.0.8',
  });
  return { request, verifier, state, redirectUri };
}

async function approve(
  fixture: UserFixture,
  link: Awaited<ReturnType<typeof beginLink>>,
) {
  const result = await decideDesktopAuthRequest({
    requestId: link.request.id,
    state: link.state,
    decision: 'approve',
    userId: fixture.user.id,
    webSessionId: fixture.webSession.id,
    reauth: {
      sessionId: fixture.webSession.id,
      token: await reauthTokenFor(fixture.webSession.id, fixture.user.id),
    },
  });
  const code = new URL(result.redirectUrl).searchParams.get('code');
  if (!code) {
    throw new Error('Approval did not return a code');
  }
  return { redirectUrl: result.redirectUrl, code };
}

async function linkAccount(fixture: UserFixture, overrides = {}) {
  const link = await beginLink(fixture, overrides);
  const { redirectUrl, code } = await approve(fixture, link);
  const tokens = await exchangeDesktopAuthorizationCode({
    code,
    clientId: DESKTOP_CLIENT_ID,
    redirectUri: link.redirectUri,
    codeVerifier: link.verifier,
    appVersion: '1.0.8',
  });
  return { ...link, ...tokens, redirectUrl, code };
}

async function revokeRejects(promise: Promise<unknown>, reason?: string) {
  await expect(promise).rejects.toMatchObject({
    name: 'DesktopOAuthError',
    ...(reason ? { reason } : {}),
  });
}

beforeAll(async () => {
  ensureTestDatabase();
  await db.orm.public.DesktopSession.where({}).deleteAll();
  await db.orm.public.DesktopDevice.where({}).deleteAll();
  await db.orm.public.DesktopAuthRequest.where({}).deleteAll();
});

afterAll(async () => {
  if (createdUserIds.length > 0) {
    await db.orm.public.User.where((user) => user.id.in(createdUserIds)).deleteAll();
  }
});

describe('desktop linking flow', () => {
  it('links a device with opaque tokens and stores only hashes', async () => {
    const fixture = await createUser();
    const link = await beginLink(fixture, { deviceName: '  Büro-PC <script> ' });
    expect(link.request.deviceName).toBe('Büro-PC script');

    const { redirectUrl, code } = await approve(fixture, link);
    expect(isValidLoopbackRedirectUri(link.redirectUri)).toBe(true);
    expect(redirectUrl.startsWith(`${link.redirectUri}?`)).toBe(true);
    const redirect = new URL(redirectUrl);
    expect(redirect.origin + redirect.pathname).toBe(link.redirectUri);
    expect(redirect.searchParams.get('state')).toBe(link.state);
    expect(code.startsWith('wbr_ac_')).toBe(true);

    const tokens = await exchangeDesktopAuthorizationCode({
      code,
      clientId: DESKTOP_CLIENT_ID,
      redirectUri: link.redirectUri,
      codeVerifier: link.verifier,
      appVersion: '1.0.8',
    });
    expect(tokens.accessToken.startsWith('wbr_da_')).toBe(true);
    expect(tokens.refreshToken.startsWith('wbr_dr_')).toBe(true);
    expect(parseDesktopToken(tokens.refreshToken)?.sessionId).toBe(tokens.sessionId);

    const row = await db.orm.public.DesktopSession.first({ id: tokens.sessionId });
    expect(row).not.toBeNull();
    expect(row?.accessTokenHash).toBe(hashDesktopToken(tokens.accessToken));
    expect(row?.refreshTokenHash).toBe(hashDesktopToken(tokens.refreshToken));
    expect(row?.accessTokenHash).not.toBe(tokens.accessToken);
    expect(row?.refreshTokenHash).not.toBe(tokens.refreshToken);
    expect(row?.userId).toBe(fixture.user.id);
    expect(row?.revokedAt).toBeNull();

    const me = await getDesktopMe(tokens.accessToken);
    expect(me).toMatchObject({
      id: fixture.user.id,
      displayName: 'Desktop Tester',
      role: 'USER',
      scopes: ['account:read'],
      device: { name: 'Büro-PC script', platform: 'win32', appVersion: '1.0.8' },
    });
    expect(me).not.toHaveProperty('email');
    expect(me).not.toHaveProperty('permissions');

    const devices = await listDesktopDevices(fixture.user.id);
    expect(devices).toHaveLength(1);
    expect(devices[0]).toMatchObject({ name: 'Büro-PC script', status: 'active' });

    const audits = await db.orm.public.AuditLog.where({ userId: fixture.user.id }).all();
    const actions = audits.map((entry) => entry.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        'DESKTOP_LINK_REQUESTED',
        'DESKTOP_LINK_APPROVED',
        'DESKTOP_DEVICE_LINKED',
      ]),
    );
    const auditText = JSON.stringify(audits.map((entry) => entry.details));
    for (const secret of [
      code,
      link.verifier,
      link.state,
      tokens.accessToken,
      tokens.refreshToken,
      row!.accessTokenHash,
      row!.refreshTokenHash,
      PASSWORD,
    ]) {
      expect(auditText).not.toContain(secret);
    }
  });

  it('denies consent, returns access_denied and rejects the request', async () => {
    const fixture = await createUser();
    const link = await beginLink(fixture);
    const denied = await decideDesktopAuthRequest({
      requestId: link.request.id,
      state: link.state,
      decision: 'deny',
      userId: fixture.user.id,
      webSessionId: fixture.webSession.id,
    });
    const url = new URL(denied.redirectUrl);
    expect(url.searchParams.get('error')).toBe('access_denied');
    expect(url.searchParams.get('state')).toBe(link.state);
    expect(url.searchParams.get('code')).toBeNull();

    const row = await db.orm.public.DesktopAuthRequest.first({ id: link.request.id });
    expect(row?.status).toBe('DENIED');
    await revokeRejects(
      exchangeDesktopAuthorizationCode({
        code: 'wbr_ac_' + 'A'.repeat(43),
        clientId: DESKTOP_CLIENT_ID,
        redirectUri: link.redirectUri,
        codeVerifier: link.verifier,
      }),
      'invalid_grant',
    );
    const audits = await db.orm.public.AuditLog.where({ userId: fixture.user.id }).all();
    expect(audits.some((entry) => entry.action === 'DESKTOP_LINK_DENIED')).toBe(true);
    expect(audits.some((entry) => entry.action === 'DESKTOP_LINK_APPROVED')).toBe(false);
  });

  it('rejects wrong state, foreign session, PKCE/redirect/client mismatch and expired codes', async () => {
    const fixture = await createUser();
    const other = await createUser();
    const link = await beginLink(fixture);

    await expect(
      decideDesktopAuthRequest({
        requestId: link.request.id,
        state: 'wrong-state',
        decision: 'approve',
        userId: fixture.user.id,
        webSessionId: fixture.webSession.id,
        reauth: {
          sessionId: fixture.webSession.id,
          token: await reauthTokenFor(fixture.webSession.id, fixture.user.id),
        },
      }),
    ).rejects.toMatchObject({ code: 'invalid_state' });

    await expect(
      decideDesktopAuthRequest({
        requestId: link.request.id,
        state: link.state,
        decision: 'approve',
        userId: other.user.id,
        webSessionId: other.webSession.id,
        reauth: {
          sessionId: other.webSession.id,
          token: await reauthTokenFor(other.webSession.id, other.user.id),
        },
      }),
    ).rejects.toMatchObject({ statusCode: 404, code: 'desktop_request_not_found' });

    const fresh = await beginLink(fixture);
    const { code } = await approve(fixture, fresh);

    await revokeRejects(
      exchangeDesktopAuthorizationCode({
        code,
        clientId: DESKTOP_CLIENT_ID,
        redirectUri: fresh.redirectUri,
        codeVerifier: generateOpaqueSecret(),
      }),
      'pkce_mismatch',
    );
    await revokeRejects(
      exchangeDesktopAuthorizationCode({
        code,
        clientId: DESKTOP_CLIENT_ID,
        redirectUri: 'http://127.0.0.1:49999/callback',
        codeVerifier: fresh.verifier,
      }),
      'redirect_mismatch',
    );
    await revokeRejects(
      exchangeDesktopAuthorizationCode({
        code,
        clientId: 'unknown-client',
        redirectUri: fresh.redirectUri,
        codeVerifier: fresh.verifier,
      }),
      'invalid_client',
    );

    const expired = await beginLink(fixture);
    const expiredApproved = await approve(fixture, expired);
    await db.orm.public.DesktopAuthRequest.where({ id: expired.request.id }).update({
      codeExpiresAt: Temporal.Now.instant().subtract({ minutes: 1 }),
    });
    await revokeRejects(
      exchangeDesktopAuthorizationCode({
        code: expiredApproved.code,
        clientId: DESKTOP_CLIENT_ID,
        redirectUri: expired.redirectUri,
        codeVerifier: expired.verifier,
      }),
      'invalid_or_expired_code',
    );

    const rejections = await db.orm.public.AuditLog.where((entry) =>
      entry.userId.eq(fixture.user.id),
    ).all();
    expect(rejections.some((entry) => entry.action === 'DESKTOP_LINK_REJECTED')).toBe(true);
    const details = JSON.stringify(rejections.map((entry) => entry.details));
    expect(details).not.toContain(code);
    expect(details).not.toContain(fresh.verifier);
    expect(details).not.toContain(expiredApproved.code);
  });

  it('prevents authorization-code replay, including concurrent redemption', async () => {
    const fixture = await createUser();
    const link = await beginLink(fixture);
    const { code } = await approve(fixture, link);
    await exchangeDesktopAuthorizationCode({
      code,
      clientId: DESKTOP_CLIENT_ID,
      redirectUri: link.redirectUri,
      codeVerifier: link.verifier,
    });
    await revokeRejects(
      exchangeDesktopAuthorizationCode({
        code,
        clientId: DESKTOP_CLIENT_ID,
        redirectUri: link.redirectUri,
        codeVerifier: link.verifier,
      }),
      'code_already_used',
    );

    const parallel = await beginLink(fixture);
    const parallelApproved = await approve(fixture, parallel);
    const results = await Promise.allSettled([
      exchangeDesktopAuthorizationCode({
        code: parallelApproved.code,
        clientId: DESKTOP_CLIENT_ID,
        redirectUri: parallel.redirectUri,
        codeVerifier: parallel.verifier,
      }),
      exchangeDesktopAuthorizationCode({
        code: parallelApproved.code,
        clientId: DESKTOP_CLIENT_ID,
        redirectUri: parallel.redirectUri,
        codeVerifier: parallel.verifier,
      }),
    ]);
    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    const rejected = results.filter((result) => result.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
  });
});

describe('token lifecycle', () => {
  it('rotates refresh tokens, invalidates the old access token and detects reuse', async () => {
    const fixture = await createUser();
    const linked = await linkAccount(fixture);
    const rotated = await rotateDesktopRefreshToken({
      refreshToken: linked.refreshToken,
      clientId: DESKTOP_CLIENT_ID,
    });
    expect(rotated.accessToken).not.toBe(linked.accessToken);
    expect(rotated.refreshToken).not.toBe(linked.refreshToken);
    expect(rotated.sessionId).toBe(linked.sessionId);

    await expect(getDesktopMe(linked.accessToken)).rejects.toMatchObject({
      statusCode: 401,
      code: 'invalid_token',
    });
    await expect(getDesktopMe(rotated.accessToken)).resolves.toMatchObject({
      id: fixture.user.id,
    });

    await revokeRejects(
      rotateDesktopRefreshToken({
        refreshToken: linked.refreshToken,
        clientId: DESKTOP_CLIENT_ID,
      }),
      'reuse_detected',
    );
    const session = await db.orm.public.DesktopSession.first({ id: linked.sessionId });
    expect(session?.revokedAt).not.toBeNull();
    expect(session?.revokedReason).toBe('refresh_token_reuse');
    await expect(getDesktopMe(rotated.accessToken)).rejects.toMatchObject({
      code: 'device_revoked',
    });
    await revokeRejects(
      rotateDesktopRefreshToken({
        refreshToken: rotated.refreshToken,
        clientId: DESKTOP_CLIENT_ID,
      }),
      'device_revoked',
    );
    const audits = await db.orm.public.AuditLog.where({ userId: fixture.user.id }).all();
    expect(audits.some((entry) => entry.action === 'DESKTOP_TOKEN_REUSE_DETECTED')).toBe(true);
    const devices = await listDesktopDevices(fixture.user.id);
    expect(devices[0]?.status).toBe('revoked');
  });

  it('rejects expired idle and absolute refresh windows', async () => {
    const idleFixture = await createUser();
    const idle = await linkAccount(idleFixture);
    await db.orm.public.DesktopSession.where({ id: idle.sessionId }).update({
      idleExpiresAt: Temporal.Now.instant().subtract({ minutes: 1 }),
    });
    await revokeRejects(
      rotateDesktopRefreshToken({
        refreshToken: idle.refreshToken,
        clientId: DESKTOP_CLIENT_ID,
      }),
      'refresh_expired',
    );
    const idleRow = await db.orm.public.DesktopSession.first({ id: idle.sessionId });
    expect(idleRow?.revokedReason).toBe('expired');

    const absoluteFixture = await createUser();
    const absolute = await linkAccount(absoluteFixture);
    await db.orm.public.DesktopSession.where({ id: absolute.sessionId }).update({
      absoluteExpiresAt: Temporal.Now.instant().subtract({ minutes: 1 }),
    });
    await revokeRejects(
      rotateDesktopRefreshToken({
        refreshToken: absolute.refreshToken,
        clientId: DESKTOP_CLIENT_ID,
      }),
      'refresh_expired',
    );
  });

  it('revokes single devices and all devices while enforcing ownership', async () => {
    const owner = await createUser();
    const other = await createUser();
    const linked = await linkAccount(owner);

    await expect(
      revokeDesktopDevice({
        userId: other.user.id,
        deviceId: linked.deviceId,
        webSession: { userId: other.user.id, sessionId: other.webSession.id },
      }),
    ).rejects.toMatchObject({ statusCode: 404, code: 'not_found' });
    const stillActive = await getDesktopMe(linked.accessToken);
    expect(stillActive.device.id).toBe(linked.deviceId);

    const revoked = await revokeDesktopDevice({
      userId: owner.user.id,
      deviceId: linked.deviceId,
      webSession: { userId: owner.user.id, sessionId: owner.webSession.id },
    });
    expect(revoked).toMatchObject({ success: true, sessionsRevoked: 1 });
    await expect(getDesktopMe(linked.accessToken)).rejects.toMatchObject({
      code: 'device_revoked',
    });
    expect(await listDesktopDevices(other.user.id)).toHaveLength(0);

    const otherLinked = await linkAccount(other);
    const all = await revokeAllDesktopDevices({
      userId: other.user.id,
      webSession: { userId: other.user.id, sessionId: other.webSession.id },
    });
    expect(all).toMatchObject({ success: true, sessionsRevoked: 1, devicesRevoked: 1 });
    await expect(getDesktopMe(otherLinked.accessToken)).rejects.toMatchObject({
      code: 'device_revoked',
    });
    const audits = await db.orm.public.AuditLog.where({ userId: other.user.id }).all();
    expect(audits.some((entry) => entry.action === 'DESKTOP_ALL_DEVICES_REVOKED')).toBe(true);
  });

  it('revokes a session by access or refresh token idempotently without leaking existence', async () => {
    const fixture = await createUser();
    const linked = await linkAccount(fixture);
    const before = await revokeDesktopTokenByValue('wbr_da_fake.' + 'A'.repeat(43));
    expect(before.revoked).toBe(false);
    await expect(getDesktopMe(linked.accessToken)).resolves.toMatchObject({ id: fixture.user.id });

    const byAccess = await revokeDesktopTokenByValue(linked.accessToken);
    expect(byAccess.revoked).toBe(true);
    await expect(getDesktopMe(linked.accessToken)).rejects.toMatchObject({
      code: 'device_revoked',
    });
    const again = await revokeDesktopTokenByValue(linked.accessToken);
    expect(again.revoked).toBe(true);
    const audits = await db.orm.public.AuditLog.where({ userId: fixture.user.id }).all();
    expect(
      audits.filter((entry) => entry.action === 'DESKTOP_DEVICE_REVOKED').length,
    ).toBeGreaterThanOrEqual(1);
  });

  it('serves the token, me and revoke HTTP endpoints with no-store headers', async () => {
    const fixture = await createUser();
    const link = await beginLink(fixture);
    const { code } = await approve(fixture, link);

    const tokenResponse = await tokenPost(
      new Request('http://localhost/api/v1/desktop/token', {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          'x-webradio-app-version': '1.0.8',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: DESKTOP_CLIENT_ID,
          code,
          redirect_uri: link.redirectUri,
          code_verifier: link.verifier,
        }).toString(),
      }),
    );
    expect(tokenResponse.status).toBe(200);
    expect(tokenResponse.headers.get('cache-control')).toBe('no-store');
    expect(tokenResponse.headers.get('x-content-type-options')).toBe('nosniff');
    const tokenBody = await tokenResponse.json();
    expect(tokenBody).toMatchObject({ token_type: 'Bearer', scope: 'account:read' });
    expect(typeof tokenBody.access_token).toBe('string');

    const meResponse = await (await import('@/app/api/v1/desktop/me/route')).GET(
      new Request('http://localhost/api/v1/desktop/me', {
        headers: { authorization: `Bearer ${tokenBody.access_token}` },
      }),
    );
    expect(meResponse.status).toBe(200);
    expect(meResponse.headers.get('cache-control')).toBe('no-store');
    const meBody = await meResponse.json();
    expect(meBody.id).toBe(fixture.user.id);
    expect(meBody).not.toHaveProperty('email');

    const revokeResponse = await revokePost(
      new Request('http://localhost/api/v1/desktop/revoke', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: tokenBody.refresh_token }).toString(),
      }),
    );
    expect(revokeResponse.status).toBe(200);
    const meAfter = await getDesktopMe(tokenBody.access_token).catch((error) => error);
    expect(meAfter).toBeInstanceOf(AuthError);
    expect(meAfter.code).toBe('device_revoked');
  });
});

describe('account security integration', () => {
  it('revokes desktop sessions on account suspension', async () => {
    const admin = await createUser('ADMIN');
    const target = await createUser();
    const linked = await linkAccount(target);

    const result = await suspendAccount({
      actorId: admin.user.id,
      targetUserId: target.user.id,
      reason: 'Sicherheitsprüfung Integrationstest',
    });
    expect(result.id).toBe(target.user.id);
    const session = await db.orm.public.DesktopSession.first({ id: linked.sessionId });
    expect(session?.revokedAt).not.toBeNull();
    expect(session?.revokedReason).toBe('account_suspended');
    const device = await db.orm.public.DesktopDevice.first({ id: linked.deviceId });
    expect(device?.revokedReason).toBe('account_suspended');
    await expect(getDesktopMe(linked.accessToken)).rejects.toMatchObject({
      code: 'account_suspended',
    });
    await expect(
      rotateDesktopRefreshToken({
        refreshToken: linked.refreshToken,
        clientId: DESKTOP_CLIENT_ID,
        appVersion: '1.0.8',
      }),
    ).rejects.toMatchObject({
      error: 'invalid_grant',
      reason: 'account_suspended',
      status: 403,
    });
  });

  it('revokes desktop sessions on password reset', async () => {
    const fixture = await createUser();
    const linked = await linkAccount(fixture);
    const token = await issueAuthToken(fixture.user.id, 'PASSWORD_RESET');
    await expect(
      resetPasswordWithToken(token.raw, 'NewDesktopPassword2026!'),
    ).resolves.toBe(true);

    const session = await db.orm.public.DesktopSession.first({ id: linked.sessionId });
    expect(session?.revokedReason).toBe('password_reset');
    await expect(getDesktopMe(linked.accessToken)).rejects.toMatchObject({
      code: 'device_revoked',
    });
  });

  it('revokes desktop sessions on password change while keeping the current web session', async () => {
    const fixture = await createUser();
    const linked = await linkAccount(fixture);
    const otherWebSession = await createDatabaseSession(fixture.user.id);
    const secondOtherWebSession = await createDatabaseSession(fixture.user.id);
    mockClearReauthCookie.mockClear();
    const reauthToken = await reauthTokenFor(fixture.webSession.id, fixture.user.id);
    useReauthCookie(reauthToken);
    await expect(
      getReauthVerification({ sessionId: fixture.webSession.id, userId: fixture.user.id }),
    ).resolves.toMatchObject({ valid: true });
    const sessionBefore = await db.orm.public.Session.first({ id: fixture.webSession.id });

    mockGetServerAuthSession.mockResolvedValue({
      user: {
        id: fixture.user.id,
        email: fixture.user.email,
        name: fixture.user.name,
        role: 'USER',
        sessionId: fixture.webSession.id,
        emailVerified: null,
      },
      session: {
        id: fixture.webSession.id,
        expiresAt: Temporal.Now.instant().add({ hours: 1 }),
      },
    });

    const response = await passwordPut(
      new Request('http://localhost/api/account/password', {
        method: 'PUT',
        headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
        body: JSON.stringify({
          currentPassword: PASSWORD,
          newPassword: 'ChangedDesktop2026!',
        }),
      }),
    );
    expect(response.status).toBe(200);
    expect(mockClearReauthCookie).toHaveBeenCalledTimes(1);
    await expect(
      getReauthVerification({ sessionId: fixture.webSession.id, userId: fixture.user.id }),
    ).resolves.toEqual({ valid: false, reason: 'session_binding_mismatch' });
    const sessionAfter = await db.orm.public.Session.first({ id: fixture.webSession.id });
    expect(sessionAfter).not.toBeNull();
    expect(sessionAfter?.token).not.toBe(sessionBefore?.token);

    const desktopSession = await db.orm.public.DesktopSession.first({ id: linked.sessionId });
    expect(desktopSession?.revokedReason).toBe('password_changed');
    const desktopDevice = await db.orm.public.DesktopDevice.first({ id: linked.deviceId });
    expect(desktopDevice?.revokedReason).toBe('password_changed');
    expect(await db.orm.public.Session.first({ id: otherWebSession.id })).toBeNull();
    expect(await db.orm.public.Session.first({ id: secondOtherWebSession.id })).toBeNull();
    expect(await db.orm.public.Session.first({ id: fixture.webSession.id })).not.toBeNull();
    await expect(getDesktopMe(linked.accessToken)).rejects.toMatchObject({
      code: 'device_revoked',
    });
  });

  it('revokes all desktop sessions on the global "log out other sessions" action', async () => {
    const fixture = await createUser();
    const linked = await linkAccount(fixture);
    const otherWebSession = await createDatabaseSession(fixture.user.id);
    const secondOtherWebSession = await createDatabaseSession(fixture.user.id);
    mockClearReauthCookie.mockClear();
    const reauthToken = await reauthTokenFor(fixture.webSession.id, fixture.user.id);
    useReauthCookie(reauthToken);
    await expect(
      getReauthVerification({ sessionId: fixture.webSession.id, userId: fixture.user.id }),
    ).resolves.toMatchObject({ valid: true });
    const sessionBefore = await db.orm.public.Session.first({ id: fixture.webSession.id });

    mockGetServerAuthSession.mockResolvedValue({
      user: {
        id: fixture.user.id,
        email: fixture.user.email,
        name: fixture.user.name,
        role: 'USER',
        sessionId: fixture.webSession.id,
        emailVerified: null,
      },
      session: {
        id: fixture.webSession.id,
        expiresAt: Temporal.Now.instant().add({ hours: 1 }),
      },
    });

    const response = await sessionsDelete(
      new Request('http://localhost/api/account/sessions', {
        method: 'DELETE',
        headers: { origin: 'http://localhost:3000' },
      }),
    );
    expect(response.status).toBe(200);
    expect(mockClearReauthCookie).toHaveBeenCalledTimes(1);
    await expect(
      getReauthVerification({ sessionId: fixture.webSession.id, userId: fixture.user.id }),
    ).resolves.toEqual({ valid: false, reason: 'session_binding_mismatch' });
    const sessionAfter = await db.orm.public.Session.first({ id: fixture.webSession.id });
    expect(sessionAfter).not.toBeNull();
    expect(sessionAfter?.token).not.toBe(sessionBefore?.token);
    const desktopSession = await db.orm.public.DesktopSession.first({ id: linked.sessionId });
    expect(desktopSession?.revokedReason).toBe('all_web_sessions_revoked');
    expect(await db.orm.public.Session.first({ id: otherWebSession.id })).toBeNull();
    expect(await db.orm.public.Session.first({ id: secondOtherWebSession.id })).toBeNull();
    expect(await db.orm.public.Session.first({ id: fixture.webSession.id })).not.toBeNull();
    await expect(getDesktopMe(linked.accessToken)).rejects.toMatchObject({
      code: 'device_revoked',
    });
  });

  it('revokes a single web session and clears the reauth cookie', async () => {
    const fixture = await createUser();
    const otherWebSession = await createDatabaseSession(fixture.user.id);
    mockClearReauthCookie.mockClear();
    const reauthToken = await reauthTokenFor(fixture.webSession.id, fixture.user.id);
    useReauthCookie(reauthToken);
    await expect(
      getReauthVerification({ sessionId: fixture.webSession.id, userId: fixture.user.id }),
    ).resolves.toMatchObject({ valid: true });
    const sessionBefore = await db.orm.public.Session.first({ id: fixture.webSession.id });

    mockGetServerAuthSession.mockResolvedValue({
      user: {
        id: fixture.user.id,
        email: fixture.user.email,
        name: fixture.user.name,
        role: 'USER',
        sessionId: fixture.webSession.id,
        emailVerified: null,
      },
      session: {
        id: fixture.webSession.id,
        expiresAt: Temporal.Now.instant().add({ hours: 1 }),
      },
    });

    const response = await sessionDelete(
      new Request(`http://localhost/api/account/sessions/${otherWebSession.id}`, {
        method: 'DELETE',
        headers: { origin: 'http://localhost:3000' },
      }),
      { params: Promise.resolve({ sessionId: otherWebSession.id }) },
    );
    expect(response.status).toBe(200);
    expect(mockClearReauthCookie).toHaveBeenCalledTimes(1);
    expect(await db.orm.public.Session.first({ id: otherWebSession.id })).toBeNull();
    const sessionAfter = await db.orm.public.Session.first({ id: fixture.webSession.id });
    expect(sessionAfter).not.toBeNull();
    expect(sessionAfter?.token).not.toBe(sessionBefore?.token);
    await expect(
      getReauthVerification({ sessionId: fixture.webSession.id, userId: fixture.user.id }),
    ).resolves.toEqual({ valid: false, reason: 'session_binding_mismatch' });
  });
});

describe('desktop approval code revocation', () => {
  it('rejects a previously approved code after a role change', async () => {
    const admin = await createUser('ADMIN');
    const target = await createUser();
    const link = await beginLink(target);
    const { code } = await approve(target, link);
    const { proof } = await createTestReauthProof(admin.user.id);

    await changeUserRole({
      actorId: admin.user.id,
      targetUserId: target.user.id,
      newRole: 'DEVELOPER',
      reauth: proof,
    });

    const request = await db.orm.public.DesktopAuthRequest.first({ id: link.request.id });
    expect(request?.status).toBe('DENIED');
    await expect(
      exchangeDesktopAuthorizationCode({
        code,
        clientId: DESKTOP_CLIENT_ID,
        redirectUri: link.redirectUri,
        codeVerifier: link.verifier,
      }),
    ).rejects.toMatchObject({ error: 'invalid_grant', reason: 'invalid_or_expired_code' });
    expect(await db.orm.public.DesktopSession.where({ userId: target.user.id }).all()).toHaveLength(0);
  });

  it('rejects an approved code after the approving browser session was removed', async () => {
    const fixture = await createUser();
    const link = await beginLink(fixture);
    const { code } = await approve(fixture, link);
    await db.orm.public.Session.where({ id: fixture.webSession.id }).delete();

    await expect(
      exchangeDesktopAuthorizationCode({
        code,
        clientId: DESKTOP_CLIENT_ID,
        redirectUri: link.redirectUri,
        codeVerifier: link.verifier,
      }),
    ).rejects.toMatchObject({ error: 'invalid_grant', reason: 'approving_session_revoked' });
  });

  it('rejects an approved code after a password change keeps the current web session', async () => {
    const fixture = await createUser();
    const link = await beginLink(fixture);
    const { code } = await approve(fixture, link);
    useReauthCookie(await reauthTokenFor(fixture.webSession.id, fixture.user.id));
    mockGetServerAuthSession.mockResolvedValue({
      user: {
        id: fixture.user.id,
        email: fixture.user.email,
        name: fixture.user.name,
        role: 'USER',
        sessionId: fixture.webSession.id,
        emailVerified: null,
      },
      session: {
        id: fixture.webSession.id,
        expiresAt: Temporal.Now.instant().add({ hours: 1 }),
      },
    });

    const response = await passwordPut(
      new Request('http://localhost/api/account/password', {
        method: 'PUT',
        headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
        body: JSON.stringify({
          currentPassword: PASSWORD,
          newPassword: 'ChangedCode2026!',
        }),
      }),
    );
    expect(response.status).toBe(200);
    expect((await db.orm.public.DesktopAuthRequest.first({ id: link.request.id }))?.status).toBe(
      'DENIED',
    );
    await expect(
      exchangeDesktopAuthorizationCode({
        code,
        clientId: DESKTOP_CLIENT_ID,
        redirectUri: link.redirectUri,
        codeVerifier: link.verifier,
      }),
    ).rejects.toMatchObject({ error: 'invalid_grant', reason: 'invalid_or_expired_code' });
    expect(await db.orm.public.DesktopSession.where({ userId: fixture.user.id }).all()).toHaveLength(0);
  });

  it('rejects an approved code after all-other-session revocation', async () => {
    const fixture = await createUser();
    const link = await beginLink(fixture);
    const { code } = await approve(fixture, link);
    useReauthCookie(await reauthTokenFor(fixture.webSession.id, fixture.user.id));
    mockGetServerAuthSession.mockResolvedValue({
      user: {
        id: fixture.user.id,
        email: fixture.user.email,
        name: fixture.user.name,
        role: 'USER',
        sessionId: fixture.webSession.id,
        emailVerified: null,
      },
      session: {
        id: fixture.webSession.id,
        expiresAt: Temporal.Now.instant().add({ hours: 1 }),
      },
    });

    const response = await sessionsDelete(
      new Request('http://localhost/api/account/sessions', {
        method: 'DELETE',
        headers: { origin: 'http://localhost:3000' },
      }),
    );
    expect(response.status).toBe(200);
    expect((await db.orm.public.DesktopAuthRequest.first({ id: link.request.id }))?.status).toBe(
      'DENIED',
    );
    await expect(
      exchangeDesktopAuthorizationCode({
        code,
        clientId: DESKTOP_CLIENT_ID,
        redirectUri: link.redirectUri,
        codeVerifier: link.verifier,
      }),
    ).rejects.toMatchObject({ error: 'invalid_grant', reason: 'invalid_or_expired_code' });
    expect(await db.orm.public.DesktopSession.where({ userId: fixture.user.id }).all()).toHaveLength(0);
  });
});

describe('rate limits, cleanup and audit hygiene', () => {
  it('enforces the desktop link rate limit', async () => {
    const identifier = `desktop-rate-${RUN}`;
    for (let i = 0; i < 3; i += 1) {
      const decision = await consumeRateLimit({ scope: 'desktopLink', identifier });
      expect(decision.allowed).toBe(true);
    }
    const denied = await consumeRateLimit({ scope: 'desktopLink', identifier });
    expect(denied.allowed).toBe(false);
    expect(denied.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('read paths and request creation do not run cleanup or mutate expired requests', async () => {
    const fixture = await createUser();
    const expiredLink = await beginLink(fixture);
    await db.orm.public.DesktopAuthRequest.where({ id: expiredLink.request.id }).update({
      expiresAt: Temporal.Now.instant().subtract({ minutes: 1 }),
    });

    const devices = await listDesktopDevices(fixture.user.id);
    expect(devices).toHaveLength(0);
    expect(
      await db.orm.public.DesktopAuthRequest.first({ id: expiredLink.request.id }),
    ).not.toBeNull();

    expect((await db.orm.public.DesktopSession.where({ userId: fixture.user.id }).all()).length).toBe(0);
    await beginLink(fixture);
    expect(
      await db.orm.public.DesktopAuthRequest.first({ id: expiredLink.request.id }),
    ).not.toBeNull();
  });

  it('cleans expired requests, refresh-expired sessions and old revoked devices idempotently', async () => {
    const activeFixture = await createUser();
    const activeLink = await linkAccount(activeFixture);
    const cleanupFixture = await createUser();
    const expiredLink = await beginLink(cleanupFixture);
    await db.orm.public.DesktopAuthRequest.where({ id: expiredLink.request.id }).update({
      expiresAt: Temporal.Now.instant().subtract({ minutes: 1 }),
    });

    // Access-token expiry alone must not end the refresh session or the device.
    const accessOnlyFixture = await createUser();
    const accessOnly = await linkAccount(accessOnlyFixture);
    await db.orm.public.DesktopSession.where({ id: accessOnly.sessionId }).update({
      accessTokenExpiresAt: Temporal.Now.instant().subtract({ minutes: 1 }),
    });

    // Refresh-expired session: ends now, device is marked expired but kept for retention.
    const refreshExpiredFixture = await createUser();
    const refreshExpired = await linkAccount(refreshExpiredFixture);
    const refreshExpiredAt = Temporal.Now.instant().subtract({ minutes: 1 });
    await db.orm.public.DesktopSession.where({ id: refreshExpired.sessionId }).update({
      idleExpiresAt: refreshExpiredAt,
    });

    // Revoked devices: only the one older than 30 days is removed.
    const soonReusableFixture = await createUser();
    const oldRevoked = await linkAccount(soonReusableFixture);
    const revokedAtOld = Temporal.Now.instant().subtract({ hours: 31 * 24 });
    await db.orm.public.DesktopDevice.where({ id: oldRevoked.deviceId }).update({
      revokedAt: revokedAtOld,
      revokedReason: 'user_revoked',
    });
    await db.orm.public.DesktopSession.where({ id: oldRevoked.sessionId }).update({
      revokedAt: revokedAtOld,
      revokedReason: 'user_revoked',
    });

    const recentRevokedFixture = await createUser();
    const recentRevoked = await linkAccount(recentRevokedFixture);
    const revokedAtRecent = Temporal.Now.instant().subtract({ hours: 29 * 24 });
    await db.orm.public.DesktopDevice.where({ id: recentRevoked.deviceId }).update({
      revokedAt: revokedAtRecent,
      revokedReason: 'user_revoked',
    });
    await db.orm.public.DesktopSession.where({ id: recentRevoked.sessionId }).update({
      revokedAt: revokedAtRecent,
      revokedReason: 'user_revoked',
    });

    const result = await cleanupExpiredDesktopData();
    expect(result.requestsDeleted).toBeGreaterThanOrEqual(1);
    expect(result.sessionsExpired).toBeGreaterThanOrEqual(1);
    expect(result.devicesDeleted).toBeGreaterThanOrEqual(1);

    expect(
      await db.orm.public.DesktopAuthRequest.first({ id: expiredLink.request.id }),
    ).toBeNull();

    const expiredSession = await db.orm.public.DesktopSession.first({ id: refreshExpired.sessionId });
    expect(expiredSession?.revokedReason).toBe('expired');
    const expiredDevice = await db.orm.public.DesktopDevice.first({ id: refreshExpired.deviceId });
    expect(expiredDevice?.revokedReason).toBe('expired');
    expect(expiredDevice?.revokedAt).not.toBeNull();

    const accessOnlySession = await db.orm.public.DesktopSession.first({ id: accessOnly.sessionId });
    expect(accessOnlySession?.revokedAt).toBeNull();
    const accessOnlyDevice = await db.orm.public.DesktopDevice.first({ id: accessOnly.deviceId });
    expect(accessOnlyDevice?.revokedAt).toBeNull();

    expect(await db.orm.public.DesktopDevice.first({ id: oldRevoked.deviceId })).toBeNull();
    expect(await db.orm.public.DesktopSession.first({ id: oldRevoked.sessionId })).toBeNull();
    expect(await db.orm.public.DesktopDevice.first({ id: recentRevoked.deviceId })).not.toBeNull();

    const activeSession = await db.orm.public.DesktopSession.first({ id: activeLink.sessionId });
    expect(activeSession?.revokedAt).toBeNull();
    expect(await db.orm.public.DesktopDevice.first({ id: activeLink.deviceId })).not.toBeNull();

    const second = await cleanupExpiredDesktopData();
    expect(second).toEqual({ requestsDeleted: 0, sessionsExpired: 0, devicesDeleted: 0 });
  });

  it('keeps all audit details free of codes, tokens, verifiers, states and passwords', async () => {
    const audits = await db.orm.public.AuditLog.where((entry) =>
      entry.userId.in(createdUserIds),
    ).all();
    expect(audits.length).toBeGreaterThan(0);
    const text = JSON.stringify(audits.map((entry) => entry.details));
    expect(text).not.toMatch(/wbr_(da|dr|ac)_/);
    expect(text).not.toContain(PASSWORD);
    expect(text).not.toContain('NewDesktopPassword2026!');
    expect(text).not.toContain('ChangedDesktop2026!');
  });
});

// Keep the imported token helper referenced for typed exceptions in tests.
void DesktopOAuthError;

describe('desktop client version policy', () => {
  it('rejects outdated and versionless clients at the consent gate when minAppVersion is set', async () => {
    const before = await db.orm.public.DesktopClient.first({ clientId: DESKTOP_CLIENT_ID });
    expect(before).not.toBeNull();
    await db.orm.public.DesktopClient.where({ clientId: DESKTOP_CLIENT_ID }).update({ minAppVersion: '2.0.0' });
    try {
      await expect(
        getActiveDesktopClientForAuthorize(DESKTOP_CLIENT_ID, DESKTOP_SCOPE, '1.0.8'),
      ).rejects.toMatchObject({ code: 'unsupported_client_version' });
      await expect(
        getActiveDesktopClientForAuthorize(DESKTOP_CLIENT_ID, DESKTOP_SCOPE, null),
      ).rejects.toMatchObject({ code: 'unsupported_client_version' });
      await expect(
        getActiveDesktopClientForAuthorize(DESKTOP_CLIENT_ID, DESKTOP_SCOPE, '2.0.0'),
      ).resolves.toMatchObject({ clientId: DESKTOP_CLIENT_ID });
    } finally {
      await db.orm.public.DesktopClient.where({ clientId: DESKTOP_CLIENT_ID }).update({
        minAppVersion: before?.minAppVersion ?? null,
      });
    }
  });
});

describe('desktop device limit and profile e-mail change', () => {
  it('enforces the limit of 10 active desktop devices and allows a new link after revoking one', async () => {
    const fixture = await createUser();
    const linkedDevices = [];
    for (let index = 0; index < 10; index += 1) {
      const linked = await linkAccount(fixture, { deviceName: `Gerät ${index + 1}` });
      linkedDevices.push(linked);
    }
    const activeDevices = async () =>
      (await listDesktopDevices(fixture.user.id)).filter((device) => device.status === 'active');
    expect(await activeDevices()).toHaveLength(10);

    const eleventh = await beginLink(fixture, { deviceName: 'Gerät 11' });
    await expect(
      decideDesktopAuthRequest({
        requestId: eleventh.request.id,
        state: eleventh.state,
        decision: 'approve',
        userId: fixture.user.id,
        webSessionId: fixture.webSession.id,
        reauth: {
          sessionId: fixture.webSession.id,
          token: await reauthTokenFor(fixture.webSession.id, fixture.user.id),
        },
      }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'device_limit_reached' });

    const rejected = await db.orm.public.DesktopAuthRequest.first({ id: eleventh.request.id });
    // The rejected approval never issues a code and leaves the request unapproved.
    expect(rejected?.status).toBe('PENDING');
    expect(rejected?.codeHash).toBeNull();
    expect(rejected?.codeExpiresAt).toBeNull();
    expect(rejected?.approvedAt).toBeNull();
    expect(await activeDevices()).toHaveLength(10);

    await revokeDesktopDevice({
      userId: fixture.user.id,
      deviceId: linkedDevices[0]!.deviceId,
      webSession: { userId: fixture.user.id, sessionId: fixture.webSession.id },
    });
    expect(await activeDevices()).toHaveLength(9);

    const linkedAfterRevoke = await linkAccount(fixture, { deviceName: 'Gerät 11' });
    expect(linkedAfterRevoke.deviceId).toBeTruthy();
    expect(await activeDevices()).toHaveLength(10);
  });

  it('revokes other web sessions and all desktop sessions on e-mail change while keeping the current web session', async () => {
    const fixture = await createUser();
    const linked = await linkAccount(fixture);
    const otherWebSession = await createDatabaseSession(fixture.user.id);
    const secondOtherWebSession = await createDatabaseSession(fixture.user.id);
    mockClearReauthCookie.mockClear();
    useReauthCookie(await reauthTokenFor(fixture.webSession.id, fixture.user.id));
    await expect(
      getReauthVerification({ sessionId: fixture.webSession.id, userId: fixture.user.id }),
    ).resolves.toMatchObject({ valid: true });
    const sessionBefore = await db.orm.public.Session.first({ id: fixture.webSession.id });
    const oldVerification = await issueAuthToken(fixture.user.id, 'EMAIL_VERIFICATION');
    const oldPasswordReset = await issueAuthToken(fixture.user.id, 'PASSWORD_RESET');

    mockGetServerAuthSession.mockResolvedValue({
      user: {
        id: fixture.user.id,
        email: fixture.user.email,
        name: fixture.user.name,
        role: 'USER',
        sessionId: fixture.webSession.id,
        emailVerified: fixture.user.emailVerified ?? null,
      },
      session: {
        id: fixture.webSession.id,
        expiresAt: Temporal.Now.instant().add({ hours: 1 }),
      },
    });

    sequence += 1;
    const newEmail = `changed_${RUN}_${sequence}@webradio.test`;
    const response = await profilePut(
      new Request('http://localhost/api/account/profile', {
        method: 'PUT',
        headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
        body: JSON.stringify({
          name: fixture.user.name,
          email: newEmail,
          currentPassword: PASSWORD,
        }),
      }),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      emailChanged: true,
      emailVerified: false,
    });

    expect(mockClearReauthCookie).toHaveBeenCalledTimes(1);
    await expect(
      getReauthVerification({ sessionId: fixture.webSession.id, userId: fixture.user.id }),
    ).resolves.toEqual({ valid: false, reason: 'session_binding_mismatch' });

    const sessionAfter = await db.orm.public.Session.first({ id: fixture.webSession.id });
    expect(sessionAfter).not.toBeNull();
    expect(sessionAfter?.token).not.toBe(sessionBefore?.token);
    expect(await db.orm.public.Session.first({ id: otherWebSession.id })).toBeNull();
    expect(await db.orm.public.Session.first({ id: secondOtherWebSession.id })).toBeNull();

    const desktopSession = await db.orm.public.DesktopSession.first({ id: linked.sessionId });
    expect(desktopSession?.revokedAt).not.toBeNull();
    expect(desktopSession?.revokedReason).toBe('email_changed');
    const desktopDevice = await db.orm.public.DesktopDevice.first({ id: linked.deviceId });
    expect(desktopDevice?.revokedAt).not.toBeNull();
    expect(desktopDevice?.revokedReason).toBe('email_changed');
    await expect(getDesktopMe(linked.accessToken)).rejects.toMatchObject({
      code: 'device_revoked',
    });

    const updatedUser = await db.orm.public.User.first({ id: fixture.user.id });
    expect(updatedUser?.email).toBe(newEmail);
    expect(updatedUser?.emailVerified).toBeNull();
    const audits = await db.orm.public.AuditLog.where({ userId: fixture.user.id }).all();
    const emailAudit = audits.find(
      (entry) => entry.action === 'PROFILE_UPDATED' && (entry.details ?? '').includes('"email":true'),
    );
    expect(emailAudit).toBeDefined();
    expect(emailAudit?.details).not.toContain(newEmail);
    expect(emailAudit?.details).not.toContain(PASSWORD);

    // Tokens issued for the old address must not verify or reset the new one.
    await expect(consumeEmailVerificationToken(oldVerification.raw)).resolves.toBeNull();
    await expect(findValidAuthToken(oldPasswordReset.raw, 'PASSWORD_RESET')).resolves.toBeNull();
    const updatedAfterOldTokens = await db.orm.public.User.first({ id: fixture.user.id });
    expect(updatedAfterOldTokens?.emailVerified).toBeNull();

    // A fresh verification flow for the new address still works.
    const newVerification = await issueAuthToken(fixture.user.id, 'EMAIL_VERIFICATION');
    await expect(consumeEmailVerificationToken(newVerification.raw)).resolves.toEqual({
      userId: fixture.user.id,
    });
    const verifiedUser = await db.orm.public.User.first({ id: fixture.user.id });
    expect(verifiedUser?.emailVerified).not.toBeNull();
  });

  it('rate limits profile password checks per account', async () => {
    const fixture = await createUser();
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const decision = await consumeRateLimit({
        scope: 'profileUpdate',
        identifier: fixture.user.id,
      });
      expect(decision.allowed).toBe(true);
    }

    mockGetServerAuthSession.mockResolvedValue({
      user: {
        id: fixture.user.id,
        email: fixture.user.email,
        name: fixture.user.name,
        role: 'USER',
        sessionId: fixture.webSession.id,
        emailVerified: null,
      },
      session: {
        id: fixture.webSession.id,
        expiresAt: Temporal.Now.instant().add({ hours: 1 }),
      },
    });

    const response = await profilePut(
      new Request('http://localhost/api/account/profile', {
        method: 'PUT',
        headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
        body: JSON.stringify({
          name: 'Rate Limit Test',
          email: fixture.user.email,
          currentPassword: PASSWORD,
        }),
      }),
    );
    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toMatchObject({ error: 'RATE_LIMITED' });

    const unchanged = await db.orm.public.User.first({ id: fixture.user.id });
    expect(unchanged?.name).toBe(fixture.user.name);
    expect(await db.orm.public.Session.first({ id: fixture.webSession.id })).not.toBeNull();
  });
});

describe('login session creation versus e-mail change (B-01)', () => {
  async function changeEmail(fixture: UserFixture) {
    mockGetServerAuthSession.mockResolvedValue({
      user: {
        id: fixture.user.id,
        email: fixture.user.email,
        name: fixture.user.name,
        role: 'USER',
        sessionId: fixture.webSession.id,
        emailVerified: fixture.user.emailVerified ?? null,
      },
      session: {
        id: fixture.webSession.id,
        expiresAt: Temporal.Now.instant().add({ hours: 1 }),
      },
    });
    sequence += 1;
    const newEmail = `loginrace_${RUN}_${sequence}@webradio.test`;
    const response = await profilePut(
      new Request('http://localhost/api/account/profile', {
        method: 'PUT',
        headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
        body: JSON.stringify({
          name: fixture.user.name,
          email: newEmail,
          currentPassword: PASSWORD,
        }),
      }),
    );
    return { newEmail, response };
  }

  it('logs in normally with the current address and creates a valid session', async () => {
    const fixture = await createUser();
    const { user, session } = await loginWithCredentials(fixture.user.email, PASSWORD, {
      ipAddress: '127.0.0.1',
      userAgent: 'jest',
    });

    expect(user.id).toBe(fixture.user.id);
    expect(user.credentialFingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(session.userId).toBe(fixture.user.id);
    await expect(validateDatabaseSessionById(session.id)).resolves.toMatchObject({
      user: { id: fixture.user.id },
    });
  });

  it('changes the e-mail normally and accepts only the new address afterwards', async () => {
    const fixture = await createUser();
    const oldEmail = fixture.user.email;
    const { newEmail, response } = await changeEmail(fixture);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      emailChanged: true,
    });

    await expect(authenticateUser(oldEmail, PASSWORD)).rejects.toBeInstanceOf(InvalidCredentialsError);
    const { user, session } = await loginWithCredentials(newEmail, PASSWORD);
    expect(user.id).toBe(fixture.user.id);
    await expect(validateDatabaseSessionById(session.id)).resolves.toMatchObject({
      user: { id: fixture.user.id, email: newEmail },
    });
  });

  it('refuses a session created from credentials verified before the e-mail change', async () => {
    const fixture = await createUser();
    // The password check succeeds against the old address.
    const authenticated = await authenticateUser(fixture.user.email, PASSWORD);
    // Before the session row is created, the e-mail change commits.
    const { response } = await changeEmail(fixture);
    expect(response.status).toBe(200);

    const sessionsBefore = await db.orm.public.Session.where({ userId: fixture.user.id }).all();
    await expect(
      createDatabaseSession(authenticated.id, undefined, undefined, {
        fingerprint: authenticated.credentialFingerprint,
      }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
    const sessionsAfter = await db.orm.public.Session.where({ userId: fixture.user.id }).all();
    expect(sessionsAfter.map((row) => row.id)).toEqual(sessionsBefore.map((row) => row.id));
    expect(sessionsAfter.map((row) => row.id)).toEqual([fixture.webSession.id]);
  });

  it('rejects a login with the old address after the change has completed', async () => {
    const fixture = await createUser();
    const oldEmail = fixture.user.email;
    const { newEmail, response } = await changeEmail(fixture);
    expect(response.status).toBe(200);
    expect(newEmail).not.toBe(oldEmail);

    await expect(authenticateUser(oldEmail, PASSWORD)).rejects.toBeInstanceOf(InvalidCredentialsError);
    await expect(loginWithCredentials(oldEmail, PASSWORD)).rejects.toBeInstanceOf(InvalidCredentialsError);
    const sessions = await db.orm.public.Session.where({ userId: fixture.user.id }).all();
    expect(sessions.map((row) => row.id)).toEqual([fixture.webSession.id]);
  });

  it('creates no stale session when login and e-mail change run concurrently', async () => {
    for (let round = 0; round < 3; round += 1) {
      const fixture = await createUser();
      const oldEmail = fixture.user.email;
      const changePromise = changeEmail(fixture);
      const loginPromise = loginWithCredentials(oldEmail, PASSWORD).then((result) => result.session);
      const [changeResult, loginResult] = await Promise.allSettled([changePromise, loginPromise]);

      expect(changeResult.status).toBe('fulfilled');
      if (changeResult.status === 'fulfilled') {
        expect(changeResult.value.response.status).toBe(200);
      }
      if (loginResult.status === 'fulfilled') {
        // A login that finished before the change was revoked by it.
        expect(await db.orm.public.Session.first({ id: loginResult.value.id })).toBeNull();
      } else {
        // A login that finished after the change was refused.
        expect(loginResult.reason).toBeInstanceOf(InvalidCredentialsError);
      }
      const remaining = await db.orm.public.Session.where({ userId: fixture.user.id }).all();
      expect(remaining.map((row) => row.id)).toEqual([fixture.webSession.id]);
    }
  });

  it('keeps the invariant for repeated and concurrent login attempts', async () => {
    const fixture = await createUser();
    const oldEmail = fixture.user.email;
    const results = await Promise.allSettled([
      changeEmail(fixture),
      loginWithCredentials(oldEmail, PASSWORD).then((result) => result.session),
      loginWithCredentials(oldEmail, PASSWORD).then((result) => result.session),
    ]);
    const [changeResult, ...loginResults] = results;

    expect(changeResult.status).toBe('fulfilled');
    if (changeResult.status === 'fulfilled') {
      expect(changeResult.value.response.status).toBe(200);
    }
    for (const result of loginResults) {
      if (result.status === 'fulfilled') {
        expect(await db.orm.public.Session.first({ id: result.value.id })).toBeNull();
      } else {
        expect(result.reason).toBeInstanceOf(InvalidCredentialsError);
      }
    }
    const remaining = await db.orm.public.Session.where({ userId: fixture.user.id }).all();
    expect(remaining.map((row) => row.id)).toEqual([fixture.webSession.id]);
  });
});
