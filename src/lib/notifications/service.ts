/**
 * Central notification service (Phase 4).
 *
 * Every module (account, news, store, developer portal, moderation, admin)
 * creates user notifications through `notify` / `notifyMany`. The service owns
 * authorization of admin broadcasts, preference resolution, idempotency,
 * channel selection, rate limiting, rendering and retention. It never stores
 * translated copies: the reader's current language is applied at read time.
 */
import { and } from '@prisma/orm-postgres/orm-client';
import { db } from '../db';
import { AuthError, ForbiddenError, NotFoundError } from '../auth-service';
import { getTranslator } from '@/i18n/messages';
import { DEFAULT_LOCALE, parseLocale, type Locale } from '@/i18n/config';
import { localizeRecords } from '../content-translations';
import { getEffectivePermissionsWithOrm } from '../permission-service';
import { hasPermissionKey, isPermissionKey, type PermissionKey } from '../permissions';
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_DEFAULT_PAGE_SIZE,
  NOTIFICATION_EXTERNAL_RATE_LIMIT,
  NOTIFICATION_MAX_PAGE_SIZE,
  NOTIFICATION_RETENTION_DAYS,
  NOTIFICATION_TEMPLATES,
  MANDATORY_CATEGORIES,
  defaultPreferenceEnabled,
  getNotificationTemplate,
  isNotificationChannel,
  isNotificationCategory,
  isNotificationStatusFilter,
  type NotificationCategory,
  type NotificationChannel,
  type NotificationDeliveryStatus,
  type NotificationPriority,
  type NotificationStatusFilter,
  type NotificationTemplateKey,
} from './catalog';
import {
  getNotificationChannelAdapter,
  isNotificationChannelAvailable,
  listNotificationChannelAvailability,
} from './channels';

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type OrmClient = typeof db.orm;

export type NotificationRow = {
  id: string;
  userId: string;
  category: NotificationCategory;
  priority: NotificationPriority;
  templateKey: string;
  params: string;
  linkPath: string | null;
  dedupeKey: string | null;
  mandatory: boolean;
  readAt: Temporal.Instant | null;
  archivedAt: Temporal.Instant | null;
  createdAt: Temporal.Instant;
  expiresAt: Temporal.Instant | null;
};

export type DeliveryRow = {
  id: string;
  notificationId: string;
  channel: NotificationChannel;
  status: NotificationDeliveryStatus;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: Temporal.Instant | null;
  lastAttemptAt: Temporal.Instant | null;
  sentAt: Temporal.Instant | null;
  lastErrorCode: string | null;
  createdAt: Temporal.Instant;
  updatedAt: Temporal.Instant;
};

type PreferenceRow = {
  id: string;
  userId: string;
  category: NotificationCategory;
  channel: NotificationChannel;
  enabled: boolean;
};

export type NotificationView = {
  id: string;
  category: NotificationCategory;
  priority: NotificationPriority;
  mandatory: boolean;
  title: string;
  body: string;
  linkPath: string | null;
  read: boolean;
  archived: boolean;
  readAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  expiresAt: string | null;
};

export type NotificationParams = Record<string, string | number | boolean>;

export type NotifyInput = {
  userId: string;
  templateKey: NotificationTemplateKey;
  params?: NotificationParams;
  linkPath?: string | null;
  dedupeKey?: string | null;
  channels?: readonly NotificationChannel[];
  priority?: NotificationPriority;
  expiresAt?: Temporal.Instant | null;
  now?: Temporal.Instant;
};

export type NotifyResult = {
  created: boolean;
  notificationId: string | null;
  deduplicated: boolean;
  skippedReason?: 'NO_USER' | 'NO_CHANNELS';
  channelStatuses?: Partial<Record<NotificationChannel, NotificationDeliveryStatus>>;
};

const FORBIDDEN_PARAM_KEY =
  /pass(word)?|secret|token|api[-_]?key|authorization|cookie|session|credential|hash|email/i;
const MAX_PARAM_KEYS = 20;
const MAX_PARAM_VALUE_LENGTH = 500;
const MAX_LINK_LENGTH = 500;
const MAX_DEDUPE_LENGTH = 250;

function sanitizeParams(params: NotificationParams | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!params) {
    return result;
  }
  const entries = Object.entries(params);
  if (entries.length > MAX_PARAM_KEYS) {
    throw new AuthError('Zu viele Parameter für die Benachrichtigung.', 400, 'VALIDATION_ERROR');
  }
  for (const [key, value] of entries) {
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,40}$/.test(key) || FORBIDDEN_PARAM_KEY.test(key)) {
      throw new AuthError(
        'Unzulässiger Parameter für die Benachrichtigung.',
        400,
        'VALIDATION_ERROR',
      );
    }
    if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
      throw new AuthError('Ungültiger Parameterwert.', 400, 'VALIDATION_ERROR');
    }
    if (typeof value === 'number' && !Number.isFinite(value)) {
      throw new AuthError('Ungültiger Parameterwert.', 400, 'VALIDATION_ERROR');
    }
    const text = String(value);
    if (text.length > MAX_PARAM_VALUE_LENGTH) {
      throw new AuthError('Parameterwert ist zu lang.', 400, 'VALIDATION_ERROR');
    }
    result[key] = text;
  }
  return result;
}

