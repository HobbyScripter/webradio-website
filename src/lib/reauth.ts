/**
 * Reusable fresh-reauthentication proof for sensitive account actions.
 *
 * The proof is a short-lived HMAC-signed, HttpOnly cookie bound to the current
 * database session, user and a server-side session binding. The binding is
 * derived from the current database session credential hash, which is rotated
 * on password change and every web-session revocation. A copied cookie therefore
 * stops working on the server even before it expires. No token is ever exposed
 * to the renderer or stored in browser storage. The verification function is
 * pure so the expiry, tamper and binding cases can be tested without HTTP.
 *
 * Phase 7 can extend the proof's `authLevel` to `mfa` inside this module
 * without creating a second step-up mechanism.
 */
import crypto from 'crypto';
import { cookies, headers } from 'next/headers';
import { db } from './db';

export const REAUTH_COOKIE_NAME = 'webradio-reauth';
export const REAUTH_TTL_SECONDS = 10 * 60;

export type ReauthAuthLevel = 'password' | 'mfa';

export type ReauthPayload = {
  v: 2;
  sid: string;
  uid: string;
  sb: string;
  lvl: ReauthAuthLevel;
  iat: number;
  exp: number;
};

export type ReauthVerification =
  | { valid: true; payload: ReauthPayload }
  | {
      valid: false;
      reason:
        | 'missing'
        | 'malformed'
        | 'bad_signature'
        | 'expired'
        | 'session_mismatch'
        | 'session_binding_mismatch'
        | 'auth_level';
    };

/** Raw reauth proof supplied by an HTTP route or server action. */
export type ReauthProof = {
  sessionId?: string | null;
  token?: string | null;
};

function getReauthSecret(): string {
  const secret = process.env['NEXTAUTH_SECRET']?.trim();
  if (secret) {
    return secret;
  }
  if (process.env['NODE_ENV'] === 'production') {
    throw new Error('NEXTAUTH_SECRET must be set for reauthentication proofs.');
  }
  return 'webradio-development-reauth-secret-not-for-production';
}

function signPayload(encodedPayload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(encodedPayload, 'utf8').digest('base64url');
}

