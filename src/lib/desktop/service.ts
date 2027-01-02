/**
 * Server-side desktop account-linking service.
 *
 * All token, code, state and PKCE decisions are enforced here and in
 * `validation.ts`. Only SHA-256 hashes of opaque codes/tokens are persisted.
 * Audit details never contain tokens, codes, verifiers, state values, passwords
 * or hashes.
 */
import crypto from 'crypto';
import { and, or } from '@prisma/orm-postgres/orm-client';
import { db } from '@/lib/db';
import { AuthError, logServerError } from '@/lib/auth-service';
import { isAccountAccessible } from '@/lib/roles';
import {
  loadAccountSecuritySnapshot,
  lockAndRevalidateAccountState,
} from '@/lib/account-security';
import { verifyReauthProofAgainstSession, type ReauthProof } from '@/lib/reauth';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  AUTH_CODE_TTL_SECONDS,
  AUTH_REQUEST_TTL_MINUTES,
  MAX_ACTIVE_DEVICES,
  REFRESH_ABSOLUTE_DAYS,
  REFRESH_IDLE_DAYS,
  buildLoopbackCallbackUrl,
  constantTimeHexEqual,
  generateAuthorizationCode,
  generateDesktopToken,
  hashDesktopToken,
  isAllowedDesktopScope,
  isValidAuthorizationCode,
  isValidLoopbackRedirectUri,
  isVersionOlderThan,
  parseDesktopToken,
  sanitizeAppVersion,
  sanitizeDeviceName,
  sanitizePlatform,
  sha256Hex,
  toIso,
  verifyPkceS256,
} from '@/lib/desktop/validation';
import { evaluateDesktopStepUp, getDesktopMfaRequirement } from '@/lib/desktop/step-up';
import {
  revokeAllDesktopForUser,
  revokeAllDesktopInTransaction,
} from '@/lib/desktop/revocation';
import type { DesktopRevocationReason, DesktopTx } from '@/lib/desktop/revocation';

type AuditMeta = { ipAddress?: string | null; userAgent?: string | null };

export class DesktopOAuthError extends Error {
  constructor(
    public readonly error: string,
    public readonly reason: string,
    public readonly status: number = 400,
  ) {
    super(error);
    this.name = 'DesktopOAuthError';
  }
}

async function audit(
  userId: string | null,
  action: string,
  details: Record<string, unknown> | null,
  meta: AuditMeta = {},
): Promise<void> {
  try {
    await db.orm.public.AuditLog.create({
      userId,
      action,
      details: details ? JSON.stringify(details) : null,
      ipAddress: meta.ipAddress ?? null,
      userAgent: meta.userAgent ?? null,
    });
  } catch (error) {
    logServerError('desktop:audit', error);
  }
}

export async function recordDesktopRejected(
  userId: string | null,
  details: Record<string, unknown>,
  meta: AuditMeta = {},
): Promise<void> {
  await audit(userId, 'DESKTOP_LINK_REJECTED', { ...details, result: 'rejected' }, meta);
}

function isExpired(value: Temporal.Instant | null | undefined, now: Temporal.Instant): boolean {
  return !value || Temporal.Instant.compare(value, now) <= 0;
}

function desktopClientIsUsable(client: { isActive: boolean; allowedScopes: readonly string[] }): boolean {
  return Boolean(client.isActive);
}

async function resolveClientForOAuth(clientId: string, appVersion?: string | null) {
  const client = await db.orm.public.DesktopClient.first({ clientId });
  if (!client) {
    throw new DesktopOAuthError('invalid_client', 'invalid_client', 401);
  }
  if (!desktopClientIsUsable(client)) {
    throw new DesktopOAuthError('feature_disabled', 'feature_disabled', 503);
  }
  if (client.minAppVersion && isVersionOlderThan(appVersion ?? null, client.minAppVersion)) {
    throw new DesktopOAuthError('unsupported_client_version', 'unsupported_client_version', 426);
  }
  if (!client.allowedScopes.includes('account:read') || client.allowedScopes.length !== 1) {
    throw new DesktopOAuthError('invalid_client', 'invalid_client', 401);
  }
  return client;
}

export async function getActiveDesktopClientForAuthorize(
  clientId: string,
  scope: string,
  appVersion?: string | null,
) {
  const client = await db.orm.public.DesktopClient.first({ clientId });
  if (!client || !client.isActive) {
    throw new AuthError('Diese Desktop-Anwendung ist nicht verfügbar.', 503, 'feature_disabled');
  }
  if (client.minAppVersion && isVersionOlderThan(appVersion ?? null, client.minAppVersion)) {
    throw new AuthError(
      'Diese Desktop-App-Version wird nicht mehr unterstützt.',
      426,
      'unsupported_client_version',
    );
  }
  if (!client.allowedScopes.includes(scope) || !isAllowedDesktopScope(scope)) {
    throw new AuthError('Der angeforderte Berechtigungsumfang ist ungültig.', 400, 'invalid_scope');
  }
  return client;
}