/** Links are relative internal paths only; external/phishing URLs are rejected. */
export function sanitizeNotificationLinkPath(value: string | null | undefined): string | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const trimmed = value.trim();
  if (
    trimmed.length > MAX_LINK_LENGTH ||
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    /[\u0000-\u001f\u007f]/.test(trimmed)
  ) {
    throw new AuthError('Ungültiger Link für die Benachrichtigung.', 400, 'VALIDATION_ERROR');
  }
  return trimmed;
}

function sanitizeDedupeKey(value: string | null | undefined): string | null {
  if (value === null || value === undefined || value.trim() === '') {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length > MAX_DEDUPE_LENGTH || /[\u0000-\u001f\u007f]/.test(trimmed)) {
    throw new AuthError('Ungültiger Deduplizierungsschlüssel.', 400, 'VALIDATION_ERROR');
  }
  return trimmed;
}

export function parseNotificationParams(raw: string): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return {};
    }
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        result[key] = String(value);
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function renderNotification(row: NotificationRow, locale: Locale): NotificationView {
  const t = getTranslator(locale);
  const template = getNotificationTemplate(row.templateKey);
  const params = parseNotificationParams(row.params);
  const title = template ? t(template.titleKey, params) : t('notifications.fallbackUnknown');
  const body = template ? t(template.bodyKey, params) : '';
  return {
    id: row.id,
    category: row.category,
    priority: row.priority,
    mandatory: row.mandatory,
    title,
    body,
    linkPath: row.linkPath,
    read: row.readAt !== null,
    archived: row.archivedAt !== null,
    readAt: row.readAt ? row.readAt.toString() : null,
    archivedAt: row.archivedAt ? row.archivedAt.toString() : null,
    createdAt: row.createdAt.toString(),
    expiresAt: row.expiresAt ? row.expiresAt.toString() : null,
  };
}

function preferenceMap(rows: readonly PreferenceRow[]): Map<string, boolean> {
  const map = new Map<string, boolean>();
  for (const row of rows) {
    map.set(`${row.category}:${row.channel}`, row.enabled);
  }
  return map;
}

function isPreferenceEnabled(
  preferences: Map<string, boolean>,
  category: NotificationCategory,
  channel: NotificationChannel,
): boolean {
  const key = `${category}:${channel}`;
  if (preferences.has(key)) {
    return preferences.get(key) === true;
  }
  return defaultPreferenceEnabled(category, channel);
}

async function countRecentExternalDeliveries(
  userId: string,
  category: NotificationCategory,
  since: Temporal.Instant,
): Promise<number> {
  const plan = db.raw
    .sql`
      SELECT count(*)::int4 AS "count"
      FROM "NotificationDelivery" d
      JOIN "Notification" n ON n."id" = d."notificationId"
      WHERE n."userId" = ${userId}
        AND n."category"::text = ${category}
        AND d."channel"::text <> 'IN_APP'
        AND d."createdAt" > to_timestamp((${since.epochMilliseconds}::bigint)::double precision / 1000)
    `
    .returnsRow({ count: 'pg/int4@1' })
    .build();
  const rows = (await db.query(plan)) as { count: number }[];
  return rows[0]?.count ?? 0;
}

/**
 * Create one notification for one user.
 *
 * Deduplication is enforced by the unique `(userId, dedupeKey)` index and a
 * pre-check; a concurrent duplicate returns the original notification instead
 * of creating a second entry or second set of deliveries.
 */
