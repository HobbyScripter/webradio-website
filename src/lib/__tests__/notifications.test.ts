/**
 * Unit tests for the pure notification catalog, channel registry and
 * link/param validation rules (no database).
 */
import {
  NOTIFICATION_BACKOFF_MINUTES,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_MAX_ATTEMPTS,
  NOTIFICATION_RETENTION_DAYS,
  NOTIFICATION_STATUS_FILTERS,
  NOTIFICATION_TEMPLATES,
  backoffInstant,
  defaultPreferenceEnabled,
  getNotificationTemplate,
  isNotificationCategory,
  isNotificationChannel,
  isNotificationStatusFilter,
  isNotificationTemplateKey,
} from '../notifications/catalog';
import {
  listNotificationChannelAvailability,
  registerNotificationChannel,
  resetNotificationChannels,
} from '../notifications/channels';
import { sanitizeNotificationLinkPath } from '../notifications/service';

afterEach(() => {
  resetNotificationChannels();
});

describe('notification catalog', () => {
  it('contains every requested category and the five channels', () => {
    expect(NOTIFICATION_CATEGORIES).toEqual(
      expect.arrayContaining([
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
      ]),
    );
    expect(NOTIFICATION_CHANNELS).toEqual(['IN_APP', 'EMAIL', 'DESKTOP', 'DISCORD', 'PUSH']);
    expect(NOTIFICATION_STATUS_FILTERS).toEqual(['active', 'unread', 'read', 'archived']);
    expect(isNotificationCategory('NEWS')).toBe(true);
    expect(isNotificationCategory('NOPE')).toBe(false);
    expect(isNotificationChannel('EMAIL')).toBe(true);
    expect(isNotificationChannel('SMS')).toBe(false);
    expect(isNotificationStatusFilter('archived')).toBe(true);
    expect(isNotificationStatusFilter('deleted')).toBe(false);
  });

  it('marks security and moderation notices as mandatory, optional ones as not mandatory', () => {
    for (const key of [
      'security.password_changed',
      'security.email_changed',
      'security.password_reset_completed',
      'account.suspended',
      'account.suspension_lifted',
      'moderation.warning',
      'moderation.content_removed',
      'radio.suspended',
    ] as const) {
      expect(getNotificationTemplate(key)?.mandatory).toBe(true);
      expect(getNotificationTemplate(key)?.key).toBe(key);
    }
    for (const key of [
      'news.published',
      'store.approved',
      'developer.application_approved',
      'system.announcement',
      'discord.linked',
      'heartbeat.alert',
      'releases.published',
    ] as const) {
      expect(getNotificationTemplate(key)?.mandatory).toBe(false);
    }
    expect(getNotificationTemplate('does.not.exist')).toBeNull();
    expect(isNotificationTemplateKey('news.published')).toBe(true);
    expect(isNotificationTemplateKey('__proto__')).toBe(false);
    expect(Object.keys(NOTIFICATION_TEMPLATES).length).toBeGreaterThanOrEqual(20);
  });

  it('keeps in-app on by default and external channels off by default', () => {
    for (const category of NOTIFICATION_CATEGORIES) {
      expect(defaultPreferenceEnabled(category, 'IN_APP')).toBe(true);
      for (const channel of ['EMAIL', 'DESKTOP', 'DISCORD', 'PUSH'] as const) {
        expect(defaultPreferenceEnabled(category, channel)).toBe(false);
      }
    }
  });

  it('defines retention, max attempts and capped exponential backoff', () => {
    expect(NOTIFICATION_RETENTION_DAYS).toBe(90);
    expect(NOTIFICATION_MAX_ATTEMPTS).toBe(5);
    expect(NOTIFICATION_BACKOFF_MINUTES).toEqual([1, 5, 30, 120, 360]);
    const base = Temporal.Instant.from('2026-12-18T12:00:00Z');
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      expect(backoffInstant(attempt, base).epochMilliseconds - base.epochMilliseconds).toBe(
        NOTIFICATION_BACKOFF_MINUTES[attempt - 1] * 60_000,
      );
    }
    // Attempts beyond the table clamp to the final interval.
    expect(backoffInstant(99, base).epochMilliseconds - base.epochMilliseconds).toBe(
      360 * 60_000,
    );
  });
});

describe('channel registry', () => {
  it('ships in-app as available and external channels as prepared but unavailable', () => {
    const availability = listNotificationChannelAvailability();
    expect(availability.find((item) => item.channel === 'IN_APP')).toMatchObject({
      available: true,
      external: false,
    });
    for (const channel of ['EMAIL', 'DESKTOP', 'DISCORD', 'PUSH'] as const) {
      expect(availability.find((item) => item.channel === channel)).toMatchObject({
        available: false,
        external: true,
      });
    }
  });

  it('allows registering, replacing and resetting an external adapter', () => {
    registerNotificationChannel({
      channel: 'PUSH',
      available: true,
      external: true,
      async send() {
        return { status: 'SENT' };
      },
    });
    expect(
      listNotificationChannelAvailability().find((item) => item.channel === 'PUSH')?.available,
    ).toBe(true);
    resetNotificationChannels();
    expect(
      listNotificationChannelAvailability().find((item) => item.channel === 'PUSH')?.available,
    ).toBe(false);
  });
});

describe('link and template safety', () => {
  it('accepts only relative internal paths and rejects protocol-relative or external links', () => {
    expect(sanitizeNotificationLinkPath('/account/notifications')).toBe('/account/notifications');
    expect(sanitizeNotificationLinkPath('/news/foo?bar=1#top')).toBe('/news/foo?bar=1#top');
    expect(sanitizeNotificationLinkPath(null)).toBeNull();
    expect(sanitizeNotificationLinkPath('')).toBeNull();
    expect(sanitizeNotificationLinkPath(undefined)).toBeNull();
    for (const invalid of [
      'https://evil.example',
      '//evil.example',
      'javascript:alert(1)',
      '/\\evil.example',
      'relative/path',
    ]) {
      expect(() => sanitizeNotificationLinkPath(invalid)).toThrow();
    }
  });
});
