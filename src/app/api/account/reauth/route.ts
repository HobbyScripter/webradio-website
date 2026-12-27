import { z } from 'zod';
import { db } from '@/lib/db';
import {
  AuthError,
  logServerError,
  verifyPassword,
} from '@/lib/auth-service';
import { requireUserSession } from '@/lib/server-auth';
import { enforceRateLimits } from '@/lib/rate-limit-http';
import { getClientIp } from '@/lib/rate-limit';
import { errorResponse, isStrictSameOriginRequest, noStoreJson, readBoundedJsonObject } from '@/lib/api-response';
import { isAccountAccessible } from '@/lib/roles';
import { getReauthVerification, issueReauthCookie } from '@/lib/reauth';
import type { RateLimitCheckInput } from '@/lib/rate-limit-http';

const reauthBodySchema = z.object({
  password: z.string().min(1).max(256),
});

async function audit(userId: string, action: string, details: Record<string, unknown> | null) {
  try {
    await db.orm.public.AuditLog.create({
      userId,
      action,
      details: details ? JSON.stringify(details) : null,
      ipAddress: null,
      userAgent: null,
    });
  } catch (error) {
    logServerError('api:account:reauth:audit', error);
  }
}

export async function GET() {
  try {
    const user = await requireUserSession();
    const verification = await getReauthVerification({
      sessionId: user.sessionId,
      userId: user.id,
    });
    return noStoreJson({
      verified: verification.valid,
      expiresAt: verification.valid
        ? new Date(verification.payload.exp * 1000).toISOString()
        : null,
    });
  } catch (error) {
    return errorResponse('api:account:reauth:get', error);
  }
}

export async function POST(request: Request) {
  try {
    if (!isStrictSameOriginRequest(request)) {
      return noStoreJson({ error: 'FORBIDDEN', message: 'Cross-origin request rejected.' }, 403);
    }

    const user = await requireUserSession();
    const checks: RateLimitCheckInput[] = [{ scope: 'passwordChange', identifier: user.id }];
    const ip = getClientIp(request.headers);
    if (ip) {
      checks.push({ scope: 'loginIp', identifier: ip });
    }
    const limited = await enforceRateLimits(checks);
    if (limited) {
      return limited;
    }

    const body = await readBoundedJsonObject(request);
    if (!body.ok) {
      return body.response;
    }
    const parsed = reauthBodySchema.safeParse(body.body);
    if (!parsed.success) {
      return noStoreJson(
        { error: 'VALIDATION_ERROR', message: 'Bitte gib dein Passwort ein.' },
        400,
      );
    }

    const account = await db.orm.public.User.first({ id: user.id });
    if (!account) {
      throw new AuthError('Das Konto wurde nicht gefunden.', 404, 'NOT_FOUND');
    }
    if (!isAccountAccessible(account.status, account.suspendedUntil)) {
      throw new AuthError('Dieses Konto ist gesperrt.', 403, 'account_suspended');
    }

    const valid = await verifyPassword(parsed.data.password, account.passwordHash);
    if (!valid) {
      await audit(user.id, 'ACCOUNT_REAUTH_FAILED', { result: 'invalid_password' });
      return noStoreJson(
        { error: 'INVALID_PASSWORD', message: 'Das Passwort ist nicht korrekt.' },
        401,
      );
    }

    const { expiresAt } = await issueReauthCookie({
      sessionId: user.sessionId,
      userId: user.id,
      authLevel: 'password',
    });
    await audit(user.id, 'ACCOUNT_REAUTH_SUCCEEDED', {
      sessionId: user.sessionId,
      authLevel: 'password',
      result: 'verified',
    });

    return noStoreJson({ verified: true, expiresAt, authLevel: 'password' });
  } catch (error) {
    if (error instanceof AuthError) {
      return errorResponse('api:account:reauth:post', error);
    }
    return errorResponse('api:account:reauth:post', error);
  }
}
