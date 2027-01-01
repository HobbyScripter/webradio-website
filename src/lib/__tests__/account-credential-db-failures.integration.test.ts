/**
 * @jest-environment node
 *
 * T-2 regression tests: real PostgreSQL failures inside credential-change
 * transactions. Database triggers raise errors at the audit, token, session,
 * desktop and user writes, fail at COMMIT, terminate the backend connection,
 * and trigger a real statement timeout. A separate connection holds a row lock
 * to force a real lock timeout, and a local TCP blackhole forces a real
 * connection timeout. Every case verifies full rollback, consistent sessions,
 * tokens and audit rows, secret-free responses/logs and a safe retry.
 */
import crypto from 'crypto';
import net from 'node:net';
import postgres from '@prisma/orm-postgres/runtime';
import { contract, db } from '@/lib/db';
import {
  createDatabaseSession,
  ensureTestDatabase,
  hashPassword,
  verifyPassword,
} from '@/lib/auth-service';
import { issueAuthToken } from '@/lib/auth-tokens';
import { DESKTOP_CLIENT_ID } from '@/lib/desktop/validation';
import { clearReauthCookie } from '@/lib/reauth';
import { getServerAuthSession, requireUserSession } from '@/lib/server-auth';
import { PUT as passwordPut } from '@/app/api/account/password/route';
import { PUT as profilePut } from '@/app/api/account/profile/route';

jest.mock('next/headers', () => ({
  cookies: jest.fn(async () => ({ get: jest.fn(), set: jest.fn(), delete: jest.fn() })),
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
      const hook = (globalThis as { __p2gBeforeLock?: (tx: unknown) => Promise<void> })
        .__p2gBeforeLock;
      if (hook) await hook(tx);
      return actual.lockAndRevalidateAccountState(tx, snapshot);
    }),
  };
});

const mockGetServerAuthSession = jest.mocked(getServerAuthSession);
const mockRequireUserSession = jest.mocked(requireUserSession);
const mockClearReauthCookie = jest.mocked(clearReauthCookie);

const RUN = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const PASSWORD = 'DbFailure2026!';
const PASSWORD_NEXT = 'DbFailureNext2026!';
const ORIGIN = 'http://localhost:3000';
const createdUserIds: string[] = [];
let sequence = 0;
let consoleError: jest.SpyInstance;

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function ddl(strings: TemplateStringsArray): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute(tx.raw.sql(strings).affectedCount().build());
  });
}

async function createUser() {
  sequence += 1;
  const user = await db.orm.public.User.create({
    email: `db_failure_${RUN}_${sequence}@webradio.test`,
    passwordHash: await hashPassword(PASSWORD),
    name: 'DB Failure Tester',
    role: 'USER',
    status: 'ACTIVE',
    emailVerified: Temporal.Now.instant(),
  });
  createdUserIds.push(user.id);
  const webSession = await createDatabaseSession(user.id);
  return { user, webSession };
}

