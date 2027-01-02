/**
 * WebRadio Authentication & Session Service
 *
 * Implements:
 *   - Cryptographic password hashing (bcryptjs, cost factor 12)
 *   - User registration with duplicate email detection
 *   - Server-side database session creation, validation & revocation
 *   - Role-Based Access Control (RBAC: USER, DEVELOPER, ADMIN, SYSTEM_ADMIN)
 *   - Audit logging for security-relevant events
 *
 * Timestamps use Temporal.Instant because the Prisma 8 contract maps
 * `pg/timestamptz` to `pg/timestamptz-temporal@1`, whose runtime values are
 * Temporal.Instant — not JavaScript Date objects.
 *
 * Session tokens are stored as SHA-256 hashes, so a read-only database leak
 * does not hand out usable session credentials.
 */
import crypto from 'crypto';
import bcryptjs from 'bcryptjs';
import { describeErrorChain } from './db-error-diagnostics';
import { db } from './db';
import { ROLE_RANK, hasRole, isAccountAccessible } from './roles';
import type { AssignableRole, Role, RegisterInput } from './validations';
import { getPublishedLegalDocument, recordLegalConsent } from './legal-document-service';
import { BUILTIN_LEGAL_DOCUMENT_IDS } from './legal';
import { recordPrivilegedActionDenied } from './audit-log';
import { lockPrivilegedUsers, lockUserTarget } from './privileged-locks';
import { getEffectivePermissionsWithOrm } from './permission-resolver';
import { revokeAllDesktopInTransaction } from './desktop/revocation';
import { verifyReauthProofAgainstSession, type ReauthProof } from './reauth';
import { hasPermissionKey, type PermissionKey } from './permissions';
import { credentialFingerprintFor } from './credential-fingerprint';
export { credentialFingerprintFor } from './credential-fingerprint';

// Re-exported so every existing server-side import keeps one hierarchy.
export { hasRole } from './roles';
export { lockPrivilegedUsers } from './privileged-locks';

const BCRYPT_ROUNDS = 12;
const SESSION_MAX_AGE_DAYS = 30;

export const SELF_DEMOTION_CODE = 'SELF_DEMOTION_FORBIDDEN';
export const LAST_ADMIN_CODE = 'LAST_ADMIN';
export const LAST_SYSTEM_ADMIN_CODE = 'LAST_SYSTEM_ADMIN';

/**
 * A valid bcrypt hash used only to equalise timing when an email does not
 * exist. It does not correspond to any known account password.
 */
const TIMING_EQUALISATION_HASH =
  '$2b$12$DAMFNAm.WBFL/zH5HZWumeLRdpdsPz9rAX69/sJLRmuYalBo7tL9q';