function constantTimeEqualString(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

/**
 * Derive the server-side session binding from the stored session credential
 * hash. The raw session token is never persisted, and rotating the stored hash
 * (password change, logout-other-sessions, single-session revocation) makes
 * every previously issued reauth proof invalid.
 */
export function computeReauthSessionBinding(
  sessionTokenHash: string,
  options: { secret?: string } = {},
): string {
  if (typeof sessionTokenHash !== 'string' || sessionTokenHash.length === 0) {
    throw new Error('Session token hash is required for a reauthentication proof.');
  }
  return crypto
    .createHmac('sha256', options.secret ?? getReauthSecret())
    .update(`reauth-session-binding:${sessionTokenHash}`, 'utf8')
    .digest('base64url');
}

export function createReauthToken(
  input: {
    sessionId: string;
    userId: string;
    sessionBinding: string;
    authLevel?: ReauthAuthLevel;
  },
  options: { nowMs?: number; secret?: string; ttlSeconds?: number } = {},
): { token: string; payload: ReauthPayload } {
  if (typeof input.sessionBinding !== 'string' || input.sessionBinding.length === 0) {
    throw new Error('A session binding is required for a reauthentication proof.');
  }
  const nowSeconds = Math.floor((options.nowMs ?? Date.now()) / 1000);
  const ttlSeconds = options.ttlSeconds ?? REAUTH_TTL_SECONDS;
  const payload: ReauthPayload = {
    v: 2,
    sid: input.sessionId,
    uid: input.userId,
    sb: input.sessionBinding,
    lvl: input.authLevel ?? 'password',
    iat: nowSeconds,
    exp: nowSeconds + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = signPayload(encoded, options.secret ?? getReauthSecret());
  return { token: `v2.${encoded}.${signature}`, payload };
}

export function verifyReauthToken(
  token: string | undefined | null,
  expected: { sessionId: string; userId: string; sessionBinding: string },
  options: { nowMs?: number; secret?: string; requiredAuthLevel?: ReauthAuthLevel } = {},
): ReauthVerification {
  if (!token) {
    return { valid: false, reason: 'missing' };
  }
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v2') {
    return { valid: false, reason: 'malformed' };
  }
  const [, encoded, signature] = parts;
  if (!encoded || !signature) {
    return { valid: false, reason: 'malformed' };
  }

  const expectedSignature = signPayload(encoded, options.secret ?? getReauthSecret());
  if (!constantTimeEqualString(signature, expectedSignature)) {
    return { valid: false, reason: 'bad_signature' };
  }

  let payload: ReauthPayload;
  try {
    payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as ReauthPayload;
  } catch {
    return { valid: false, reason: 'malformed' };
  }

  if (
    !payload ||
    payload.v !== 2 ||
    typeof payload.sid !== 'string' ||
    typeof payload.uid !== 'string' ||
    typeof payload.sb !== 'string' ||
    payload.sb.length === 0 ||
    typeof payload.iat !== 'number' ||
    typeof payload.exp !== 'number' ||
    (payload.lvl !== 'password' && payload.lvl !== 'mfa')
  ) {
    return { valid: false, reason: 'malformed' };
  }

  const nowSeconds = Math.floor((options.nowMs ?? Date.now()) / 1000);
  if (payload.exp <= nowSeconds || payload.iat > nowSeconds + 60) {
    return { valid: false, reason: 'expired' };
  }
  if (payload.sid !== expected.sessionId || payload.uid !== expected.userId) {
    return { valid: false, reason: 'session_mismatch' };
  }
  if (!constantTimeEqualString(payload.sb, expected.sessionBinding)) {
    return { valid: false, reason: 'session_binding_mismatch' };
  }
  const required = options.requiredAuthLevel ?? 'password';
  if (required === 'mfa' && payload.lvl !== 'mfa') {
    return { valid: false, reason: 'auth_level' };
  }
  return { valid: true, payload };
}

function runtimeEnv(name: string): string | undefined {
  const env = process.env as unknown as Record<string, string | undefined>;
  return env[name];
}

export function isSecureReauthCookieConfig(input: {
  nextAuthUrl?: string;
  nodeEnv?: string;
  forwardedProto?: string | null;
}): boolean {
  if ((input.nextAuthUrl ?? '').trim().startsWith('https://')) {
    return true;
  }
  // Production deployments must never fall back to an insecure cookie when
  // NEXTAUTH_URL is stale or missing.
  if (input.nodeEnv === 'production') {
    return true;
  }
  return input.forwardedProto?.split(',')[0]?.trim().toLowerCase() === 'https';
}

async function secureCookie(): Promise<boolean> {
  let forwardedProto: string | null = null;
  try {
    const requestHeaders = await headers();
    forwardedProto = requestHeaders.get('x-forwarded-proto');
  } catch {
    // Outside a request context (unit tests, background jobs).
  }
  return isSecureReauthCookieConfig({
    nextAuthUrl: runtimeEnv('NEXTAUTH_URL'),
    nodeEnv: runtimeEnv('NODE_ENV'),
    forwardedProto,
  });
}

function isCurrentSession(session: {
  userId: string;
  expiresAt: Temporal.Instant;
} | null, expected: { userId: string }): boolean {
  return Boolean(
    session &&
      session.userId === expected.userId &&
      Temporal.Instant.compare(session.expiresAt, Temporal.Now.instant()) > 0,
  );
}

/**
 * Persist a freshly computed reauth proof in the HttpOnly cookie. Used by
 * `issueReauthCookie` and by routes that compute the proof inside their own
 * credential-state-locked transaction.
 */
export async function writeReauthCookieToken(token: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(REAUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: await secureCookie(),
    path: '/',
    maxAge: REAUTH_TTL_SECONDS,
  });
}