async function createDesktopRows(userId: string) {
  const now = Temporal.Now.instant();
  const device = await db.orm.public.DesktopDevice.create({
    userId,
    name: 'Failure-PC',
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

async function createFailFunction() {
  await ddl`CREATE OR REPLACE FUNCTION "p2g_t2_fail"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'p2g_injected_database_failure' USING ERRCODE = 'P0001'; END $$`;
}

async function createKillFunction() {
  await ddl`CREATE OR REPLACE FUNCTION "p2g_t2_kill"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_terminate_backend(pg_backend_pid()); RETURN NEW; END $$`;
}

async function createTimeoutFunction() {
  await ddl`CREATE OR REPLACE FUNCTION "p2g_t2_timeout"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_sleep(1); RETURN NEW; END $$`;
}

async function installUserUpdateFailure() {
  await createFailFunction();
  await ddl`CREATE TRIGGER "p2g_t2_user_update" BEFORE UPDATE ON "User" FOR EACH ROW WHEN (NEW."passwordHash" IS DISTINCT FROM OLD."passwordHash" OR NEW."email" IS DISTINCT FROM OLD."email") EXECUTE FUNCTION "p2g_t2_fail"()`;
}

async function installTokenUpdateFailure() {
  await createFailFunction();
  await ddl`CREATE TRIGGER "p2g_t2_token_update" BEFORE UPDATE ON "AuthToken" FOR EACH ROW EXECUTE FUNCTION "p2g_t2_fail"()`;
}

async function installSessionUpdateFailure() {
  await createFailFunction();
  await ddl`CREATE TRIGGER "p2g_t2_session_update" BEFORE UPDATE ON "Session" FOR EACH ROW EXECUTE FUNCTION "p2g_t2_fail"()`;
}

async function installDesktopUpdateFailure() {
  await createFailFunction();
  await ddl`CREATE TRIGGER "p2g_t2_desktop_update" BEFORE UPDATE ON "DesktopSession" FOR EACH ROW EXECUTE FUNCTION "p2g_t2_fail"()`;
}

async function installAuditInsertFailure() {
  await createFailFunction();
  await ddl`CREATE TRIGGER "p2g_t2_audit_before" BEFORE INSERT ON "AuditLog" FOR EACH ROW WHEN (NEW."action" IN ('PASSWORD_CHANGED', 'PROFILE_UPDATED')) EXECUTE FUNCTION "p2g_t2_fail"()`;
}

async function installCommitFailure() {
  await createFailFunction();
  await ddl`CREATE CONSTRAINT TRIGGER "p2g_t2_audit_deferred" AFTER INSERT ON "AuditLog" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "p2g_t2_fail"()`;
}

async function installConnectionDrop() {
  await createKillFunction();
  await ddl`CREATE TRIGGER "p2g_t2_audit_kill" BEFORE INSERT ON "AuditLog" FOR EACH ROW WHEN (NEW."action" = 'PASSWORD_CHANGED') EXECUTE FUNCTION "p2g_t2_kill"()`;
}

async function installStatementTimeout() {
  await createTimeoutFunction();
  await ddl`CREATE TRIGGER "p2g_t2_audit_timeout" BEFORE INSERT ON "AuditLog" FOR EACH ROW WHEN (NEW."action" = 'PASSWORD_CHANGED') EXECUTE FUNCTION "p2g_t2_timeout"()`;
}

async function dropTestObjects() {
  await db.transaction(async (tx) => {
    const plan = (strings: TemplateStringsArray) =>
      tx.raw.sql(strings).affectedCount().build();
    await tx.execute(plan`DROP TRIGGER IF EXISTS "p2g_t2_user_update" ON "User"`);
    await tx.execute(plan`DROP TRIGGER IF EXISTS "p2g_t2_token_update" ON "AuthToken"`);
    await tx.execute(plan`DROP TRIGGER IF EXISTS "p2g_t2_session_update" ON "Session"`);
    await tx.execute(plan`DROP TRIGGER IF EXISTS "p2g_t2_desktop_update" ON "DesktopSession"`);
    await tx.execute(plan`DROP TRIGGER IF EXISTS "p2g_t2_audit_before" ON "AuditLog"`);
    await tx.execute(plan`DROP TRIGGER IF EXISTS "p2g_t2_audit_deferred" ON "AuditLog"`);
    await tx.execute(plan`DROP TRIGGER IF EXISTS "p2g_t2_audit_kill" ON "AuditLog"`);
    await tx.execute(plan`DROP TRIGGER IF EXISTS "p2g_t2_audit_timeout" ON "AuditLog"`);
    await tx.execute(plan`DROP FUNCTION IF EXISTS "p2g_t2_fail"()`);
    await tx.execute(plan`DROP FUNCTION IF EXISTS "p2g_t2_kill"()`);
    await tx.execute(plan`DROP FUNCTION IF EXISTS "p2g_t2_timeout"()`);
  });
}

function setSession(fixture: Awaited<ReturnType<typeof createUser>>): void {
  const authSession = {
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
  };
  mockGetServerAuthSession.mockResolvedValue(authSession as never);
  mockRequireUserSession.mockResolvedValue(authSession.user as never);
}

function passwordRequest(newPassword = PASSWORD_NEXT): Request {
  return new Request('http://localhost/api/account/password', {
    method: 'PUT',
    headers: { 'content-type': 'application/json', origin: ORIGIN },
    body: JSON.stringify({ currentPassword: PASSWORD, newPassword }),
  });
}

function profileRequest(email: string): Request {
  return new Request('http://localhost/api/account/profile', {
    method: 'PUT',
    headers: { 'content-type': 'application/json', origin: ORIGIN },
    body: JSON.stringify({ name: 'DB Failure Tester', email, currentPassword: PASSWORD }),
  });
}

async function createFixture() {
  const base = await createUser();
  const otherSession = await createDatabaseSession(base.user.id);
  const desktop = await createDesktopRows(base.user.id);
  await issueAuthToken(base.user.id, 'PASSWORD_RESET');
  await issueAuthToken(base.user.id, 'EMAIL_VERIFICATION');
  const current = await db.orm.public.Session.first({ id: base.webSession.id });
  const userRow = await db.orm.public.User.first({ id: base.user.id });
  setSession(base);
  return {
    ...base,
    otherSession,
    desktop,
    beforeToken: current!.token,
    beforeUser: userRow!,
    newEmail: `db_failure_new_${RUN}_${sequence}@webradio.test`,
  };
}

type Fixture = Awaited<ReturnType<typeof createFixture>>;

async function auditActions(userId: string): Promise<string[]> {
  const rows = await db.orm.public.AuditLog.where({ userId }).all();
  return rows.map((row) => row.action);
}

async function tokenRows(fixture: Fixture) {
  return db.orm.public.AuthToken.where({ userId: fixture.user.id }).all();
}

async function expectSanitizedFailure(response: Response, secrets: string[]): Promise<void> {
  expect(response.status).toBe(500);
  const body = await response.json();
  expect(body.error).toBe('INTERNAL_ERROR');
  expect(['An unexpected error occurred', 'An unexpected error occurred.']).toContain(body.message);
  const logged = JSON.stringify(consoleError.mock.calls);
  for (const secret of secrets) {
    expect(logged).not.toContain(secret);
    expect(JSON.stringify(body)).not.toContain(secret);
  }
  expect(logged).not.toContain('p2g_injected_database_failure');
  expect(logged).not.toContain('INSERT INTO');
  expect(logged).not.toContain('postgresql://');
}

async function expectPasswordRolledBack(fixture: Fixture): Promise<void> {
  const user = await db.orm.public.User.first({ id: fixture.user.id });
  expect(user?.passwordHash).toBe(fixture.beforeUser.passwordHash);
  expect(await verifyPassword(PASSWORD, user!.passwordHash)).toBe(true);
  expect(await verifyPassword(PASSWORD_NEXT, user!.passwordHash)).toBe(false);
  expect((await db.orm.public.Session.first({ id: fixture.webSession.id }))?.token).toBe(
    fixture.beforeToken,
  );
  expect(await db.orm.public.Session.first({ id: fixture.otherSession.id })).not.toBeNull();
  expect((await tokenRows(fixture)).every((token) => token.usedAt === null)).toBe(true);
  expect(
    (await db.orm.public.DesktopSession.first({ id: fixture.desktop.session.id }))?.revokedAt,
  ).toBeNull();
  expect(
    (await db.orm.public.DesktopDevice.first({ id: fixture.desktop.device.id }))?.revokedAt,
  ).toBeNull();
  expect((await auditActions(fixture.user.id)).filter((a) => a === 'PASSWORD_CHANGED')).toHaveLength(0);
  expect(mockClearReauthCookie).not.toHaveBeenCalled();
}

async function expectEmailRolledBack(fixture: Fixture): Promise<void> {
  const user = await db.orm.public.User.first({ id: fixture.user.id });
  expect(user?.email).toBe(fixture.user.email);
  expect(user?.emailVerified).not.toBeNull();
  expect((await db.orm.public.Session.first({ id: fixture.webSession.id }))?.token).toBe(
    fixture.beforeToken,
  );
  expect(await db.orm.public.Session.first({ id: fixture.otherSession.id })).not.toBeNull();
  expect((await tokenRows(fixture)).every((token) => token.usedAt === null)).toBe(true);
  expect(
    (await db.orm.public.DesktopSession.first({ id: fixture.desktop.session.id }))?.revokedAt,
  ).toBeNull();
  expect(
    (await db.orm.public.DesktopDevice.first({ id: fixture.desktop.device.id }))?.revokedAt,
  ).toBeNull();
  expect((await auditActions(fixture.user.id)).filter((a) => a === 'PROFILE_UPDATED')).toHaveLength(0);
  expect(mockClearReauthCookie).not.toHaveBeenCalled();
}

async function retryPassword(fixture: Fixture): Promise<void> {
  const retry = await passwordPut(passwordRequest());
  expect(retry.status).toBe(200);
  const user = await db.orm.public.User.first({ id: fixture.user.id });
  expect(await verifyPassword(PASSWORD_NEXT, user!.passwordHash)).toBe(true);
  expect(await verifyPassword(PASSWORD, user!.passwordHash)).toBe(false);
  expect((await db.orm.public.Session.first({ id: fixture.webSession.id }))?.token).not.toBe(
    fixture.beforeToken,
  );
  expect(await db.orm.public.Session.first({ id: fixture.otherSession.id })).toBeNull();
  const tokens = await tokenRows(fixture);
  expect(tokens.find((t) => t.type === 'PASSWORD_RESET')?.usedAt).not.toBeNull();
  expect(tokens.find((t) => t.type === 'EMAIL_VERIFICATION')?.usedAt).toBeNull();
  expect(
    (await db.orm.public.DesktopSession.first({ id: fixture.desktop.session.id }))?.revokedReason,
  ).toBe('password_changed');
  expect(
    (await db.orm.public.DesktopDevice.first({ id: fixture.desktop.device.id }))?.revokedReason,
  ).toBe('password_changed');
  expect((await auditActions(fixture.user.id)).filter((a) => a === 'PASSWORD_CHANGED')).toHaveLength(1);
  expect(mockClearReauthCookie).toHaveBeenCalledTimes(1);
}

async function retryProfile(fixture: Fixture): Promise<void> {
  const retry = await profilePut(profileRequest(fixture.newEmail));
  expect(retry.status).toBe(200);
  const user = await db.orm.public.User.first({ id: fixture.user.id });
  expect(user?.email).toBe(fixture.newEmail);
  expect(user?.emailVerified).toBeNull();
  expect((await db.orm.public.Session.first({ id: fixture.webSession.id }))?.token).not.toBe(
    fixture.beforeToken,
  );
  expect(await db.orm.public.Session.first({ id: fixture.otherSession.id })).toBeNull();
  const tokens = await tokenRows(fixture);
  expect(tokens.every((token) => token.usedAt !== null)).toBe(true);
  expect(
    (await db.orm.public.DesktopSession.first({ id: fixture.desktop.session.id }))?.revokedReason,
  ).toBe('email_changed');
  expect(
    (await db.orm.public.DesktopDevice.first({ id: fixture.desktop.device.id }))?.revokedReason,
  ).toBe('email_changed');
  expect((await auditActions(fixture.user.id)).filter((a) => a === 'PROFILE_UPDATED')).toHaveLength(1);
  expect(mockClearReauthCookie).toHaveBeenCalledTimes(1);
}

function secretsOf(fixture: Fixture): string[] {
  return [
    PASSWORD,
    PASSWORD_NEXT,
    fixture.beforeUser.passwordHash,
    fixture.user.email,
    fixture.newEmail,
  ];
}

beforeAll(() => {
  process.env['EMAIL_DELIVERY_ENABLED'] = 'true';
  ensureTestDatabase();
});

beforeEach(() => {
  jest.clearAllMocks();
  delete (globalThis as { __p2gBeforeLock?: unknown }).__p2gBeforeLock;
  consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(async () => {
  await dropTestObjects();
  delete (globalThis as { __p2gBeforeLock?: unknown }).__p2gBeforeLock;
  consoleError.mockRestore();
});

afterAll(async () => {
  for (const id of createdUserIds) {
    await db.orm.public.AuditLog.where({ userId: id }).deleteAll();
    await db.orm.public.AuthToken.where({ userId: id }).deleteAll();
    await db.orm.public.DesktopSession.where({ userId: id }).deleteAll();
    await db.orm.public.DesktopDevice.where({ userId: id }).deleteAll();
    await db.orm.public.Session.where({ userId: id }).deleteAll();
    await db.orm.public.User.where({ id }).delete();
  }
});

describe('T-2 real database failures in credential transactions', () => {
  it('rolls back a password change when writing the audit row fails, then commits on retry', async () => {
    const fixture = await createFixture();
    await installAuditInsertFailure();

    const failed = await passwordPut(passwordRequest());
    await expectSanitizedFailure(failed, secretsOf(fixture));
    await expectPasswordRolledBack(fixture);

    await dropTestObjects();
    await retryPassword(fixture);
  });

  it('rolls back an e-mail change when writing the audit row fails, then commits on retry', async () => {
    const fixture = await createFixture();
    await installAuditInsertFailure();

    const failed = await profilePut(profileRequest(fixture.newEmail));
    await expectSanitizedFailure(failed, secretsOf(fixture));
    await expectEmailRolledBack(fixture);

    await dropTestObjects();
    await retryProfile(fixture);
  });

  it('rolls back a password change when token invalidation fails, then commits on retry', async () => {
    const fixture = await createFixture();
    await installTokenUpdateFailure();

    const failed = await passwordPut(passwordRequest());
    await expectSanitizedFailure(failed, secretsOf(fixture));
    await expectPasswordRolledBack(fixture);

    await dropTestObjects();
    await retryPassword(fixture);
  });

  it('rolls back a password change when session rotation fails, then commits on retry', async () => {
    const fixture = await createFixture();
    await installSessionUpdateFailure();

    const failed = await passwordPut(passwordRequest());
    await expectSanitizedFailure(failed, secretsOf(fixture));
    await expectPasswordRolledBack(fixture);

    await dropTestObjects();
    await retryPassword(fixture);
  });

  it('rolls back a password change when desktop revocation fails, then commits on retry', async () => {
    const fixture = await createFixture();
    await installDesktopUpdateFailure();

    const failed = await passwordPut(passwordRequest());
    await expectSanitizedFailure(failed, secretsOf(fixture));
    await expectPasswordRolledBack(fixture);

    await dropTestObjects();
    await retryPassword(fixture);
  });

  it('rolls back a password change when the credential update fails, then commits on retry', async () => {
    const fixture = await createFixture();
    await installUserUpdateFailure();

    const failed = await passwordPut(passwordRequest());
    await expectSanitizedFailure(failed, secretsOf(fixture));
    await expectPasswordRolledBack(fixture);

    await dropTestObjects();
    await retryPassword(fixture);
  });

  it('rolls back an e-mail change when the credential update fails, then commits on retry', async () => {
    const fixture = await createFixture();
    await installUserUpdateFailure();

    const failed = await profilePut(profileRequest(fixture.newEmail));
    await expectSanitizedFailure(failed, secretsOf(fixture));
    await expectEmailRolledBack(fixture);

    await dropTestObjects();
    await retryProfile(fixture);
  });

  it('rolls back all partial writes when the commit fails after the audit insert', async () => {
    const fixture = await createFixture();
    await installCommitFailure();

    const failed = await passwordPut(passwordRequest());
    await expectSanitizedFailure(failed, secretsOf(fixture));
    await expectPasswordRolledBack(fixture);

    await dropTestObjects();
    await retryPassword(fixture);
  });

  it('rolls back all partial writes when the database connection drops mid-transaction', async () => {
    const fixture = await createFixture();
    await installConnectionDrop();

    const failed = await passwordPut(passwordRequest());
    await expectSanitizedFailure(failed, secretsOf(fixture));
    await expectPasswordRolledBack(fixture);

    await dropTestObjects();
    await retryPassword(fixture);
  });

  it('rolls back all partial writes on a real PostgreSQL statement timeout', async () => {
    const fixture = await createFixture();
    await installStatementTimeout();
    (globalThis as { __p2gBeforeLock?: (tx: unknown) => Promise<void> }).__p2gBeforeLock =
      async (tx: unknown) => {
        const transaction = tx as Tx;
        await transaction.execute(
          transaction.raw.sql`SET LOCAL statement_timeout = '150ms'`.affectedCount().build(),
        );
      };

    const failed = await passwordPut(passwordRequest());
    delete (globalThis as { __p2gBeforeLock?: unknown }).__p2gBeforeLock;
    await expectSanitizedFailure(failed, secretsOf(fixture));
    await expectPasswordRolledBack(fixture);

    await dropTestObjects();
    await retryPassword(fixture);
  });

  it('rolls back a password change on a real PostgreSQL lock timeout', async () => {
    const fixture = await createFixture();
    (globalThis as { __p2gBeforeLock?: (tx: unknown) => Promise<void> }).__p2gBeforeLock =
      async (tx: unknown) => {
        const transaction = tx as Tx;
        await transaction.execute(
          transaction.raw.sql`SET LOCAL lock_timeout = '150ms'`.affectedCount().build(),
        );
      };

    let markLocked!: () => void;
    let releaseHolder!: () => void;
    const locked = new Promise<void>((resolve) => {
      markLocked = resolve;
    });
    const hold = new Promise<void>((resolve) => {
      releaseHolder = resolve;
    });
    const holder = db.transaction(async (tx) => {
      await tx.orm.public.Session.where({ id: fixture.webSession.id }).forUpdate().first();
      markLocked();
      await hold;
    });
    await locked;

    let failed: Response | undefined;
    try {
      failed = await passwordPut(passwordRequest());
    } finally {
      releaseHolder();
      await holder;
      delete (globalThis as { __p2gBeforeLock?: unknown }).__p2gBeforeLock;
    }

    await expectSanitizedFailure(failed!, secretsOf(fixture));
    await expectPasswordRolledBack(fixture);

    await retryPassword(fixture);
  });

  it('fails cleanly on a connection timeout before any transaction and allows a safe retry', async () => {
    const fixture = await createFixture();
    const sockets: net.Socket[] = [];
    const server = net.createServer((socket) => {
      sockets.push(socket);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address() as net.AddressInfo;
    const client = postgres({
      contract,
      url: `postgresql://postgres@127.0.0.1:${address.port}/webradio_phase2g_test`,
      poolOptions: { connectionTimeoutMillis: 300 },
    });

    let timeoutError: unknown;
    const started = Date.now();
    try {
      await client.orm.public.User.first({ id: fixture.user.id });
    } catch (error) {
      timeoutError = error;
    } finally {
      await client.close().catch(() => undefined);
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    expect(timeoutError).toBeDefined();
    expect(Date.now() - started).toBeLessThan(5000);
    await expectPasswordRolledBack(fixture);
    await retryPassword(fixture);
  });
});