export class AuthError extends Error {
  constructor(
    message: string,
    public statusCode: number = 400,
    public code: string = 'AUTH_ERROR',
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

export class DuplicateEmailError extends AuthError {
  constructor(email: string) {
    super(`A user with email "${email}" already exists.`, 409, 'EMAIL_EXISTS');
    this.name = 'DuplicateEmailError';
  }
}

export class InvalidCredentialsError extends AuthError {
  constructor() {
    super('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
    this.name = 'InvalidCredentialsError';
  }
}

export class UnauthorizedError extends AuthError {
  constructor(message = 'Authentication required.') {
    super(message, 401, 'UNAUTHORIZED');
    this.name = 'UnauthorizedError';
  }
}

export class ForbiddenError extends AuthError {
  constructor(message = 'Insufficient permissions.', code = 'FORBIDDEN') {
    super(message, 403, code);
    this.name = 'ForbiddenError';
  }
}

/**
 * Thrown only after the password was verified, so it cannot be used to probe
 * for existing accounts without credentials.
 */
export class AccountSuspendedError extends AuthError {
  constructor() {
    super(
      'Dieses Konto ist gesperrt. Bitte wende dich an die Administration.',
      403,
      'ACCOUNT_SUSPENDED',
    );
    this.name = 'AccountSuspendedError';
  }
}

export class NotFoundError extends AuthError {
  constructor(message = 'Resource not found.') {
    super(message, 404, 'NOT_FOUND');
    this.name = 'NotFoundError';
  }
}

/**
 * Client-safe error description.
 *
 * Never returns database messages, SQL fragments or driver codes. Unknown
 * errors are reported as a generic server error.
 */
export function toPublicError(error: unknown): {
  status: number;
  body: { error: string; message: string };
} {
  if (error instanceof AuthError) {
    return {
      status: error.statusCode,
      body: { error: error.code, message: error.message },
    };
  }

  return {
    status: 500,
    body: {
      error: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred.',
    },
  };
}

/**
 * Guard for integration-test runs. Only loopback hosts and databases whose
 * name ends in `_test` are accepted, so a misconfigured TEST_DATABASE_URL can
 * never point the destructive test setup at a real database.
 */
export function ensureTestDatabase(url: string | undefined = process.env['DATABASE_URL']): void {
  if (!url) {
    throw new Error('Refusing to run: DATABASE_URL is not set.');
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('Refusing to run: DATABASE_URL is not a valid connection URL.');
  }

  const loopbackHosts = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
  if (!loopbackHosts.has(parsed.hostname)) {
    throw new Error(
      `Refusing to run against non-local host "${parsed.hostname}". Only loopback databases are allowed.`,
    );
  }

  const databaseName = parsed.pathname.replace(/^\//, '');
  if (!databaseName.endsWith('_test')) {
    throw new Error(
      `Refusing to run against database "${databaseName}": the name must end in _test.`,
    );
  }
}

/**
 * Log only non-sensitive diagnostics for unexpected failures.
 */
export function logServerError(scope: string, error: unknown): void {
  if (error instanceof AuthError) {
    // Expected, client-facing error: no need to log internals.
    return;
  }

  // Walks the cause chain: a Prisma marker-verification wrapper such as
  // CONTRACT.MARKER_READ_FAILED hides the driver error that actually caused
  // the failure. Only names and codes are logged, never a message.
  console.error(`[${scope}] unexpected failure`, describeErrorChain(error));
}

/**
 * Hash a plain text password with bcryptjs (cost factor 12)
 */
export async function hashPassword(password: string): Promise<string> {
  return bcryptjs.hash(password, BCRYPT_ROUNDS);
}

/**
 * Verify a plain text password against a stored bcrypt hash
 */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  try {
    return await bcryptjs.compare(password, hash);
  } catch {
    return false;
  }
}

/**
 * Generate a cryptographically secure random session token.
 * 32 bytes of CSPRNG output, base64url encoded (43 characters).
 */
export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * Session tokens are persisted as SHA-256 hashes only.
 */
export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Generate a fresh hashed session credential for in-place rotation. The raw
 * token is discarded; rotating the stored hash invalidates server-side reauth
 * bindings without changing the browser's database session id.
 */
export function generateSessionTokenHash(): string {
  return hashSessionToken(generateSessionToken());
}

function isExpired(expiresAt: Temporal.Instant): boolean {
  return Temporal.Instant.compare(expiresAt, Temporal.Now.instant()) <= 0;
}

/**
 * Register a new user in the database.
 *
 * The role is always USER. Registration input is never allowed to choose a
 * role; ADMIN is only reachable through the audited bootstrap / admin flow.
 */
export async function registerUser(
  data: RegisterInput,
  ipAddress?: string,
  userAgent?: string,
) {
  const email = data.email.toLowerCase().trim();

  // 1. Check if user already exists
  const existingUser = await db.orm.public.User.first({ email });
  if (existingUser) {
    throw new DuplicateEmailError(email);
  }

  // 2. Hash password securely
  const passwordHash = await hashPassword(data.password);

  // 3. Insert user into database with default role USER
  let user;
  try {
    user = await db.orm.public.User.create({
      email,
      passwordHash,
      name: data.name ?? null,
      role: 'USER',
    });
  } catch (error) {
    // Handle a race between the existence check and the insert. The unique
    // constraint is authoritative; report it as a duplicate, not a 500.
    const raced = await db.orm.public.User.first({ email });
    if (raced) {
      throw new DuplicateEmailError(email);
    }
    throw error;
  }

  // 4. Record audit log entry
  try {
    await db.orm.public.AuditLog.create({
      userId: user.id,
      action: 'USER_REGISTERED',
      details: null,
      ipAddress: ipAddress ?? null,
      userAgent: userAgent ?? null,
    });
  } catch {
    // Non-critical: failure to log an audit event must not fail registration.
  }

  // 5. Record legal consent if terms and privacy were accepted.
  //    The accepted document version is stored together with the timestamp
  //    (the consent row's `acceptedAt`). When the operator has published a
  //    version in the administration, its id is used; otherwise the built-in
  //    text version is recorded, so an acceptance is never silently dropped.
  if (data.acceptedTerms || data.acceptedPrivacy) {
    try {
      if (data.acceptedTerms) {
        const termsDoc = await getPublishedLegalDocument('NUTZUNGSBEDINGUNGEN');
        await recordLegalConsent({
          userId: user.id,
          documentType: 'NUTZUNGSBEDINGUNGEN',
          documentVersionId: termsDoc?.id ?? BUILTIN_LEGAL_DOCUMENT_IDS.NUTZUNGSBEDINGUNGEN,
          ipAddress: ipAddress ?? null,
          userAgent: userAgent ?? null,
        });
      }
      if (data.acceptedPrivacy) {
        const privacyDoc = await getPublishedLegalDocument('DATENSCHUTZ');
        await recordLegalConsent({
          userId: user.id,
          documentType: 'DATENSCHUTZ',
          documentVersionId: privacyDoc?.id ?? BUILTIN_LEGAL_DOCUMENT_IDS.DATENSCHUTZ,
          ipAddress: ipAddress ?? null,
          userAgent: userAgent ?? null,
        });
      }
    } catch {
      // Non-critical: failure to record consent must not fail registration
    }
  }

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role as Role,
    emailVerified: user.emailVerified,
  };
}

/**
 * Authenticate a user by email and password.
 */
export async function authenticateUser(
  emailInput: string,
  passwordInput: string,
) {
  const email = emailInput.toLowerCase().trim();

  // 1. Look up user by email
  const user = await db.orm.public.User.first({ email });

  if (!user) {
    // Equalise timing so a missing account is not distinguishable by latency.
    await verifyPassword(passwordInput, TIMING_EQUALISATION_HASH);
    throw new InvalidCredentialsError();
  }

  // 2. Verify password
  const isValid = await verifyPassword(passwordInput, user.passwordHash);
  if (!isValid) {
    throw new InvalidCredentialsError();
  }

  // 2b. Correct credentials are not enough for a suspended account. Without
  // this check a suspension would be bypassed by simply signing in again and
  // receiving a fresh database session.
  if (!isAccountAccessible(user.status, user.suspendedUntil)) {
    throw new AccountSuspendedError();
  }

  // Authentication alone writes no audit row: a USER_LOGIN event must only
  // exist together with the database session it describes. The audit write is
  // part of the session-creation transaction in createDatabaseSession().

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role as Role,
    emailVerified: user.emailVerified,
    credentialFingerprint: credentialFingerprintFor(user.email, user.passwordHash),
  };
}

/**
 * Create a new server-side session in the database.
 *
 * Returns the raw token exactly once; only its SHA-256 hash is stored.
 *
 * With `options.auditLogin`, the USER_LOGIN audit row is inserted in the same
 * transaction as the session. A failed session insert/commit therefore never
 * leaves a success audit behind, and an audit write failure rolls the session
 * back (fail closed) instead of creating an unaudited login.
 */
export async function createDatabaseSession(
  userId: string,
  ipAddress?: string,
  userAgent?: string,
  expectedCredential?: { fingerprint: string },
  options?: { auditLogin?: boolean },
) {
  const token = generateSessionToken();
  const expiresAt = Temporal.Now.instant().add({ hours: 24 * SESSION_MAX_AGE_DAYS });

  // Lock the user row and re-check access in the same transaction that inserts
  // the session. A concurrent suspension or role change therefore serialises
  // against login: a session can never be inserted after the revocation passed
  // its check, and a suspended account cannot obtain a fresh session.
  const session = await db.transaction(async (tx) => {
    const locked = await tx.orm.public.User.where({ id: userId }).forNoKeyUpdate().all();
    const user = locked[0] ?? (await tx.orm.public.User.first({ id: userId }));
    if (!user) {
      throw new UnauthorizedError();
    }
    if (!isAccountAccessible(user.status, user.suspendedUntil)) {
      throw new AccountSuspendedError();
    }
    if (
      expectedCredential &&
      credentialFingerprintFor(user.email, user.passwordHash) !== expectedCredential.fingerprint
    ) {
      // The password was verified against an earlier credential state, for
      // example before an e-mail change or password change committed. Never
      // create a session from a stale authentication decision.
      throw new InvalidCredentialsError();
    }
    const created = await tx.orm.public.Session.create({
      userId,
      token: hashSessionToken(token),
      expiresAt,
      ipAddress: ipAddress ?? null,
      userAgent: userAgent ?? null,
    });
    if (options?.auditLogin) {
      await tx.orm.public.AuditLog.create({
        userId,
        action: 'USER_LOGIN',
        details: null,
        ipAddress: ipAddress ?? null,
        userAgent: userAgent ?? null,
      });
    }
    return created;
  });

  return {
    id: session.id,
    token,
    userId: session.userId,
    expiresAt: session.expiresAt,
  };
}


/**
 * Complete login: verify the password and create the database session. The
 * session insert re-validates the credential state inside the user-row lock,
 * so a concurrent e-mail change or password change either revokes the new
 * session or prevents its creation.
 */
export async function loginWithCredentials(
  email: string,
  password: string,
  meta?: { ipAddress?: string; userAgent?: string },
) {
  const user = await authenticateUser(email, password);
  const session = await createDatabaseSession(
    user.id,
    meta?.ipAddress,
    meta?.userAgent,
    { fingerprint: user.credentialFingerprint },
    { auditLogin: true },
  );
  return { user, session };
}

type SessionRow = {
  id: string;
  userId: string;
  expiresAt: Temporal.Instant;
};

/**
 * Load the user behind a still-valid session, or null when the session is
 * missing, expired or orphaned. Expired rows are removed opportunistically.
 */
async function resolveSession(session: SessionRow | null) {
  if (!session) {
    return null;
  }

  if (isExpired(session.expiresAt)) {
    try {
      await db.orm.public.Session.where({ id: session.id }).delete();
    } catch {
      // Ignore cleanup errors; the session is invalid regardless.
    }
    return null;
  }

  const user = await db.orm.public.User.first({ id: session.userId });
  if (!user) {
    return null;
  }

  // Central gate for every authorization check: a suspended account is never
  // authenticated, even if a stale session row or cookie still exists. An
  // expired temporary suspension becomes accessible again by comparison only.
  if (!isAccountAccessible(user.status, user.suspendedUntil)) {
    return null;
  }

  return {
    session: {
      id: session.id,
      expiresAt: session.expiresAt,
    },
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role as Role,
      emailVerified: user.emailVerified,
    },
  };
}