export async function createDesktopAuthRequest(input: {
  userId: string;
  webSessionId: string;
  clientId: string;
  redirectUri: string;
  scope: string;
  state: string;
  codeChallenge: string;
  deviceName: string;
  platform: string | null;
  appVersion: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}) {
  const appVersion = sanitizeAppVersion(input.appVersion);
  await getActiveDesktopClientForAuthorize(input.clientId, input.scope, appVersion);
  if (!isValidLoopbackRedirectUri(input.redirectUri)) {
    throw new AuthError('Die Rückleitungsadresse ist ungültig.', 400, 'invalid_redirect_uri');
  }

  const now = Temporal.Now.instant();
  const deviceName = sanitizeDeviceName(input.deviceName);
  const platform = sanitizePlatform(input.platform);
  const request = await db.orm.public.DesktopAuthRequest.create({
    clientId: input.clientId,
    userId: input.userId,
    webSessionId: input.webSessionId,
    stateHash: sha256Hex(input.state),
    redirectUri: input.redirectUri,
    scope: input.scope,
    codeChallenge: input.codeChallenge,
    codeChallengeMethod: 'S256',
    deviceName,
    platform,
    appVersion,
    expiresAt: now.add({ minutes: AUTH_REQUEST_TTL_MINUTES }),
  });

  await audit(
    input.userId,
    'DESKTOP_LINK_REQUESTED',
    {
      requestId: request.id,
      clientId: input.clientId,
      deviceName,
      platform,
      appVersion,
      result: 'requested',
    },
    { ipAddress: input.ipAddress, userAgent: input.userAgent },
  );

  return request;
}

type DecisionOutcome =
  | { ok: true; redirectUrl: string }
  | { ok: false; status: number; code: string; message: string; reason: string };

async function countActiveDevicesInTx(
  tx: DesktopTx,
  userId: string,
  now: Temporal.Instant,
): Promise<number> {
  const [devices, sessions] = await Promise.all([
    tx.orm.public.DesktopDevice.where({ userId }).all(),
    tx.orm.public.DesktopSession.where({ userId }).all(),
  ]);
  const activeDeviceIds = new Set(
    sessions
      .filter(
        (session) =>
          session.revokedAt === null &&
          !isExpired(session.idleExpiresAt, now) &&
          !isExpired(session.absoluteExpiresAt, now),
      )
      .map((session) => session.deviceId),
  );
  return devices.filter(
    (device) => device.revokedAt === null && activeDeviceIds.has(device.id),
  ).length;
}

