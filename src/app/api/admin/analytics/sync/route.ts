import { NextResponse } from 'next/server';
import { getServerAuthSession } from '@/lib/server-auth';
import { assertPermission } from '@/lib/permission-service';
import { runAnalyticsSync } from '@/lib/analytics/sync';
import { isStrictSameOriginRequest } from '@/lib/api-response';

/**
 * Manual analytics sync. Scheduled runs no longer call this endpoint: they use
 * the private `analytics-*` Schedules in `vercel.json`, so there is no
 * CRON_SECRET bearer path.
 *
 * Phase 1B: this endpoint writes data, so it is POST-only. The former GET
 * handler was removed. Cookie-authenticated calls must pass the strict
 * same-origin check (Origin present and trusted; no missing-Origin fallback)
 * before the session and `analytics.view` permission are checked.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const noStore = { 'Cache-Control': 'no-store' };

  if (!isStrictSameOriginRequest(request)) {
    return NextResponse.json(
      { error: 'FORBIDDEN', message: 'Cross-origin request rejected.' },
      { status: 403, headers: noStore },
    );
  }

  const session = await getServerAuthSession();
  if (!session?.user) {
    return NextResponse.json(
      { error: 'UNAUTHORIZED', message: 'Zugriff verweigert.' },
      { status: 401, headers: noStore },
    );
  }
  try {
    await assertPermission(session.user, 'analytics.view');
  } catch {
    return NextResponse.json(
      { error: 'UNAUTHORIZED', message: 'Zugriff verweigert.' },
      { status: 401, headers: noStore },
    );
  }

  const summary = await runAnalyticsSync();

  return NextResponse.json(summary, {
    status: 200,
    headers: noStore,
  });
}