/**
 * Validate an existing database session token.
 */
export async function validateDatabaseSession(token: string) {
  const session = await db.orm.public.Session.first({ token: hashSessionToken(token) });
  return resolveSession(session as SessionRow | null);
}

/**
 * Validate a session by its opaque row id. Used by the NextAuth glue: the
 * (encrypted, HttpOnly) JWT carries the session id, the database remains the
 * authority for expiry, revocation and the current role.
 */
export async function validateDatabaseSessionById(sessionId: string) {
  const session = await db.orm.public.Session.first({ id: sessionId });
  return resolveSession(session as SessionRow | null);
}

/**
 * Revoke (delete) a session from the database (logout).
 */
export async function revokeDatabaseSession(token: string) {
  const session = await db.orm.public.Session.first({ token: hashSessionToken(token) });
  if (session) {
    await db.orm.public.Session.where({ id: session.id }).delete();
    return true;
  }
  return false;
}

/**
 * Revoke a session by its row id.
 */
export async function revokeDatabaseSessionById(sessionId: string) {
  const session = await db.orm.public.Session.first({ id: sessionId });
  if (session) {
    await db.orm.public.Session.where({ id: session.id }).delete();
    return true;
  }
  return false;
}

/**
 * Role-Based Access Control helper functions.
 *
 * SYSTEM_ADMIN is the highest regular level and satisfies every check that
 * ADMIN satisfies. The rank is the single source of truth for hierarchy, so a
 * new role cannot accidentally become an admin-level role by string equality.
 */

