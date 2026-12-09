import { NextResponse } from 'next/server';
import { verifyCronRequest } from '@/lib/cron-auth';
import { executeNewsSchedule } from '@/lib/news-scheduler';

/**
 * Portable trigger for scheduled news. Used by a self-hosted cron or systemd
 * timer:
 *
 *   curl -fsS -X POST "https://<host>/api/cron/news/publish" \
 *     -H "Authorization: Bearer $CRON_SECRET"
 *
 * The Vercel deployment uses the private schedule `/api/schedules/news`
 * instead; both call the same idempotent function.
 *
 * Fails closed: without `CRON_SECRET` nothing runs (503), a wrong token is
 * rejected (401). The secret is never logged or returned.
 */
const RESPONSE_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
} as const;

function json(body: unknown, status: number, extraHeaders: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { ...RESPONSE_HEADERS, ...extraHeaders } });
}

function readLimit(request: Request): number | undefined {
  const raw = new URL(request.url).searchParams.get('limit');
  if (raw === null) return undefined;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value)) return undefined;
  return Math.min(Math.max(value, 1), 200);
}

export async function POST(request: Request): Promise<NextResponse> {
  const auth = verifyCronRequest(request);

  if (auth.status === 'misconfigured') {
    console.error(
      JSON.stringify({ event: 'cron.news.rejected', reason: 'CRON_SECRET_MISSING', level: 'error' }),
    );
    return json(
      {
        error: 'CRON_DISABLED',
        message: 'Der Cron-Endpunkt ist nicht konfiguriert (CRON_SECRET fehlt).',
      },
      503,
    );
  }

  if (auth.status === 'unauthorized') {
    console.warn(JSON.stringify({ event: 'cron.news.rejected', reason: 'UNAUTHORIZED' }));
    return json({ error: 'UNAUTHORIZED', message: 'Zugriff verweigert.' }, 401);
  }

  const result = await executeNewsSchedule({ limit: readLimit(request) });

  if (!result.ok) {
    console.error(JSON.stringify({ event: 'cron.news.failed', reason: result.errorCode }));
    return json({ error: 'EXECUTION_FAILED' }, 500);
  }

  if (result.published > 0 || result.archived > 0) {
    console.info(
      JSON.stringify({
        event: 'cron.news.done',
        published: result.published,
        archived: result.archived,
        durationMs: result.durationMs,
      }),
    );
  }

  return json(
    {
      ok: true,
      published: result.published,
      archived: result.archived,
      durationMs: result.durationMs,
    },
    200,
  );
}

export function GET() {
  return json({ error: 'METHOD_NOT_ALLOWED', message: 'Nur POST ist erlaubt.' }, 405, {
    Allow: 'POST',
  });
}
