/**
 * Central notification catalog (Phase 4).
 *
 * This module is pure and shared by services, API routes, UI and tests. It
 * defines the stable categories, priorities, channels, templates and default
 * preference rules. Every module sends notifications through the single
 * service in `service.ts`; no module stores or renders its own inbox.
 */

export const NOTIFICATION_CATEGORIES = [
  'ACCOUNT',
  'SECURITY',
  'NEWS',
  'RELEASES',
  'STORE',
  'DEVELOPER',
  'MODERATION',
  'DISCORD',
  'HEARTBEAT',
  'SYSTEM',
] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const NOTIFICATION_PRIORITIES = ['INFO', 'SUCCESS', 'WARNING', 'CRITICAL'] as const;
export type NotificationPriority = (typeof NOTIFICATION_PRIORITIES)[number];

export const NOTIFICATION_CHANNELS = ['IN_APP', 'EMAIL', 'DESKTOP', 'DISCORD', 'PUSH'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_DELIVERY_STATUSES = [
  'PENDING',
  'SENT',
  'FAILED',
  'RETRY',
  'SKIPPED',
] as const;
export type NotificationDeliveryStatus = (typeof NOTIFICATION_DELIVERY_STATUSES)[number];

export const NOTIFICATION_STATUS_FILTERS = ['active', 'unread', 'read', 'archived'] as const;
export type NotificationStatusFilter = (typeof NOTIFICATION_STATUS_FILTERS)[number];

export type NotificationTemplateDefinition = {
  key: NotificationTemplateKey;
  category: NotificationCategory;
  priority: NotificationPriority;
  /**
   * Mandatory security/system notices can never be suppressed in-app by a
   * preference. External channels still follow explicit opt-in preferences.
   */
  mandatory: boolean;
  titleKey: string;
  bodyKey: string;
};

const TEMPLATE_DEFINITIONS = [
  // Account and security (mandatory in-app)
  { key: 'security.password_changed', category: 'SECURITY', priority: 'WARNING', mandatory: true },
  { key: 'security.email_changed', category: 'SECURITY', priority: 'WARNING', mandatory: true },
  { key: 'security.password_reset_completed', category: 'SECURITY', priority: 'WARNING', mandatory: true },
  { key: 'account.suspended', category: 'ACCOUNT', priority: 'CRITICAL', mandatory: true },
  { key: 'account.suspension_lifted', category: 'ACCOUNT', priority: 'SUCCESS', mandatory: true },

  // News and announcements (optional)
  { key: 'news.published', category: 'NEWS', priority: 'INFO', mandatory: false },

  // Store and developer portal
  { key: 'store.approved', category: 'STORE', priority: 'SUCCESS', mandatory: false },
  { key: 'store.rejected', category: 'STORE', priority: 'WARNING', mandatory: false },
  { key: 'store.changes_requested', category: 'STORE', priority: 'WARNING', mandatory: false },
  { key: 'store.removed', category: 'STORE', priority: 'WARNING', mandatory: false },
  { key: 'developer.application_approved', category: 'DEVELOPER', priority: 'SUCCESS', mandatory: false },
  { key: 'developer.application_rejected', category: 'DEVELOPER', priority: 'INFO', mandatory: false },

  // Moderation and radio station directory
  { key: 'moderation.warning', category: 'MODERATION', priority: 'WARNING', mandatory: true },
  { key: 'moderation.content_removed', category: 'MODERATION', priority: 'WARNING', mandatory: true },
  { key: 'moderation.report_dismissed', category: 'MODERATION', priority: 'INFO', mandatory: false },
  { key: 'moderation.report_resolved', category: 'MODERATION', priority: 'INFO', mandatory: false },
  { key: 'radio.approved', category: 'MODERATION', priority: 'SUCCESS', mandatory: false },
  { key: 'radio.rejected', category: 'MODERATION', priority: 'WARNING', mandatory: false },
  { key: 'radio.suspended', category: 'MODERATION', priority: 'WARNING', mandatory: true },
  { key: 'radio.suspension_lifted', category: 'MODERATION', priority: 'SUCCESS', mandatory: false },
  { key: 'radio.info_requested', category: 'MODERATION', priority: 'INFO', mandatory: false },
  { key: 'radio.status_changed', category: 'MODERATION', priority: 'INFO', mandatory: false },

  // System and prepared future modules
  { key: 'system.announcement', category: 'SYSTEM', priority: 'INFO', mandatory: false },
  { key: 'releases.published', category: 'RELEASES', priority: 'INFO', mandatory: false },
  { key: 'discord.linked', category: 'DISCORD', priority: 'SUCCESS', mandatory: false },
  { key: 'heartbeat.alert', category: 'HEARTBEAT', priority: 'WARNING', mandatory: false },
] as const;

export type NotificationTemplateKey = (typeof TEMPLATE_DEFINITIONS)[number]['key'];

export const NOTIFICATION_TEMPLATES: Record<NotificationTemplateKey, NotificationTemplateDefinition> =
  Object.fromEntries(
    TEMPLATE_DEFINITIONS.map((definition) => [
      definition.key,
      {
        ...definition,
        titleKey: `notifications.templates.${definition.key}.title`,
        bodyKey: `notifications.templates.${definition.key}.body`,
      },
    ]),
  ) as Record<NotificationTemplateKey, NotificationTemplateDefinition>;

export function isNotificationCategory(value: unknown): value is NotificationCategory {
  return typeof value === 'string' && (NOTIFICATION_CATEGORIES as readonly string[]).includes(value);
}

export function isNotificationChannel(value: unknown): value is NotificationChannel {
  return typeof value === 'string' && (NOTIFICATION_CHANNELS as readonly string[]).includes(value);
}

export function isNotificationTemplateKey(value: unknown): value is NotificationTemplateKey {
  return typeof value === 'string' && Object.hasOwn(NOTIFICATION_TEMPLATES, value);
}

export function isNotificationStatusFilter(value: unknown): value is NotificationStatusFilter {
  return typeof value === 'string' && (NOTIFICATION_STATUS_FILTERS as readonly string[]).includes(value);
}

export function getNotificationTemplate(key: string): NotificationTemplateDefinition | null {
  return Object.hasOwn(NOTIFICATION_TEMPLATES, key)
    ? NOTIFICATION_TEMPLATES[key as NotificationTemplateKey]
    : null;
}

/** Default per-user choice when no preference row exists. */
export function defaultPreferenceEnabled(
  category: NotificationCategory,
  channel: NotificationChannel,
): boolean {
  void category;
  // In-app is on by default, external channels are opt-in only.
  return channel === 'IN_APP';
}

/**
 * Categories that contain at least one mandatory template. The settings UI
 * locks their in-app switch and the service still delivers mandatory notices
 * even if an older preference row says disabled.
 */
export const MANDATORY_CATEGORIES: readonly NotificationCategory[] = NOTIFICATION_CATEGORIES.filter(
  (category) =>
    Object.values(NOTIFICATION_TEMPLATES).some(
      (template) => template.category === category && template.mandatory,
    ),
);

export const NOTIFICATION_CATEGORY_LABEL_KEYS: Record<NotificationCategory, string> = {
  ACCOUNT: 'notifications.categories.ACCOUNT',
  SECURITY: 'notifications.categories.SECURITY',
  NEWS: 'notifications.categories.NEWS',
  RELEASES: 'notifications.categories.RELEASES',
  STORE: 'notifications.categories.STORE',
  DEVELOPER: 'notifications.categories.DEVELOPER',
  MODERATION: 'notifications.categories.MODERATION',
  DISCORD: 'notifications.categories.DISCORD',
  HEARTBEAT: 'notifications.categories.HEARTBEAT',
  SYSTEM: 'notifications.categories.SYSTEM',
};

export const NOTIFICATION_PRIORITY_LABEL_KEYS: Record<NotificationPriority, string> = {
  INFO: 'notifications.priorities.INFO',
  SUCCESS: 'notifications.priorities.SUCCESS',
  WARNING: 'notifications.priorities.WARNING',
  CRITICAL: 'notifications.priorities.CRITICAL',
};

export const NOTIFICATION_CHANNEL_LABEL_KEYS: Record<NotificationChannel, string> = {
  IN_APP: 'notifications.channels.IN_APP',
  EMAIL: 'notifications.channels.EMAIL',
  DESKTOP: 'notifications.channels.DESKTOP',
  DISCORD: 'notifications.channels.DISCORD',
  PUSH: 'notifications.channels.PUSH',
};

/** Retention default: 90 days for active and archived notifications. */
export const NOTIFICATION_RETENTION_DAYS = 90;
export const NOTIFICATION_DEFAULT_PAGE_SIZE = 20;
export const NOTIFICATION_MAX_PAGE_SIZE = 50;

/** External channel throughput guard per user and category. */
export const NOTIFICATION_EXTERNAL_RATE_LIMIT = {
  limit: 10,
  windowSeconds: 60 * 60,
} as const;

/** Max attempts and backoff in minutes for external deliveries. */
export const NOTIFICATION_MAX_ATTEMPTS = 5;
export const NOTIFICATION_BACKOFF_MINUTES = [1, 5, 30, 120, 360] as const;

export function backoffInstant(attempt: number, from: Temporal.Instant = Temporal.Now.instant()): Temporal.Instant {
  const index = Math.min(Math.max(attempt - 1, 0), NOTIFICATION_BACKOFF_MINUTES.length - 1);
  return from.add({ minutes: NOTIFICATION_BACKOFF_MINUTES[index] });
}