export async function notify(input: NotifyInput): Promise<NotifyResult> {
  const template = getNotificationTemplate(input.templateKey);
  if (!template) {
    throw new AuthError('Unbekannte Benachrichtigungsvorlage.', 400, 'VALIDATION_ERROR');
  }
  if (!input.userId || typeof input.userId !== 'string') {
    throw new AuthError('Empfänger fehlt.', 400, 'VALIDATION_ERROR');
  }

  const params = sanitizeParams(input.params);
  const linkPath = sanitizeNotificationLinkPath(input.linkPath);
  const dedupeKey = sanitizeDedupeKey(input.dedupeKey);
  const now = input.now ?? Temporal.Now.instant();

  if (input.channels) {
    for (const channel of input.channels) {
      if (!isNotificationChannel(channel)) {
        throw new AuthError('Unbekannter Kanal.', 400, 'VALIDATION_ERROR');
      }
    }
  }

  const findExisting = async (): Promise<NotificationRow | null> => {
    if (!dedupeKey) {
      return null;
    }
    return (await db.orm.public.Notification.where({
      userId: input.userId,
      dedupeKey,
    }).first()) as NotificationRow | null;
  };

  const existing = await findExisting();
  if (existing) {
    return {
      created: false,
      notificationId: existing.id,
      deduplicated: true,
    };
  }

  const user = await db.orm.public.User.first({ id: input.userId });
  if (!user) {
    return { created: false, notificationId: null, deduplicated: false, skippedReason: 'NO_USER' };
  }

  const prefRows = (await db.orm.public.NotificationPreference.where({
    userId: input.userId,
  }).all()) as PreferenceRow[];
  const preferences = preferenceMap(prefRows);

  const explicit = input.channels ? new Set(input.channels) : null;
  const selected: NotificationChannel[] = [];
  for (const channel of NOTIFICATION_CHANNELS) {
    const candidate = explicit ? explicit.has(channel) : true;
    if (!candidate) {
      // Mandatory security notices always include in-app, even if a caller
      // passes a narrower channel list.
      if (template.mandatory && channel === 'IN_APP') {
        selected.push(channel);
      }
      continue;
    }
    if (template.mandatory && channel === 'IN_APP') {
      selected.push(channel);
      continue;
    }
    if (isPreferenceEnabled(preferences, template.category, channel)) {
      selected.push(channel);
    }
  }

  if (selected.length === 0) {
    // Optional message and every channel is disabled: do not create a row
    // that the user would never see.
    return { created: false, notificationId: null, deduplicated: false, skippedReason: 'NO_CHANNELS' };
  }

  const externalSelected = selected.some((channel) => channel !== 'IN_APP');
  let externalRateLimited = false;
  if (externalSelected) {
    const since = now.subtract({ seconds: NOTIFICATION_EXTERNAL_RATE_LIMIT.windowSeconds });
    const recent = await countRecentExternalDeliveries(input.userId, template.category, since);
    externalRateLimited = recent >= NOTIFICATION_EXTERNAL_RATE_LIMIT.limit;
  }

  const expiresAt = input.expiresAt === undefined
    ? now.add({ hours: NOTIFICATION_RETENTION_DAYS * 24 })
    : input.expiresAt;

  try {
    const notification = await db.transaction(async (tx) => {
      const created = (await tx.orm.public.Notification.create({
        userId: input.userId,
        category: template.category,
        priority: input.priority ?? template.priority,
        templateKey: template.key,
        params: JSON.stringify(params),
        linkPath,
        dedupeKey,
        mandatory: template.mandatory,
        expiresAt,
      })) as NotificationRow;

      for (const channel of selected) {
        if (channel === 'IN_APP') {
          await tx.orm.public.NotificationDelivery.create({
            notificationId: created.id,
            channel,
            status: 'SENT',
            attempts: 1,
            maxAttempts: 1,
            nextAttemptAt: null,
            lastAttemptAt: now,
            sentAt: now,
            lastErrorCode: null,
          });
          continue;
        }
        if (externalRateLimited) {
          await tx.orm.public.NotificationDelivery.create({
            notificationId: created.id,
            channel,
            status: 'SKIPPED',
            attempts: 0,
            nextAttemptAt: null,
            lastErrorCode: 'RATE_LIMITED',
          });
          continue;
        }
        const adapter = getNotificationChannelAdapter(channel);
        if (!adapter || !adapter.available) {
          await tx.orm.public.NotificationDelivery.create({
            notificationId: created.id,
            channel,
            status: 'SKIPPED',
            attempts: 0,
            nextAttemptAt: null,
            lastErrorCode: 'CHANNEL_NOT_AVAILABLE',
          });
          continue;
        }
        await tx.orm.public.NotificationDelivery.create({
          notificationId: created.id,
          channel,
          status: 'PENDING',
          attempts: 0,
          nextAttemptAt: now,
          lastErrorCode: null,
        });
      }
      return created;
    });

    return {
      created: true,
      notificationId: notification.id,
      deduplicated: false,
    };
  } catch (error) {
    const raced = await findExisting();
    if (raced) {
      return { created: false, notificationId: raced.id, deduplicated: true };
    }
    throw error;
  }
}

/**
 * Notify several recipients through the same central service. Deduplication is
 * per recipient, so the same `dedupeKey` (for example `news:published:<id>`)
 * reaches every interested user exactly once.
 */
export async function notifyMany(
  userIds: readonly string[],
  input: Omit<NotifyInput, 'userId'>,
): Promise<{ recipients: number; created: number; deduplicated: number; skipped: number }> {
  const unique = [...new Set(userIds.filter((id) => typeof id === 'string' && id.length > 0))];
  let created = 0;
  let deduplicated = 0;
  let skipped = 0;
  for (const userId of unique) {
    const result = await notify({ ...input, userId });
    if (result.created) {
      created += 1;
    } else if (result.deduplicated) {
      deduplicated += 1;
    } else {
      skipped += 1;
    }
  }
  return { recipients: unique.length, created, deduplicated, skipped };
}

