/**
 * Portable maintenance trigger for desktop auth data:
 * expired consent requests, refresh-expired sessions and revoked/expired
 * devices after the 30-day retention window. Requires CRON_SECRET; responses
 * contain counts only. Failures are logged without raw error details and
 * answered as structured JSON. The Vercel deployment uses the private schedule
 * `/api/schedules/desktop-cleanup` for the same idempotent cleanup.
 */
import { NextResponse } from 'next/server';
import { verifyCronRequest } from '@/lib/cron-auth';
import { cleanupExpiredDesktopData } from '@/lib/desktop/service';

const RESPONSE_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
} as const;

function json(body: unknown, status: number, extraHeaders: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { ...RESPONSE_HEADERS, ...extraHeaders } });
}

export async function POST(request: Request): Promise<NextResponse> {
  const auth = verifyCronRequest(request);
  if (auth.status === 'misconfigured') {
    console.error(
      JSON.stringify({ event: 'cron.desktop.rejected', reason: 'CRON_SECRET_MISSING', level: 'error' }),
    );
    return json(
      { error: 'CRON_DISABLED', message: 'Der Cron-Endpunkt ist nicht konfiguriert (CRON_SECRET fehlt).' },
      503,
    );
  }
  if (auth.status === 'unauthorized') {
    console.warn(JSON.stringify({ event: 'cron.desktop.rejected', reason: 'UNAUTHORIZED' }));
    return json({ error: 'UNAUTHORIZED', message: 'Zugriff verweigert.' }, 401);
  }

  try {
    const result = await cleanupExpiredDesktopData();
    console.info(
      JSON.stringify({
        event: 'cron.desktop.done',
        ok: true,
        requestsDeleted: result.requestsDeleted,
        sessionsExpired: result.sessionsExpired,
        devicesDeleted: result.devicesDeleted,
      }),
    );
    return json({ ok: true, cleanup: result }, 200);
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'cron.desktop.failed',
        ok: false,
        errorName: error instanceof Error ? error.name : 'unknown',
        level: 'error',
      }),
    );
    return json({ error: 'INTERNAL_ERROR', message: 'Cleanup fehlgeschlagen.' }, 500);
  }
}

export function GET() {
  return json({ error: 'METHOD_NOT_ALLOWED', message: 'Nur POST ist erlaubt.' }, 405, {
    Allow: 'POST',
  });
}
