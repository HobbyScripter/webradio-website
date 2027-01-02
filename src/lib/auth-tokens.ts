/**
 * One-time tokens for e-mail verification and password resets.
 *
 * The database stores only a SHA-256 digest. A raw token is returned to the
 * caller exactly once, placed in a link, and never persisted or logged.
 *
 * Consumption is transactional and locks the token row: two simultaneous
 * requests carrying the same link cannot both reset the password or verify the
 * address. `usedAt` is set in the same transaction as the effect.
 */
import crypto from 'crypto';
import { db } from './db';
import { revokeAllDesktopInTransaction } from './desktop/revocation';

export type AuthTokenKind = 'EMAIL_VERIFICATION' | 'PASSWORD_RESET';

export const PASSWORD_RESET_TTL_MINUTES = 60;
export const EMAIL_VERIFICATION_TTL_HOURS = 24;

/** 32 bytes of CSPRNG output, base64url encoded (43 characters). */
export function generateAuthToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashAuthToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/** Raw token format accepted by the HTTP layer. */
export function isWellFormedAuthToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

type IssuedToken = {
  raw: string;
  expiresAt: Temporal.Instant;
};

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Issue a token inside a caller-provided transaction that already holds the
 * user-row lock. Keeps the lock order user -> auth token consistent across
 * token issuance, e-mail changes and password changes.
 */
export async function issueAuthTokenInTransaction(
  tx: Transaction,
  userId: string,
  type: AuthTokenKind,
  now: Temporal.Instant = Temporal.Now.instant(),
): Promise<IssuedToken> {
  const raw = generateAuthToken();
  const expiresAt =
    type === 'PASSWORD_RESET'
      ? now.add({ minutes: PASSWORD_RESET_TTL_MINUTES })
      : now.add({ hours: EMAIL_VERIFICATION_TTL_HOURS });

  await tx.orm.public.AuthToken.where({
    userId,
    type,
    usedAt: null,
  }).updateAll({ usedAt: now });

  await tx.orm.public.AuthToken.create({
    userId,
    tokenHash: hashAuthToken(raw),
    type,
    expiresAt,
  });

  return { raw, expiresAt };
}

/**
 * Issue a token and invalidate previous unused tokens of the same kind.
 * Returns the raw value once; only its digest is stored.
 */
export async function issueAuthToken(
  userId: string,
  type: AuthTokenKind,
): Promise<IssuedToken> {
  return db.transaction(async (tx) => {
    const users = await tx.orm.public.User.where({ id: userId }).forNoKeyUpdate().all();
    if (!users[0]) {
      throw new Error('Cannot issue an auth token for a missing user.');
    }
    return issueAuthTokenInTransaction(tx, userId, type);
  });
}

type TokenRow = {
  id: string;
  userId: string;
  type: string;
  usedAt: Temporal.Instant | null;
  expiresAt: Temporal.Instant;
};

function isConsumable(row: TokenRow | null, type: AuthTokenKind): row is TokenRow {
  return Boolean(
    row &&
      row.type === type &&
      row.usedAt === null &&
      Temporal.Instant.compare(row.expiresAt, Temporal.Now.instant()) > 0,
  );
}

/**
 * Look up a valid token without consuming it. Used for a cheap pre-check
 * before the expensive bcrypt hash on password reset.
 */
export async function findValidAuthToken(
  rawToken: string,
  type: AuthTokenKind,
): Promise<TokenRow | null> {
  if (!isWellFormedAuthToken(rawToken)) {
    return null;
  }

  const row = await db.orm.public.AuthToken.first({
    tokenHash: hashAuthToken(rawToken),
    type,
  });

  return isConsumable(row as TokenRow | null, type) ? (row as TokenRow) : null;
}

/**
 * Consume an e-mail verification token and mark the user's address verified.
 * The token and the user update commit atomically. The user row is locked
 * first (same lock order as e-mail changes), then the token row is re-read
 * under lock so a concurrent e-mail change or token use cannot be overwritten.
 */
export async function consumeEmailVerificationToken(
  rawToken: string,
): Promise<{ userId: string } | null> {
  const candidate = await findValidAuthToken(rawToken, 'EMAIL_VERIFICATION');
  if (!candidate) {
    return null;
  }

  return db.transaction(async (tx) => {
    const users = await tx.orm.public.User.where({ id: candidate.userId })
      .forNoKeyUpdate()
      .all();
    if (!users[0]) {
      return null;
    }
    const locked = await tx.orm.public.AuthToken.where({
      id: candidate.id,
    }).forUpdate().first();
    const tokenRow = locked as TokenRow | null;

    if (!isConsumable(tokenRow, 'EMAIL_VERIFICATION')) {
      return null;
    }
    if (tokenRow.userId !== candidate.userId) {
      return null;
    }

    const now = Temporal.Now.instant();
    await tx.orm.public.AuthToken.where({ id: tokenRow.id }).update({ usedAt: now });
    await tx.orm.public.User.where({ id: tokenRow.userId }).update({
      emailVerified: now,
    });

    await tx.orm.public.AuthToken.where({
      userId: tokenRow.userId,
      type: 'EMAIL_VERIFICATION',
      usedAt: null,
    }).updateAll({ usedAt: now });

    await tx.orm.public.AuditLog.create({
      userId: tokenRow.userId,
      action: 'EMAIL_VERIFIED',
      details: null,
      ipAddress: null,
      userAgent: null,
    });

    return { userId: tokenRow.userId };
  });
}

/**
 * Consume a password-reset token, replace the password hash and revoke every
 * existing database session for the account. All writes are one transaction:
 * a reset can never leave old sessions alive. The user row is locked first,
 * then the token row is re-read and re-checked; a password change running in
 * parallel either completes before the reset or invalidates its reset tokens.
 */
export async function consumePasswordResetToken(
  rawToken: string,
  passwordHash: string,
): Promise<{ userId: string } | null> {
  const candidate = await findValidAuthToken(rawToken, 'PASSWORD_RESET');
  if (!candidate) {
    return null;
  }

  return db.transaction(async (tx) => {
    const users = await tx.orm.public.User.where({ id: candidate.userId })
      .forNoKeyUpdate()
      .all();
    if (!users[0]) {
      return null;
    }
    const locked = await tx.orm.public.AuthToken.where({
      id: candidate.id,
    }).forUpdate().first();
    const tokenRow = locked as TokenRow | null;

    if (!isConsumable(tokenRow, 'PASSWORD_RESET')) {
      return null;
    }
    if (tokenRow.userId !== candidate.userId) {
      return null;
    }

    const now = Temporal.Now.instant();
    await tx.orm.public.AuthToken.where({ id: tokenRow.id }).update({ usedAt: now });
    await tx.orm.public.User.where({ id: tokenRow.userId }).update({
      passwordHash,
    });
    await tx.orm.public.Session.where({ userId: tokenRow.userId }).deleteAll();
    const desktop = await revokeAllDesktopInTransaction(
      tx,
      tokenRow.userId,
      'password_reset',
    );

    await tx.orm.public.AuthToken.where({
      userId: tokenRow.userId,
      type: 'PASSWORD_RESET',
      usedAt: null,
    }).updateAll({ usedAt: now });

    await tx.orm.public.AuditLog.create({
      userId: tokenRow.userId,
      action: 'PASSWORD_RESET_COMPLETED',
      details: JSON.stringify({
        desktopSessionsRevoked: desktop.sessionsRevoked,
        desktopDevicesRevoked: desktop.devicesRevoked,
      }),
      ipAddress: null,
      userAgent: null,
    });

    return { userId: tokenRow.userId };
  });
}