/**
 * Create a notification without letting a notification failure break the
 * triggering business action. Only a stable scope and error name are logged.
 */
export async function notifySafely(
  input: NotifyInput,
  scope = 'notifications.notify',
): Promise<NotifyResult | null> {
  try {
    return await notify(input);
  } catch (error) {
    console.error(
      `[${scope}] notification failed`,
      error instanceof Error ? error.name : 'unknown',
    );
    return null;
  }
}

/** Resolve active users for a role/audience (used by admin broadcasts). */
export async function resolveNotificationAudience(input: {
  role?: 'USER' | 'DEVELOPER' | 'ADMIN' | 'SYSTEM_ADMIN';
  permission?: PermissionKey;
  includeSuspended?: boolean;
}): Promise<string[]> {
  const users = await db.orm.public.User.where(
    input.includeSuspended ? {} : { status: 'ACTIVE' },
  ).select('id', 'role').all();
  if (input.permission) {
    const ids: string[] = [];
    for (const user of users) {
      const effective = await getEffectivePermissionsWithOrm(db.orm, {
        id: user.id,
        role: user.role as 'USER' | 'DEVELOPER' | 'ADMIN' | 'SYSTEM_ADMIN',
      });
      if (hasPermissionKey(effective, input.permission)) {
        ids.push(user.id);
      }
    }
    return ids;
  }
  if (input.role) {
    return users.filter((user) => user.role === input.role).map((user) => user.id);
  }
  return users.map((user) => user.id);
}

export type SystemAnnouncementAudience =
  | { type: 'ALL' }
  | { type: 'ROLE'; role: 'USER' | 'DEVELOPER' | 'ADMIN' | 'SYSTEM_ADMIN' }
  | { type: 'PERMISSION'; permission: PermissionKey };

export type SystemAnnouncementInput = {
  actorId: string;
  message: string;
  audience: SystemAnnouncementAudience;
  priority?: NotificationPriority;
  linkPath?: string | null;
  dedupeKey?: string | null;
};

const MAX_ANNOUNCEMENT_LENGTH = 2000;

/**
 * Send an administrative system announcement. The actor's granular permission
 * is checked again from PostgreSQL inside the service, not just at the route.
 */
export async function sendSystemAnnouncement(input: SystemAnnouncementInput): Promise<{
  recipients: number;
  created: number;
  deduplicated: number;
  skipped: number;
}> {
  const actor = await db.orm.public.User.first({ id: input.actorId });
  if (!actor) {
    throw new AuthError('Nicht angemeldet.', 401, 'UNAUTHORIZED');
  }
  const effective = await getEffectivePermissionsWithOrm(db.orm, {
    id: actor.id,
    role: actor.role as 'USER' | 'DEVELOPER' | 'ADMIN' | 'SYSTEM_ADMIN',
  });
  if (!hasPermissionKey(effective, 'system.notifications.manage')) {
    throw new ForbiddenError(
      'Für Systembenachrichtigungen ist die Berechtigung „system.notifications.manage“ erforderlich.',
    );
  }

  const message = input.message.trim();
  if (message.length < 3 || message.length > MAX_ANNOUNCEMENT_LENGTH) {
    throw new AuthError(
      `Die Nachricht muss zwischen 3 und ${MAX_ANNOUNCEMENT_LENGTH} Zeichen lang sein.`,
      400,
      'VALIDATION_ERROR',
    );
  }
  sanitizeNotificationLinkPath(input.linkPath);

  let userIds: string[];
  if (input.audience.type === 'PERMISSION') {
    if (!isPermissionKey(input.audience.permission)) {
      throw new AuthError('Unbekannte Berechtigung.', 400, 'VALIDATION_ERROR');
    }
    userIds = await resolveNotificationAudience({ permission: input.audience.permission });
  } else if (input.audience.type === 'ROLE') {
    userIds = await resolveNotificationAudience({ role: input.audience.role });
  } else {
    userIds = await resolveNotificationAudience({});
  }

  const dedupeKey = sanitizeDedupeKey(input.dedupeKey) ?? `system:announcement:${crypto.randomUUID()}`;
  const result = await notifyMany(userIds, {
    templateKey: 'system.announcement',
    params: { message },
    priority: input.priority ?? 'INFO',
    linkPath: input.linkPath,
    dedupeKey,
  });

  await db.orm.public.AuditLog.create({
    userId: actor.id,
    action: 'SYSTEM_NOTIFICATION_SENT',
    details: JSON.stringify({
      audienceType: input.audience.type,
      role: input.audience.type === 'ROLE' ? input.audience.role : null,
      permission: input.audience.type === 'PERMISSION' ? input.audience.permission : null,
      recipients: result.recipients,
      created: result.created,
      deduplicated: result.deduplicated,
      priority: input.priority ?? 'INFO',
      dedupeKey,
    }),
    ipAddress: null,
    userAgent: null,
  });

  return result;
}

