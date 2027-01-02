import { NextResponse } from 'next/server';
import { getServerAuthSession } from '@/lib/server-auth';
import { db } from '@/lib/db';
import {
  loadAccountSecuritySnapshot,
  lockAndRevalidateAccountState,
} from '@/lib/account-security';
import { and, not } from '@prisma/orm-postgres/orm-client';
import { AuthError, generateSessionTokenHash, logServerError } from '@/lib/auth-service';
import { revokeAllDesktopInTransaction } from '@/lib/desktop/revocation';
import { clearReauthCookie } from '@/lib/reauth';
import { isStrictSameOriginRequest, strictOriginErrorResponse } from '@/lib/api-response';
import { listActiveWebSessions } from '@/lib/account-sessions';

// GET all sessions for current user
export async function GET() {
  try {
    const session = await getServerAuthSession();
    if (!session?.user) {
      return NextResponse.json(
        { error: 'UNAUTHORIZED', message: 'Authentication required' },
        { status: 401 },
      );
    }

    const currentSessionId = session.session.id;
    
    const allSessions = await listActiveWebSessions(session.user.id);

    const sessions = allSessions.map((s) => ({
      id: s.id,
      ipAddress: s.ipAddress,
      userAgent: s.userAgent,
      createdAt: s.createdAt.toString(),
      isCurrent: s.id === currentSessionId,
    }));

    return NextResponse.json({ sessions }, { status: 200 });
  } catch (error) {
    logServerError('api:account:sessions:GET', error);
    return NextResponse.json(
      { error: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
      { status: 500 },
    );
  }
}

// DELETE all sessions except current one
export async function DELETE(request: Request) {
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

    const currentSessionId = session.session.id;
    const userId = session.user.id;

    // Capture the state before the transaction; the transaction locks the user
    // row and re-validates the session/credential fingerprint before any write.
    const context = await loadAccountSecuritySnapshot(userId, currentSessionId);
    if (!context) {
      return NextResponse.json(
        {
          error: 'SESSION_INVALIDATED',
          message: 'Deine Sitzung ist nicht mehr gültig. Bitte melde dich erneut an.',
        },
        { status: 401 },
      );
    }

    // Delete all other web sessions and revoke every desktop session/device in
    // one transaction. The current browser session stays signed in.
    await db.transaction(async (tx) => {
      await lockAndRevalidateAccountState(tx, context.snapshot);
      await tx.orm.public.Session.where((s) =>
        and(s.userId.eq(userId), not(s.id.eq(currentSessionId))),
      ).deleteAll();
      // Rotate the surviving current session's credential hash so a copied
      // reauth proof for this browser session becomes invalid server-side.
      const rotatedSession = await tx.orm.public.Session.where({ id: currentSessionId }).update({
        token: generateSessionTokenHash(),
      });
      if (!rotatedSession) {
        throw new AuthError(
          'Deine Sitzung ist nicht mehr gültig. Bitte melde dich erneut an.',
          401,
          'SESSION_INVALIDATED',
        );
      }
      const desktop = await revokeAllDesktopInTransaction(
        tx,
        userId,
        'all_web_sessions_revoked',
      );
      await tx.orm.public.AuditLog.create({
        userId: session.user.id,
        action: 'SESSIONS_REVOKED_ALL',
        details: JSON.stringify({
          exceptSessionId: currentSessionId,
          desktopSessionsRevoked: desktop.sessionsRevoked,
          desktopDevicesRevoked: desktop.devicesRevoked,
        }),
        ipAddress: null,
        userAgent: null,
      });
    });

    // Revoking sessions also invalidates the browser's reauthentication proof.
    await clearReauthCookie();

    return NextResponse.json(
      { success: true, message: 'All other sessions revoked successfully' },
      { status: 200 },
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json(
        { error: error.code, message: error.message },
        { status: error.statusCode },
      );
    }
    logServerError('api:account:sessions:DELETE', error);
    return NextResponse.json(
      { error: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
      { status: 500 },
    );
  }
}
