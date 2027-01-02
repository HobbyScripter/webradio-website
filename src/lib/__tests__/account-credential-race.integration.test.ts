/**
 * @jest-environment node
 *
 * Durable deterministic regression tests for Phase 2F (B-01c): credential and
 * account changes must re-validate the captured session/credential state inside
 * the write transaction that locks the user row. All overlap is controlled by
 * explicit gates, not random sleeps. Runs against a disposable PostgreSQL
 * database through `npm run test:integration`.
 */
import crypto from 'crypto';
import { db } from '@/lib/db';
import {
  InvalidCredentialsError,
  authenticateUser,
  changeUserRole,
  createDatabaseSession,
  ensureTestDatabase,
  hashPassword,
  loginWithCredentials,
  validateDatabaseSessionById,
  verifyPassword,
} from '@/lib/auth-service';
import { credentialFingerprintFor } from '@/lib/credential-fingerprint';
import {
  consumeEmailVerificationToken,
  issueAuthToken,
} from '@/lib/auth-tokens';
import {
  requestEmailVerification,
  requestPasswordReset,
  resetPasswordWithToken,
} from '@/lib/account-service';
import {
  REAUTH_COOKIE_NAME,
  clearReauthCookie,
  computeReauthSessionBinding,
  createReauthToken,
  getReauthVerification,
  verifyReauthProofAgainstSession,
} from '@/lib/reauth';
import {
  createDesktopAuthRequest,
  decideDesktopAuthRequest,
  revokeAllDesktopDevices,
  revokeDesktopDevice,
} from '@/lib/desktop/service';
import {
  DESKTOP_CLIENT_ID,
  DESKTOP_SCOPE,
  computePkceChallenge,
  generateOpaqueSecret,
} from '@/lib/desktop/validation';
import { getServerAuthSession, requireUserSession } from '@/lib/server-auth';
import { PUT as passwordPut } from '@/app/api/account/password/route';
import { PUT as profilePut } from '@/app/api/account/profile/route';
import { DELETE as sessionsDelete } from '@/app/api/account/sessions/route';
import { DELETE as sessionDelete } from '@/app/api/account/sessions/[sessionId]/route';
import { POST as reauthPost } from '@/app/api/account/reauth/route';
import { cookies } from 'next/headers';

type GateKind = 'lock' | 'verifyPassword' | 'hashPassword' | 'revokeDesktop';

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

jest.mock('@/lib/account-security', () => {
  const actual = jest.requireActual('@/lib/account-security');
  return {
    ...actual,
    lockAndRevalidateAccountState: jest.fn(async (tx: unknown, snapshot: unknown) => {
      const gate = (
        globalThis as unknown as {
          __p2fGate?: { kind?: string; wait: () => Promise<void> };
        }
      ).__p2fGate;
      if (gate?.kind === 'lock') {
        await gate.wait();
      }
      return actual.lockAndRevalidateAccountState(tx, snapshot);
    }),
  };
});

jest.mock('@/lib/privileged-locks', () => {
  const actual = jest.requireActual('@/lib/privileged-locks');
  return {
    ...actual,
    lockUserTarget: jest.fn(async (...args: unknown[]) => {
      const callback = (
        globalThis as unknown as { __p2fOnTargetLock?: () => void }
      ).__p2fOnTargetLock;
      if (callback) {
        callback();
      }
      return (actual.lockUserTarget as (...a: unknown[]) => unknown)(...args);
    }),
  };
});

jest.mock('@/lib/auth-service', () => {
  const actual = jest.requireActual('@/lib/auth-service');
  return {
    ...actual,
    verifyPassword: jest.fn(async (password: string, hash: string) => {
      const gate = (
        globalThis as unknown as {
          __p2fGate?: { kind?: string; wait: () => Promise<void> };
        }
      ).__p2fGate;
      if (gate?.kind === 'verifyPassword') {
        await gate.wait();
      }
      return actual.verifyPassword(password, hash);
    }),
    hashPassword: jest.fn(async (password: string) => {
      const gate = (
        globalThis as unknown as {
          __p2fGate?: { kind?: string; wait: () => Promise<void> };
        }
      ).__p2fGate;
      if (gate?.kind === 'hashPassword') {
        await gate.wait();
      }
      return actual.hashPassword(password);
    }),
  };
});

jest.mock('@/lib/desktop/revocation', () => {
  const actual = jest.requireActual('@/lib/desktop/revocation');
  return {
    ...actual,
    revokeAllDesktopInTransaction: jest.fn(async (...args: unknown[]) => {
      const gate = (
        globalThis as unknown as {
          __p2fGate?: { kind?: string; wait: () => Promise<void> };
        }
      ).__p2fGate;
      if (gate?.kind === 'revokeDesktop') {
        await gate.wait();
      }
      if ((globalThis as unknown as { __p2fFailRevoke?: boolean }).__p2fFailRevoke) {
        throw new Error('simulated connection reset');
      }
      return (actual.revokeAllDesktopInTransaction as (...a: unknown[]) => unknown)(...args);
    }),
  };
});

type GlobalState = {
  __p2fGate?: { kind: GateKind; wait: () => Promise<void> };
  __p2fFailRevoke?: boolean;
  __p2fOnTargetLock?: () => void;
};

function globalState(): GlobalState {
  return globalThis as unknown as GlobalState;
}

type GateHandle = {
  arrived: Promise<void>;
  disarm: () => void;
  release: () => void;
};

/** Arm a one-shot deterministic barrier for the next matching hook call(s). */
function armGate(kind: GateKind, count = 1): GateHandle {
  let arrivedCount = 0;
  let resolveArrived!: () => void;
  const arrived = new Promise<void>((resolve) => {
    resolveArrived = resolve;
  });
  let releaseGate!: () => void;
  const released = new Promise<void>((resolve) => {
    releaseGate = resolve;
  });
  const gate = {
    kind,
    wait: async () => {
      arrivedCount += 1;
      if (arrivedCount === count) {
        resolveArrived();
      }
      await released;
    },
  };
  globalState().__p2fGate = gate;
  const disarm = () => {
    if (globalState().__p2fGate === gate) {
      delete globalState().__p2fGate;
    }
  };
  return {
    arrived,
    disarm,
    release: () => {
      disarm();
      releaseGate();
    },
  };
}

const mockGetServerAuthSession = jest.mocked(getServerAuthSession);
const mockRequireUserSession = jest.mocked(requireUserSession);
const mockClearReauthCookie = jest.mocked(clearReauthCookie);
const mockCookies = jest.mocked(cookies);

let cookieValues = new Map<string, string>();
let setCookie = jest.fn();

function installCookies(initial: Record<string, string> = {}): void {
  cookieValues = new Map(Object.entries(initial));
  setCookie = jest.fn((name: string, value: string) => {
    cookieValues.set(name, value);
  });
  mockCookies.mockResolvedValue({
    get: (name: string) => {
      const value = cookieValues.get(name);
      return value ? { name, value } : undefined;
    },
    set: setCookie,
    delete: jest.fn((name: string) => {
      cookieValues.delete(name);
    }),
  } as never);
}

const RUN = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const PASSWORD = 'RacePassword2026!';
const PASSWORD_NEXT = 'RaceNext2026!';
const PASSWORD_OTHER = 'RaceOther2026!';
const ORIGIN = 'http://localhost:3000';
let sequence = 0;
const createdUserIds: string[] = [];

async function createUser(options: { verified?: boolean } = {}) {
  sequence += 1;
  const verified = options.verified !== false;
  const user = await db.orm.public.User.create({
    email: `race_${RUN}_${sequence}@webradio.test`,
    passwordHash: await hashPassword(PASSWORD),
    name: 'Race Tester',
    role: 'USER',
    status: 'ACTIVE',
    ...(verified ? { emailVerified: Temporal.Now.instant() } : {}),
  });
  createdUserIds.push(user.id);
  const webSession = await createDatabaseSession(user.id);
  return { user, webSession };
}

type UserFixture = Awaited<ReturnType<typeof createUser>>;