export async function listNotifications(input: {
  userId: string;
  locale?: string;
  category?: string | null;
  status?: string | null;
  cursor?: string | null;
  limit?: number;
  now?: Temporal.Instant;
}): Promise<{
  items: NotificationView[];
  nextCursor: string | null;
  unreadCount: number;
  total: number;
}> {
  if (!input.userId) {
    throw new ForbiddenError('Zugriff verweigert.');
  }
  const locale: Locale = parseLocale(input.locale) ?? DEFAULT_LOCALE;
  const now = input.now ?? Temporal.Now.instant();
  const limit = Math.min(
    NOTIFICATION_MAX_PAGE_SIZE,
    Math.max(1, Math.floor(input.limit ?? NOTIFICATION_DEFAULT_PAGE_SIZE)),
  );
  const category: NotificationCategory | null = isNotificationCategory(input.category)
    ? input.category
    : null;
  if (input.category && !category) {
    throw new AuthError('Unbekannte Kategorie.', 400, 'VALIDATION_ERROR');
  }
  const status: NotificationStatusFilter = isNotificationStatusFilter(input.status)
    ? input.status
    : 'active';
  if (input.status && !isNotificationStatusFilter(input.status)) {
    throw new AuthError('Unbekannter Statusfilter.', 400, 'VALIDATION_ERROR');
  }

  const rows = (await db.orm.public.Notification.where({ userId: input.userId }).all()) as NotificationRow[];
  const notExpired = rows.filter(
    (row) => row.expiresAt === null || Temporal.Instant.compare(row.expiresAt, now) > 0,
  );
  const unreadCount = notExpired.filter(
    (row) => row.archivedAt === null && row.readAt === null,
  ).length;

  let filtered = category
    ? notExpired.filter((row) => row.category === category)
    : notExpired;
  if (status === 'active') {
    filtered = filtered.filter((row) => row.archivedAt === null);
  } else if (status === 'unread') {
    filtered = filtered.filter((row) => row.archivedAt === null && row.readAt === null);
  } else if (status === 'read') {
    filtered = filtered.filter((row) => row.archivedAt === null && row.readAt !== null);
  } else {
    filtered = filtered.filter((row) => row.archivedAt !== null);
  }

  filtered.sort((a, b) => {
    const cmp = Temporal.Instant.compare(b.createdAt, a.createdAt);
    return cmp !== 0 ? cmp : b.id.localeCompare(a.id);
  });

  let cursor: { createdAt: Temporal.Instant; id: string } | null = null;
  if (input.cursor) {
    try {
      const decoded = JSON.parse(Buffer.from(input.cursor, 'base64url').toString('utf8')) as {
        createdAt?: string;
        id?: string;
      };
      if (decoded.createdAt && decoded.id) {
        const instant = Temporal.Instant.from(decoded.createdAt);
        cursor = { createdAt: instant, id: decoded.id };
      }
    } catch {
      throw new AuthError('Ungültiger Cursor.', 400, 'VALIDATION_ERROR');
    }
    if (!cursor) {
      throw new AuthError('Ungültiger Cursor.', 400, 'VALIDATION_ERROR');
    }
  }

  const remaining = cursor
    ? filtered.filter((row) => {
        const cmp = Temporal.Instant.compare(row.createdAt, cursor!.createdAt);
        return cmp < 0 || (cmp === 0 && row.id < cursor!.id);
      })
    : filtered;

  const page = remaining.slice(0, limit);
  const hasMore = remaining.length > limit;
  const last = page[page.length - 1];
  const nextCursor =
    hasMore && last
      ? Buffer.from(
          JSON.stringify({ createdAt: last.createdAt.toString(), id: last.id }),
          'utf8',
        ).toString('base64url')
      : null;

  return {
    items: page.map((row) => renderNotification(row, locale)),
    nextCursor,
    unreadCount,
    total: filtered.length,
  };
}

export async function getUnreadNotificationCount(userId: string): Promise<number> {
  if (!userId) {
    return 0;
  }
  const now = Temporal.Now.instant();
  const rows = (await db.orm.public.Notification.where({
    userId,
    readAt: null,
    archivedAt: null,
  }).all()) as NotificationRow[];
  return rows.filter(
    (row) => row.expiresAt === null || Temporal.Instant.compare(row.expiresAt, now) > 0,
  ).length;
}

async function requireOwnNotification(
  userId: string,
  notificationId: string,
): Promise<NotificationRow> {
  if (!userId || !notificationId) {
    throw new NotFoundError('Benachrichtigung nicht gefunden.');
  }
  const row = (await db.orm.public.Notification.where({
    id: notificationId,
    userId,
  }).first()) as NotificationRow | null;
  if (!row) {
    // IDOR protection: a foreign or unknown id is indistinguishable.
    throw new NotFoundError('Benachrichtigung nicht gefunden.');
  }
  return row;
}