export function assertRole(userRole: Role, requiredRole: Role): void {
  if (!hasRole(userRole, requiredRole)) {
    throw new ForbiddenError(
      `Access denied. Role "${requiredRole}" is required (current: "${userRole}").`,
    );
  }
}

/**
 * Change a user's role. Authorization is resolved from the database, so a
 * forged or stale client payload cannot grant ADMIN.
 *
 * The change and its audit log entry are committed atomically. The last
 * remaining administrator cannot be demoted.
 */
export type RoleChangeInput = {
  actorId: string;
  targetUserId: string;
  newRole: AssignableRole;
  /** Fresh-reauthentication proof bound to the actor's current DB session. */
  reauth?: ReauthProof;
  ipAddress?: string;
  userAgent?: string;
};

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function changeUserRole(
  input: RoleChangeInput,
): Promise<{ id: string; email: string; role: Role; previousRole: Role }> {
  try {
    return await db.transaction((tx) => applyRoleChangeInTransaction(tx, input));
  } catch (error) {
    if (error instanceof ForbiddenError || (error instanceof AuthError && error.code !== 'VALIDATION_ERROR' && error.code !== 'NOT_FOUND')) {
      await recordPrivilegedActionDenied({
        actorId: input.actorId,
        action: 'ROLE_CHANGE_DENIED',
        resourceType: 'user_role',
        requestedAction: 'change_user_role',
        reason: error.code,
        targetId: input.targetUserId,
        extra: { requestedRole: input.newRole },
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      });
    }
    throw error;
  }
}

