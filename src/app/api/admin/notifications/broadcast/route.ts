/**
 * POST /api/admin/notifications/broadcast
 *
 * Administrative system announcement. The route enforces same-origin,
 * rate-limiting and `system.notifications.manage`; the service resolves the
 * actor's permission again from PostgreSQL and fans out via `notifyMany`.
 */
import { z } from 'zod';
import { authorizePermissionMutation } from '@/lib/admin-api';
import { errorResponse, noStoreJson, readJsonObject } from '@/lib/api-response';
import {
  NOTIFICATION_PRIORITIES,
  type NotificationPriority,
} from '@/lib/notifications/catalog';
import { isPermissionKey } from '@/lib/permissions';
import {
  sendSystemAnnouncement,
  type SystemAnnouncementAudience,
} from '@/lib/notifications/service';

const audienceSchema = z.union([
  z.object({ type: z.literal('ALL') }),
  z.object({
    type: z.literal('ROLE'),
    role: z.enum(['USER', 'DEVELOPER', 'ADMIN', 'SYSTEM_ADMIN']),
  }),
  z.object({ type: z.literal('PERMISSION'), permission: z.string().min(1) }),
]);

const broadcastSchema = z.object({
  message: z.string().trim().min(3).max(2000),
  audience: audienceSchema,
  priority: z.enum(NOTIFICATION_PRIORITIES).optional(),
  linkPath: z.string().max(500).nullable().optional(),
  dedupeKey: z.string().max(250).nullable().optional(),
});

export async function POST(request: Request) {
  try {
    const auth = await authorizePermissionMutation(
      request,
      'notificationBroadcast',
      'system.notifications.manage',
    );
    if ('response' in auth) {
      return auth.response;
    }
    const body = await readJsonObject(request);
    if (!body.ok) {
      return body.response;
    }
    const parsed = broadcastSchema.safeParse(body.body);
    if (!parsed.success) {
      return noStoreJson(
        {
          error: 'VALIDATION_ERROR',
          message: 'Bitte prüfe die Eingaben.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }
    const data = parsed.data;
    let audience: SystemAnnouncementAudience;
    if (data.audience.type === 'PERMISSION') {
      if (!isPermissionKey(data.audience.permission)) {
        return noStoreJson(
          { error: 'VALIDATION_ERROR', message: 'Unbekannte Berechtigung.' },
          400,
        );
      }
      audience = { type: 'PERMISSION', permission: data.audience.permission };
    } else if (data.audience.type === 'ROLE') {
      audience = { type: 'ROLE', role: data.audience.role };
    } else {
      audience = { type: 'ALL' };
    }

    const result = await sendSystemAnnouncement({
      actorId: auth.user.id,
      message: data.message,
      audience,
      priority: data.priority as NotificationPriority | undefined,
      linkPath: data.linkPath,
      dedupeKey: data.dedupeKey,
    });
    return noStoreJson(result);
  } catch (error) {
    return errorResponse('api:admin:notifications:broadcast', error);
  }
}
