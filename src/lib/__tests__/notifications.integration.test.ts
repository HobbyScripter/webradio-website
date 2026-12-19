/**
 * @jest-environment node
 *
 * Real PostgreSQL integration tests for the Phase 4 central notification
 * system: preferences, mandatory notices, dedupe, channels, retries/backoff,
 * rate limiting, retention, IDOR protection, permissions, multilingual
 * rendering and module integrations. Runs only against a disposable `_test`
 * database.
 */
import {
  AuthError,
  ForbiddenError,
  NotFoundError,
  ensureTestDatabase,
  hashPassword,
} from '../auth-service';
import { db } from '../db';
import {
  NOTIFICATION_EXTERNAL_RATE_LIMIT,
  MANDATORY_CATEGORIES,
  getNotificationTemplate,
  defaultPreferenceEnabled,
  backoffInstant,
} from '../notifications/catalog';
import {
  getNotificationDeliveriesForUser,
  getNotificationPreferences,
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationArchived,
  markNotificationRead,
  notify,
  notifyMany,
  purgeExpiredNotifications,
  sendSystemAnnouncement,
  updateNotificationPreferences,
} from '../notifications/service';
import {
  processDueNotificationDeliveries,
} from '../notifications/worker';
import {
  registerNotificationChannel,
  resetNotificationChannels,
} from '../notifications/channels';
import { suspendAccount, liftSuspension } from '../account-suspension';
import { createNews, transitionNews, deleteNews } from '../news-service';

const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const PASSWORD = 'NotifyIntegration2026!';

const userIds: string[] = [];
const newsIds: string[] = [];

let userA = '';
let userB = '';
let adminId = '';

async function createUser(label: string, role: 'USER' | 'ADMIN' = 'USER'): Promise<string> {
  const user = await db.orm.public.User.create({
    email: `notify_${label}_${RUN}@webradio.test`,
    passwordHash: await hashPassword(PASSWORD),
    role,
    emailVerified: Temporal.Now.instant(),
    name: `Notify ${label}`,
    locale: label === 'b' ? 'en' : 'de',
  });
  userIds.push(user.id);
  return user.id;
}

async function cleanupUserNotifications(ids: string[]) {
  for (const id of ids) {
    await db.orm.public.Notification.where({ userId: id }).deleteAll();
    await db.orm.public.NotificationPreference.where({ userId: id }).deleteAll();
  }
}

beforeAll(async () => {
  await ensureTestDatabase();
  adminId = await createUser('admin', 'ADMIN');
  userA = await createUser('a');
  userB = await createUser('b');
});

afterEach(async () => {
  resetNotificationChannels();
  await cleanupUserNotifications([userA, userB, adminId]);
});

afterAll(async () => {
  resetNotificationChannels();
  for (const id of newsIds) {
    await db.orm.public.News.where({ id }).deleteAll();
  }
  await cleanupUserNotifications([userA, userB, adminId]);
  await db.orm.public.AuditLog.where((log) => log.userId.in(userIds)).deleteAll();
  await db.orm.public.User.where((user) => user.id.in(userIds)).deleteAll();
  await db.close();
});