export async function markNotificationRead(input: {
  userId: string;
  notificationId: string;
  locale?: string;
  now?: Temporal.Instant;
}): Promise<NotificationView> {
  const row = await requireOwnNotification(input.userId, input.notificationId);
  const now = input.now ?? Temporal.Now.instant();
  let updated = row;
  if (row.readAt === null) {
    await db.orm.public.Notification.where({ id: row.id, userId: input.userId }).update({
      readAt: now,
    });
    updated = { ...row, readAt: now };
  }
  return renderNotification(updated, parseLocale(input.locale) ?? DEFAULT_LOCALE);
}

export async function markNotificationArchived(input: {
  userId: string;
  notificationId: string;
  locale?: string;
  now?: Temporal.Instant;
}): Promise<NotificationView> {
  const row = await requireOwnNotification(input.userId, input.notificationId);
  const now = input.now ?? Temporal.Now.instant();
  await db.orm.public.Notification.where({ id: row.id, userId: input.userId }).update({
    archivedAt: row.archivedAt ?? now,
    readAt: row.readAt ?? now,
  });
  return renderNotification(
    { ...row, archivedAt: row.archivedAt ?? now, readAt: row.readAt ?? now },
    parseLocale(input.locale) ?? DEFAULT_LOCALE,
  );
}

export async function markAllNotificationsRead(input: {
  userId: string;
  now?: Temporal.Instant;
}): Promise<{ updated: number }> {
  const now = input.now ?? Temporal.Now.instant();
  const unread = (await db.orm.public.Notification.where((notification) =>
    and(
      notification.userId.eq(input.userId),
      notification.readAt.isNull(),
      notification.archivedAt.isNull(),
    ),
  ).all()) as NotificationRow[];
  for (const row of unread) {
    await db.orm.public.Notification.where({ id: row.id, userId: input.userId }).update({
      readAt: now,
    });
  }
  return { updated: unread.length };
}

export type NotificationPreferenceCell = {
  category: NotificationCategory;
  channel: NotificationChannel;
  enabled: boolean;
  defaultEnabled: boolean;
  locked: boolean;
  available: boolean;
};

export type NewsCategoryNotificationOption = {
  categoryId: string;
  slug: string;
  name: string;
  icon: string | null;
  color: string | null;
  enabled: boolean;
};

export type NotificationPreferencesView = {
  categories: {
    category: NotificationCategory;
    mandatoryInApp: boolean;
  }[];
  channels: {
    channel: NotificationChannel;
    available: boolean;
    external: boolean;
  }[];
  preferences: NotificationPreferenceCell[];
  /** Optional per-news-category opt-outs; a missing row means enabled. */
  newsCategories?: NewsCategoryNotificationOption[];
};

export function isPreferenceLocked(
  category: NotificationCategory,
  channel: NotificationChannel,
): boolean {
  return channel === 'IN_APP' && MANDATORY_CATEGORIES.includes(category);
}

type CategoryPreferenceRow = {
  id: string;
  userId: string;
  categoryId: string;
  enabled: boolean;
};

type CategoryRowForPrefs = {
  id: string;
  slug: string;
  name: string;
  icon: string | null;
  color: string | null;
  sortOrder: number;
};

export async function getNotificationPreferences(
  userId: string,
  locale: Locale = DEFAULT_LOCALE,
): Promise<NotificationPreferencesView> {
  const [rows, categoryRows, categoryPrefs] = await Promise.all([
    db.orm.public.NotificationPreference.where({ userId }).all(),
    db.orm.public.NewsCategory.where({ isActive: true })
      .select('id', 'slug', 'name', 'icon', 'color', 'sortOrder')
      .all(),
    db.orm.public.NewsCategoryNotificationPreference.where({ userId }).all(),
  ]);
  const prefs = preferenceMap(rows as PreferenceRow[]);
  const categoryPrefMap = new Map(
    (categoryPrefs as CategoryPreferenceRow[]).map((pref) => [pref.categoryId, pref.enabled]),
  );
  const sortedCategories = [...(categoryRows as unknown as CategoryRowForPrefs[])].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'de'),
  );
  const localizedCategories = await localizeRecords(
    'NewsCategory',
    locale,
    sortedCategories.map((category) => ({
      id: category.id,
      slug: category.slug,
      name: category.name,
    })),
  );
  const newsCategories: NewsCategoryNotificationOption[] = localizedCategories.map((category) => {
    const source = sortedCategories.find((row) => row.id === category.id);
    return {
      categoryId: category.id,
      slug: category.slug,
      name: category.name,
      icon: source?.icon ?? null,
      color: source?.color ?? null,
      enabled: categoryPrefMap.get(category.id) ?? true,
    };
  });
  const channels = listNotificationChannelAvailability();
  const context = {
    channels: channels.map((entry) => ({
      channel: entry.channel,
      available: entry.available,
      external: entry.external,
    })),
  };
  const preferences: NotificationPreferenceCell[] = [];
  for (const category of NOTIFICATION_CATEGORIES) {
    for (const channel of NOTIFICATION_CHANNELS) {
      const locked = isPreferenceLocked(category, channel);
      const available = channels.find((entry) => entry.channel === channel)?.available ?? false;
      const defaultEnabled = defaultPreferenceEnabled(category, channel);
      const enabled = locked
        ? true
        : prefs.has(`${category}:${channel}`)
          ? prefs.get(`${category}:${channel}`) === true
          : defaultEnabled;
      preferences.push({ category, channel, enabled, defaultEnabled, locked, available });
    }
  }
  return {
    categories: NOTIFICATION_CATEGORIES.map((category) => ({
      category,
      mandatoryInApp: MANDATORY_CATEGORIES.includes(category),
    })),
    ...context,
    preferences,
    newsCategories,
  };
}

