import { handleSchedule } from '@vercel/schedules';
import { cleanupExpiredDesktopData } from '@/lib/desktop/service';

/**
 * Private target for the `desktop-cleanup` Vercel Schedule. The
 * `schedule/v1beta` trigger in vercel.json removes the public URL; only the
 * scheduler invokes it. `POST /api/cron/desktop-cleanup` stays the portable,
 * `CRON_SECRET`-protected entry point for cron and systemd timers.
 *
 * Logs contain counts only — never device names, tokens or raw database errors.
 */
export const POST = handleSchedule(async (metadata) => {
  try {
    const result = await cleanupExpiredDesktopData();
    console.info(
      JSON.stringify({
        event: 'desktop-cleanup.schedule',
        schedule: metadata.name,
        executionId: metadata.executionId,
        source: metadata.source,
        ok: true,
        requestsDeleted: result.requestsDeleted,
        sessionsExpired: result.sessionsExpired,
        devicesDeleted: result.devicesDeleted,
      }),
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'desktop-cleanup.schedule',
        schedule: metadata.name,
        executionId: metadata.executionId,
        source: metadata.source,
        ok: false,
        errorName: error instanceof Error ? error.name : 'unknown',
      }),
    );
    throw new Error(`Desktop cleanup schedule ${metadata.name} failed`);
  }
});
