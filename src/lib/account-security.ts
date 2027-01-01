/**
 * Account credential-change security helpers.
 *
 * Security-relevant account mutations (password, e-mail, session revocation,
 * reauth, desktop device revocation) capture the credential state they are
 * based on before doing expensive work such as bcrypt. The write transaction
 * then locks the user row with `FOR NO KEY UPDATE`, locks the current session
 * row, and re-validates both the session and the credential fingerprint before
 * any write. A parallel request that already changed the password/e-mail or
 * revoked the session therefore makes the stale request fail instead of
 * overwriting the newer state.
 *
 * Lock order: user row first, then session rows (and later token/desktop rows).
 * This is the same order used by login session creation, e-mail/password
 * changes, session revocation and desktop revocation, so those paths serialise
 * per account without a global lock and without lock cycles.
 */
import 'temporal-polyfill/global';
import { db } from './db';
import { AuthError } from './auth-service';
import { isAccountAccessible } from './roles';
import { credentialFingerprintFor } from './credential-fingerprint';

type Database = typeof db;
type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
type UserRow = Awaited<ReturnType<Database['orm']['public']['User']['all']>>[number];
type SessionRow = Awaited<ReturnType<Database['orm']['public']['Session']['all']>>[number];

export type AccountSecuritySnapshot = {
  userId: string;
  sessionId: string;
  credentialFingerprint: string;
  sessionTokenHash: string;
};

export type AccountSecurityContext = {
  user: UserRow;
  snapshot: AccountSecuritySnapshot;
};

function sessionIsActive(session: { expiresAt: Temporal.Instant }): boolean {
  return Temporal.Instant.compare(session.expiresAt, Temporal.Now.instant()) > 0;
}

/**
 * Load the user and current session and capture the credential state the
 * caller is about to rely on. Returns null when the session is missing,
 * expired, belongs to another user or the account is not accessible.
 */
export async function loadAccountSecuritySnapshot(
  userId: string,
  sessionId: string,
): Promise<AccountSecurityContext | null> {
  const user = await db.orm.public.User.first({ id: userId });
  if (!user) {
    return null;
  }
  if (!isAccountAccessible(user.status, user.suspendedUntil)) {
    return null;
  }
  const session = await db.orm.public.Session.first({ id: sessionId });
  if (!session || session.userId !== user.id || !sessionIsActive(session)) {
    return null;
  }
  return {
    user,
    snapshot: {
      userId: user.id,
      sessionId: session.id,
      credentialFingerprint: credentialFingerprintFor(user.email, user.passwordHash),
      sessionTokenHash: session.token,
    },
  };
}

/**
 * Lock the account and re-validate a previously captured authentication state
 * inside the caller's write transaction. Throws an AuthError on any mismatch;
 * callers must not continue with writes after this function rejects.
 */
export async function lockAndRevalidateAccountState(
  tx: Transaction,
  snapshot: AccountSecuritySnapshot,
): Promise<{ user: UserRow; session: SessionRow }> {
  const users = await tx.orm.public.User.where({ id: snapshot.userId })
    .forNoKeyUpdate()
    .all();
  const user = users[0];
  if (!user) {
    throw new AuthError('Anmeldung erforderlich.', 401, 'UNAUTHORIZED');
  }
  if (!isAccountAccessible(user.status, user.suspendedUntil)) {
    throw new AuthError(
      'Deine Sitzung ist nicht mehr gültig. Bitte melde dich erneut an.',
      401,
      'SESSION_INVALIDATED',
    );
  }

  const session = await tx.orm.public.Session.where({ id: snapshot.sessionId })
    .forUpdate()
    .first();
  if (!session || session.userId !== user.id || !sessionIsActive(session)) {
    throw new AuthError(
      'Deine Sitzung ist nicht mehr gültig. Bitte melde dich erneut an.',
      401,
      'SESSION_INVALIDATED',
    );
  }

  if (
    session.token !== snapshot.sessionTokenHash ||
    credentialFingerprintFor(user.email, user.passwordHash) !== snapshot.credentialFingerprint
  ) {
    throw new AuthError(
      'Dein Konto wurde zwischenzeitlich geändert. Bitte lade die Seite neu und versuche es erneut.',
      409,
      'ACCOUNT_STATE_CHANGED',
    );
  }

  return { user, session };
}
