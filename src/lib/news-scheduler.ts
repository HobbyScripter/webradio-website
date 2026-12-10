/**
 * Scheduled publication runner.
 *
 * The public pages decide visibility from the timestamps themselves, so this
 * job only keeps the stored status in step with reality. It is therefore safe
 * to run late, twice, or not at all for a while:
 *
 *   - every transition repeats status and due time in its WHERE clause,
 *   - each row is locked before it is changed,
 *   - a run that finds nothing changes nothing and writes no audit entry.
 *
 * The Vercel schedule (`/api/schedules/news`) and the portable
 * `POST /api/cron/news/publish` (CRON_SECRET) call the same function.
 */
import { revalidatePath } from 'next/cache';
import { runDueNewsTransitions } from './news-service';
import { logServerError } from './auth-service';

export type NewsScheduleResult = {
  ok: boolean;
  published: number;
  archived: number;
  durationMs: number;
  errorCode?: 'EXECUTION_FAILED';
};

export async function executeNewsSchedule(input?: {
  now?: Temporal.Instant;
  limit?: number;
}): Promise<NewsScheduleResult> {
  const startedAt = Date.now();

  try {
    const result = await runDueNewsTransitions(input);

    // Purge the public routes only when something actually changed, so a
    // no-op run costs nothing. The list, the detail pages and the homepage
    // preview all read the same data.
    if (result.published.length > 0 || result.archived.length > 0) {
      revalidatePath('/news');
      for (const slug of [...result.published, ...result.archived]) {
        revalidatePath(`/news/${slug}`);
      }
      revalidatePath('/');
    }

    return {
      ok: true,
      published: result.published.length,
      archived: result.archived.length,
      durationMs: Date.now() - startedAt,
    };
  } catch (error) {
    logServerError('news.schedule', error);
    return {
      ok: false,
      published: 0,
      archived: 0,
      durationMs: Date.now() - startedAt,
      errorCode: 'EXECUTION_FAILED',
    };
  }
}
