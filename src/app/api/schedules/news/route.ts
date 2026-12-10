import { handleSchedule } from '@vercel/schedules';
import { executeNewsSchedule } from '@/lib/news-scheduler';

/**
 * Private target for the `news-publish` Vercel Schedule. The
 * `schedule/v1beta` trigger in vercel.json removes the public URL; only the
 * scheduler invokes it.
 *
 * The job is a maintenance step, not the source of visibility: the public
 * queries compare the publication timestamps themselves. A missed or late run
 * can therefore never hide a due article or keep an expired one visible.
 */
export const POST = handleSchedule(async (metadata) => {
  const result = await executeNewsSchedule();

  const entry = {
    event: 'news.schedule',
    schedule: metadata.name,
    executionId: metadata.executionId,
    source: metadata.source,
    ok: result.ok,
    published: result.published,
    archived: result.archived,
    durationMs: result.durationMs,
  };

  if (result.ok) {
    console.info(JSON.stringify(entry));
    return;
  }

  console.error(JSON.stringify({ ...entry, level: 'error' }));
  throw new Error(`News schedule ${metadata.name} failed: ${result.errorCode}`);
});