export type PreferenceUpdate = {
  category: NotificationCategory;
  channel: NotificationChannel;
  enabled: boolean;
};

/**
 * Save explicit preferences. Mandatory in-app cells stay enabled regardless of
 * input; unavailable external channels cannot be enabled yet (their adapter
 * does not exist). Every accepted change is written to the audit log.
 */
export type NewsCategoryPreferenceUpdate = {
  categoryId: string;
  enabled: boolean;
};

export async function updateNotificationPreferences(input: {
  userId: string;
  preferences: readonly PreferenceUpdate[];
  newsCategories?: readonly NewsCategoryPreferenceUpdate[];
  locale?: Locale;
}): Promise<NotificationPreferencesView> {
  const rows = (await db.orm.public.NotificationPreference.where({ userId: input.userId }).all()) as PreferenceRow[];
  const existing = preferenceMap(rows);
  const changed: PreferenceUpdate[] = [];

  for (const entry of input.preferences) {
    if (!isNotificationCategory(entry.category) || !isNotificationChannel(entry.channel)) {
      throw new AuthError('Unbekannte Kategorie oder unbekannter Kanal.', 400, 'VALIDATION_ERROR');
    }
    if (typeof entry.enabled !== 'boolean') {
      throw new AuthError('Ungültiger Wert.', 400, 'VALIDATION_ERROR');
    }
    const locked = isPreferenceLocked(entry.category, entry.channel);
    let enabled = entry.enabled;
    if (locked) {
      enabled = true;
    } else if (entry.enabled && !isNotificationChannelAvailable(entry.channel)) {
      throw new AuthError('Dieser Kanal ist noch nicht verfügbar.', 400, 'CHANNEL_NOT_AVAILABLE');
    }
    const key = `${entry.category}:${entry.channel}`;
    const previous = existing.has(key)
      ? existing.get(key) === true
      : defaultPreferenceEnabled(entry.category, entry.channel);
    if (previous !== enabled || !existing.has(key)) {
      changed.push({ category: entry.category, channel: entry.channel, enabled });
    }
    existing.set(key, enabled);
  }

  const categoryChanged: NewsCategoryPreferenceUpdate[] = [];
  if (input.newsCategories && input.newsCategories.length > 0) {
    const [activeCategories, currentCategoryPrefs] = await Promise.all([
      db.orm.public.NewsCategory.where({ isActive: true }).select('id').all(),
      db.orm.public.NewsCategoryNotificationPreference.where({ userId: input.userId }).all(),
    ]);
    const activeIds = new Set(activeCategories.map((category) => category.id));
    const currentMap = new Map(
      (currentCategoryPrefs as CategoryPreferenceRow[]).map((pref) => [
        pref.categoryId,
        pref.enabled,
      ]),
    );
    const seen = new Set<string>();
    for (const entry of input.newsCategories) {
      if (!activeIds.has(entry.categoryId)) {
        throw new AuthError('Unbekannte News-Kategorie.', 400, 'VALIDATION_ERROR');
      }
      if (typeof entry.enabled !== 'boolean') {
        throw new AuthError('Ungültiger Wert.', 400, 'VALIDATION_ERROR');
      }
      if (seen.has(entry.categoryId)) {
        throw new AuthError('News-Kategorie wurde doppelt übermittelt.', 400, 'VALIDATION_ERROR');
      }
      seen.add(entry.categoryId);
      const previous = currentMap.get(entry.categoryId) ?? true;
      if (previous !== entry.enabled) {
        categoryChanged.push({ categoryId: entry.categoryId, enabled: entry.enabled });
        currentMap.set(entry.categoryId, entry.enabled);
      }
    }
  }

  if (changed.length > 0 || categoryChanged.length > 0) {
    await db.transaction(async (tx) => {
      for (const entry of changed) {
        const current = (await tx.orm.public.NotificationPreference.where({
          userId: input.userId,
          category: entry.category,
          channel: entry.channel,
        }).first()) as PreferenceRow | null;
        if (current) {
          await tx.orm.public.NotificationPreference.where({ id: current.id }).update({
            enabled: entry.enabled,
          });
        } else {
          await tx.orm.public.NotificationPreference.create({
            userId: input.userId,
            category: entry.category,
            channel: entry.channel,
            enabled: entry.enabled,
          });
        }
      }
      for (const entry of categoryChanged) {
        const current = (await tx.orm.public.NewsCategoryNotificationPreference.where({
          userId: input.userId,
          categoryId: entry.categoryId,
        }).first()) as CategoryPreferenceRow | null;
        if (current) {
          await tx.orm.public.NewsCategoryNotificationPreference.where({ id: current.id }).update({
            enabled: entry.enabled,
          });
        } else {
          await tx.orm.public.NewsCategoryNotificationPreference.create({
            userId: input.userId,
            categoryId: entry.categoryId,
            enabled: entry.enabled,
          });
        }
      }
      await tx.orm.public.AuditLog.create({
        userId: input.userId,
        action: 'NOTIFICATION_PREFERENCES_UPDATED',
        details: JSON.stringify({ changed, newsCategoryChanges: categoryChanged }),
        ipAddress: null,
        userAgent: null,
      });
    });
  }

  return getNotificationPreferences(input.userId, input.locale ?? DEFAULT_LOCALE);
}