export async function decideDesktopAuthRequest(input: {
  requestId: string;
  state: string;
  decision: 'approve' | 'deny';
  userId: string;
  webSessionId: string;
  /** Raw reauthentication proof; verified inside the transaction for approve. */
  reauth?: ReauthProof | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<{ redirectUrl: string }> {
  let rejectionReason: string | null = null;
  let requestClientId: string | null = null;

  const outcome = await db.transaction<DecisionOutcome>(async (tx) => {
    // Lock the account first (consistent lock order with revocation and code exchange).
    const lockedUsers = await tx.orm.public.User.where({ id: input.userId })
      .forNoKeyUpdate()
      .all();
    const lockedUser = lockedUsers[0] ?? null;
    if (!lockedUser || !isAccountAccessible(lockedUser.status, lockedUser.suspendedUntil)) {
      rejectionReason = 'account_unavailable';
      return {
        ok: false,
        status: 401,
        code: 'UNAUTHORIZED',
        message: 'Anmeldung erforderlich.',
        reason: 'account_unavailable',
      };
    }

    // Lock the approving browser session second (user -> session -> request)
    // and verify it still exists for this user. A stale approval request cannot
    // act after the session was revoked or the password/e-mail changed.
    const webSession = await tx.orm.public.Session.where({ id: input.webSessionId })
      .forUpdate()
      .first();
    const now = Temporal.Now.instant();
    if (
      !webSession ||
      webSession.userId !== input.userId ||
      Temporal.Instant.compare(webSession.expiresAt, now) <= 0
    ) {
      rejectionReason = 'session_invalidated';
      return {
        ok: false,
        status: 401,
        code: 'SESSION_INVALIDATED',
        message: 'Deine Sitzung ist nicht mehr gültig. Bitte melde dich erneut an.',
        reason: 'session_invalidated',
      };
    }

    const row = await tx.orm.public.DesktopAuthRequest.where({ id: input.requestId })
      .forUpdate()
      .first();

    if (!row || row.userId !== input.userId || row.webSessionId !== input.webSessionId) {
      rejectionReason = 'request_not_found_or_foreign';
      return {
        ok: false,
        status: 404,
        code: 'desktop_request_not_found',
        message: 'Die Verknüpfungsanfrage wurde nicht gefunden.',
        reason: 'request_not_found_or_foreign',
      };
    }
    requestClientId = row.clientId;

    if (!constantTimeHexEqual(sha256Hex(input.state ?? ''), row.stateHash)) {
      rejectionReason = 'state_mismatch';
      return {
        ok: false,
        status: 400,
        code: 'invalid_state',
        message: 'Die Verknüpfungsanfrage ist ungültig.',
        reason: 'state_mismatch',
      };
    }

    if (row.status !== 'PENDING') {
      rejectionReason = `invalid_status_${row.status.toLowerCase()}`;
      return {
        ok: false,
        status: 400,
        code: row.status === 'EXPIRED' ? 'request_expired' : 'request_already_processed',
        message: 'Diese Verknüpfungsanfrage wurde bereits verarbeitet oder ist abgelaufen.',
        reason: rejectionReason,
      };
    }
    if (isExpired(row.expiresAt, now)) {
      await tx.orm.public.DesktopAuthRequest.where({ id: row.id }).update({ status: 'EXPIRED' });
      rejectionReason = 'request_expired';
      return {
        ok: false,
        status: 400,
        code: 'request_expired',
        message: 'Diese Verknüpfungsanfrage ist abgelaufen. Bitte starte die Verknüpfung erneut.',
        reason: 'request_expired',
      };
    }

    if (input.decision === 'deny') {
      await tx.orm.public.DesktopAuthRequest.where({ id: row.id }).update({ status: 'DENIED' });
      await tx.orm.public.AuditLog.create({
        userId: input.userId,
        action: 'DESKTOP_LINK_DENIED',
        details: JSON.stringify({
          requestId: row.id,
          clientId: row.clientId,
          deviceName: row.deviceName,
          platform: row.platform,
          result: 'denied',
        }),
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      });
      return {
        ok: true,
        redirectUrl: buildLoopbackCallbackUrl(row.redirectUri, {
          error: 'access_denied',
          state: input.state,
        }),
      };
    }

    // Verify the raw reauth proof against the locked session row inside this
    // transaction instead of trusting a caller-supplied boolean.
    const reauth = verifyReauthProofAgainstSession(input.reauth, webSession, {
      userId: input.userId,
    });
    const stepUp = await evaluateDesktopStepUp({
      userId: input.userId,
      hasFreshReauth: reauth.valid,
      authLevel: reauth.valid ? reauth.payload.lvl : undefined,
    });
    if (!stepUp.ok) {
      rejectionReason = stepUp.code;
      return {
        ok: false,
        status: 403,
        code: stepUp.code,
        message:
          stepUp.code === 'mfa_required'
            ? 'Für diese Aktion ist eine zusätzliche Bestätigung erforderlich.'
            : 'Bitte bestätige dein Passwort erneut, bevor du die Verknüpfung freigibst.',
        reason: stepUp.code,
      };
    }

    // The account row is already locked above; serialize device-limit checks per account.
    const activeDevices = await countActiveDevicesInTx(tx, input.userId, now);
    if (activeDevices >= MAX_ACTIVE_DEVICES) {
      rejectionReason = 'device_limit_reached';
      return {
        ok: false,
        status: 409,
        code: 'device_limit_reached',
        message: 'Die maximale Anzahl aktiver Desktop-Geräte ist erreicht. Bitte trenne zuerst ein Gerät.',
        reason: 'device_limit_reached',
      };
    }

    const rawCode = generateAuthorizationCode();
    const codeHash = sha256Hex(rawCode);
    await tx.orm.public.DesktopAuthRequest.where({ id: row.id }).update({
      status: 'APPROVED',
      codeHash,
      codeExpiresAt: now.add({ seconds: AUTH_CODE_TTL_SECONDS }),
      approvedAt: now,
    });

    await tx.orm.public.AuditLog.create({
      userId: input.userId,
      action: 'DESKTOP_LINK_APPROVED',
      details: JSON.stringify({
        requestId: row.id,
        clientId: row.clientId,
        deviceName: row.deviceName,
        platform: row.platform,
        appVersion: row.appVersion,
        result: 'approved',
      }),
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
    });

    return {
      ok: true,
      redirectUrl: buildLoopbackCallbackUrl(row.redirectUri, {
        code: rawCode,
        state: input.state,
      }),
    };
  });

  if (!outcome.ok) {
    await recordDesktopRejected(
      input.userId,
      {
        requestId: input.requestId,
        clientId: requestClientId,
        decision: input.decision,
        reason: rejectionReason ?? outcome.reason,
      },
      { ipAddress: input.ipAddress, userAgent: input.userAgent },
    );
    throw new AuthError(outcome.message, outcome.status, outcome.code);
  }

  return { redirectUrl: outcome.redirectUrl };
}

function oauthFailure(error: DesktopOAuthError): never {
  throw error;
}

export async function exchangeDesktopAuthorizationCode(input: {
  code: string;
  clientId: string;
  redirectUri: string;
  codeVerifier: string;
  appVersion?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}) {
  const client = await resolveClientForOAuth(input.clientId, input.appVersion);

  if (
    !isValidAuthorizationCode(input.code) ||
    !isValidLoopbackRedirectUri(input.redirectUri) ||
    typeof input.codeVerifier !== 'string'
  ) {
    oauthFailure(new DesktopOAuthError('invalid_grant', 'invalid_grant', 400));
  }

  const codeHash = sha256Hex(input.code);
  const initial = await db.orm.public.DesktopAuthRequest.first({ codeHash });
  if (!initial) {
    oauthFailure(new DesktopOAuthError('invalid_grant', 'invalid_grant', 400));
  }

  try {
    const result = await db.transaction(async (tx) => {
      const lockedUsers = await tx.orm.public.User.where({ id: initial.userId })
        .forNoKeyUpdate()
        .all();
      const lockedUser = lockedUsers[0] ?? null;
      const row = await tx.orm.public.DesktopAuthRequest.where({ id: initial.id })
        .forUpdate()
        .first();
      const now = Temporal.Now.instant();

      if (
        !row ||
        row.status !== 'APPROVED' ||
        row.codeHash === null ||
        !constantTimeHexEqual(row.codeHash, codeHash) ||
        row.codeConsumedAt !== null ||
        isExpired(row.codeExpiresAt, now)
      ) {
        throw new DesktopOAuthError(
          'invalid_grant',
          row?.codeConsumedAt ? 'code_already_used' : 'invalid_or_expired_code',
          400,
        );
      }
      if (row.clientId !== input.clientId) {
        throw new DesktopOAuthError('invalid_grant', 'client_mismatch', 400);
      }
      if (row.redirectUri !== input.redirectUri) {
        throw new DesktopOAuthError('invalid_grant', 'redirect_mismatch', 400);
      }
      if (!isAllowedDesktopScope(row.scope) || !client.allowedScopes.includes(row.scope)) {
        throw new DesktopOAuthError('invalid_scope', 'invalid_scope', 400);
      }
      if (row.codeChallengeMethod !== 'S256' || !verifyPkceS256(input.codeVerifier, row.codeChallenge)) {
        throw new DesktopOAuthError('invalid_grant', 'pkce_mismatch', 400);
      }

      const user = lockedUser;
      if (!user || row.userId !== user.id) {
        throw new DesktopOAuthError('invalid_grant', 'account_not_found', 400);
      }
      if (!isAccountAccessible(user.status, user.suspendedUntil)) {
        throw new DesktopOAuthError('invalid_grant', 'account_suspended', 403);
      }

      const approvingSession = await tx.orm.public.Session.first({
        id: row.webSessionId,
        userId: user.id,
      });
      if (!approvingSession || isExpired(approvingSession.expiresAt, now)) {
        throw new DesktopOAuthError('invalid_grant', 'approving_session_revoked', 400);
      }

      const mfaPolicy = await getDesktopMfaRequirement(user.id);
      if (mfaPolicy.required) {
        throw new DesktopOAuthError('mfa_required', 'mfa_required', 403);
      }

      const activeDevices = await countActiveDevicesInTx(tx, user.id, now);
      if (activeDevices >= MAX_ACTIVE_DEVICES) {
        throw new DesktopOAuthError('invalid_grant', 'device_limit_reached', 400);
      }

      await tx.orm.public.DesktopAuthRequest.where({ id: row.id }).update({
        status: 'CONSUMED',
        codeConsumedAt: now,
      });

      const device = await tx.orm.public.DesktopDevice.create({
        userId: user.id,
        name: row.deviceName,
        platform: row.platform,
        appVersion: row.appVersion,
        lastSeenAt: now,
      });

      const sessionId = crypto.randomUUID();
      const access = generateDesktopToken('access', sessionId);
      const refresh = generateDesktopToken('refresh', sessionId);
      const accessTokenExpiresAt = now.add({ seconds: ACCESS_TOKEN_TTL_SECONDS });
      const idleExpiresAt = now.add({ hours: REFRESH_IDLE_DAYS * 24 });
      const absoluteExpiresAt = now.add({ hours: REFRESH_ABSOLUTE_DAYS * 24 });

      await tx.orm.public.DesktopSession.create({
        id: sessionId,
        deviceId: device.id,
        userId: user.id,
        clientId: row.clientId,
        accessTokenHash: access.hash,
        accessTokenExpiresAt,
        refreshTokenHash: refresh.hash,
        idleExpiresAt,
        absoluteExpiresAt,
        lastUsedAt: now,
        lastRefreshedAt: now,
      });

      await tx.orm.public.AuditLog.create({
        userId: user.id,
        action: 'DESKTOP_DEVICE_LINKED',
        details: JSON.stringify({
          requestId: row.id,
          deviceId: device.id,
          sessionId,
          clientId: row.clientId,
          deviceName: row.deviceName,
          platform: row.platform,
          appVersion: row.appVersion,
          result: 'linked',
        }),
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      });

      return {
        accessToken: access.raw,
        refreshToken: refresh.raw,
        accessTokenExpiresAt,
        idleExpiresAt,
        absoluteExpiresAt,
        deviceId: device.id,
        sessionId,
        scope: row.scope,
      };
    });

    return result;
  } catch (error) {
    if (error instanceof DesktopOAuthError) {
      await recordDesktopRejected(
        initial.userId,
        {
          requestId: initial.id,
          clientId: input.clientId,
          reason: error.reason,
        },
        { ipAddress: input.ipAddress, userAgent: input.userAgent },
      );
    } else {
      logServerError('desktop:exchange-code', error);
    }
    throw error;
  }
}

export type RotatedDesktopTokens = {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAt: Temporal.Instant;
  idleExpiresAt: Temporal.Instant;
  absoluteExpiresAt: Temporal.Instant;
  sessionId: string;
  deviceId: string;
  scope: string;
};

type RefreshOutcome =
  | { ok: true; tokens: RotatedDesktopTokens }
  | { ok: false; error: string; reason: string; status: number };

function revokedRefreshOutcome(
  revokedReason: string | null,
): Extract<RefreshOutcome, { ok: false }> {
  if (revokedReason === 'account_suspended') {
    return { ok: false, error: 'invalid_grant', reason: 'account_suspended', status: 403 };
  }
  return {
    ok: false,
    error: 'invalid_grant',
    reason: revokedReason === 'expired' ? 'refresh_expired' : 'device_revoked',
    status: 400,
  };
}

export async function rotateDesktopRefreshToken(input: {
  refreshToken: string;
  clientId: string;
  appVersion?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<RotatedDesktopTokens> {
  const client = await resolveClientForOAuth(input.clientId, input.appVersion);
  const parsed = parseDesktopToken(input.refreshToken);
  if (!parsed || parsed.kind !== 'refresh') {
    oauthFailure(new DesktopOAuthError('invalid_grant', 'invalid_refresh_token', 400));
  }

  const presentedHash = hashDesktopToken(input.refreshToken);
  const outcome = await db.transaction<RefreshOutcome>(async (tx) => {
    const session = await tx.orm.public.DesktopSession.where({ id: parsed.sessionId })
      .forUpdate()
      .first();
    if (!session) {
      return { ok: false, error: 'invalid_grant', reason: 'invalid_grant', status: 400 };
    }

    const now = Temporal.Now.instant();
    const matches = constantTimeHexEqual(session.refreshTokenHash, presentedHash);
    if (!matches) {
      if (session.revokedAt !== null) {
        return revokedRefreshOutcome(session.revokedReason);
      }

      // A previously rotated refresh token was presented again. Treat it as
      // reuse and revoke the whole session, committing the revocation + audit.
      await tx.orm.public.DesktopSession.where({ id: session.id }).update({
        revokedAt: now,
        revokedReason: 'refresh_token_reuse',
      });
      await tx.orm.public.DesktopDevice.where({
        id: session.deviceId,
        revokedAt: null,
      }).updateAll({ revokedAt: now, revokedReason: 'refresh_token_reuse' });
      await tx.orm.public.AuditLog.create({
        userId: session.userId,
        action: 'DESKTOP_TOKEN_REUSE_DETECTED',
        details: JSON.stringify({
          sessionId: session.id,
          deviceId: session.deviceId,
          clientId: session.clientId,
          reason: 'refresh_token_reuse',
          result: 'revoked',
        }),
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      });
      return { ok: false, error: 'invalid_grant', reason: 'reuse_detected', status: 400 };
    }

    if (session.revokedAt !== null) {
      return revokedRefreshOutcome(session.revokedReason);
    }
    if (session.clientId !== input.clientId) {
      return { ok: false, error: 'invalid_grant', reason: 'client_mismatch', status: 400 };
    }
    if (isExpired(session.idleExpiresAt, now) || isExpired(session.absoluteExpiresAt, now)) {
      await tx.orm.public.DesktopSession.where({ id: session.id }).update({
        revokedAt: now,
        revokedReason: 'expired',
      });
      return { ok: false, error: 'invalid_grant', reason: 'refresh_expired', status: 400 };
    }

    const device = await tx.orm.public.DesktopDevice.first({ id: session.deviceId });
    if (!device || device.revokedAt !== null) {
      await tx.orm.public.DesktopSession.where({ id: session.id }).update({
        revokedAt: now,
        revokedReason: 'device_revoked',
      });
      return { ok: false, error: 'invalid_grant', reason: 'device_revoked', status: 400 };
    }

    const user = await tx.orm.public.User.first({ id: session.userId });
    if (!user || !isAccountAccessible(user.status, user.suspendedUntil)) {
      await tx.orm.public.DesktopSession.where({ id: session.id }).update({
        revokedAt: now,
        revokedReason: 'account_suspended',
      });
      return { ok: false, error: 'invalid_grant', reason: 'account_suspended', status: 403 };
    }

    const mfaPolicy = await getDesktopMfaRequirement(user.id);
    if (mfaPolicy.required) {
      return { ok: false, error: 'mfa_required', reason: 'mfa_required', status: 403 };
    }

    const access = generateDesktopToken('access', session.id);
    const refresh = generateDesktopToken('refresh', session.id);
    const accessTokenExpiresAt = now.add({ seconds: ACCESS_TOKEN_TTL_SECONDS });
    const idleExpiresAt = now.add({ hours: REFRESH_IDLE_DAYS * 24 });

    await tx.orm.public.DesktopSession.where({ id: session.id }).update({
      accessTokenHash: access.hash,
      accessTokenExpiresAt,
      refreshTokenHash: refresh.hash,
      idleExpiresAt,
      lastRefreshedAt: now,
      lastUsedAt: now,
    });
    await tx.orm.public.DesktopDevice.where({ id: session.deviceId }).update({
      lastSeenAt: now,
      lastRefreshedAt: now,
    });

    return {
      ok: true,
      tokens: {
        accessToken: access.raw,
        refreshToken: refresh.raw,
        accessTokenExpiresAt,
        idleExpiresAt,
        absoluteExpiresAt: session.absoluteExpiresAt,
        sessionId: session.id,
        deviceId: session.deviceId,
        scope: client.allowedScopes[0] ?? 'account:read',
      },
    };
  });

  if (!outcome.ok) {
    throw new DesktopOAuthError(outcome.error, outcome.reason, outcome.status);
  }
  return outcome.tokens;
}

export async function authenticateDesktopAccessToken(
  rawToken: string,
  requiredScope: string = 'account:read',
) {
  const parsed = parseDesktopToken(rawToken);
  if (!parsed || parsed.kind !== 'access') {
    throw new AuthError('Ungültiges Zugriffstoken.', 401, 'invalid_token');
  }

  const session = await db.orm.public.DesktopSession.first({ id: parsed.sessionId });
  if (!session || !constantTimeHexEqual(session.accessTokenHash, hashDesktopToken(rawToken))) {
    throw new AuthError('Ungültiges Zugriffstoken.', 401, 'invalid_token');
  }
  if (session.revokedAt !== null) {
    if (session.revokedReason === 'account_suspended') {
      throw new AuthError('Dieses Konto ist gesperrt.', 403, 'account_suspended');
    }
    throw new AuthError('Dieses Gerät wurde getrennt.', 401, 'device_revoked');
  }
  const now = Temporal.Now.instant();
  if (isExpired(session.accessTokenExpiresAt, now)) {
    throw new AuthError('Das Zugriffstoken ist abgelaufen.', 401, 'token_expired');
  }
  if (isExpired(session.idleExpiresAt, now) || isExpired(session.absoluteExpiresAt, now)) {
    await db.orm.public.DesktopSession.where({ id: session.id }).update({
      revokedAt: now,
      revokedReason: 'expired',
    });
    throw new AuthError('Die Sitzung ist abgelaufen.', 401, 'device_revoked');
  }

  const device = await db.orm.public.DesktopDevice.first({ id: session.deviceId });
  if (!device || device.revokedAt !== null) {
    await db.orm.public.DesktopSession.where({ id: session.id }).update({
      revokedAt: now,
      revokedReason: 'device_revoked',
    });
    throw new AuthError('Dieses Gerät wurde getrennt.', 401, 'device_revoked');
  }

  const user = await db.orm.public.User.first({ id: session.userId });
  if (!user || !isAccountAccessible(user.status, user.suspendedUntil)) {
    await db.orm.public.DesktopSession.where({ id: session.id }).update({
      revokedAt: now,
      revokedReason: 'account_suspended',
    });
    throw new AuthError('Dieses Konto ist gesperrt.', 403, 'account_suspended');
  }

  const client = await db.orm.public.DesktopClient.first({ clientId: session.clientId });
  if (!client || !client.isActive) {
    throw new AuthError('Diese Desktop-Anwendung ist nicht verfügbar.', 503, 'feature_disabled');
  }
  if (!client.allowedScopes.includes(requiredScope)) {
    throw new AuthError('Der Berechtigungsumfang reicht nicht aus.', 403, 'insufficient_scope');
  }

  const mfaPolicy = await getDesktopMfaRequirement(user.id);
  if (mfaPolicy.required) {
    throw new AuthError('Zusätzliche Bestätigung erforderlich.', 403, 'mfa_required');
  }

  await db.orm.public.DesktopSession.where({ id: session.id }).update({ lastUsedAt: now });
  await db.orm.public.DesktopDevice.where({ id: session.deviceId }).update({ lastSeenAt: now });

  return { session, device, user, client, scopes: client.allowedScopes };
}

export async function getDesktopMe(rawToken: string) {
  const auth = await authenticateDesktopAccessToken(rawToken, 'account:read');
  return {
    id: auth.user.id,
    displayName: auth.user.name?.trim() || 'WebRadio-Nutzer',
    role: auth.user.role,
    device: {
      id: auth.device.id,
      name: auth.device.name,
      platform: auth.device.platform,
      appVersion: auth.device.appVersion,
      linkedAt: toIso(auth.device.createdAt),
      lastSeenAt: toIso(auth.device.lastSeenAt),
    },
    scopes: auth.scopes,
    session: {
      linkedAt: toIso(auth.session.createdAt),
      lastUsedAt: toIso(auth.session.lastUsedAt),
      lastRefreshedAt: toIso(auth.session.lastRefreshedAt),
      accessExpiresAt: toIso(auth.session.accessTokenExpiresAt),
      refreshIdleExpiresAt: toIso(auth.session.idleExpiresAt),
      refreshAbsoluteExpiresAt: toIso(auth.session.absoluteExpiresAt),
    },
  };
}

export async function revokeDesktopTokenByValue(
  token: string,
  meta: AuditMeta = {},
): Promise<{ revoked: boolean }> {
  const parsed = parseDesktopToken(token);
  if (!parsed) {
    return { revoked: false };
  }
  const presentedHash = hashDesktopToken(token);
  return db.transaction(async (tx) => {
    const session = await tx.orm.public.DesktopSession.where({ id: parsed.sessionId })
      .forUpdate()
      .first();
    if (!session) {
      return { revoked: false };
    }
    const matches =
      constantTimeHexEqual(session.accessTokenHash, presentedHash) ||
      constantTimeHexEqual(session.refreshTokenHash, presentedHash);
    if (!matches) {
      return { revoked: false };
    }
    if (session.revokedAt !== null) {
      return { revoked: true };
    }

    const now = Temporal.Now.instant();
    await tx.orm.public.DesktopSession.where({ id: session.id }).update({
      revokedAt: now,
      revokedReason: 'client_revoked',
    });
    await tx.orm.public.DesktopDevice.where({
      id: session.deviceId,
      revokedAt: null,
    }).updateAll({ revokedAt: now, revokedReason: 'client_revoked' });
    await tx.orm.public.AuditLog.create({
      userId: session.userId,
      action: 'DESKTOP_DEVICE_REVOKED',
      details: JSON.stringify({
        deviceId: session.deviceId,
        sessionId: session.id,
        clientId: session.clientId,
        reason: 'client_revoked',
        result: 'revoked',
      }),
      ipAddress: meta.ipAddress ?? null,
      userAgent: meta.userAgent ?? null,
    });
    return { revoked: true };
  });
}

export type DesktopDeviceView = {
  id: string;
  name: string;
  platform: string | null;
  appVersion: string | null;
  createdAt: string | null;
  lastSeenAt: string | null;
  lastRefreshedAt: string | null;
  revokedAt: string | null;
  revokedReason: string | null;
  status: 'active' | 'revoked' | 'expired';
  sessions: Array<{
    id: string;
    createdAt: string | null;
    lastUsedAt: string | null;
    revokedAt: string | null;
    revokedReason: string | null;
    status: 'active' | 'revoked' | 'expired';
  }>;
};

export async function listDesktopDevices(userId: string): Promise<DesktopDeviceView[]> {
  // Read-only: cleanup runs exclusively through the cron/schedule endpoints.
  const [devices, sessions] = await Promise.all([
    db.orm.public.DesktopDevice.where({ userId }).all(),
    db.orm.public.DesktopSession.where({ userId }).all(),
  ]);
  const now = Temporal.Now.instant();
  const sessionsByDevice = new Map<string, typeof sessions>();
  for (const session of sessions) {
    const list = sessionsByDevice.get(session.deviceId) ?? [];
    list.push(session);
    sessionsByDevice.set(session.deviceId, list);
  }

  return devices
    .map((device): DesktopDeviceView => {
      const deviceSessions = (sessionsByDevice.get(device.id) ?? []).map((session) => {
        const active =
          session.revokedAt === null &&
          !isExpired(session.idleExpiresAt, now) &&
          !isExpired(session.absoluteExpiresAt, now);
        const status: 'active' | 'revoked' | 'expired' = session.revokedAt
          ? session.revokedReason === 'expired'
            ? 'expired'
            : 'revoked'
          : active
            ? 'active'
            : 'expired';
        return {
          id: session.id,
          createdAt: toIso(session.createdAt),
          lastUsedAt: toIso(session.lastUsedAt ?? session.lastRefreshedAt),
          revokedAt: toIso(session.revokedAt),
          revokedReason: session.revokedReason,
          status,
        };
      });
      const active = deviceSessions.some((session) => session.status === 'active');
      const status: 'active' | 'revoked' | 'expired' = device.revokedAt
        ? device.revokedReason === 'expired'
          ? 'expired'
          : 'revoked'
        : active
          ? 'active'
          : 'expired';
      return {
        id: device.id,
        name: device.name,
        platform: device.platform,
        appVersion: device.appVersion,
        createdAt: toIso(device.createdAt),
        lastSeenAt: toIso(device.lastSeenAt),
        lastRefreshedAt: toIso(device.lastRefreshedAt),
        revokedAt: toIso(device.revokedAt),
        revokedReason: device.revokedReason,
        status,
        sessions: deviceSessions,
      };
    })
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
}

export async function revokeDesktopDevice(input: {
  userId: string;
  deviceId: string;
  webSession: { userId: string; sessionId: string };
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<{ success: true; alreadyRevoked: boolean; sessionsRevoked: number }> {
  if (input.webSession.userId !== input.userId) {
    throw new AuthError('Anmeldung erforderlich.', 401, 'UNAUTHORIZED');
  }
  const context = await loadAccountSecuritySnapshot(input.userId, input.webSession.sessionId);
  if (!context) {
    throw new AuthError(
      'Deine Sitzung ist nicht mehr gültig. Bitte melde dich erneut an.',
      401,
      'SESSION_INVALIDATED',
    );
  }

  const now = Temporal.Now.instant();
  const result = await db.transaction(async (tx) => {
    // Revocation is a security-relevant account mutation: lock and revalidate
    // the session/credential state before touching any desktop row.
    await lockAndRevalidateAccountState(tx, context.snapshot);

    const device = await tx.orm.public.DesktopDevice.where({ id: input.deviceId }).first();
    if (!device || device.userId !== input.userId) {
      throw new AuthError('Gerät nicht gefunden.', 404, 'not_found');
    }
    if (device.revokedAt !== null) {
      return { alreadyRevoked: true, sessionsRevoked: 0 };
    }

    const activeSessions = await tx.orm.public.DesktopSession.where({
      deviceId: device.id,
      userId: input.userId,
      revokedAt: null,
    }).all();
    if (activeSessions.length > 0) {
      await tx.orm.public.DesktopSession.where({
        deviceId: device.id,
        userId: input.userId,
        revokedAt: null,
      }).updateAll({ revokedAt: now, revokedReason: 'user_revoked' });
    }
    await tx.orm.public.DesktopDevice.where({ id: device.id }).update({
      revokedAt: now,
      revokedReason: 'user_revoked',
    });
    await tx.orm.public.AuditLog.create({
      userId: input.userId,
      action: 'DESKTOP_DEVICE_REVOKED',
      details: JSON.stringify({
        deviceId: device.id,
        deviceName: device.name,
        platform: device.platform,
        reason: 'user_revoked',
        sessionsRevoked: activeSessions.length,
        result: 'revoked',
      }),
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
    });
    return { alreadyRevoked: false, sessionsRevoked: activeSessions.length };
  });

  return { success: true, ...result };
}

export async function revokeAllDesktopDevices(input: {
  userId: string;
  webSession: { userId: string; sessionId: string };
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<{ success: true; sessionsRevoked: number; devicesRevoked: number }> {
  if (input.webSession.userId !== input.userId) {
    throw new AuthError('Anmeldung erforderlich.', 401, 'UNAUTHORIZED');
  }
  const context = await loadAccountSecuritySnapshot(input.userId, input.webSession.sessionId);
  if (!context) {
    throw new AuthError(
      'Deine Sitzung ist nicht mehr gültig. Bitte melde dich erneut an.',
      401,
      'SESSION_INVALIDATED',
    );
  }

  const now = Temporal.Now.instant();
  const result = await db.transaction(async (tx) => {
    await lockAndRevalidateAccountState(tx, context.snapshot);
    const revoked = await revokeAllDesktopInTransaction(
      tx,
      input.userId,
      'all_devices_revoked',
      now,
    );
    await tx.orm.public.AuditLog.create({
      userId: input.userId,
      action: 'DESKTOP_ALL_DEVICES_REVOKED',
      details: JSON.stringify({
        sessionsRevoked: revoked.sessionsRevoked,
        devicesRevoked: revoked.devicesRevoked,
        reason: 'all_devices_revoked',
        result: 'revoked',
      }),
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
    });
    return { sessionsRevoked: revoked.sessionsRevoked, devicesRevoked: revoked.devicesRevoked };
  });
  return { success: true, ...result };
}

/** Used by account security hooks that revoke all desktop sessions atomically. */
export async function revokeAllDesktopSessionsForUser(
  userId: string,
  reason: DesktopRevocationReason,
): Promise<{ sessionsRevoked: number; devicesRevoked: number; authRequestsInvalidated: number }> {
  return revokeAllDesktopForUser(userId, reason);
}

/**
 * Clean expired authorization requests and sessions and remove revoked/expired
 * devices after the 30-day retention window. Safe to run repeatedly and only
 * invoked from the cron/schedule endpoints (never from read paths).
 *
 * An expired access token is normal and does not end a refresh session; only
 * sessions whose refresh lifetime (idle or absolute) ended are revoked. Devices
 * without any active refresh session are marked expired at the time their last
 * session ended, so the retention window starts at that moment.
 */
export async function cleanupExpiredDesktopData(
  now: Temporal.Instant = Temporal.Now.instant(),
): Promise<{ requestsDeleted: number; sessionsExpired: number; devicesDeleted: number }> {
  const expiredRequests = await db.orm.public.DesktopAuthRequest.where((request) =>
    request.expiresAt.lt(now),
  ).all();
  if (expiredRequests.length > 0) {
    await db.orm.public.DesktopAuthRequest.where((request) =>
      request.expiresAt.lt(now),
    ).deleteAll();
  }

  // Only refresh-expired sessions are revoked. A session whose access token
  // expired but whose refresh window is still valid stays active.
  const refreshExpiredSessions = await db.orm.public.DesktopSession.where((session) =>
    and(
      session.revokedAt.isNull(),
      or(session.idleExpiresAt.lt(now), session.absoluteExpiresAt.lt(now)),
    ),
  ).all();
  for (const session of refreshExpiredSessions) {
    // Use the actual refresh expiry instead of the cleanup run time. This
    // keeps retention anchored at expiry and avoids comparing a rounded
    // database timestamp against the in-memory `now` at the boundary.
    const endedAt =
      Temporal.Instant.compare(session.idleExpiresAt, session.absoluteExpiresAt) <= 0
        ? session.idleExpiresAt
        : session.absoluteExpiresAt;
    await db.orm.public.DesktopSession.where({ id: session.id }).update({
      revokedAt: endedAt,
      revokedReason: 'expired',
    });
  }

  // Mark devices without an active refresh session as expired. The timestamp
  // is the end of their last session, so old expired devices enter the normal
  // 30-day retention window instead of staying unrevoked forever.
  const unrevokedDevices = await db.orm.public.DesktopDevice.where((device) =>
    device.revokedAt.isNull(),
  ).all();
  for (const device of unrevokedDevices) {
    const sessions = await db.orm.public.DesktopSession.where({ deviceId: device.id }).all();
    const hasActiveSession = sessions.some(
      (session) =>
        session.revokedAt === null &&
        Temporal.Instant.compare(session.idleExpiresAt, now) > 0 &&
        Temporal.Instant.compare(session.absoluteExpiresAt, now) > 0,
    );
    if (hasActiveSession || sessions.length === 0) {
      continue;
    }
    let endedAt: Temporal.Instant | null = null;
    for (const session of sessions) {
      const sessionEndedAt =
        session.revokedAt ??
        (Temporal.Instant.compare(session.idleExpiresAt, session.absoluteExpiresAt) <= 0
          ? session.idleExpiresAt
          : session.absoluteExpiresAt);
      if (!endedAt || Temporal.Instant.compare(sessionEndedAt, endedAt) > 0) {
        endedAt = sessionEndedAt;
      }
    }
    if (endedAt && Temporal.Instant.compare(endedAt, now) <= 0) {
      await db.orm.public.DesktopDevice.where({ id: device.id }).update({
        revokedAt: endedAt,
        revokedReason: 'expired',
      });
    }
  }

  // Delete only revoked/expired devices whose retention window has passed.
  // Devices with an unexpected active session are never deleted.
  const retentionCutoff = now.subtract({ hours: 30 * 24 });
  const oldDevices = await db.orm.public.DesktopDevice.where((device) =>
    device.revokedAt.lt(retentionCutoff),
  ).all();
  let devicesDeleted = 0;
  for (const device of oldDevices) {
    const sessions = await db.orm.public.DesktopSession.where({ deviceId: device.id }).all();
    const stillActive = sessions.some(
      (session) =>
        session.revokedAt === null &&
        Temporal.Instant.compare(session.idleExpiresAt, now) > 0 &&
        Temporal.Instant.compare(session.absoluteExpiresAt, now) > 0,
    );
    if (stillActive) {
      continue;
    }
    await db.orm.public.DesktopDevice.where({ id: device.id }).delete();
    devicesDeleted += 1;
  }

  return {
    requestsDeleted: expiredRequests.length,
    sessionsExpired: refreshExpiredSessions.length,
    devicesDeleted,
  };
}
