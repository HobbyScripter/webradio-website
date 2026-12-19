/**
 * Durable external-channel delivery worker (Phase 4).
 *
 * In-app deliveries are SENT immediately. External deliveries (email, desktop,
 * Discord, push) are queued as PENDING rows. This worker claims one row at a
 * time with a row lock, calls the registered adapter outside the lock and
 * stores only a stable result status and error code. Failures are retried with
 * exponential backoff up to `maxAttempts`; unregistered adapters are SKIPPED.
 *
 * Sensitive payloads are never logged. A worker run returns counts only.
 */
import { and, or } from '@prisma/orm-postgres/orm-client';
import { db } from '../db';
import { getTranslator } from '@/i18n/messages';
import { DEFAULT_LOCALE, parseLocale } from '@/i18n/config';
import { backoffInstant, getNotificationTemplate, type NotificationTemplateKey } from './catalog';
import {
  getNotificationChannelAdapter,
  type NotificationChannelResult,
  type RenderedNotification,
} from './channels';
import { parseNotificationParams, type DeliveryRow, type NotificationRow } from './service';

type UserRow = { id: string; email: string; name: string | null; locale: string | null };

export type ProcessDeliveriesResult = {
  processed: number;
  sent: number;
  retry: number;
  failed: number;
  skipped: number;
};

function renderTemplate(notification: NotificationRow, locale: string): RenderedNotification | null {
  const template = getNotificationTemplate(notification.templateKey);
  if (!template) {
    return null;
  }
  const t = getTranslator(parseLocale(locale) ?? DEFAULT_LOCALE);
  const params = parseNotificationParams(notification.params);
  return {
    title: t(template.titleKey, params),
    body: t(template.bodyKey, params),
    linkPath: notification.linkPath,
  };
}

function outcomeForError(error: unknown): NotificationChannelResult {
  void error;
  return { status: 'RETRY', errorCode: 'DELIVERY_EXCEPTION' };
}

export async function processDueNotificationDeliveries(input: {
  limit?: number;
  now?: Temporal.Instant;
} = {}): Promise<ProcessDeliveriesResult> {
  const now = input.now ?? Temporal.Now.instant();
  const limit = Math.min(Math.max(input.limit ?? 25, 1), 100);
  const result: ProcessDeliveriesResult = {
    processed: 0,
    sent: 0,
    retry: 0,
    failed: 0,
    skipped: 0,
  };

  const due = (await db.orm.public.NotificationDelivery.where((delivery) =>
    and(
      or(delivery.status.eq('PENDING'), delivery.status.eq('RETRY')),
      delivery.nextAttemptAt.lte(now),
    ),
  )
    .orderBy((delivery) => delivery.nextAttemptAt.asc())
    .limit(limit)
    .select('id')
    .all()) as { id: string }[];

  for (const candidate of due) {
    // Claim one row at a time; a concurrent worker skips locked rows.
    const claim = await db.transaction(async (tx) => {
      const delivery = (await tx.orm.public.NotificationDelivery.where({
        id: candidate.id,
      })
        .forUpdate({ skipLocked: true })
        .first()) as DeliveryRow | null;
      if (!delivery) {
        return null;
      }
      if (
        (delivery.status !== 'PENDING' && delivery.status !== 'RETRY') ||
        !delivery.nextAttemptAt ||
        Temporal.Instant.compare(delivery.nextAttemptAt, now) > 0
      ) {
        return null;
      }
      const notification = (await tx.orm.public.Notification.first({
        id: delivery.notificationId,
      })) as NotificationRow | null;
      if (!notification) {
        await tx.orm.public.NotificationDelivery.where({ id: delivery.id }).update({
          status: 'FAILED',
          lastErrorCode: 'NOTIFICATION_NOT_FOUND',
          nextAttemptAt: null,
          lastAttemptAt: now,
        });
        return { kind: 'missing' as const };
      }
      const user = (await tx.orm.public.User.first({
        id: notification.userId,
      })) as UserRow | null;
      if (!user) {
        await tx.orm.public.NotificationDelivery.where({ id: delivery.id }).update({
          status: 'SKIPPED',
          lastErrorCode: 'NO_RECIPIENT',
          nextAttemptAt: null,
          lastAttemptAt: now,
        });
        return { kind: 'missing' as const };
      }

      const attempts = delivery.attempts + 1;
      await tx.orm.public.NotificationDelivery.where({ id: delivery.id }).update({
        attempts,
        lastAttemptAt: now,
        // Short lease so a crashed worker retries instead of losing the row.
        nextAttemptAt: now.add({ minutes: 5 }),
      });
      return {
        kind: 'ready' as const,
        delivery: { ...delivery, attempts },
        notification,
        user,
      };
    });

    if (!claim || claim.kind === 'missing') {
      continue;
    }

    result.processed += 1;
    const { delivery, notification, user } = claim;
    const adapter = getNotificationChannelAdapter(delivery.channel);
    const rendered = renderTemplate(notification, user.locale ?? DEFAULT_LOCALE);

    let outcome: NotificationChannelResult;
    if (!adapter || !adapter.available) {
      outcome = { status: 'SKIPPED', errorCode: 'CHANNEL_NOT_AVAILABLE' };
    } else if (!rendered) {
      outcome = { status: 'FAILED', errorCode: 'TEMPLATE_UNKNOWN' };
    } else {
      try {
        outcome = await adapter.send({
          deliveryId: delivery.id,
          notificationId: notification.id,
          userId: user.id,
          recipient: {
            email: user.email,
            name: user.name,
            locale: user.locale ?? DEFAULT_LOCALE,
          },
          channel: delivery.channel,
          category: notification.category,
          priority: notification.priority,
          templateKey: notification.templateKey as NotificationTemplateKey,
          params: parseNotificationParams(notification.params),
          rendered,
          createdAt: notification.createdAt.toString(),
        });
      } catch (error) {
        outcome = outcomeForError(error);
      }
    }

    if (outcome.status === 'SENT') {
      await db.orm.public.NotificationDelivery.where({ id: delivery.id }).update({
        status: 'SENT',
        sentAt: now,
        nextAttemptAt: null,
        lastErrorCode: null,
      });
      result.sent += 1;
    } else if (outcome.status === 'SKIPPED') {
      await db.orm.public.NotificationDelivery.where({ id: delivery.id }).update({
        status: 'SKIPPED',
        nextAttemptAt: null,
        lastErrorCode: outcome.errorCode,
      });
      result.skipped += 1;
    } else if (outcome.status === 'FAILED') {
      await db.orm.public.NotificationDelivery.where({ id: delivery.id }).update({
        status: 'FAILED',
        nextAttemptAt: null,
        lastErrorCode: outcome.errorCode,
      });
      result.failed += 1;
    } else {
      if (delivery.attempts >= delivery.maxAttempts) {
        await db.orm.public.NotificationDelivery.where({ id: delivery.id }).update({
          status: 'FAILED',
          nextAttemptAt: null,
          lastErrorCode: outcome.errorCode,
        });
        result.failed += 1;
      } else {
        await db.orm.public.NotificationDelivery.where({ id: delivery.id }).update({
          status: 'RETRY',
          nextAttemptAt: backoffInstant(delivery.attempts, now),
          lastErrorCode: outcome.errorCode,
        });
        result.retry += 1;
      }
    }
  }

  return result;
}