function sessionFor(fixture: UserFixture, sessionId = fixture.webSession.id) {
  const user = {
    id: fixture.user.id,
    email: fixture.user.email,
    name: fixture.user.name,
    role: 'USER',
    sessionId,
    emailVerified: fixture.user.emailVerified ?? null,
  };
  return {
    user,
    session: {
      id: sessionId,
      expiresAt: Temporal.Now.instant().add({ hours: 1 }),
    },
  };
}

function setSession(fixture: UserFixture, sessionId = fixture.webSession.id): void {
  const authSession = sessionFor(fixture, sessionId);
  mockGetServerAuthSession.mockResolvedValue(authSession as never);
  mockRequireUserSession.mockResolvedValue(authSession.user as never);
}

function passwordRequest(currentPassword: string, newPassword: string): Request {
  return new Request('http://localhost/api/account/password', {
    method: 'PUT',
    headers: { 'content-type': 'application/json', origin: ORIGIN },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

function profileRequest(body: Record<string, unknown>): Request {
  return new Request('http://localhost/api/account/profile', {
    method: 'PUT',
    headers: { 'content-type': 'application/json', origin: ORIGIN },
    body: JSON.stringify(body),
  });
}

function sessionsDeleteRequest(): Request {
  return new Request('http://localhost/api/account/sessions', {
    method: 'DELETE',
    headers: { origin: ORIGIN },
  });
}

function sessionDeleteRequest(sessionId: string): Request {
  return new Request(`http://localhost/api/account/sessions/${sessionId}`, {
    method: 'DELETE',
    headers: { origin: ORIGIN },
  });
}

function reauthRequest(password: string): Request {
  return new Request('http://localhost/api/account/reauth', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN },
    body: JSON.stringify({ password }),
  });
}

async function createDesktopRows(userId: string) {
  const now = Temporal.Now.instant();
  const device = await db.orm.public.DesktopDevice.create({
    userId,
    name: 'Race-PC',
    platform: 'win32',
    appVersion: '1.0.8',
  });
  const session = await db.orm.public.DesktopSession.create({
    deviceId: device.id,
    userId,
    clientId: DESKTOP_CLIENT_ID,
    accessTokenHash: crypto.createHash('sha256').update(crypto.randomUUID()).digest('hex'),
    accessTokenExpiresAt: now.add({ hours: 1 }),
    refreshTokenHash: crypto.createHash('sha256').update(crypto.randomUUID()).digest('hex'),
    idleExpiresAt: now.add({ hours: 24 }),
    absoluteExpiresAt: now.add({ hours: 720 }),
  });
  return { device, session };
}

async function reauthTokenFor(sessionId: string, userId: string): Promise<string> {
  const row = await db.orm.public.Session.first({ id: sessionId });
  if (!row) {
    throw new Error('Expected database session for reauth test');
  }
  return createReauthToken({
    sessionId,
    userId,
    sessionBinding: computeReauthSessionBinding(row.token),
  }).token;
}

async function beginDesktopLink(fixture: UserFixture) {
  sequence += 1;
  const verifier = generateOpaqueSecret();
  const state = generateOpaqueSecret();
  const redirectUri = `http://127.0.0.1:${43000 + sequence}/callback`;
  const request = await createDesktopAuthRequest({
    userId: fixture.user.id,
    webSessionId: fixture.webSession.id,
    clientId: DESKTOP_CLIENT_ID,
    redirectUri,
    scope: DESKTOP_SCOPE,
    state,
    codeChallenge: computePkceChallenge(verifier),
    deviceName: 'Race-PC',
    platform: 'win32',
    appVersion: '1.0.8',
  });
  return { request, state, verifier, redirectUri };
}

async function auditActions(userId: string): Promise<string[]> {
  const rows = await db.orm.public.AuditLog.where({ userId }).all();
  return rows.map((row) => row.action);
}

beforeAll(() => {
  process.env['EMAIL_DELIVERY_ENABLED'] = 'true';
  ensureTestDatabase();
});

beforeEach(() => {
  jest.clearAllMocks();
  delete globalState().__p2fGate;
  delete globalState().__p2fFailRevoke;
  delete globalState().__p2fOnTargetLock;
  installCookies();
});

afterAll(async () => {
  if (createdUserIds.length > 0) {
    await db.orm.public.User.where((user) => user.id.in(createdUserIds)).deleteAll();
  }
});

describe('B-01c credential and account race regression', () => {
  it('rejects a stale password change after a parallel password change and keeps the winner credentials', async () => {
    const fixture = await createUser();
    const otherSession = await createDatabaseSession(fixture.user.id);
    const desktop = await createDesktopRows(fixture.user.id);
    const resetToken = await issueAuthToken(fixture.user.id, 'PASSWORD_RESET');
    const before = await db.orm.public.Session.first({ id: fixture.webSession.id });
    const oldFingerprint = credentialFingerprintFor(fixture.user.email, fixture.user.passwordHash);
    setSession(fixture);

    const gate = armGate('verifyPassword');
    const stale = passwordPut(passwordRequest(PASSWORD, PASSWORD_NEXT));
    await gate.arrived;
    gate.disarm();

    const winner = await passwordPut(passwordRequest(PASSWORD, PASSWORD_OTHER));
    expect(winner.status).toBe(200);

    const afterWinner = await db.orm.public.User.first({ id: fixture.user.id });
    expect(afterWinner).not.toBeNull();
    expect(credentialFingerprintFor(afterWinner!.email, afterWinner!.passwordHash)).not.toBe(
      oldFingerprint,
    );
    const winningSession = await db.orm.public.Session.first({ id: fixture.webSession.id });
    expect(winningSession?.token).not.toBe(before?.token);
    expect(await db.orm.public.Session.first({ id: otherSession.id })).toBeNull();
    expect((await db.orm.public.DesktopSession.first({ id: desktop.session.id }))?.revokedReason).toBe(
      'password_changed',
    );
    expect((await db.orm.public.DesktopDevice.first({ id: desktop.device.id }))?.revokedReason).toBe(
      'password_changed',
    );
    const resetRows = await db.orm.public.AuthToken.where({
      userId: fixture.user.id,
      type: 'PASSWORD_RESET',
    }).all();
    expect(resetRows).toHaveLength(1);
    expect(resetRows[0]?.usedAt).not.toBeNull();
    expect((await auditActions(fixture.user.id)).filter((a) => a === 'PASSWORD_CHANGED')).toHaveLength(1);

    gate.release();
    const staleResponse = await stale;
    expect(staleResponse.status).toBe(409);
    await expect(staleResponse.json()).resolves.toMatchObject({ error: 'ACCOUNT_STATE_CHANGED' });

    const finalUser = await db.orm.public.User.first({ id: fixture.user.id });
    expect(finalUser?.passwordHash).toBe(afterWinner?.passwordHash);
    expect(await verifyPassword(PASSWORD, finalUser!.passwordHash)).toBe(false);
    expect(await verifyPassword(PASSWORD_NEXT, finalUser!.passwordHash)).toBe(false);
    expect(await verifyPassword(PASSWORD_OTHER, finalUser!.passwordHash)).toBe(true);
    const finalSessions = await db.orm.public.Session.where({ userId: fixture.user.id }).all();
    expect(finalSessions.map((row) => row.id)).toEqual([fixture.webSession.id]);
    expect(finalSessions[0]?.token).toBe(winningSession?.token);
    expect((await auditActions(fixture.user.id)).filter((a) => a === 'PASSWORD_CHANGED')).toHaveLength(1);
    expect((await db.orm.public.AuthToken.where({ userId: fixture.user.id }).all())[0]?.usedAt).not.toBeNull();
    expect(await resetPasswordWithToken(resetToken.raw, PASSWORD_NEXT)).toBe(false);

    await expect(loginWithCredentials(fixture.user.email, PASSWORD)).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    );
    await expect(loginWithCredentials(fixture.user.email, PASSWORD_NEXT)).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    );
    const login = await loginWithCredentials(fixture.user.email, PASSWORD_OTHER);
    await expect(validateDatabaseSessionById(login.session.id)).resolves.toMatchObject({
      user: { id: fixture.user.id },
    });
  });

  it('rejects a stale e-mail change after a parallel e-mail change and invalidates old tokens and proofs', async () => {
    const fixture = await createUser();
    const otherSession = await createDatabaseSession(fixture.user.id);
    const desktop = await createDesktopRows(fixture.user.id);
    await issueAuthToken(fixture.user.id, 'EMAIL_VERIFICATION');
    await issueAuthToken(fixture.user.id, 'PASSWORD_RESET');
    const before = await db.orm.public.Session.first({ id: fixture.webSession.id });
    const oldEmail = fixture.user.email;
    const oldFingerprint = credentialFingerprintFor(oldEmail, fixture.user.passwordHash);
    const emailA = `race_a_${RUN}@webradio.test`;
    const emailB = `race_b_${RUN}@webradio.test`;
    const oldReauth = await reauthTokenFor(fixture.webSession.id, fixture.user.id);
    installCookies({ [REAUTH_COOKIE_NAME]: oldReauth });
    setSession(fixture);

    const gate = armGate('verifyPassword');
    const stale = profilePut(
      profileRequest({ name: 'Race Tester', email: emailA, currentPassword: PASSWORD }),
    );
    await gate.arrived;
    gate.disarm();

    const winner = await profilePut(
      profileRequest({ name: 'Race Tester', email: emailB, currentPassword: PASSWORD }),
    );
    expect(winner.status).toBe(200);
    await expect(winner.json()).resolves.toMatchObject({
      success: true,
      emailChanged: true,
      emailVerified: false,
    });

    const afterWinner = await db.orm.public.User.first({ id: fixture.user.id });
    expect(afterWinner?.email).toBe(emailB);
    expect(afterWinner?.emailVerified).toBeNull();
    expect(credentialFingerprintFor(afterWinner!.email, afterWinner!.passwordHash)).not.toBe(
      oldFingerprint,
    );
    const rotated = await db.orm.public.Session.first({ id: fixture.webSession.id });
    expect(rotated?.token).not.toBe(before?.token);
    expect(await db.orm.public.Session.first({ id: otherSession.id })).toBeNull();
    expect((await db.orm.public.DesktopSession.first({ id: desktop.session.id }))?.revokedReason).toBe(
      'email_changed',
    );
    expect((await db.orm.public.DesktopDevice.first({ id: desktop.device.id }))?.revokedReason).toBe(
      'email_changed',
    );
    const tokens = await db.orm.public.AuthToken.where({ userId: fixture.user.id }).all();
    expect(tokens).toHaveLength(2);
    expect(tokens.every((token) => token.usedAt !== null)).toBe(true);
    expect((await auditActions(fixture.user.id)).filter((a) => a === 'PROFILE_UPDATED')).toHaveLength(1);
    await expect(
      getReauthVerification({ sessionId: fixture.webSession.id, userId: fixture.user.id }),
    ).resolves.toEqual({ valid: false, reason: 'session_binding_mismatch' });

    gate.release();
    const staleResponse = await stale;
    expect(staleResponse.status).toBe(409);
    await expect(staleResponse.json()).resolves.toMatchObject({ error: 'ACCOUNT_STATE_CHANGED' });

    const finalUser = await db.orm.public.User.first({ id: fixture.user.id });
    expect(finalUser?.email).toBe(emailB);
    const finalSessions = await db.orm.public.Session.where({ userId: fixture.user.id }).all();
    expect(finalSessions.map((row) => row.id)).toEqual([fixture.webSession.id]);
    expect(finalSessions[0]?.token).toBe(rotated?.token);
    expect((await auditActions(fixture.user.id)).filter((a) => a === 'PROFILE_UPDATED')).toHaveLength(1);
    const finalTokens = await db.orm.public.AuthToken.where({ userId: fixture.user.id }).all();
    expect(finalTokens.every((token) => token.usedAt !== null)).toBe(true);

    await expect(loginWithCredentials(oldEmail, PASSWORD)).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    );
    const login = await loginWithCredentials(emailB, PASSWORD);
    await expect(validateDatabaseSessionById(login.session.id)).resolves.toMatchObject({
      user: { id: fixture.user.id },
    });
    const resetRequest = await requestPasswordReset(oldEmail);
    expect(resetRequest.accountFound).toBe(false);
    expect(await db.orm.public.AuthToken.where({ userId: fixture.user.id }).all()).toHaveLength(2);
  });

  it('keeps only the rotated current session, revokes desktop sessions and blocks old credentials after password change', async () => {
    const fixture = await createUser();
    const secondSession = await createDatabaseSession(fixture.user.id);
    const thirdSession = await createDatabaseSession(fixture.user.id);
    const foreign = await createUser();
    const desktop = await createDesktopRows(fixture.user.id);
    const oldReauth = await reauthTokenFor(fixture.webSession.id, fixture.user.id);
    installCookies({ [REAUTH_COOKIE_NAME]: oldReauth });
    const before = await db.orm.public.Session.first({ id: fixture.webSession.id });
    const oldFingerprint = credentialFingerprintFor(fixture.user.email, fixture.user.passwordHash);
    setSession(fixture);

    const response = await passwordPut(passwordRequest(PASSWORD, PASSWORD_NEXT));
    expect(response.status).toBe(200);
    expect(mockClearReauthCookie).toHaveBeenCalledTimes(1);

    const current = await db.orm.public.Session.first({ id: fixture.webSession.id });
    expect(current).not.toBeNull();
    expect(current?.token).not.toBe(before?.token);
    expect(await db.orm.public.Session.first({ id: secondSession.id })).toBeNull();
    expect(await db.orm.public.Session.first({ id: thirdSession.id })).toBeNull();
    expect(await db.orm.public.Session.first({ id: foreign.webSession.id })).not.toBeNull();
    await expect(
      getReauthVerification({ sessionId: fixture.webSession.id, userId: fixture.user.id }),
    ).resolves.toEqual({ valid: false, reason: 'session_binding_mismatch' });

    const userAfter = await db.orm.public.User.first({ id: fixture.user.id });
    expect(userAfter).not.toBeNull();
    expect(credentialFingerprintFor(userAfter!.email, userAfter!.passwordHash)).not.toBe(
      oldFingerprint,
    );
    expect((await db.orm.public.DesktopSession.first({ id: desktop.session.id }))?.revokedReason).toBe(
      'password_changed',
    );
    expect((await db.orm.public.DesktopDevice.first({ id: desktop.device.id }))?.revokedReason).toBe(
      'password_changed',
    );

    const audits = await db.orm.public.AuditLog.where({ userId: fixture.user.id }).all();
    expect(audits.filter((entry) => entry.action === 'PASSWORD_CHANGED')).toHaveLength(1);
    const auditText = JSON.stringify(audits.map((entry) => entry.details));
    for (const secret of [
      PASSWORD,
      PASSWORD_NEXT,
      oldReauth,
      fixture.user.passwordHash,
      userAfter!.passwordHash,
    ]) {
      expect(auditText).not.toContain(secret);
    }

    await expect(loginWithCredentials(fixture.user.email, PASSWORD)).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    );
    const login = await loginWithCredentials(fixture.user.email, PASSWORD_NEXT, {
      ipAddress: '127.0.0.1',
      userAgent: 'race-test',
    });
    expect(login.user.credentialFingerprint).toBe(
      credentialFingerprintFor(userAfter!.email, userAfter!.passwordHash),
    );
    await expect(validateDatabaseSessionById(login.session.id)).resolves.toMatchObject({
      user: { id: fixture.user.id },
    });
    const sessionsAfterLogin = await db.orm.public.Session.where({ userId: fixture.user.id }).all();
    expect(sessionsAfterLogin.map((session) => session.id).sort()).toEqual(
      [fixture.webSession.id, login.session.id].sort(),
    );
  });

  it('refuses a session from a login decision captured before an e-mail change (login race)', async () => {
    const fixture = await createUser();
    const otherSession = await createDatabaseSession(fixture.user.id);
    const oldEmail = fixture.user.email;
    const newEmail = `race_login_${RUN}@webradio.test`;
    setSession(fixture);

    const authenticated = await authenticateUser(oldEmail, PASSWORD);
    const staleFingerprint = authenticated.credentialFingerprint;
    const response = await profilePut(
      profileRequest({ name: 'Race Tester', email: newEmail, currentPassword: PASSWORD }),
    );
    expect(response.status).toBe(200);

    await expect(
      createDatabaseSession(authenticated.id, undefined, undefined, {
        fingerprint: staleFingerprint,
      }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
    const sessions = await db.orm.public.Session.where({ userId: fixture.user.id }).all();
    expect(sessions.map((row) => row.id)).toEqual([fixture.webSession.id]);
    expect(await db.orm.public.Session.first({ id: otherSession.id })).toBeNull();
    // A rejected session creation must not leave a false USER_LOGIN audit.
    expect(
      (await auditActions(fixture.user.id)).filter((action) => action === 'USER_LOGIN'),
    ).toHaveLength(0);

    await expect(loginWithCredentials(oldEmail, PASSWORD)).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    );
    const fresh = await loginWithCredentials(newEmail, PASSWORD);
    expect(
      (await auditActions(fixture.user.id)).filter((action) => action === 'USER_LOGIN'),
    ).toHaveLength(1);
    await expect(validateDatabaseSessionById(fresh.session.id)).resolves.toMatchObject({
      user: { id: fixture.user.id },
    });
    expect(await db.orm.public.Session.first({ id: fresh.session.id })).not.toBeNull();
  });

  it('rejects a reauth proof issued while a parallel password change commits (reauth race)', async () => {
    const fixture = await createUser();
    const otherSession = await createDatabaseSession(fixture.user.id);
    setSession(fixture);

    const gate = armGate('lock');
    const reauth = reauthPost(reauthRequest(PASSWORD));
    await gate.arrived;
    gate.disarm();

    const changed = await passwordPut(passwordRequest(PASSWORD, PASSWORD_NEXT));
    expect(changed.status).toBe(200);
    gate.release();
    const response = await reauth;
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ error: 'ACCOUNT_STATE_CHANGED' });

    expect(setCookie).not.toHaveBeenCalled();
    const actions = await auditActions(fixture.user.id);
    expect(actions).not.toContain('ACCOUNT_REAUTH_SUCCEEDED');
    expect(actions).not.toContain('ACCOUNT_REAUTH_FAILED');
    expect(actions.filter((action) => action === 'PASSWORD_CHANGED')).toHaveLength(1);
    expect(await db.orm.public.Session.first({ id: otherSession.id })).toBeNull();
  });

  it('rejects a desktop device revocation whose snapshot predates a password change', async () => {
    const fixture = await createUser();
    const desktop = await createDesktopRows(fixture.user.id);
    setSession(fixture);

    const gate = armGate('lock');
    const revoke = revokeDesktopDevice({
      userId: fixture.user.id,
      deviceId: desktop.device.id,
      webSession: { userId: fixture.user.id, sessionId: fixture.webSession.id },
    });
    await gate.arrived;
    gate.disarm();

    const changed = await passwordPut(passwordRequest(PASSWORD, PASSWORD_NEXT));
    expect(changed.status).toBe(200);
    gate.release();
    await expect(revoke).rejects.toMatchObject({
      statusCode: 409,
      code: 'ACCOUNT_STATE_CHANGED',
    });

    expect((await db.orm.public.DesktopSession.first({ id: desktop.session.id }))?.revokedReason).toBe(
      'password_changed',
    );
    expect((await db.orm.public.DesktopDevice.first({ id: desktop.device.id }))?.revokedReason).toBe(
      'password_changed',
    );
    const actions = await auditActions(fixture.user.id);
    expect(actions).not.toContain('DESKTOP_DEVICE_REVOKED');
    expect(actions.filter((action) => action === 'PASSWORD_CHANGED')).toHaveLength(1);
  });

  it('rejects a desktop all-device revocation whose snapshot predates an e-mail change', async () => {
    const fixture = await createUser();
    const desktop = await createDesktopRows(fixture.user.id);
    const newEmail = `race_revokeall_${RUN}@webradio.test`;
    setSession(fixture);

    const gate = armGate('lock');
    const revoke = revokeAllDesktopDevices({
      userId: fixture.user.id,
      webSession: { userId: fixture.user.id, sessionId: fixture.webSession.id },
    });
    await gate.arrived;
    gate.disarm();

    const changed = await profilePut(
      profileRequest({ name: 'Race Tester', email: newEmail, currentPassword: PASSWORD }),
    );
    expect(changed.status).toBe(200);
    gate.release();
    await expect(revoke).rejects.toMatchObject({
      statusCode: 409,
      code: 'ACCOUNT_STATE_CHANGED',
    });

    expect((await db.orm.public.User.first({ id: fixture.user.id }))?.email).toBe(newEmail);
    expect((await db.orm.public.DesktopSession.first({ id: desktop.session.id }))?.revokedReason).toBe(
      'email_changed',
    );
    expect((await db.orm.public.DesktopDevice.first({ id: desktop.device.id }))?.revokedReason).toBe(
      'email_changed',
    );
    const actions = await auditActions(fixture.user.id);
    expect(actions).not.toContain('DESKTOP_ALL_DEVICES_REVOKED');
    expect(actions.filter((action) => action === 'PROFILE_UPDATED')).toHaveLength(1);
  });

  it('rejects a stale reauth proof for desktop authorization after a password change and accepts a fresh one', async () => {
    const fixture = await createUser();
    const oldProof = await reauthTokenFor(fixture.webSession.id, fixture.user.id);
    setSession(fixture);

    const changed = await passwordPut(passwordRequest(PASSWORD, PASSWORD_NEXT));
    expect(changed.status).toBe(200);

    // A request created after the password change is pending, but an old proof
    // bound to the pre-change session hash must still be rejected.
    const link = await beginDesktopLink(fixture);
    await expect(
      decideDesktopAuthRequest({
        requestId: link.request.id,
        state: link.state,
        decision: 'approve',
        userId: fixture.user.id,
        webSessionId: fixture.webSession.id,
        reauth: { sessionId: fixture.webSession.id, token: oldProof },
      }),
    ).rejects.toMatchObject({ statusCode: 403, code: 'reauth_required' });
    const pending = await db.orm.public.DesktopAuthRequest.first({ id: link.request.id });
    expect(pending?.status).toBe('PENDING');
    expect(pending?.codeHash).toBeNull();
    expect(
      (await auditActions(fixture.user.id)).filter((action) => action === 'DESKTOP_LINK_APPROVED'),
    ).toHaveLength(0);

    const freshProof = await reauthTokenFor(fixture.webSession.id, fixture.user.id);
    const approved = await decideDesktopAuthRequest({
      requestId: link.request.id,
      state: link.state,
      decision: 'approve',
      userId: fixture.user.id,
      webSessionId: fixture.webSession.id,
      reauth: { sessionId: fixture.webSession.id, token: freshProof },
    });
    const code = new URL(approved.redirectUrl).searchParams.get('code');
    expect(code).toBeTruthy();
    const row = await db.orm.public.DesktopAuthRequest.first({ id: link.request.id });
    expect(row?.status).toBe('APPROVED');
    expect(
      (await auditActions(fixture.user.id)).filter((action) => action === 'DESKTOP_LINK_APPROVED'),
    ).toHaveLength(1);
  });

  it('serialises a parallel password change and e-mail change so exactly one wins', async () => {
    const fixture = await createUser();
    const otherSession = await createDatabaseSession(fixture.user.id);
    const desktop = await createDesktopRows(fixture.user.id);
    const beforeSession = await db.orm.public.Session.first({ id: fixture.webSession.id });
    const oldEmail = fixture.user.email;
    const newEmail = `race_parallel_${RUN}@webradio.test`;
    installCookies({
      [REAUTH_COOKIE_NAME]: await reauthTokenFor(fixture.webSession.id, fixture.user.id),
    });
    setSession(fixture);

    const gate = armGate('lock', 2);
    const passwordCall = passwordPut(passwordRequest(PASSWORD, PASSWORD_NEXT));
    const emailCall = profilePut(
      profileRequest({ name: 'Race Tester', email: newEmail, currentPassword: PASSWORD }),
    );
    await gate.arrived;
    gate.release();
    const [passwordResponse, emailResponse] = await Promise.all([passwordCall, emailCall]);
    expect([passwordResponse.status, emailResponse.status].sort()).toEqual([200, 409]);
    const loser = passwordResponse.status === 409 ? passwordResponse : emailResponse;
    await expect(loser.json()).resolves.toMatchObject({ error: 'ACCOUNT_STATE_CHANGED' });

    const userAfter = await db.orm.public.User.first({ id: fixture.user.id });
    const current = await db.orm.public.Session.first({ id: fixture.webSession.id });
    expect(current?.token).not.toBe(beforeSession?.token);
    expect(await db.orm.public.Session.first({ id: otherSession.id })).toBeNull();
    const actions = await auditActions(fixture.user.id);
    if (passwordResponse.status === 200) {
      expect(userAfter?.email).toBe(oldEmail);
      expect(await verifyPassword(PASSWORD_NEXT, userAfter!.passwordHash)).toBe(true);
      expect(await verifyPassword(PASSWORD, userAfter!.passwordHash)).toBe(false);
      expect(actions.filter((action) => action === 'PASSWORD_CHANGED')).toHaveLength(1);
      expect(actions).not.toContain('PROFILE_UPDATED');
      expect(
        (await db.orm.public.DesktopDevice.first({ id: desktop.device.id }))?.revokedReason,
      ).toBe('password_changed');
    } else {
      expect(userAfter?.email).toBe(newEmail);
      expect(await verifyPassword(PASSWORD, userAfter!.passwordHash)).toBe(true);
      expect(await verifyPassword(PASSWORD_NEXT, userAfter!.passwordHash)).toBe(false);
      expect(actions.filter((action) => action === 'PROFILE_UPDATED')).toHaveLength(1);
      expect(actions).not.toContain('PASSWORD_CHANGED');
      expect(
        (await db.orm.public.DesktopDevice.first({ id: desktop.device.id }))?.revokedReason,
      ).toBe('email_changed');
    }
    await expect(
      getReauthVerification({ sessionId: fixture.webSession.id, userId: fixture.user.id }),
    ).resolves.toEqual({ valid: false, reason: 'session_binding_mismatch' });
  });

  it('handles repeated concurrent password requests atomically and rejects a sequential replay', async () => {
    const fixture = await createUser();
    const otherSession = await createDatabaseSession(fixture.user.id);
    const desktop = await createDesktopRows(fixture.user.id);
    const before = await db.orm.public.Session.first({ id: fixture.webSession.id });
    setSession(fixture);

    const gate = armGate('lock', 2);
    const first = passwordPut(passwordRequest(PASSWORD, PASSWORD_NEXT));
    const second = passwordPut(passwordRequest(PASSWORD, PASSWORD_NEXT));
    await gate.arrived;
    gate.release();
    const responses = await Promise.all([first, second]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    const rejected = responses.find((response) => response.status === 409);
    await expect(rejected!.json()).resolves.toMatchObject({ error: 'ACCOUNT_STATE_CHANGED' });

    const after = await db.orm.public.Session.first({ id: fixture.webSession.id });
    expect(after?.token).not.toBe(before?.token);
    expect(await db.orm.public.Session.first({ id: otherSession.id })).toBeNull();
    expect((await auditActions(fixture.user.id)).filter((a) => a === 'PASSWORD_CHANGED')).toHaveLength(
      1,
    );
    expect(
      (await db.orm.public.DesktopDevice.first({ id: desktop.device.id }))?.revokedReason,
    ).toBe('password_changed');
    const userAfter = await db.orm.public.User.first({ id: fixture.user.id });
    expect(await verifyPassword(PASSWORD_NEXT, userAfter!.passwordHash)).toBe(true);

    const replay = await passwordPut(passwordRequest(PASSWORD, PASSWORD_NEXT));
    expect(replay.status).toBe(401);
    await expect(replay.json()).resolves.toMatchObject({ error: 'INVALID_PASSWORD' });
    const finalUser = await db.orm.public.User.first({ id: fixture.user.id });
    expect(finalUser?.passwordHash).toBe(userAfter?.passwordHash);
    const finalSession = await db.orm.public.Session.first({ id: fixture.webSession.id });
    expect(finalSession?.token).toBe(after?.token);
    expect((await auditActions(fixture.user.id)).filter((a) => a === 'PASSWORD_CHANGED')).toHaveLength(
      1,
    );
  });

  it('rejects a stale "revoke all other sessions" request after a password change', async () => {
    const fixture = await createUser();
    const otherSession = await createDatabaseSession(fixture.user.id);
    const desktop = await createDesktopRows(fixture.user.id);
    setSession(fixture);

    const gate = armGate('lock');
    const revokeAll = sessionsDelete(sessionsDeleteRequest());
    await gate.arrived;
    gate.disarm();

    const changed = await passwordPut(passwordRequest(PASSWORD, PASSWORD_NEXT));
    expect(changed.status).toBe(200);
    gate.release();
    const response = await revokeAll;
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ error: 'ACCOUNT_STATE_CHANGED' });

    const actions = await auditActions(fixture.user.id);
    expect(actions.filter((action) => action === 'PASSWORD_CHANGED')).toHaveLength(1);
    expect(actions).not.toContain('SESSIONS_REVOKED_ALL');
    expect(await db.orm.public.Session.first({ id: otherSession.id })).toBeNull();
    expect(await db.orm.public.Session.first({ id: fixture.webSession.id })).not.toBeNull();
    expect(
      (await db.orm.public.DesktopDevice.first({ id: desktop.device.id }))?.revokedReason,
    ).toBe('password_changed');
  });

  it('rejects a single-session revocation whose snapshot predates a password change', async () => {
    const fixture = await createUser();
    const current = await createDatabaseSession(fixture.user.id);
    const target = await createDatabaseSession(fixture.user.id);
    setSession(fixture, current.id);

    const gate = armGate('lock');
    const revoke = sessionDelete(sessionDeleteRequest(target.id), {
      params: Promise.resolve({ sessionId: target.id }),
    });
    await gate.arrived;
    gate.disarm();

    const changed = await passwordPut(passwordRequest(PASSWORD, PASSWORD_NEXT));
    expect(changed.status).toBe(200);
    gate.release();
    const response = await revoke;
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ error: 'ACCOUNT_STATE_CHANGED' });

    expect(await db.orm.public.Session.first({ id: target.id })).toBeNull();
    expect(await db.orm.public.Session.first({ id: current.id })).not.toBeNull();
    const actions = await auditActions(fixture.user.id);
    expect(actions).not.toContain('SESSION_REVOKED');
    expect(actions.filter((action) => action === 'PASSWORD_CHANGED')).toHaveLength(1);
  });

  it('rolls back a password change on an in-transaction connection failure and succeeds on retry', async () => {
    const fixture = await createUser();
    const otherSession = await createDatabaseSession(fixture.user.id);
    const desktop = await createDesktopRows(fixture.user.id);
    const resetToken = await issueAuthToken(fixture.user.id, 'PASSWORD_RESET');
    const before = await db.orm.public.Session.first({ id: fixture.webSession.id });
    const oldHash = fixture.user.passwordHash;
    setSession(fixture);

    globalState().__p2fFailRevoke = true;
    const failed = await passwordPut(passwordRequest(PASSWORD, PASSWORD_NEXT));
    expect(failed.status).toBe(500);
    await expect(failed.json()).resolves.toMatchObject({ error: 'INTERNAL_ERROR' });
    const afterFailure = await db.orm.public.User.first({ id: fixture.user.id });
    expect(afterFailure?.passwordHash).toBe(oldHash);
    expect(await verifyPassword(PASSWORD, afterFailure!.passwordHash)).toBe(true);
    expect(await verifyPassword(PASSWORD_NEXT, afterFailure!.passwordHash)).toBe(false);
    expect((await db.orm.public.Session.first({ id: fixture.webSession.id }))?.token).toBe(
      before?.token,
    );
    expect(await db.orm.public.Session.first({ id: otherSession.id })).not.toBeNull();
    expect((await db.orm.public.DesktopSession.first({ id: desktop.session.id }))?.revokedAt).toBeNull();
    expect((await db.orm.public.DesktopDevice.first({ id: desktop.device.id }))?.revokedAt).toBeNull();
    const tokensAfterFailure = await db.orm.public.AuthToken.where({ userId: fixture.user.id }).all();
    expect(tokensAfterFailure[0]?.usedAt).toBeNull();
    expect((await auditActions(fixture.user.id)).filter((a) => a === 'PASSWORD_CHANGED')).toHaveLength(0);
    expect(mockClearReauthCookie).not.toHaveBeenCalled();

    delete globalState().__p2fFailRevoke;
    const retry = await passwordPut(passwordRequest(PASSWORD, PASSWORD_NEXT));
    expect(retry.status).toBe(200);
    const finalUser = await db.orm.public.User.first({ id: fixture.user.id });
    expect(await verifyPassword(PASSWORD_NEXT, finalUser!.passwordHash)).toBe(true);
    expect(await verifyPassword(PASSWORD, finalUser!.passwordHash)).toBe(false);
    expect(await db.orm.public.Session.first({ id: otherSession.id })).toBeNull();
    expect((await db.orm.public.Session.first({ id: fixture.webSession.id }))?.token).not.toBe(
      before?.token,
    );
    expect((await db.orm.public.DesktopSession.first({ id: desktop.session.id }))?.revokedReason).toBe(
      'password_changed',
    );
    const tokensAfterRetry = await db.orm.public.AuthToken.where({ userId: fixture.user.id }).all();
    expect(tokensAfterRetry[0]?.usedAt).not.toBeNull();
    expect(await resetPasswordWithToken(resetToken.raw, PASSWORD_OTHER)).toBe(false);
    expect((await auditActions(fixture.user.id)).filter((a) => a === 'PASSWORD_CHANGED')).toHaveLength(1);
    expect(mockClearReauthCookie).toHaveBeenCalledTimes(1);
  });

  it('rolls back an e-mail change on an in-transaction connection failure and succeeds on retry', async () => {
    const fixture = await createUser();
    const otherSession = await createDatabaseSession(fixture.user.id);
    const desktop = await createDesktopRows(fixture.user.id);
    await issueAuthToken(fixture.user.id, 'EMAIL_VERIFICATION');
    await issueAuthToken(fixture.user.id, 'PASSWORD_RESET');
    const before = await db.orm.public.Session.first({ id: fixture.webSession.id });
    const oldEmail = fixture.user.email;
    const newEmail = `race_rollback_${RUN}@webradio.test`;
    setSession(fixture);

    globalState().__p2fFailRevoke = true;
    const failed = await profilePut(
      profileRequest({ name: 'Race Tester', email: newEmail, currentPassword: PASSWORD }),
    );
    expect(failed.status).toBe(500);
    const afterFailure = await db.orm.public.User.first({ id: fixture.user.id });
    expect(afterFailure?.email).toBe(oldEmail);
    expect(afterFailure?.emailVerified).not.toBeNull();
    expect((await db.orm.public.Session.first({ id: fixture.webSession.id }))?.token).toBe(
      before?.token,
    );
    expect(await db.orm.public.Session.first({ id: otherSession.id })).not.toBeNull();
    expect((await db.orm.public.DesktopDevice.first({ id: desktop.device.id }))?.revokedAt).toBeNull();
    const tokensAfterFailure = await db.orm.public.AuthToken.where({ userId: fixture.user.id }).all();
    expect(tokensAfterFailure).toHaveLength(2);
    expect(tokensAfterFailure.every((token) => token.usedAt === null)).toBe(true);
    expect((await auditActions(fixture.user.id)).filter((a) => a === 'PROFILE_UPDATED')).toHaveLength(0);
    expect(mockClearReauthCookie).not.toHaveBeenCalled();

    delete globalState().__p2fFailRevoke;
    const retry = await profilePut(
      profileRequest({ name: 'Race Tester', email: newEmail, currentPassword: PASSWORD }),
    );
    expect(retry.status).toBe(200);
    const finalUser = await db.orm.public.User.first({ id: fixture.user.id });
    expect(finalUser?.email).toBe(newEmail);
    expect(finalUser?.emailVerified).toBeNull();
    expect(await db.orm.public.Session.first({ id: otherSession.id })).toBeNull();
    expect((await db.orm.public.Session.first({ id: fixture.webSession.id }))?.token).not.toBe(
      before?.token,
    );
    expect(
      (await db.orm.public.DesktopDevice.first({ id: desktop.device.id }))?.revokedReason,
    ).toBe('email_changed');
    const tokensAfterRetry = await db.orm.public.AuthToken.where({ userId: fixture.user.id }).all();
    expect(tokensAfterRetry.every((token) => token.usedAt !== null)).toBe(true);
    expect((await auditActions(fixture.user.id)).filter((a) => a === 'PROFILE_UPDATED')).toHaveLength(1);
    expect(mockClearReauthCookie).toHaveBeenCalledTimes(1);
  });

  it('handles reset and verification tokens correctly across password and e-mail changes', async () => {
    const passwordFixture = await createUser({ verified: false });
    const verificationToken = await issueAuthToken(passwordFixture.user.id, 'EMAIL_VERIFICATION');
    const resetToken = await issueAuthToken(passwordFixture.user.id, 'PASSWORD_RESET');
    setSession(passwordFixture);
    const changed = await passwordPut(passwordRequest(PASSWORD, PASSWORD_NEXT));
    expect(changed.status).toBe(200);

    const resetRows = await db.orm.public.AuthToken.where({
      userId: passwordFixture.user.id,
      type: 'PASSWORD_RESET',
    }).all();
    expect(resetRows[0]?.usedAt).not.toBeNull();
    expect(await resetPasswordWithToken(resetToken.raw, PASSWORD_OTHER)).toBe(false);
    const verificationRows = await db.orm.public.AuthToken.where({
      userId: passwordFixture.user.id,
      type: 'EMAIL_VERIFICATION',
    }).all();
    expect(verificationRows[0]?.usedAt).toBeNull();
    await expect(consumeEmailVerificationToken(verificationToken.raw)).resolves.toEqual({
      userId: passwordFixture.user.id,
    });
    const verifiedUser = await db.orm.public.User.first({ id: passwordFixture.user.id });
    expect(verifiedUser?.emailVerified).not.toBeNull();
    expect(verifiedUser?.passwordHash).not.toBe(passwordFixture.user.passwordHash);

    const emailFixture = await createUser({ verified: false });
    const oldVerification = await issueAuthToken(emailFixture.user.id, 'EMAIL_VERIFICATION');
    const oldReset = await issueAuthToken(emailFixture.user.id, 'PASSWORD_RESET');
    const oldEmail = emailFixture.user.email;
    const newEmail = `race_tokens_${RUN}@webradio.test`;
    setSession(emailFixture);
    const changedEmail = await profilePut(
      profileRequest({ name: 'Race Tester', email: newEmail, currentPassword: PASSWORD }),
    );
    expect(changedEmail.status).toBe(200);

    const emailTokens = await db.orm.public.AuthToken.where({ userId: emailFixture.user.id }).all();
    expect(emailTokens).toHaveLength(2);
    expect(emailTokens.every((token) => token.usedAt !== null)).toBe(true);
    await expect(consumeEmailVerificationToken(oldVerification.raw)).resolves.toBeNull();
    expect(await resetPasswordWithToken(oldReset.raw, PASSWORD_OTHER)).toBe(false);

    const oldResetRequest = await requestPasswordReset(oldEmail);
    expect(oldResetRequest.accountFound).toBe(false);
    expect(await db.orm.public.AuthToken.where({ userId: emailFixture.user.id }).all()).toHaveLength(2);
    const resent = await requestEmailVerification(emailFixture.user.id);
    expect(resent.sent).toBe(true);
    const newTokens = await db.orm.public.AuthToken.where({
      userId: emailFixture.user.id,
      type: 'EMAIL_VERIFICATION',
    }).all();
    expect(newTokens).toHaveLength(2);
    expect(newTokens.filter((token) => token.usedAt === null)).toHaveLength(1);
    const freshUser = await db.orm.public.User.first({ id: emailFixture.user.id });
    expect(freshUser?.email).toBe(newEmail);
    expect(freshUser?.emailVerified).toBeNull();
    expect(freshUser?.passwordHash).toBe(emailFixture.user.passwordHash);
  });

  it('serialises concurrent password change and revoke-all-sessions without deadlock', async () => {
    const fixture = await createUser();
    const otherSession = await createDatabaseSession(fixture.user.id);
    const desktop = await createDesktopRows(fixture.user.id);
    const before = await db.orm.public.Session.first({ id: fixture.webSession.id });
    installCookies({
      [REAUTH_COOKIE_NAME]: await reauthTokenFor(fixture.webSession.id, fixture.user.id),
    });
    setSession(fixture);

    const gate = armGate('lock', 2);
    const passwordCall = passwordPut(passwordRequest(PASSWORD, PASSWORD_NEXT));
    const revokeCall = sessionsDelete(sessionsDeleteRequest());
    await gate.arrived;
    gate.release();
    const [passwordResponse, revokeResponse] = await Promise.all([passwordCall, revokeCall]);
    expect([passwordResponse.status, revokeResponse.status].sort()).toEqual([200, 409]);
    await expect(
      (passwordResponse.status === 409 ? passwordResponse : revokeResponse).json(),
    ).resolves.toMatchObject({ error: 'ACCOUNT_STATE_CHANGED' });

    expect(await db.orm.public.Session.first({ id: otherSession.id })).toBeNull();
    const current = await db.orm.public.Session.first({ id: fixture.webSession.id });
    expect(current?.token).not.toBe(before?.token);
    const actions = await auditActions(fixture.user.id);
    if (passwordResponse.status === 200) {
      expect(actions.filter((action) => action === 'PASSWORD_CHANGED')).toHaveLength(1);
      expect(actions).not.toContain('SESSIONS_REVOKED_ALL');
      expect(
        (await db.orm.public.DesktopDevice.first({ id: desktop.device.id }))?.revokedReason,
      ).toBe('password_changed');
    } else {
      expect(actions.filter((action) => action === 'SESSIONS_REVOKED_ALL')).toHaveLength(1);
      expect(actions).not.toContain('PASSWORD_CHANGED');
      expect(
        (await db.orm.public.DesktopDevice.first({ id: desktop.device.id }))?.revokedReason,
      ).toBe('all_web_sessions_revoked');
      const userAfter = await db.orm.public.User.first({ id: fixture.user.id });
      expect(await verifyPassword(PASSWORD, userAfter!.passwordHash)).toBe(true);
    }
  });

  it('does not block other accounts while one account row is locked (no global lock)', async () => {
    const lockedFixture = await createUser();
    const freeFixture = await createUser();
    let releaseLock!: () => void;
    const hold = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    let signalLocked!: () => void;
    const locked = new Promise<void>((resolve) => {
      signalLocked = resolve;
    });
    const holder = db.transaction(async (tx) => {
      await tx.orm.public.User.where({ id: lockedFixture.user.id }).forNoKeyUpdate().all();
      signalLocked();
      await hold;
    });
    try {
      await locked;
      setSession(freeFixture);
      let timerHandle: ReturnType<typeof setTimeout> | undefined;
      const timeoutGuard = new Promise<never>((_, reject) => {
        timerHandle = setTimeout(
          () => reject(new Error('free account request was blocked by unrelated row lock')),
          5000,
        );
      });
      let response: Response;
      try {
        response = await Promise.race([
          passwordPut(passwordRequest(PASSWORD, PASSWORD_NEXT)),
          timeoutGuard,
        ]);
      } finally {
        if (timerHandle) {
          clearTimeout(timerHandle);
        }
      }
      expect(response.status).toBe(200);
      const freeUser = await db.orm.public.User.first({ id: freeFixture.user.id });
      expect(await verifyPassword(PASSWORD_NEXT, freeUser!.passwordHash)).toBe(true);
      expect((await db.orm.public.User.first({ id: lockedFixture.user.id }))?.passwordHash).toBe(
        lockedFixture.user.passwordHash,
      );
    } finally {
      releaseLock();
      await holder;
    }
  });

  it('never leaves a usable old-address password-reset token after a racing e-mail change', async () => {
    for (let round = 0; round < 3; round += 1) {
      const fixture = await createUser();
      const oldEmail = fixture.user.email;
      const newEmail = `race_reset_${RUN}_${round}@webradio.test`;
      setSession(fixture);
      const [changeResult, resetResult] = await Promise.allSettled([
        profilePut(
          profileRequest({ name: 'Race Tester', email: newEmail, currentPassword: PASSWORD }),
        ),
        requestPasswordReset(oldEmail),
      ]);
      expect(changeResult.status).toBe('fulfilled');
      expect(resetResult.status).toBe('fulfilled');
      if (changeResult.status !== 'fulfilled') {
        continue;
      }
      expect(changeResult.value.status).toBe(200);
      const user = await db.orm.public.User.first({ id: fixture.user.id });
      expect(user?.email).toBe(newEmail);
      const tokens = await db.orm.public.AuthToken.where({
        userId: fixture.user.id,
        type: 'PASSWORD_RESET',
      }).all();
      expect(tokens.every((token) => token.usedAt !== null)).toBe(true);
      const lateRequest = await requestPasswordReset(oldEmail);
      expect(lateRequest.accountFound).toBe(false);
      const tokensAfter = await db.orm.public.AuthToken.where({
        userId: fixture.user.id,
        type: 'PASSWORD_RESET',
      }).all();
      expect(tokensAfter).toHaveLength(tokens.length);
      expect(tokensAfter.every((token) => token.usedAt !== null)).toBe(true);
    }
  });

  it('rejects a stale password change from session A after session B wins and removes session A', async () => {
    const fixture = await createUser();
    const sessionA = fixture.webSession;
    const sessionB = await createDatabaseSession(fixture.user.id);
    const desktop = await createDesktopRows(fixture.user.id);
    const beforeA = await db.orm.public.Session.first({ id: sessionA.id });
    const beforeB = await db.orm.public.Session.first({ id: sessionB.id });
    setSession(fixture, sessionA.id);

    const gate = armGate('verifyPassword');
    const stale = passwordPut(passwordRequest(PASSWORD, PASSWORD_NEXT));
    await gate.arrived;
    gate.disarm();

    setSession(fixture, sessionB.id);
    const winner = await passwordPut(passwordRequest(PASSWORD, PASSWORD_OTHER));
    expect(winner.status).toBe(200);

    const rotatedB = await db.orm.public.Session.first({ id: sessionB.id });
    expect(rotatedB?.token).not.toBe(beforeB?.token);
    expect(await db.orm.public.Session.first({ id: sessionA.id })).toBeNull();

    gate.release();
    const staleResponse = await stale;
    expect(staleResponse.status).toBe(401);
    await expect(staleResponse.json()).resolves.toMatchObject({ error: 'SESSION_INVALIDATED' });

    const finalUser = await db.orm.public.User.first({ id: fixture.user.id });
    expect(await verifyPassword(PASSWORD, finalUser!.passwordHash)).toBe(false);
    expect(await verifyPassword(PASSWORD_NEXT, finalUser!.passwordHash)).toBe(false);
    expect(await verifyPassword(PASSWORD_OTHER, finalUser!.passwordHash)).toBe(true);
    const sessions = await db.orm.public.Session.where({ userId: fixture.user.id }).all();
    expect(sessions.map((row) => row.id)).toEqual([sessionB.id]);
    expect(sessions[0]?.token).toBe(rotatedB?.token);
    expect((await db.orm.public.DesktopSession.first({ id: desktop.session.id }))?.revokedReason).toBe(
      'password_changed',
    );
    expect((await auditActions(fixture.user.id)).filter((a) => a === 'PASSWORD_CHANGED')).toHaveLength(1);
    const auditDetails = await db.orm.public.AuditLog.where({
      userId: fixture.user.id,
      action: 'PASSWORD_CHANGED',
    }).all();
    expect(auditDetails).toHaveLength(1);
    expect(beforeA?.token).not.toBe(rotatedB?.token);
  });

  it('rejects a stale e-mail change from session A after session B wins and removes session A', async () => {
    const fixture = await createUser();
    const sessionA = fixture.webSession;
    const sessionB = await createDatabaseSession(fixture.user.id);
    await createDesktopRows(fixture.user.id);
    await issueAuthToken(fixture.user.id, 'EMAIL_VERIFICATION');
    await issueAuthToken(fixture.user.id, 'PASSWORD_RESET');
    const beforeB = await db.orm.public.Session.first({ id: sessionB.id });
    const oldEmail = fixture.user.email;
    const emailA = `race_two_a_${RUN}@webradio.test`;
    const emailB = `race_two_b_${RUN}@webradio.test`;
    setSession(fixture, sessionA.id);

    const gate = armGate('verifyPassword');
    const stale = profilePut(
      profileRequest({ name: 'Race Tester', email: emailA, currentPassword: PASSWORD }),
    );
    await gate.arrived;
    gate.disarm();

    setSession(fixture, sessionB.id);
    const winner = await profilePut(
      profileRequest({ name: 'Race Tester', email: emailB, currentPassword: PASSWORD }),
    );
    expect(winner.status).toBe(200);
    await expect(winner.json()).resolves.toMatchObject({
      success: true,
      emailChanged: true,
      emailVerified: false,
    });

    gate.release();
    const staleResponse = await stale;
    expect(staleResponse.status).toBe(401);
    await expect(staleResponse.json()).resolves.toMatchObject({ error: 'SESSION_INVALIDATED' });

    const finalUser = await db.orm.public.User.first({ id: fixture.user.id });
    expect(finalUser?.email).toBe(emailB);
    expect(finalUser?.emailVerified).toBeNull();
    const sessions = await db.orm.public.Session.where({ userId: fixture.user.id }).all();
    expect(sessions.map((row) => row.id)).toEqual([sessionB.id]);
    expect(sessions[0]?.token).not.toBe(beforeB?.token);
    expect((await auditActions(fixture.user.id)).filter((a) => a === 'PROFILE_UPDATED')).toHaveLength(1);
    const tokens = await db.orm.public.AuthToken.where({ userId: fixture.user.id }).all();
    expect(tokens).toHaveLength(2);
    expect(tokens.every((token) => token.usedAt !== null)).toBe(true);
    await expect(loginWithCredentials(oldEmail, PASSWORD)).rejects.toBeInstanceOf(InvalidCredentialsError);
  });


  it('maps a concurrent unique e-mail collision between two accounts to 409 and keeps the loser unchanged', async () => {
    const first = await createUser();
    const second = await createUser();
    const beforeFirst = await db.orm.public.Session.first({ id: first.webSession.id });
    const beforeSecond = await db.orm.public.Session.first({ id: second.webSession.id });
    const sharedEmail = `race_collision_${RUN}@webradio.test`;

    const gate = armGate('lock', 2);
    mockGetServerAuthSession
      .mockResolvedValueOnce(sessionFor(first) as never)
      .mockResolvedValueOnce(sessionFor(second) as never);
    const callFirst = profilePut(
      profileRequest({ name: 'Race Tester', email: sharedEmail, currentPassword: PASSWORD }),
    );
    const callSecond = profilePut(
      profileRequest({ name: 'Race Tester', email: sharedEmail, currentPassword: PASSWORD }),
    );
    await gate.arrived;
    gate.release();
    const [firstResponse, secondResponse] = await Promise.all([callFirst, callSecond]);
    expect([firstResponse.status, secondResponse.status].sort()).toEqual([200, 409]);
    const loser = firstResponse.status === 409 ? firstResponse : secondResponse;
    await expect(loser.json()).resolves.toMatchObject({ error: 'EMAIL_EXISTS' });

    const firstAfter = await db.orm.public.User.first({ id: first.user.id });
    const secondAfter = await db.orm.public.User.first({ id: second.user.id });
    const users = [firstAfter!, secondAfter!];
    expect(users.filter((user) => user.email === sharedEmail)).toHaveLength(1);
    const loserUser = firstResponse.status === 409 ? firstAfter! : secondAfter!;
    const loserFixture = firstResponse.status === 409 ? first : second;
    expect(loserUser.email).toBe(loserFixture.user.email);
    expect(loserUser.emailVerified).not.toBeNull();
    expect(await db.orm.public.Session.first({ id: loserFixture.webSession.id })).toMatchObject({
      token: firstResponse.status === 409 ? beforeFirst?.token : beforeSecond?.token,
    });
    expect((await auditActions(loserFixture.user.id)).filter((a) => a === 'PROFILE_UPDATED')).toHaveLength(0);
    const winnerFixture = firstResponse.status === 200 ? first : second;
    const winnerSession = await db.orm.public.Session.first({ id: winnerFixture.webSession.id });
    expect(winnerSession?.token).not.toBe(
      firstResponse.status === 200 ? beforeFirst?.token : beforeSecond?.token,
    );
    expect((await auditActions(winnerFixture.user.id)).filter((a) => a === 'PROFILE_UPDATED')).toHaveLength(1);
  });

  it('binds a raw reauth proof to the identity of the locked session row', async () => {
    const fixture = await createUser();
    const otherSession = await createDatabaseSession(fixture.user.id);
    const rowA = await db.orm.public.Session.first({ id: fixture.webSession.id });
    const rowB = await db.orm.public.Session.first({ id: otherSession.id });
    expect(rowA).not.toBeNull();
    expect(rowB).not.toBeNull();
    const proofB = {
      sessionId: otherSession.id,
      token: createReauthToken({
        sessionId: otherSession.id,
        userId: fixture.user.id,
        sessionBinding: computeReauthSessionBinding(rowB!.token),
      }).token,
    };
    expect(verifyReauthProofAgainstSession(proofB, rowA!, { userId: fixture.user.id })).toMatchObject({
      valid: false,
      reason: 'session_mismatch',
    });
    expect(verifyReauthProofAgainstSession(proofB, rowB!, { userId: fixture.user.id })).toMatchObject({
      valid: true,
    });
    const proofForA = {
      sessionId: fixture.webSession.id,
      token: createReauthToken({
        sessionId: fixture.webSession.id,
        userId: fixture.user.id,
        sessionBinding: computeReauthSessionBinding(rowA!.token),
      }).token,
    };
    expect(
      verifyReauthProofAgainstSession(
        { sessionId: otherSession.id, token: proofForA.token },
        rowA!,
        { userId: fixture.user.id },
      ),
    ).toMatchObject({ valid: false, reason: 'session_mismatch' });
  });


  it('rejects a role promotion that started before a parallel e-mail change cleared verification', async () => {
    const admin = await createUser();
    const target = await createUser();
    await db.orm.public.User.where({ id: admin.user.id }).update({ role: 'SYSTEM_ADMIN' });
    const adminReauth = await reauthTokenFor(admin.webSession.id, admin.user.id);
    const newEmail = `race_role_${RUN}@webradio.test`;
    setSession(target);

    const gate = armGate('revokeDesktop');
    const profileCall = profilePut(
      profileRequest({ name: 'Race Tester', email: newEmail, currentPassword: PASSWORD }),
    );
    await gate.arrived;

    let resolveTargetLock!: () => void;
    const targetLockReached = new Promise<void>((resolve) => {
      resolveTargetLock = resolve;
    });
    globalState().__p2fOnTargetLock = () => {
      delete globalState().__p2fOnTargetLock;
      resolveTargetLock();
    };
    const roleCall = changeUserRole({
      actorId: admin.user.id,
      targetUserId: target.user.id,
      newRole: 'ADMIN',
      reauth: { sessionId: admin.webSession.id, token: adminReauth },
    });
    const roleOutcome = roleCall.then(
      (value) => ({ ok: true as const, value }),
      (error: unknown) => ({ ok: false as const, error }),
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeoutGuard = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('role change did not reach the target lock')), 5000);
    });
    try {
      await Promise.race([targetLockReached, timeoutGuard]);
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }

    gate.release();
    const profileResponse = await profileCall;
    expect(profileResponse.status).toBe(200);
    const outcome = await roleOutcome;
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.error).toMatchObject({ statusCode: 409, code: 'EMAIL_NOT_VERIFIED' });
    }

    const targetAfter = await db.orm.public.User.first({ id: target.user.id });
    expect(targetAfter?.email).toBe(newEmail);
    expect(targetAfter?.emailVerified).toBeNull();
    expect(targetAfter?.role).toBe('USER');
    expect((await auditActions(target.user.id)).filter((a) => a === 'PROFILE_UPDATED')).toHaveLength(1);
    expect(await auditActions(target.user.id)).not.toContain('ADMIN_ROLE_CHANGED');
    expect((await auditActions(admin.user.id)).filter((a) => a === 'ROLE_CHANGE_DENIED')).toHaveLength(1);
    expect(await auditActions(admin.user.id)).not.toContain('ADMIN_ROLE_CHANGED');
  });

});