/**
 * Remove users who disabled notifications for one news category. The global
 * `NEWS` preference stays in the central notification service; this applies
 * the optional per-category opt-out.
 */
export async function filterRecipientsForNewsCategory(
  recipientIds: readonly string[],
  categoryId: string | null | undefined,
): Promise<string[]> {
  if (!categoryId || recipientIds.length === 0) return [...recipientIds];
  const rows = (await db.orm.public.NewsCategoryNotificationPreference.where((pref) =>
    and(
      pref.categoryId.eq(categoryId),
      pref.userId.in([...recipientIds]),
      pref.enabled.eq(false),
    ),
  )
    .select('userId')
    .all()) as { userId: string }[];
  const optedOut = new Set(rows.map((row) => row.userId));
  return recipientIds.filter((id) => !optedOut.has(id));
}

/** Delete expired notifications in bounded batches (cascade removes deliveries). */
export async function purgeExpiredNotifications(input: {
  now?: Temporal.Instant;
  limit?: number;
} = {}): Promise<{ deleted: number }> {
  const now = input.now ?? Temporal.Now.instant();
  const limit = Math.min(Math.max(input.limit ?? 500, 1), 1000);
  const expired = (await db.orm.public.Notification.where((notification) =>
    notification.expiresAt.lte(now),
  )
    .select('id')
    .limit(limit)
    .all()) as { id: string }[];
  let deleted = 0;
  for (const row of expired) {
    await db.orm.public.Notification.where({ id: row.id }).delete();
    deleted += 1;
  }
  return { deleted };
}

/** Delivery rows for tests and diagnostics (never exposed through user APIs). */
export async function getNotificationDeliveriesForUser(
  userId: string,
): Promise<{ notification: NotificationRow; deliveries: DeliveryRow[] }[]> {
  const notifications = (await db.orm.public.Notification.where({ userId }).all()) as NotificationRow[];
  const result: { notification: NotificationRow; deliveries: DeliveryRow[] }[] = [];
  for (const notification of notifications) {
    const deliveries = (await db.orm.public.NotificationDelivery.where({
      notificationId: notification.id,
    }).all()) as DeliveryRow[];
    result.push({ notification, deliveries });
  }
  return result;
}

export async function getNotificationAdminStats(): Promise<{
  total: number;
  unread: number;
  archived: number;
  mandatory: number;
  deliveries: Record<string, Record<string, number>>;
}> {
  const rows = (await db.orm.public.Notification.all()) as NotificationRow[];
  const deliveries = (await db.orm.public.NotificationDelivery.all()) as DeliveryRow[];
  const summary: Record<string, Record<string, number>> = {};
  for (const delivery of deliveries) {
    const channel = delivery.channel;
    summary[channel] ??= {};
    summary[channel][delivery.status] = (summary[channel][delivery.status] ?? 0) + 1;
  }
  return {
    total: rows.length,
    unread: rows.filter((row) => row.readAt === null && row.archivedAt === null).length,
    archived: rows.filter((row) => row.archivedAt !== null).length,
    mandatory: rows.filter((row) => row.mandatory).length,
    deliveries: summary,
  };
}

export const NOTIFICATION_TEMPLATE_LIST = Object.values(NOTIFICATION_TEMPLATES);
export type { OrmClient, Transaction };