/**
 * The role change itself, inside a caller-provided transaction.
 *
 * Extracted so a developer-application approval can mark the application AND
 * change the role in one commit. All authorization rules stay in this single
 * place — there is no second role-assignment path.
 */
export type RoleChangeTransactionOptions = {
  /** Already locked privileged rows; the caller must have locked them in this transaction. */
  privilegedUsers?: Awaited<ReturnType<typeof lockPrivilegedUsers>>;
  /** Already resolved actor permissions for the same transaction. */
  actorPermissions?: Awaited<ReturnType<typeof getEffectivePermissionsWithOrm>>;
};

export async function applyRoleChangeInTransaction(
  tx: Transaction,
  input: RoleChangeInput,
  options: RoleChangeTransactionOptions = {},
): Promise<{ id: string; email: string; role: Role; previousRole: Role }> {
  // Every role change first locks all privileged accounts in stable id order.
  // This serialises concurrent changes (including two administrators acting at
  // the same time) and makes the last-admin decision race-free. The actor is
  // always part of this set because no other role may change roles.
  const privileged = options.privilegedUsers ?? (await lockPrivilegedUsers(tx));

  const actor = privileged.find((user) => user.id === input.actorId);
  if (!actor) {
    const exists = await tx.orm.public.User.first({ id: input.actorId });
    if (!exists) {
      throw new UnauthorizedError();
    }
    throw new ForbiddenError('Administrator privileges are required.');
  }

  if (actor.emailVerified === null) {
    throw new ForbiddenError(
      'Administrator actions require a verified e-mail address.',
    );
  }

  // A suspension revokes the actor's sessions. An already running request
  // must not keep acting after the suspension committed.
  if (!isAccountAccessible(actor.status, actor.suspendedUntil)) {
    throw new ForbiddenError('Ein gesperrtes Konto kann keine Rollen ändern.');
  }

  const actorRole = actor.role as Role;
  const actorPermissions =
    options.actorPermissions ??
    (await getEffectivePermissionsWithOrm(tx.orm, {
      id: actor.id,
      role: actorRole,
    }));

  // The target is re-read and locked inside the same transaction. Privileged
  // targets are already locked above; non-privileged targets are locked after
  // the privileged set (lock order: privileged users -> target), so a parallel
  // e-mail change cannot leave this decision based on a stale emailVerified.
  const target = await lockUserTarget(tx, input.targetUserId, privileged);
  if (!target) {
    throw new NotFoundError('User not found.');
  }

  const previousRole = target.role as Role;

  if (input.actorId === input.targetUserId && input.newRole !== previousRole) {
    throw new AuthError(
      'Rollenänderungen am eigenen Konto sind nicht erlaubt. Ein anderes berechtigtes Konto muss die Änderung vornehmen.',
      409,
      SELF_DEMOTION_CODE,
    );
  }

  // Normal role management never grants or removes SYSTEM_ADMIN. The only path
  // that can transfer SYSTEM_ADMIN is the explicit recovery transfer.
  const requestedRole = input.newRole as Role;
  if (previousRole === 'SYSTEM_ADMIN' || requestedRole === 'SYSTEM_ADMIN') {
    throw new ForbiddenError(
      'Systemadministratoren können nur über den Recovery-Weg geändert werden.',
      'SYSTEM_ADMIN_IMMUTABLE',
    );
  }

  // ADMIN may manage only USER and DEVELOPER accounts. Promoting to ADMIN or
  // touching an existing ADMIN is reserved for SYSTEM_ADMIN.
  if (actorRole !== 'SYSTEM_ADMIN') {
    if (previousRole === 'ADMIN') {
      throw new ForbiddenError(
        'Nur ein Systemadministrator darf ein Administrator-Konto ändern.',
        'PRIVILEGED_TARGET',
      );
    }
    if (input.newRole === 'ADMIN') {
      throw new ForbiddenError(
        'Nur ein Systemadministrator darf die Administratorrolle vergeben.',
        'PRIVILEGED_ROLE',
      );
    }
  }

  // A suspended account must not be able to gain capabilities while it is
  // locked out; that would make the suspension ineffective.
  if (!isAccountAccessible(target.status, target.suspendedUntil)) {
    throw new AuthError(
      'Gesperrte Konten können keine Rolle erhalten. Bitte zuerst die Sperre aufheben.',
      409,
      'ACCOUNT_SUSPENDED',
    );
  }

  // Privileged roles are only granted to accounts that proved control of
  // their address. The single narrowly scoped exception remains DEVELOPER.
  const isDeveloperGrant = input.newRole === 'DEVELOPER';
  if (input.newRole !== 'USER' && !isDeveloperGrant && target.emailVerified === null) {
    throw new AuthError(
      'The target account must verify its e-mail address before receiving a privileged role.',
      409,
      'EMAIL_NOT_VERIFIED',
    );
  }

  // Concrete permission check in the service, based on the direction of the
  // change and the actor's current effective permissions from the database.
  const requiredPermission: PermissionKey =
    ROLE_RANK[input.newRole] > ROLE_RANK[previousRole] ? 'roles.assign' : 'roles.revoke';
  if (!hasPermissionKey(actorPermissions, requiredPermission)) {
    throw new ForbiddenError(
      `Für diese Rollenänderung ist die Berechtigung „${requiredPermission}“ erforderlich.`,
      'MISSING_PERMISSION',
    );
  }

  if (previousRole === 'ADMIN' && input.newRole !== 'ADMIN') {
    const remainingActiveAdmins = privileged.filter(
      (user) =>
        user.id !== target.id &&
        user.role === 'ADMIN' &&
        isAccountAccessible(user.status, user.suspendedUntil),
    );
    if (remainingActiveAdmins.length === 0) {
      throw new AuthError(
        'The last administrator cannot be demoted.',
        409,
        LAST_ADMIN_CODE,
      );
    }
  }

  // Fresh reauthentication bound to the actor's current database session.
  // The session row is read inside the transaction; if it was revoked (or the
  // reauth cookie belongs to another session) the change is rejected.
  const reauthSession = input.reauth?.sessionId
    ? await tx.orm.public.Session.first({ id: input.reauth.sessionId })
    : null;
  const reauth = verifyReauthProofAgainstSession(input.reauth, reauthSession, {
    userId: actor.id,
  });
  if (!reauth.valid) {
    throw new ForbiddenError(
      'Für Rollenänderungen ist eine erneute Bestätigung deines Passworts erforderlich.',
      'REAUTH_REQUIRED',
    );
  }

  // A repeated request for the current role is a no-op, but only after the
  // caller proved the permission and a fresh reauthentication above.
  if (previousRole === input.newRole) {
    return {
      id: target.id,
      email: target.email,
      role: previousRole,
      previousRole,
    };
  }

  await tx.orm.public.User.where({ id: target.id }).update({ role: input.newRole });

  // Revoke every database session and every desktop session in the same
  // transaction. Any failure rolls the role change back as well.
  const activeSessions = await tx.orm.public.Session.where({ userId: target.id }).all();
  if (activeSessions.length > 0) {
    await tx.orm.public.Session.where({ userId: target.id }).deleteAll();
  }
  const desktop = await revokeAllDesktopInTransaction(tx, target.id, 'role_changed');

  await tx.orm.public.AuditLog.create({
    userId: input.actorId,
    action: 'ADMIN_ROLE_CHANGED',
    details: JSON.stringify({
      targetUserId: target.id,
      actorRole,
      previousRole,
      newRole: input.newRole,
      sessionsRevoked: activeSessions.length,
      desktopSessionsRevoked: desktop.sessionsRevoked,
      desktopDevicesRevoked: desktop.devicesRevoked,
      reauthVerified: true,
    }),
    ipAddress: input.ipAddress ?? null,
    userAgent: input.userAgent ?? null,
  });

  // Separate record whenever the documented verification exception applied,
  // so the decision is reviewable without parsing the role-change details.
  if (isDeveloperGrant && target.emailVerified === null) {
    await tx.orm.public.AuditLog.create({
      userId: input.actorId,
      action: 'DEVELOPER_GRANTED_UNVERIFIED_EMAIL',
      details: JSON.stringify({
        targetUserId: target.id,
        actorRole,
        reason: 'developer-role-granted-while-email-delivery-is-paused',
      }),
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
    });
  }

  return {
    id: target.id,
    email: target.email,
    role: input.newRole,
    previousRole,
  };
}

