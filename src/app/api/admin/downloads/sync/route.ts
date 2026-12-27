import { NextRequest, NextResponse } from 'next/server';
import { getServerAuthSession } from '@/lib/server-auth';
import { assertPermission } from '@/lib/permission-service';
import { isStrictSameOriginRequest } from '@/lib/api-response';
import { syncGitHubDownloadStats } from '@/lib/download-analytics-service';

export async function POST(request: NextRequest): Promise<NextResponse> {
  // Authorization: either the CRON_SECRET bearer token (cron/operator, no
  // Origin header expected) or a cookie-authenticated admin session. The cookie
  // path is a state-changing browser request and therefore requires the strict
  // same-origin check before any session or permission lookup.
  const authHeader = request.headers.get('authorization');
  const cronSecret = process.env['CRON_SECRET']?.trim();
  const isCronBearer = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);

  if (!isCronBearer && !isStrictSameOriginRequest(request)) {
    return NextResponse.json(
      { error: 'FORBIDDEN', message: 'Cross-origin request rejected.' },
      { status: 403 },
    );
  }

  let isAuthorized = isCronBearer;

  if (!isAuthorized) {
    const session = await getServerAuthSession();
    if (session?.user) {
      try {
        await assertPermission(session.user, 'analytics.view');
        isAuthorized = true;
      } catch {
        // Missing/denied permission keeps the request unauthorized.
      }
    }
  }

  if (!isAuthorized) {
    return NextResponse.json(
      { error: 'UNAUTHORIZED', message: 'Zugriff verweigert.' },
      { status: 401 },
    );
  }

  const result = await syncGitHubDownloadStats();

  if (!result.success && result.error?.includes('bereits')) {
    return NextResponse.json(
      { error: 'ALREADY_RUNNING', message: result.error },
      { status: 409 },
    );
  }

  if (!result.success) {
    return NextResponse.json(
      { error: 'SYNC_FAILED', message: result.error },
      { status: 500 },
    );
  }

  return NextResponse.json({
    ok: true,
    syncedAssetsCount: result.syncedAssetsCount,
    totalGitHubDownloads: result.totalGitHubDownloads,
    durationMs: result.durationMs,
  });
}

