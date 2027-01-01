import 'temporal-polyfill/global';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerAuthSession } from '@/lib/server-auth';
import { db } from '@/lib/db';
import {
  loadAccountSecuritySnapshot,
  lockAndRevalidateAccountState,
} from '@/lib/account-security';
import { AuthError, generateSessionTokenHash, verifyPassword } from '@/lib/auth-service';
import { errorResponse, isStrictSameOriginRequest, strictOriginErrorResponse } from '@/lib/api-response';
import { notifySafely } from '@/lib/notifications/service';
import { enforceRateLimits, type RateLimitCheckInput } from '@/lib/rate-limit-http';
import { getClientIp } from '@/lib/rate-limit';
import { revokeAllDesktopInTransaction } from '@/lib/desktop/revocation';
import { clearReauthCookie } from '@/lib/reauth';
import { and, not } from '@prisma/orm-postgres/orm-client';

const profileSchema = z.object({
  name: z.string().max(100).nullable().optional(),
  email: z.string().email().optional(),
  currentPassword: z.string().min(1),
});

/**
 * GET /api/account/profile
 *
 * Reads the current values from PostgreSQL instead of trusting the JWT, so a
 * freshly changed e-mail address and its verification state are accurate.
 */
export async function GET() {
  try {
    const session = await getServerAuthSession();
    if (!session?.user) {
      return NextResponse.json(
        { error: 'UNAUTHORIZED', message: 'Authentication required' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const user = await db.orm.public.User.first({ id: session.user.id });
    if (!user) {
      return NextResponse.json(
        { error: 'NOT_FOUND', message: 'User not found' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    return NextResponse.json(
      {
        profile: {
          name: user.name,
          email: user.email,
          role: user.role,
          emailVerified: user.emailVerified !== null,
        },
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return errorResponse('api:account:profile:GET', error);
  }
}

export async function PUT(request: Request) {
  try {
    if (!isStrictSameOriginRequest(request)) {
      return strictOriginErrorResponse();
    }

    const session = await getServerAuthSession();
    if (!session?.user) {
      return NextResponse.json(
        { error: 'UNAUTHORIZED', message: 'Authentication required' },
        { status: 401 },
      );
    }

    // Protect the password check and profile writes: per-account bucket always,
    // plus a per-IP bucket when a trusted proxy supplies the client address.
    const checks: RateLimitCheckInput[] = [{ scope: 'profileUpdate', identifier: session.user.id }];
    const ip = getClientIp(request.headers);
    if (ip) {
      checks.push({ scope: 'profileUpdateIp', identifier: ip });
    }
    const limited = await enforceRateLimits(checks);
    if (limited) {
      return limited;
    }

    const body = await request.json();
    const parsed = profileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'VALIDATION_ERROR', message: parsed.error.message },
        { status: 400 },
      );
    }

    const { name, email, currentPassword } = parsed.data;

    // Capture the credential state this request is based on. The write
    // transaction locks the user row and re-validates the session and this
    // fingerprint, so a parallel password/e-mail change or session revocation
    // makes this request fail instead of overwriting the newer state.
    const context = await loadAccountSecuritySnapshot(session.user.id, session.session.id);
    if (!context) {
      return NextResponse.json(
        {
          error: 'SESSION_INVALIDATED',
          message: 'Deine Sitzung ist nicht mehr gültig. Bitte melde dich erneut an.',
        },
        { status: 401 },
      );
    }
    const { user, snapshot } = context;

    // Verify current password
    const isValid = await verifyPassword(currentPassword, user.passwordHash);
    if (!isValid) {
      return NextResponse.json(
        { error: 'INVALID_PASSWORD', message: 'Current password is incorrect' },
        { status: 401 },
      );
    }

    const normalizedEmail = email ? email.toLowerCase().trim() : null;
    if (normalizedEmail && normalizedEmail !== user.email.toLowerCase().trim()) {
      // Fast pre-check; the transaction repeats this check under the user lock.
      const existingUser = await db.orm.public.User.first({ email: normalizedEmail });
      if (existingUser) {
        return NextResponse.json(
          { error: 'EMAIL_EXISTS', message: 'Email address is already in use' },
          { status: 409 },
        );
      }
    }

    // Update the profile. Changing the login e-mail address is security
    // relevant: the current password was just verified (fresh reauthentication),
    // the verification state resets, every other web session and all desktop
    // sessions/devices are revoked, and the surviving session's credential hash
    // is rotated so copied reauth proofs become invalid server-side. The user
    // row is locked and the session/credential state re-validated in the same
    // transaction before any write.
    const outcome = await db.transaction(async (tx) => {
      const { user: lockedUser } = await lockAndRevalidateAccountState(tx, snapshot);

      const emailChanged = Boolean(
        normalizedEmail && normalizedEmail !== lockedUser.email.toLowerCase().trim(),
      );
      const targetEmail = emailChanged ? (normalizedEmail as string) : lockedUser.email;

      if (emailChanged) {
        const existingUser = await tx.orm.public.User.first({ email: targetEmail });
        if (existingUser && existingUser.id !== lockedUser.id) {
          throw new AuthError('Diese E-Mail-Adresse wird bereits verwendet.', 409, 'EMAIL_EXISTS');
        }
      }

      const updatedUser = await tx.orm.public.User.where({ id: lockedUser.id }).update({
        name: name ?? null,
        email: targetEmail,
        ...(emailChanged ? { emailVerified: null } : {}),
      });
      if (!updatedUser) {
        throw new AuthError(
          'Dein Konto wurde zwischenzeitlich geändert. Bitte lade die Seite neu und versuche es erneut.',
          409,
          'ACCOUNT_STATE_CHANGED',
        );
      }

      let desktop = { sessionsRevoked: 0, devicesRevoked: 0, authRequestsInvalidated: 0 };
      if (emailChanged) {
        // Tokens issued for the old address must not verify or reset the new
        // address. Mark every unused verification and password-reset token as
        // used in the same transaction as the e-mail change.
        const tokenUsedAt = Temporal.Now.instant();
        await tx.orm.public.AuthToken.where({
          userId: lockedUser.id,
          type: 'EMAIL_VERIFICATION',
          usedAt: null,
        }).updateAll({ usedAt: tokenUsedAt });
        await tx.orm.public.AuthToken.where({
          userId: lockedUser.id,
          type: 'PASSWORD_RESET',
          usedAt: null,
        }).updateAll({ usedAt: tokenUsedAt });
        const rotatedSession = await tx.orm.public.Session.where({ id: session.session.id }).update({
          token: generateSessionTokenHash(),
        });
        if (!rotatedSession) {
          throw new AuthError(
            'Deine Sitzung ist nicht mehr gültig. Bitte melde dich erneut an.',
            401,
            'SESSION_INVALIDATED',
          );
        }
        await tx.orm.public.Session.where((s) =>
          and(s.userId.eq(lockedUser.id), not(s.id.eq(session.session.id))),
        ).deleteAll();
        desktop = await revokeAllDesktopInTransaction(tx, lockedUser.id, 'email_changed');
      }

      await tx.orm.public.AuditLog.create({
        userId: lockedUser.id,
        action: 'PROFILE_UPDATED',
        details: JSON.stringify({
          fieldsChanged: {
            name: name !== undefined && name !== lockedUser.name,
            email: emailChanged,
          },
          ...(emailChanged
            ? {
                otherSessionsRevoked: true,
                desktopSessionsRevoked: desktop.sessionsRevoked,
                desktopDevicesRevoked: desktop.devicesRevoked,
              }
            : {}),
        }),
        ipAddress: null,
        userAgent: null,
      });

      return {
        emailChanged,
        emailVerified: !emailChanged && lockedUser.emailVerified !== null,
      };
    });

    if (outcome.emailChanged) {
      // Existing reauthentication proofs must not survive an e-mail change.
      await clearReauthCookie();
      await notifySafely({
        userId: session.user.id,
        templateKey: 'security.email_changed',
        linkPath: '/account/security',
      }, 'account.profile.notify');
    }

    return NextResponse.json(
      { 
        success: true, 
        message: 'Profile updated successfully',
        emailChanged: outcome.emailChanged,
        emailVerified: outcome.emailVerified,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    if (isUniqueEmailConstraintError(error)) {
      return NextResponse.json(
        { error: 'EMAIL_EXISTS', message: 'Email address is already in use' },
        { status: 409 },
      );
    }
    return errorResponse('api:account:profile', error);
  }
}

/**
 * Detect the PostgreSQL unique violation for `User_email_key` regardless of
 * how the ORM wraps the driver error. A concurrent e-mail change can pass the
 * pre-checks and still lose the unique index race; that must answer 409, not
 * 500, while the transaction safely rolls back.
 */
function isUniqueEmailConstraintError(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current; depth += 1) {
    if (typeof current !== 'object' || current === null) {
      return false;
    }
    const candidate = current as {
      code?: unknown;
      message?: unknown;
      constraint?: unknown;
      cause?: unknown;
    };
    const codeText = String(candidate.code ?? '');
    const detail = `${String(candidate.constraint ?? '')} ${String(candidate.message ?? '')}`;
    if (codeText.includes('23505') && /User_email_key|email/i.test(detail)) {
      return true;
    }
    current = candidate.cause;
  }
  return false;
}