/**
 * Number of administrators currently in the database.
 */
export async function countAdmins(): Promise<number> {
  const admins = await db.orm.public.User.where({ role: 'ADMIN' }).all();
  return admins.length;
}

/**
 * Number of SYSTEM_ADMIN accounts. Used by the bootstrap guard and tests.
 */
export async function countSystemAdmins(): Promise<number> {
  const admins = await db.orm.public.User.where({ role: 'SYSTEM_ADMIN' }).all();
  return admins.length;
}

// Manual e-mail verification (delegated to account-service to avoid a circular
// import). All aliases are kept for compatibility with different callers.
async function delegateManualVerification(input: unknown) {
  const mod = await import('./account-service');
  return (mod as { verifyUserEmailManually: (value: unknown) => unknown }).verifyUserEmailManually(input);
}

export const verifyUserEmailManually = delegateManualVerification;
export const manuallyVerifyEmail = delegateManualVerification;
export const manuallyVerifyUserEmail = delegateManualVerification;
export const markEmailVerified = delegateManualVerification;
export const markUserEmailVerified = delegateManualVerification;
export const verifyEmailManually = delegateManualVerification;
export const adminVerifyEmail = delegateManualVerification;
export const adminVerifyUserEmail = delegateManualVerification;
export const manualEmailVerification = delegateManualVerification;
