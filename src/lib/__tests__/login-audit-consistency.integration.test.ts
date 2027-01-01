/**
 * @jest-environment node
 *
 * Z-01 regression tests: a USER_LOGIN audit entry exists only together with
 * the database session it describes. Authentication, session insert and the
 * audit row share one transaction; real database triggers fail the session
 * insert, the audit insert and the commit. Runs against disposable PostgreSQL
 * through `npm run test:integration`.
 */
import { db } from '@/lib/db';
import {
  InvalidCredentialsError,
  authenticateUser,
  createDatabaseSession,
  ensureTestDatabase,
  hashPassword,
  hashSessionToken,
  loginWithCredentials,
  validateDatabaseSessionById,
} from '@/lib/auth-service';

const RUN = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const PASSWORD = 'LoginAudit2026!';
const PASSWORD_NEXT = 'LoginAuditNext2026!';
const createdUserIds: string[] = [];
let sequence = 0;

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function createUser() {
  sequence += 1;
  const user = await db.orm.public.User.create({
    email: `login_audit_${RUN}_${sequence}@webradio.test`,
    passwordHash: await hashPassword(PASSWORD),
    name: 'Login Audit Tester',
    role: 'USER',
    status: 'ACTIVE',
    emailVerified: Temporal.Now.instant(),
  });
  createdUserIds.push(user.id);
  return user;
}

async function sessionsOf(userId: string) {
  return db.orm.public.Session.where({ userId }).all();
}

async function auditsOf(userId: string) {
  return db.orm.public.AuditLog.where({ userId }).all();
}

async function exec(tx: Tx, plan: ReturnType<Tx['raw']['sql']>): Promise<void> {
  await tx.execute(plan.affectedCount().build());
}

async function createFailFunction() {
  await db.transaction(async (tx) => {
    await exec(
      tx,
      tx.raw.sql`CREATE OR REPLACE FUNCTION "p2g_z01_fail"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'p2g_injected_login_failure' USING ERRCODE = 'P0001'; END $$`,
    );
  });
}

async function installSessionInsertFailure() {
  await createFailFunction();
  await db.transaction(async (tx) => {
    await exec(
      tx,
      tx.raw.sql`CREATE TRIGGER "p2g_z01_session_before" BEFORE INSERT ON "Session" FOR EACH ROW EXECUTE FUNCTION "p2g_z01_fail"()`,
    );
  });
}

async function installAuditInsertFailure() {
  await createFailFunction();
  await db.transaction(async (tx) => {
    await exec(
      tx,
      tx.raw.sql`CREATE TRIGGER "p2g_z01_audit_before" BEFORE INSERT ON "AuditLog" FOR EACH ROW EXECUTE FUNCTION "p2g_z01_fail"()`,
    );
  });
}

async function installCommitFailure() {
  await createFailFunction();
  await db.transaction(async (tx) => {
    await exec(
      tx,
      tx.raw.sql`CREATE CONSTRAINT TRIGGER "p2g_z01_audit_deferred" AFTER INSERT ON "AuditLog" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "p2g_z01_fail"()`,
    );
  });
}

async function dropTestObjects() {
  await db.transaction(async (tx) => {
    await exec(tx, tx.raw.sql`DROP TRIGGER IF EXISTS "p2g_z01_session_before" ON "Session"`);
    await exec(tx, tx.raw.sql`DROP TRIGGER IF EXISTS "p2g_z01_audit_before" ON "AuditLog"`);
    await exec(tx, tx.raw.sql`DROP TRIGGER IF EXISTS "p2g_z01_audit_deferred" ON "AuditLog"`);
    await exec(tx, tx.raw.sql`DROP FUNCTION IF EXISTS "p2g_z01_fail"()`);
  });
}

beforeAll(() => {
  ensureTestDatabase();
});

afterEach(async () => {
  await dropTestObjects();
});

afterAll(async () => {
  for (const id of createdUserIds) {
    await db.orm.public.AuditLog.where({ userId: id }).deleteAll();
    await db.orm.public.Session.where({ userId: id }).deleteAll();
    await db.orm.public.User.where({ id }).delete();
  }
});

