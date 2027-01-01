import 'temporal-polyfill/global';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerAuthSession } from '@/lib/server-auth';
import { db } from '@/lib/db';
import {
  loadAccountSecuritySnapshot,
  lockAndRevalidateAccountState,
} from '@/lib/account-security';
import {
  verifyPassword,
  hashPassword,
  AuthError,
  logServerError,
  generateSessionTokenHash,
} from '@/lib/auth-service';
import { enforceRateLimits } from '@/lib/rate-limit-http';
import { passwordSchema } from '@/lib/validations';
import { validatePassword } from '@/lib/password-policy';
import { and, not } from '@prisma/orm-postgres/orm-client';
import { notifySafely } from '@/lib/notifications/service';
import { revokeAllDesktopInTransaction } from '@/lib/desktop/revocation';
import { clearReauthCookie } from '@/lib/reauth';
import { isStrictSameOriginRequest, strictOriginErrorResponse } from '@/lib/api-response';

const changePasswordBodySchema = z.object({
  currentPassword: z.string().min(1, 'Bitte gib dein aktuelles Passwort ein.'),
  newPassword: passwordSchema,
});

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

    const body = await request.json();
    const parsed = changePasswordBodySchema.safeParse(body);
    if (!parsed.success) {
      const messages = Object.values(parsed.error.flatten().fieldErrors)
        .flat()
        .filter((message): message is string => Boolean(message));
      return NextResponse.json(
        {
          error: 'VALIDATION_ERROR',
          message: messages[0] ?? 'Bitte prüfe deine Eingaben.',
        },
        { status: 400 },
      );
    }

    const { currentPassword, newPassword } = parsed.data;

    const limited = await enforceRateLimits([
      { scope: 'passwordChange', identifier: session.user.id },
    ]);
    if (limited) {
      return limited;
    }

    // Capture the credential state this request is based on. The write
    // transaction below locks the user row and re-validates this exact state,
    // so a parallel password or e-mail change makes this request fail instead
    // of overwriting the newer credentials.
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

    const isValid = await verifyPassword(currentPassword, user.passwordHash);
    if (!isValid) {
      return NextResponse.json(
        {
          error: 'INVALID_PASSWORD',
          message: 'Das aktuelle Passwort ist nicht korrekt.',
        },
        { status: 401 },
      );
    }

    const isSamePassword = await verifyPassword(newPassword, user.passwordHash);
    if (isSamePassword) {
      return NextResponse.json(
        {
          error: 'SAME_PASSWORD',
          message: 'Das neue Passwort muss sich vom bisherigen unterscheiden.',
        },
        { status: 400 },
      );
    }

    // Re-check here as well: the schema is the boundary, this keeps the policy
    // in force if a future caller bypasses it.
    const problems = validatePassword(newPassword);
    if (problems.length > 0) {
      return NextResponse.json(
        { error: 'WEAK_PASSWORD', message: problems[0] },
        { status: 400 },
      );
    }

    const newPasswordHash = await hashPassword(newPassword);

    // Update the password, invalidate outstanding reset tokens, revoke every
    // other web session and all desktop sessions/devices atomically. The
    // current browser session stays signed in. The user row is locked and the
    // credential/session state is re-validated in the same transaction.
    await db.transaction(async (tx) => {
      await lockAndRevalidateAccountState(tx, snapshot);

      const updatedUser = await tx.orm.public.User.where({ id: session.user.id }).update({
        passwordHash: newPasswordHash,
      });
      if (!updatedUser) {
        throw new AuthError(
          'Dein Konto wurde zwischenzeitlich geändert. Bitte lade die Seite neu und versuche es erneut.',
          409,
          'ACCOUNT_STATE_CHANGED',
        );
      }

      // Reset links issued before the password change must not survive it.
      const tokenUsedAt = Temporal.Now.instant();
      await tx.orm.public.AuthToken.where({
        userId: session.user.id,
        type: 'PASSWORD_RESET',
        usedAt: null,
      }).updateAll({ usedAt: tokenUsedAt });

      // Rotate the surviving current session's credential hash so a copied
      // reauth proof for this browser session becomes invalid server-side.
      const rotatedSession = await tx.orm.public.Session.where({
        id: session.session.id,
      }).update({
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
        and(s.userId.eq(session.user.id), not(s.id.eq(session.session.id))),
      ).deleteAll();
      const desktop = await revokeAllDesktopInTransaction(
        tx,
        session.user.id,
        'password_changed',
      );
      await tx.orm.public.AuditLog.create({
        userId: session.user.id,
        action: 'PASSWORD_CHANGED',
        details: JSON.stringify({
          desktopSessionsRevoked: desktop.sessionsRevoked,
          desktopDevicesRevoked: desktop.devicesRevoked,
        }),
        ipAddress: null,
        userAgent: null,
      });
    });

    // Existing reauthentication proofs must not survive a password change.
    await clearReauthCookie();

    await notifySafely({
      userId: session.user.id,
      templateKey: 'security.password_changed',
      linkPath: '/account/security',
    }, 'account.password.notify');

    return NextResponse.json(
      { success: true, message: 'Passwort geändert.' },
      { status: 200 },
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json(
        { error: error.code, message: error.message },
        { status: error.statusCode },
      );
    }
    logServerError('api:account:password', error);
    return NextResponse.json(
      { error: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
      { status: 500 },
    );
  }
}
