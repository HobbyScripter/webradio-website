import { NextResponse } from 'next/server';
import { getServerAuthSession } from '@/lib/server-auth';
import { db } from '@/lib/db';
import {
  loadAccountSecuritySnapshot,
  lockAndRevalidateAccountState,
} from '@/lib/account-security';
import { AuthError, generateSessionTokenHash, logServerError } from '@/lib/auth-service';
import { clearReauthCookie } from '@/lib/reauth';
import { isStrictSameOriginRequest, strictOriginErrorResponse } from '@/lib/api-response';

// DELETE a specific session
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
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

    const { sessionId } = await params;
    const currentSessionId = session.session.id;

    // Prevent revoking current session through this endpoint
    if (sessionId === currentSessionId) {
      return NextResponse.json(
        { error: 'FORBIDDEN', message: 'Cannot revoke current session' },
        { status: 403 },
      );
    }

    const context = await loadAccountSecuritySnapshot(session.user.id, currentSessionId);
    if (!context) {
      return NextResponse.json(
        {
          error: 'SESSION_INVALIDATED',
          message: 'Deine Sitzung ist nicht mehr gültig. Bitte melde dich erneut an.',
        },
        { status: 401 },
      );
    }

    // Delete the target session and rotate the surviving current session's
    // credential hash atomically so a copied reauth proof becomes invalid
    // server-side as well. The user row is locked and the session/credential
    // state is re-validated in the same transaction.
    await db.transaction(async (tx) => {
      await lockAndRevalidateAccountState(tx, context.snapshot);

      const targetSession = await tx.orm.public.Session.where({ id: sessionId })
        .forUpdate()
        .first();
      if (!targetSession || targetSession.userId !== session.user.id) {
        throw new AuthError('Session not found', 404, 'NOT_FOUND');
      }
      const deletedSession = await tx.orm.public.Session.where({ id: sessionId }).delete();
      if (!deletedSession) {
        throw new AuthError('Session not found', 404, 'NOT_FOUND');
      }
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
      await tx.orm.public.AuditLog.create({
        userId: session.user.id,
        action: 'SESSION_REVOKED',
        details: JSON.stringify({ sessionId }),
        ipAddress: null,
        userAgent: null,
      });
    });

    // Revoking a session also invalidates the browser's reauthentication proof.
    await clearReauthCookie();

    return NextResponse.json(
      { success: true, message: 'Session revoked successfully' },
      { status: 200 },
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json(
        { error: error.code, message: error.message },
        { status: error.statusCode },
      );
    }
    logServerError('api:account:sessions:[id]:DELETE', error);
    return NextResponse.json(
      { error: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
      { status: 500 },
    );
  }
}