describe('Z-01 login audit and session consistency', () => {
  it('writes exactly one USER_LOGIN audit in the same transaction as a successful login', async () => {
    const user = await createUser();

    const result = await loginWithCredentials(user.email, PASSWORD, {
      ipAddress: '127.0.0.1',
      userAgent: 'z01-test',
    });

    const sessions = await sessionsOf(user.id);
    expect(sessions.map((row) => row.id)).toEqual([result.session.id]);
    expect(sessions[0]?.token).toBe(hashSessionToken(result.session.token));
    await expect(validateDatabaseSessionById(result.session.id)).resolves.toMatchObject({
      user: { id: user.id },
    });

    const audits = await auditsOf(user.id);
    expect(audits.map((row) => row.action)).toEqual(['USER_LOGIN']);
    expect(audits[0]?.details).toBeNull();
    expect(audits[0]?.ipAddress).toBe('127.0.0.1');
    expect(audits[0]?.userAgent).toBe('z01-test');
    expect(JSON.stringify(audits)).not.toContain(PASSWORD);
    expect(JSON.stringify(audits)).not.toContain(user.passwordHash);
  });

  it('creates neither a session nor USER_LOGIN audit for wrong credentials', async () => {
    const user = await createUser();

    await expect(loginWithCredentials(user.email, 'WrongPassword2026!')).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    );
    await expect(
      loginWithCredentials(`unknown_${RUN}@webradio.test`, PASSWORD),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);

    expect(await sessionsOf(user.id)).toHaveLength(0);
    expect(await auditsOf(user.id)).toHaveLength(0);

    // authenticateUser alone is not a login and must not audit.
    await authenticateUser(user.email, PASSWORD);
    expect(await auditsOf(user.id)).toHaveLength(0);
  });

  it('rolls back the session when the session insert fails and succeeds on retry', async () => {
    const user = await createUser();
    await installSessionInsertFailure();

    await expect(loginWithCredentials(user.email, PASSWORD)).rejects.toBeDefined();
    expect(await sessionsOf(user.id)).toHaveLength(0);
    expect(await auditsOf(user.id)).toHaveLength(0);

    await dropTestObjects();
    const retry = await loginWithCredentials(user.email, PASSWORD);
    expect((await sessionsOf(user.id)).map((row) => row.id)).toEqual([retry.session.id]);
    expect((await auditsOf(user.id)).map((row) => row.action)).toEqual(['USER_LOGIN']);
  });

  it('rolls back the session when writing the login audit fails (fail closed)', async () => {
    const user = await createUser();
    await installAuditInsertFailure();

    await expect(loginWithCredentials(user.email, PASSWORD)).rejects.toBeDefined();
    expect(await sessionsOf(user.id)).toHaveLength(0);
    expect(await auditsOf(user.id)).toHaveLength(0);

    await dropTestObjects();
    const retry = await loginWithCredentials(user.email, PASSWORD);
    expect((await sessionsOf(user.id)).map((row) => row.id)).toEqual([retry.session.id]);
    expect((await auditsOf(user.id)).map((row) => row.action)).toEqual(['USER_LOGIN']);
  });

  it('rolls back session and audit when the transaction commit fails', async () => {
    const user = await createUser();
    await installCommitFailure();

    await expect(loginWithCredentials(user.email, PASSWORD)).rejects.toBeDefined();
    expect(await sessionsOf(user.id)).toHaveLength(0);
    expect(await auditsOf(user.id)).toHaveLength(0);

    await dropTestObjects();
    const retry = await loginWithCredentials(user.email, PASSWORD);
    expect((await sessionsOf(user.id)).map((row) => row.id)).toEqual([retry.session.id]);
    expect((await auditsOf(user.id)).map((row) => row.action)).toEqual(['USER_LOGIN']);
  });

  it('writes no audit when a stale authentication decision is rejected at session creation', async () => {
    const user = await createUser();
    const stale = await authenticateUser(user.email, PASSWORD);
    await db.orm.public.User.where({ id: user.id }).update({
      passwordHash: await hashPassword(PASSWORD_NEXT),
    });

    await expect(
      createDatabaseSession(
        user.id,
        undefined,
        undefined,
        { fingerprint: stale.credentialFingerprint },
        { auditLogin: true },
      ),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
    expect(await sessionsOf(user.id)).toHaveLength(0);
    expect(await auditsOf(user.id)).toHaveLength(0);

    const retry = await loginWithCredentials(user.email, PASSWORD_NEXT);
    expect((await sessionsOf(user.id)).map((row) => row.id)).toEqual([retry.session.id]);
    expect((await auditsOf(user.id)).map((row) => row.action)).toEqual(['USER_LOGIN']);
  });

  it('creates one session and one audit row per parallel login', async () => {
    const user = await createUser();

    const [first, second] = await Promise.all([
      loginWithCredentials(user.email, PASSWORD),
      loginWithCredentials(user.email, PASSWORD),
    ]);

    expect(first.session.id).not.toBe(second.session.id);
    const sessions = await sessionsOf(user.id);
    expect(sessions.map((row) => row.id).sort()).toEqual(
      [first.session.id, second.session.id].sort(),
    );
    const audits = await auditsOf(user.id);
    expect(audits).toHaveLength(2);
    expect(audits.every((row) => row.action === 'USER_LOGIN' && row.userId === user.id)).toBe(true);
  });
});
