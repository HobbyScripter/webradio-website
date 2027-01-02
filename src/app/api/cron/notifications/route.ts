/**
 * Portable maintenance trigger for notifications:
 * external delivery retries/backoff and expired session, token, rate-limit and
 * notification cleanup.
 * Requires CRON_SECRET; responses contain counts only.
 */
import { NextResponse } from 'next/server';
import { verifyCronRequest } from '@/lib/cron-auth';
import { cleanupExpiredAuthData } from '@/lib/auth-data-cleanup';
import { purgeExpiredNotifications } from '@/lib/notifications/service';
import { processDueNotificationDeliveries } from '@/lib/notifications/worker';

const RESPONSE_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
} as const;

function json(body: unknown, status: number) {
  return NextResponse.json(body, { status, headers: RESPONSE_HEADERS });
}

export async function POST(request: Request): Promise<NextResponse> {
  const auth = verifyCronRequest(request);
  if (auth.status === 'misconfigured') {
    console.error(JSON.stringify({ event: 'cron.notifications.rejected', reason: 'CRON_SECRET_MISSING' }));
    return json({ error: 'CRON_DISABLED' }, 503);
  }
  if (auth.status === 'unauthorized') {
    console.warn(JSON.stringify({ event: 'cron.notifications.rejected', reason: 'UNAUTHORIZED' }));
    return json({ error: 'UNAUTHORIZED' }, 401);
  }

  try {
    const limitRaw = Number.parseInt(new URL(request.url).searchParams.get('limit') ?? '', 10);
    const deliveries = await processDueNotificationDeliveries({
      limit: Number.isFinite(limitRaw) ? limitRaw : undefined,
    });
    const retention = await purgeExpiredNotifications();
    const maintenance = await cleanupExpiredAuthData();
    return json({ ok: true, deliveries, retention, maintenance }, 200);
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'cron.notifications.error',
        reason: 'PROCESSING_FAILED',
        errorName: error instanceof Error ? error.name : 'unknown',
      }),
    );
    return json({ error: 'PROCESSING_FAILED' }, 500);
  }
}

export function GET() {
  return json({ error: 'METHOD_NOT_ALLOWED', message: 'Nur POST ist erlaubt.' }, 405);
}