export async function issueReauthCookie(input: {
  sessionId: string;
  userId: string;
  authLevel?: ReauthAuthLevel;
}): Promise<{ expiresAt: string }> {
  const session = await db.orm.public.Session.first({ id: input.sessionId });
  if (!session || !isCurrentSession(session, { userId: input.userId })) {
    throw new Error('An active database session is required for a reauthentication proof.');
  }
  const sessionBinding = computeReauthSessionBinding(session.token);
  const { token, payload } = createReauthToken({ ...input, sessionBinding });
  await writeReauthCookieToken(token);
  return { expiresAt: new Date(payload.exp * 1000).toISOString() };
}

export async function clearReauthCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(REAUTH_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: await secureCookie(),
    path: '/',
    maxAge: 0,
    expires: new Date(0),
  });
}

/** Read the reauth cookie from a Request (route handlers). */
export function readReauthTokenFromRequest(request: Request): string | null {
  const cookieHeader = request.headers.get('cookie');
  if (!cookieHeader) {
    return null;
  }
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) {
      continue;
    }
    if (part.slice(0, separator).trim() !== REAUTH_COOKIE_NAME) {
      continue;
    }
    const raw = part.slice(separator + 1).trim();
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return null;
}

/** Read the reauth cookie in a server action / server component context. */
export async function getReauthTokenFromCookies(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(REAUTH_COOKIE_NAME)?.value ?? null;
}

function verifyProofAgainstSession(
  token: string | null | undefined,
  session: { userId: string; token: string; expiresAt: Temporal.Instant } | null,
  expected: { sessionId: string; userId: string },
  options: { requiredAuthLevel?: ReauthAuthLevel } = {},
): ReauthVerification {
  if (!token) {
    return { valid: false, reason: 'missing' };
  }
  if (!session || !isCurrentSession(session, { userId: expected.userId })) {
    return { valid: false, reason: 'session_mismatch' };
  }
  return verifyReauthToken(
    token,
    {
      sessionId: expected.sessionId,
      userId: expected.userId,
      sessionBinding: computeReauthSessionBinding(session.token),
    },
    { requiredAuthLevel: options.requiredAuthLevel },
  );
}

/**
 * Verify a raw reauth proof against a session row loaded by the caller. Used
 * inside service transactions so a concurrent revocation rolls the whole
 * critical change back.
 */
export function verifyReauthProofAgainstSession(
  proof: ReauthProof | null | undefined,
  session: { id: string; userId: string; token: string; expiresAt: Temporal.Instant } | null,
  expected: { userId: string },
  options: { requiredAuthLevel?: ReauthAuthLevel } = {},
): ReauthVerification {
  const proofSessionId = proof?.sessionId ?? '';
  if (!proofSessionId) {
    return { valid: false, reason: 'missing' };
  }
  // The proof must name the locked session row itself, not an arbitrary id
  // supplied alongside it.
  if (!session || proofSessionId !== session.id) {
    return { valid: false, reason: 'session_mismatch' };
  }
  return verifyProofAgainstSession(
    proof?.token,
    session,
    { sessionId: session.id, userId: expected.userId },
    options,
  );
}

/** Verify a raw reauth proof against the current database session. */
export async function verifyReauthProofForSession(
  token: string | null | undefined,
  expected: { sessionId: string; userId: string; requiredAuthLevel?: ReauthAuthLevel },
): Promise<ReauthVerification> {
  if (!token) {
    return { valid: false, reason: 'missing' };
  }
  const session = await db.orm.public.Session.first({ id: expected.sessionId });
  return verifyProofAgainstSession(token, session, expected, {
    requiredAuthLevel: expected.requiredAuthLevel,
  });
}

export async function getReauthVerification(expected: {
  sessionId: string;
  userId: string;
  requiredAuthLevel?: ReauthAuthLevel;
}): Promise<ReauthVerification> {
  const cookieStore = await cookies();
  const token = cookieStore.get(REAUTH_COOKIE_NAME)?.value;
  return verifyReauthProofForSession(token, expected);
}
