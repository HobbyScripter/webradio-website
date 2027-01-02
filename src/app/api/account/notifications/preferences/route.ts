/**
 * GET/PATCH /api/account/notifications/preferences
 *
 * Preferences belong to the signed-in account. The server enforces mandatory
 * security cells and rejects enabling channels that are not available yet.
 */
import { z } from 'zod';
import { errorResponse, isStrictSameOriginRequest, noStoreJson, readJsonObject } from '@/lib/api-response';
import { requireUserSession } from '@/lib/server-auth';
import { enforceRateLimits } from '@/lib/rate-limit-http';
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CHANNELS,
} from '@/lib/notifications/catalog';
import { LOCALES } from '@/i18n/config';
import {
  getNotificationPreferences,
  updateNotificationPreferences,
} from '@/lib/notifications/service';

const preferenceUpdateSchema = z.object({
  preferences: z
    .array(
      z.object({
        category: z.enum(NOTIFICATION_CATEGORIES),
        channel: z.enum(NOTIFICATION_CHANNELS),
        enabled: z.boolean(),
      }),
    )
    .max(60),
  newsCategories: z
    .array(
      z.object({
        categoryId: z.string().min(1).max(64),
        enabled: z.boolean(),
      }),
    )
    .max(200)
    .optional(),
  locale: z.enum(LOCALES).optional(),
});

export async function GET() {
  try {
    const user = await requireUserSession();
    const preferences = await getNotificationPreferences(user.id);
    return noStoreJson(preferences);
  } catch (error) {
    return errorResponse('api:account:notifications:preferences:get', error);
  }
}

export async function PATCH(request: Request) {
  try {
    if (!isStrictSameOriginRequest(request)) {
      return noStoreJson({ error: 'FORBIDDEN', message: 'Cross-origin request rejected.' }, 403);
    }
    const user = await requireUserSession();
    const limited = await enforceRateLimits([
      { scope: 'notificationPreference', identifier: user.id },
    ]);
    if (limited) {
      return limited;
    }
    const body = await readJsonObject(request);
    if (!body.ok) {
      return body.response;
    }
    const parsed = preferenceUpdateSchema.safeParse(body.body);
    if (!parsed.success) {
      return noStoreJson(
        {
          error: 'VALIDATION_ERROR',
          message: 'Bitte prüfe die Einstellungen.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }
    const preferences = await updateNotificationPreferences({
      userId: user.id,
      preferences: parsed.data.preferences,
      ...(parsed.data.newsCategories !== undefined
        ? { newsCategories: parsed.data.newsCategories }
        : {}),
      ...(parsed.data.locale !== undefined ? { locale: parsed.data.locale } : {}),
    });
    return noStoreJson({ preferences });
  } catch (error) {
    return errorResponse('api:account:notifications:preferences:patch', error);
  }
}
