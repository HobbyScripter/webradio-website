import { handleSchedule } from '@vercel/schedules';
import { purgeExpiredNotifications } from '@/lib/notifications/service';
import { processDueNotificationDeliveries } from '@/lib/notifications/worker';

/**
 * Private target for the `notifications-worker` Vercel Schedule. The
 * `schedule/v1beta` trigger in vercel.json removes the public URL; only the
 * scheduler invokes it. `POST /api/cron/notifications` stays the portable,
 * `CRON_SECRET`-protected entry point for cron and systemd timers.
 *
 * Logs contain counts only — never recipient data, payloads or secrets.
 */
export const POST = handleSchedule(async (metadata) => {
  try {
    const deliveries = await processDueNotificationDeliveries();
    const retention = await purgeExpiredNotifications();
    console.info(
      JSON.stringify({
        event: 'notifications.schedule',
        schedule: metadata.name,
        executionId: metadata.executionId,
        source: metadata.source,
        ok: true,
        deliveries,
        retention,
      }),
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'notifications.schedule',
        schedule: metadata.name,
        executionId: metadata.executionId,
        source: metadata.source,
        ok: false,
        errorName: error instanceof Error ? error.name : 'unknown',
      }),
    );
    throw new Error(`Notification schedule ${metadata.name} failed`);
  }
});
