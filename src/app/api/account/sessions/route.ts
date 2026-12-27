import { NextResponse } from 'next/server';
import { getServerAuthSession } from '@/lib/server-auth';
import { db } from '@/lib/db';
import { and, not } from '@prisma/orm-postgres/orm-client';
import { generateSessionTokenHash, logServerError } from '@/lib/auth-service';
import { revokeAllDesktopInTransaction } from '@/lib/desktop/revocation';
import { clearReauthCookie } from '@/lib/reauth';
import { isStrictSameOriginRequest, strictOriginErrorResponse } from '@/lib/api-response';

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
    
    const allSessions = await db.orm.public.Session.where({
      userId: session.user.id,
    }).all();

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

    // Delete all other web sessions and revoke every desktop session/device in
    // one transaction. The current browser session stays signed in.
    await db.transaction(async (tx) => {
      await tx.orm.public.Session.where((s) =>
        and(s.userId.eq(userId), not(s.id.eq(currentSessionId))),
      ).delete();
      // Rotate the surviving current session's credential hash so a copied
      // reauth proof for this browser session becomes invalid server-side.
      await tx.orm.public.Session.where({ id: currentSessionId }).update({
        token: generateSessionTokenHash(),
      });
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
    logServerError('api:account:sessions:DELETE', error);
    return NextResponse.json(
      { error: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
      { status: 500 },
    );
  }
}