describe('central notification service', () => {
  it('creates an in-app notification, renders multilingual text and keeps translations out of storage', async () => {
    const result = await notify({
      userId: userA,
      templateKey: 'news.published',
      params: { title: 'Wartung am Samstag' },
      linkPath: '/news/wartung',
    });
    expect(result.created).toBe(true);
    expect(result.notificationId).toBeTruthy();

    const row = await db.orm.public.Notification.first({ id: result.notificationId! });
    expect(row?.category).toBe('NEWS');
    expect(row?.mandatory).toBe(false);
    expect(row?.params).toContain('Wartung am Samstag');
    expect(row?.params).not.toContain('Neue Ankündigung');

    const deliveries = await getNotificationDeliveriesForUser(userA);
    const entry = deliveries.find((item) => item.notification.id === result.notificationId);
    expect(entry?.deliveries).toHaveLength(1);
    expect(entry?.deliveries[0]).toMatchObject({ channel: 'IN_APP', status: 'SENT' });

    const german = await listNotifications({ userId: userA, locale: 'de' });
    expect(german.items[0]?.title).toBe('Neue Ankündigung: Wartung am Samstag');
    expect(german.items[0]?.body).toContain('Wartung am Samstag');
    expect(german.items[0]?.linkPath).toBe('/news/wartung');

    const english = await listNotifications({ userId: userA, locale: 'en' });
    expect(english.items[0]?.title).toBe('New announcement: Wartung am Samstag');
    expect(english.items[0]?.body).toContain('has been published');
  });

  it('deduplicates repeated and concurrent notify calls with the same key per user', async () => {
    const first = await notify({
      userId: userA,
      templateKey: 'system.announcement',
      params: { message: 'Geplante Wartung' },
      dedupeKey: `dedupe-${RUN}`,
    });
    const second = await notify({
      userId: userA,
      templateKey: 'system.announcement',
      params: { message: 'Geplante Wartung' },
      dedupeKey: `dedupe-${RUN}`,
    });
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.deduplicated).toBe(true);
    expect(second.notificationId).toBe(first.notificationId);

    const results = await Promise.all([
      notify({
        userId: userA,
        templateKey: 'system.announcement',
        params: { message: 'Parallel' },
        dedupeKey: `parallel-${RUN}`,
      }),
      notify({
        userId: userA,
        templateKey: 'system.announcement',
        params: { message: 'Parallel' },
        dedupeKey: `parallel-${RUN}`,
      }),
    ]);
    expect(results.filter((entry) => entry.created)).toHaveLength(1);
    const rows = await db.orm.public.Notification.where({
      userId: userA,
      dedupeKey: `parallel-${RUN}`,
    }).all();
    expect(rows).toHaveLength(1);

    // Same key is still allowed for another recipient.
    const other = await notify({
      userId: userB,
      templateKey: 'system.announcement',
      params: { message: 'Geplante Wartung' },
      dedupeKey: `dedupe-${RUN}`,
    });
    expect(other.created).toBe(true);
  });

  it('respects opt-out for optional messages but never suppresses mandatory security notices', async () => {
    await updateNotificationPreferences({
      userId: userA,
      preferences: [
        { category: 'NEWS', channel: 'IN_APP', enabled: false },
      ],
    });
    const skipped = await notify({
      userId: userA,
      templateKey: 'news.published',
      params: { title: 'Nicht gewünscht' },
    });
    expect(skipped.created).toBe(false);
    expect(skipped.skippedReason).toBe('NO_CHANNELS');

    // The locked security cell ignores an attempt to disable it.
    const after = await updateNotificationPreferences({
      userId: userA,
      preferences: [
        { category: 'SECURITY', channel: 'IN_APP', enabled: false },
        { category: 'ACCOUNT', channel: 'IN_APP', enabled: false },
      ],
    });
    expect(
      after.preferences.find((cell) => cell.category === 'SECURITY' && cell.channel === 'IN_APP'),
    ).toMatchObject({ enabled: true, locked: true });
    expect(
      after.preferences.find((cell) => cell.category === 'ACCOUNT' && cell.channel === 'IN_APP'),
    ).toMatchObject({ enabled: true, locked: true });
    expect(MANDATORY_CATEGORIES).toContain('SECURITY');

    // Simulate a legacy/corrupt preference row: mandatory still wins.
    await db.orm.public.NotificationPreference.where({
      userId: userA,
      category: 'SECURITY',
      channel: 'IN_APP',
    }).update({ enabled: false });
    const mandatory = await notify({
      userId: userA,
      templateKey: 'security.password_changed',
      linkPath: '/account/security',
    });
    expect(mandatory.created).toBe(true);
    const notification = await db.orm.public.Notification.first({
      id: mandatory.notificationId!,
    });
    expect(notification?.mandatory).toBe(true);
    expect(notification?.priority).toBe('WARNING');
  });

  it('prepares external channels behind the adapter interface and rejects enabling unavailable ones', async () => {
    await expect(
      updateNotificationPreferences({
        userId: userA,
        preferences: [{ category: 'NEWS', channel: 'EMAIL', enabled: true }],
      }),
    ).rejects.toBeInstanceOf(AuthError);

    const before = await getNotificationPreferences(userA);
    const email = before.preferences.find(
      (cell) => cell.category === 'NEWS' && cell.channel === 'EMAIL',
    );
    expect(email).toMatchObject({ enabled: false, available: false });
    expect(defaultPreferenceEnabled('NEWS', 'IN_APP')).toBe(true);
    expect(defaultPreferenceEnabled('NEWS', 'EMAIL')).toBe(false);

    // Register a fake email adapter: preferences can now opt in and the
    // delivery is queued (not sent synchronously).
    const sent: string[] = [];
    registerNotificationChannel({
      channel: 'EMAIL',
      available: true,
      external: true,
      async send(payload) {
        sent.push(payload.notificationId);
        return { status: 'SENT' };
      },
    });
    const updated = await updateNotificationPreferences({
      userId: userA,
      preferences: [
        { category: 'NEWS', channel: 'EMAIL', enabled: true },
        { category: 'NEWS', channel: 'IN_APP', enabled: false },
      ],
    });
    expect(
      updated.preferences.find((cell) => cell.category === 'NEWS' && cell.channel === 'EMAIL'),
    ).toMatchObject({ enabled: true, available: true });

    const result = await notify({
      userId: userA,
      templateKey: 'news.published',
      params: { title: 'Per E-Mail' },
    });
    expect(result.created).toBe(true);
    const rows = await getNotificationDeliveriesForUser(userA);
    const entry = rows.find((item) => item.notification.id === result.notificationId);
    expect(entry?.deliveries).toHaveLength(1);
    expect(entry?.deliveries[0]).toMatchObject({ channel: 'EMAIL', status: 'PENDING' });
    expect(sent).toHaveLength(0);

    const processed = await processDueNotificationDeliveries();
    expect(processed.sent).toBeGreaterThanOrEqual(1);
    expect(sent).toContain(result.notificationId!);
    const after = (await getNotificationDeliveriesForUser(userA)).find(
      (item) => item.notification.id === result.notificationId,
    );
    expect(after?.deliveries[0]).toMatchObject({ channel: 'EMAIL', status: 'SENT' });
    expect(after?.deliveries[0]?.sentAt).not.toBeNull();
  });

  it('records SKIPPED for unavailable external channels without blocking in-app delivery', async () => {
    // Store an explicit preference while a temporary adapter is available.
    registerNotificationChannel({
      channel: 'DESKTOP',
      available: true,
      external: true,
      async send() {
        return { status: 'SENT' };
      },
    });
    await updateNotificationPreferences({
      userId: userA,
      preferences: [{ category: 'NEWS', channel: 'DESKTOP', enabled: true }],
    });
    resetNotificationChannels(); // desktop is unavailable again

    const result = await notify({
      userId: userA,
      templateKey: 'news.published',
      params: { title: 'Mit inaktivem Kanal' },
    });
    expect(result.created).toBe(true);
    const entry = (await getNotificationDeliveriesForUser(userA)).find(
      (item) => item.notification.id === result.notificationId,
    );
    const inApp = entry?.deliveries.find((delivery) => delivery.channel === 'IN_APP');
    const desktop = entry?.deliveries.find((delivery) => delivery.channel === 'DESKTOP');
    expect(inApp?.status).toBe('SENT');
    expect(desktop).toMatchObject({ status: 'SKIPPED', lastErrorCode: 'CHANNEL_NOT_AVAILABLE' });
  });

  it('retries failed external deliveries with backoff, respects max attempts and handles exceptions', async () => {
    let attempts = 0;
    let shouldFail = true;
    registerNotificationChannel({
      channel: 'EMAIL',
      available: true,
      external: true,
      async send() {
        attempts += 1;
        if (shouldFail) {
          return { status: 'RETRY', errorCode: 'PROVIDER_DOWN' };
        }
        return { status: 'SENT' };
      },
    });
    await updateNotificationPreferences({
      userId: userA,
      preferences: [
        { category: 'NEWS', channel: 'EMAIL', enabled: true },
        { category: 'NEWS', channel: 'IN_APP', enabled: false },
      ],
    });
    const created = await notify({
      userId: userA,
      templateKey: 'news.published',
      params: { title: 'Retry-Test' },
      now: Temporal.Now.instant(),
    });
    expect(created.created).toBe(true);

    let now = Temporal.Now.instant().add({ seconds: 1 });
    const first = await processDueNotificationDeliveries({ now });
    expect(first.retry).toBeGreaterThanOrEqual(1);
    let delivery = (await getNotificationDeliveriesForUser(userA)).find(
      (item) => item.notification.id === created.notificationId,
    )!.deliveries[0];
    expect(delivery).toMatchObject({ status: 'RETRY', attempts: 1, lastErrorCode: 'PROVIDER_DOWN' });
    expect(delivery.nextAttemptAt?.epochMilliseconds).toBe(
      backoffInstant(1, now).epochMilliseconds,
    );

    // Before the backoff time the row is not processed again.
    const early = await processDueNotificationDeliveries({
      now: now.add({ seconds: 10 }),
    });
    expect(early.processed).toBe(0);

    // Walk through the remaining attempts up to maxAttempts.
    for (let attempt = 2; attempt <= 5; attempt += 1) {
      now = delivery.nextAttemptAt!;
      await processDueNotificationDeliveries({ now });
      delivery = (await getNotificationDeliveriesForUser(userA)).find(
        (item) => item.notification.id === created.notificationId,
      )!.deliveries[0];
      expect(delivery.attempts).toBe(attempt);
      if (attempt < 5) {
        expect(delivery.status).toBe('RETRY');
        expect(delivery.nextAttemptAt?.epochMilliseconds).toBe(
          backoffInstant(attempt, now).epochMilliseconds,
        );
      } else {
        expect(delivery.status).toBe('FAILED');
        expect(delivery.nextAttemptAt).toBeNull();
      }
    }
    expect(attempts).toBe(5);

    // A throwing adapter becomes a safe generic retry code, not a crash.
    shouldFail = false;
    await db.orm.public.Notification.where({ userId: userA }).deleteAll();
    registerNotificationChannel({
      channel: 'EMAIL',
      available: true,
      external: true,
      async send() {
        throw new Error('secret provider failure body');
      },
    });
    const failing = await notify({
      userId: userA,
      templateKey: 'news.published',
      params: { title: 'Exception-Test' },
    });
    const now2 = Temporal.Now.instant().add({ seconds: 1 });
    const processed = await processDueNotificationDeliveries({ now: now2 });
    expect(processed.retry).toBeGreaterThanOrEqual(1);
    const failed = (await getNotificationDeliveriesForUser(userA)).find(
      (item) => item.notification.id === failing.notificationId,
    )!.deliveries[0];
    expect(failed).toMatchObject({ status: 'RETRY', lastErrorCode: 'DELIVERY_EXCEPTION' });
  });

  it('enforces the external delivery rate limit per user and category', async () => {
    registerNotificationChannel({
      channel: 'EMAIL',
      available: true,
      external: true,
      async send() {
        return { status: 'SENT' };
      },
    });
    await updateNotificationPreferences({
      userId: userA,
      preferences: [
        { category: 'NEWS', channel: 'EMAIL', enabled: true },
        { category: 'NEWS', channel: 'IN_APP', enabled: false },
      ],
    });
    const now = Temporal.Now.instant();
    for (let i = 0; i < NOTIFICATION_EXTERNAL_RATE_LIMIT.limit; i += 1) {
      const result = await notify({
        userId: userA,
        templateKey: 'news.published',
        params: { title: `Meldung ${i}` },
        dedupeKey: `rate-${RUN}-${i}`,
        now,
      });
      expect(result.created).toBe(true);
    }
    const limited = await notify({
      userId: userA,
      templateKey: 'news.published',
      params: { title: 'Zu viel' },
      dedupeKey: `rate-${RUN}-over`,
      now,
    });
    expect(limited.created).toBe(true);
    const entry = (await getNotificationDeliveriesForUser(userA)).find(
      (item) => item.notification.id === limited.notificationId,
    );
    expect(entry?.deliveries[0]).toMatchObject({
      channel: 'EMAIL',
      status: 'SKIPPED',
      lastErrorCode: 'RATE_LIMITED',
    });
  });

  it('processes an empty queue and bounds each worker run to the requested limit', async () => {
    expect(await processDueNotificationDeliveries({ now: Temporal.Now.instant() })).toEqual({
      processed: 0,
      sent: 0,
      retry: 0,
      failed: 0,
      skipped: 0,
    });

    const sent: string[] = [];
    registerNotificationChannel({
      channel: 'EMAIL',
      available: true,
      external: true,
      async send(payload) {
        sent.push(payload.deliveryId);
        return { status: 'SENT' };
      },
    });
    await updateNotificationPreferences({
      userId: userA,
      preferences: [
        { category: 'NEWS', channel: 'EMAIL', enabled: true },
        { category: 'NEWS', channel: 'IN_APP', enabled: false },
      ],
    });
    for (let i = 0; i < 3; i += 1) {
      const created = await notify({
        userId: userA,
        templateKey: 'news.published',
        params: { title: `Limit ${i}` },
        dedupeKey: `limit-${RUN}-${i}`,
      });
      expect(created.created).toBe(true);
    }

    for (let i = 0; i < 3; i += 1) {
      const run = await processDueNotificationDeliveries({ limit: 1 });
      expect(run.processed).toBe(1);
      expect(run.sent).toBe(1);
    }
    const emptyRun = await processDueNotificationDeliveries({ limit: 1 });
    expect(emptyRun.processed).toBe(0);
    expect(sent).toHaveLength(3);
    expect(new Set(sent).size).toBe(3);
  });

  it('serialises concurrent worker runs so a delivery is sent only once', async () => {
    const sent: string[] = [];
    registerNotificationChannel({
      channel: 'EMAIL',
      available: true,
      external: true,
      async send(payload) {
        sent.push(payload.deliveryId);
        await new Promise((resolve) => setTimeout(resolve, 25));
        return { status: 'SENT' };
      },
    });
    await updateNotificationPreferences({
      userId: userA,
      preferences: [
        { category: 'NEWS', channel: 'EMAIL', enabled: true },
        { category: 'NEWS', channel: 'IN_APP', enabled: false },
      ],
    });
    const created = await notify({
      userId: userA,
      templateKey: 'news.published',
      params: { title: 'Worker-Rennen' },
      dedupeKey: `worker-race-${RUN}`,
    });
    expect(created.created).toBe(true);

    const now = Temporal.Now.instant();
    const [first, second] = await Promise.all([
      processDueNotificationDeliveries({ limit: 10, now }),
      processDueNotificationDeliveries({ limit: 10, now }),
    ]);
    expect(first.sent + second.sent).toBe(1);
    expect(sent).toHaveLength(1);
    const entry = (await getNotificationDeliveriesForUser(userA)).find(
      (item) => item.notification.id === created.notificationId,
    );
    expect(entry?.deliveries[0]).toMatchObject({ status: 'SENT', attempts: 1 });
  });

  it('supports unread counter, read/all-read/archive, filters, cursor pagination and IDOR protection', async () => {
    await markAllNotificationsRead({ userId: userA });
    await db.orm.public.Notification.where({ userId: userA }).deleteAll();

    const createdIds: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const result = await notify({
        userId: userA,
        templateKey: 'system.announcement',
        params: { message: `Eintrag ${i}` },
        dedupeKey: `page-${RUN}-${i}`,
      });
      if (result.notificationId) createdIds.push(result.notificationId);
      // Small offset ensures distinct createdAt ordering in real time.
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(await getUnreadNotificationCount(userA)).toBe(3);

    const firstPage = await listNotifications({ userId: userA, limit: 2 });
    expect(firstPage.items).toHaveLength(2);
    expect(firstPage.nextCursor).toBeTruthy();
    const secondPage = await listNotifications({
      userId: userA,
      limit: 2,
      cursor: firstPage.nextCursor,
    });
    expect(secondPage.items).toHaveLength(1);
    expect(
      new Set([...firstPage.items, ...secondPage.items].map((item) => item.id)).size,
    ).toBe(3);

    const targetId = createdIds[0];
    await expect(
      markNotificationRead({ userId: userB, notificationId: targetId }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      markNotificationArchived({ userId: userB, notificationId: targetId }),
    ).rejects.toBeInstanceOf(NotFoundError);
    const foreignList = await listNotifications({ userId: userB });
    expect(foreignList.items).toHaveLength(0);

    await markNotificationRead({ userId: userA, notificationId: targetId });
    expect(await getUnreadNotificationCount(userA)).toBe(2);
    const unread = await listNotifications({ userId: userA, status: 'unread' });
    expect(unread.items.every((item) => !item.read)).toBe(true);
    const read = await listNotifications({ userId: userA, status: 'read' });
    expect(read.items.map((item) => item.id)).toContain(targetId);

    await markNotificationArchived({ userId: userA, notificationId: targetId });
    const active = await listNotifications({ userId: userA });
    expect(active.items.map((item) => item.id)).not.toContain(targetId);
    const archived = await listNotifications({ userId: userA, status: 'archived' });
    expect(archived.items.map((item) => item.id)).toContain(targetId);

    await markAllNotificationsRead({ userId: userA });
    expect(await getUnreadNotificationCount(userA)).toBe(0);

    const filtered = await listNotifications({ userId: userA, category: 'SYSTEM' });
    expect(filtered.items.length).toBeGreaterThan(0);
    const empty = await listNotifications({ userId: userA, category: 'HEARTBEAT' });
    expect(empty.items).toHaveLength(0);
  });

  it('validates sensitive params, relative links and rejects unknown templates', async () => {
    await expect(
      notify({
        userId: userA,
        templateKey: 'system.announcement',
        params: { password: 'never-store-this', message: 'x' },
      }),
    ).rejects.toBeInstanceOf(AuthError);
    await expect(
      notify({
        userId: userA,
        templateKey: 'system.announcement',
        params: { message: 'x' },
        linkPath: 'https://evil.example/phish',
      }),
    ).rejects.toBeInstanceOf(AuthError);
    await expect(
      notify({
        userId: userA,
        templateKey: 'system.announcement',
        params: { message: 'x' },
        linkPath: '//evil.example',
      }),
    ).rejects.toBeInstanceOf(AuthError);
    await expect(
      notify({
        userId: userA,
        templateKey: 'not.a.template' as never,
      }),
    ).rejects.toBeInstanceOf(AuthError);
    expect(getNotificationTemplate('security.password_changed')?.mandatory).toBe(true);
  });

  it('deletes expired notifications and their deliveries during retention cleanup', async () => {
    const now = Temporal.Now.instant();
    const expired = await notify({
      userId: userA,
      templateKey: 'system.announcement',
      params: { message: 'Alt' },
      expiresAt: now.subtract({ hours: 24 }),
    });
    const active = await notify({
      userId: userA,
      templateKey: 'system.announcement',
      params: { message: 'Neu' },
      expiresAt: now.add({ hours: 240 }),
    });
    // list hides expired rows even before the cleanup job runs.
    const listed = await listNotifications({ userId: userA, now });
    expect(listed.items.map((item) => item.id)).toContain(active.notificationId);
    expect(listed.items.map((item) => item.id)).not.toContain(expired.notificationId);

    const purged = await purgeExpiredNotifications({ now });
    expect(purged.deleted).toBeGreaterThanOrEqual(1);
    expect(await db.orm.public.Notification.first({ id: expired.notificationId! })).toBeNull();
    const expiredDeliveries = await db.orm.public.NotificationDelivery.where({
      notificationId: expired.notificationId!,
    }).all();
    expect(expiredDeliveries).toHaveLength(0);
    expect(await db.orm.public.Notification.first({ id: active.notificationId! })).not.toBeNull();
  });

  it('fans out to multiple recipients and lets only authorized admins broadcast', async () => {
    await expect(
      sendSystemAnnouncement({
        actorId: userA,
        message: 'Unbefugt',
        audience: { type: 'ALL' },
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const first = await sendSystemAnnouncement({
      actorId: adminId,
      message: `Wartung ${RUN}`,
      audience: { type: 'ROLE', role: 'USER' },
      priority: 'WARNING',
      linkPath: '/news',
      dedupeKey: `broadcast-${RUN}`,
    });
    expect(first.recipients).toBeGreaterThanOrEqual(2);
    expect(first.created).toBeGreaterThanOrEqual(2);
    const forA = await listNotifications({ userId: userA, locale: 'de' });
    const broadcast = forA.items.find((item) =>
      item.body.includes(`Wartung ${RUN}`),
    );
    expect(broadcast).toMatchObject({
      category: 'SYSTEM',
      priority: 'WARNING',
      linkPath: '/news',
    });
    const forB = await listNotifications({ userId: userB, locale: 'en' });
    expect(
      forB.items.find((item) => item.body.includes(`Wartung ${RUN}`))?.title,
    ).toBe('Message from system administration');

    const repeat = await sendSystemAnnouncement({
      actorId: adminId,
      message: `Wartung ${RUN}`,
      audience: { type: 'ROLE', role: 'USER' },
      priority: 'WARNING',
      dedupeKey: `broadcast-${RUN}`,
    });
    expect(repeat.created).toBe(0);
    expect(repeat.deduplicated).toBe(first.created);

    const audit = await db.orm.public.AuditLog.where({
      userId: adminId,
      action: 'SYSTEM_NOTIFICATION_SENT',
    }).all();
    expect(audit.length).toBeGreaterThanOrEqual(2);
  });

  it('notifies multiple recipients through notifyMany idempotently', async () => {
    const result = await notifyMany([userA, userB], {
      templateKey: 'system.announcement',
      params: { message: `Info ${RUN}` },
      dedupeKey: `many-${RUN}`,
    });
    expect(result).toMatchObject({ recipients: 2, created: 2 });
    const repeat = await notifyMany([userA, userB], {
      templateKey: 'system.announcement',
      params: { message: `Info ${RUN}` },
      dedupeKey: `many-${RUN}`,
    });
    expect(repeat).toMatchObject({ recipients: 2, created: 0, deduplicated: 2 });
  });
});

describe('module integrations', () => {
  it('creates mandatory account notifications on suspension and lifting', async () => {
    await suspendAccount({
      actorId: adminId,
      targetUserId: userB,
      reason: 'Wiederholte Regelverstöße im Test',
    });
    const suspended = await listNotifications({ userId: userB, locale: 'en' });
    const notice = suspended.items.find((item) => item.category === 'ACCOUNT');
    expect(notice?.mandatory).toBe(true);
    expect(notice?.priority).toBe('CRITICAL');
    expect(notice?.title).toBe('Account suspended');
    expect(notice?.body).toContain('Wiederholte Regelverstöße im Test');

    await liftSuspension({
      actorId: adminId,
      targetUserId: userB,
      reason: 'Aufhebung nach Prüfung im Test',
    });
    const lifted = await listNotifications({ userId: userB, locale: 'en' });
    expect(lifted.items.some((item) => item.title === 'Account suspension lifted')).toBe(true);
  });

  it('announces published news only once, excludes the author and respects opt-out', async () => {
    await updateNotificationPreferences({
      userId: userB,
      preferences: [{ category: 'NEWS', channel: 'IN_APP', enabled: false }],
    });
    const slug = `notify-news-${RUN}`;
    const raw = {
      slug,
      title: `Ankündigung ${RUN}`,
      summary: 'Kurz',
      content: 'Inhalt der Ankündigung.',
      contentFormat: 'MARKDOWN',
    };
    const article = await createNews({
      actorId: adminId,
      raw: { ...raw, authorId: userA },
    });
    newsIds.push(article.id);
    await transitionNews({ actorId: adminId, newsId: article.id, raw: { action: 'submit' } });
    await transitionNews({ actorId: adminId, newsId: article.id, raw: { action: 'approve' } });
    await transitionNews({ actorId: adminId, newsId: article.id, raw: { action: 'publish' } });

    const forAdmin = await listNotifications({ userId: adminId, locale: 'de' });
    const announcement = forAdmin.items.find((item) => item.linkPath === `/news/${slug}`);
    expect(announcement?.title).toContain(`Ankündigung ${RUN}`);
    expect(announcement?.category).toBe('NEWS');

    // Author is excluded; opted-out user receives nothing.
    const forA = await listNotifications({ userId: userA });
    expect(forA.items.some((item) => item.linkPath === `/news/${slug}`)).toBe(false);
    const forB = await listNotifications({ userId: userB });
    expect(forB.items.some((item) => item.linkPath === `/news/${slug}`)).toBe(false);

    // Publishing the same article again is a no-op and adds no duplicate.
    const again = await transitionNews({
      actorId: adminId,
      newsId: article.id,
      raw: { action: 'publish' },
    });
    expect(again.changed).toBe(false);
    const rows = await db.orm.public.Notification.where({
      userId: adminId,
      dedupeKey: `news:published:${article.id}`,
    }).all();
    expect(rows).toHaveLength(1);

    await deleteNews({ actorId: adminId, newsId: article.id });
    newsIds.splice(newsIds.indexOf(article.id), 1);
  });
});
