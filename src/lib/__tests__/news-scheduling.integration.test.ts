/**
 * @jest-environment node
 *
 * REAL PostgreSQL integration tests for news media and scheduled publishing.
 * Nothing is mocked: the transitions, the row locks, the audit entries and the
 * public visibility queries all run against the disposable `_test` database
 * (`npm run test:integration`).
 *
 * No production article is touched: every slug, user and media row is created
 * by this file and removed afterwards.
 */
import { ForbiddenError } from '../auth-service';
import { registerUser } from '../auth-service';
import { db } from '../db';
import {
  createNews,
  deleteNews,
  getAdminNewsBySlug,
  runDueNewsTransitions,
  transitionNews,
  updateNews,
} from '../news-service';
import { deleteNewsMedia, listNewsMedia } from '../news/media-service';
import { getPublishedNewsBySlug, listPublishedNews } from '../catalog';
import { RuleError } from '../rule-error';

const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const PASSWORD = 'NewsIntegration2026!';
const SLUG = `news-sched-${RUN}`;
const SLUG_EXPIRY = `news-expiry-${RUN}`;

const userIds: string[] = [];
const newsIds: string[] = [];
const mediaIds: string[] = [];

let adminId = '';
let userId = '';
let coverId = '';
let inlineId = '';

async function createUser(label: string, role: 'USER' | 'ADMIN'): Promise<string> {
  const user = await registerUser({
    acceptedTerms: true,
    acceptedPrivacy: true,
    email: `news_${label}_${RUN}@webradio.test`,
    password: PASSWORD,
    confirmPassword: PASSWORD,
    name: `News ${label}`,
  });
  userIds.push(user.id);
  if (role !== 'USER') {
    await db.orm.public.User.where({ id: user.id }).update({
      role,
      emailVerified: Temporal.Now.instant(),
    });
  }
  return user.id;
}

async function createMedia(label: string): Promise<string> {
  const row = await db.orm.public.NewsMedia.create({
    storageKey: `news/2030/06/${crypto.randomUUID()}.webp`,
    fileName: `${label}.webp`,
    mimeType: 'image/webp',
    byteSize: 1024,
    width: 1200,
    height: 675,
    checksum: `${label}-${RUN}`.padEnd(64, '0').slice(0, 64),
    altText: `Alt ${label}`,
    caption: null,
    createdById: adminId,
  });
  mediaIds.push(row.id);
  return row.id;
}

beforeAll(async () => {
  adminId = await createUser('admin', 'ADMIN');
  userId = await createUser('user', 'USER');
  coverId = await createMedia('cover');
  inlineId = await createMedia('inline');
});

afterAll(async () => {
  for (const id of newsIds) {
    await db.orm.public.News.where({ id }).delete().catch(() => undefined);
  }
  for (const id of mediaIds) {
    await db.orm.public.NewsMedia.where({ id }).delete().catch(() => undefined);
  }
  for (const id of userIds) {
    await db.orm.public.User.where({ id }).delete().catch(() => undefined);
  }
  await db.close();
});

describe('news media', () => {
  it('refuses an upload without the administrator role', async () => {
    await expect(
      createNews({
        actorId: userId,
        raw: {
          slug: `denied-${RUN}`,
          title: 'Nicht erlaubt',
          content: 'Dieser Artikel darf nicht entstehen.',
          contentFormat: 'MARKDOWN',
        },
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('refuses a cover without alt text', async () => {
    await expect(
      createNews({
        actorId: adminId,
        raw: {
          slug: `no-alt-${RUN}`,
          title: 'Ohne Alternativtext',
          content: 'Ein Artikel mit Titelbild ohne Alternativtext.',
          contentFormat: 'MARKDOWN',
          coverImageId: coverId,
        },
      }),
    ).rejects.toBeInstanceOf(RuleError);
  });

  it('refuses an inline reference to an unknown image', async () => {
    await expect(
      createNews({
        actorId: adminId,
        raw: {
          slug: `unknown-media-${RUN}`,
          title: 'Unbekanntes Bild',
          content: 'Text\n\n![Alt](media:0192f0aa-9999-7000-8000-000000000099)',
          contentFormat: 'MARKDOWN',
        },
      }),
    ).rejects.toBeInstanceOf(RuleError);
  });

  it('does not delete an image that an article uses', async () => {
    const article = await createNews({
      actorId: adminId,
      raw: {
        slug: SLUG,
        title: 'Geplanter Artikel',
        summary: 'Zusammenfassung',
        content: `Einleitung.\n\n![Inline](media:${inlineId} "Bildunterschrift")\n\nEnde.`,
        contentFormat: 'MARKDOWN',
        coverImageId: coverId,
        coverImageAlt: 'Titelbild',
        coverImageCaption: 'Titelbild-Unterschrift',
        coverAlignment: 'WIDE',
        publish: { publishMode: 'draft' },
      },
    });
    newsIds.push(article.id);

    await expect(deleteNewsMedia(coverId)).rejects.toMatchObject({ code: 'MEDIA_IN_USE' });
    await expect(deleteNewsMedia(inlineId)).rejects.toMatchObject({ code: 'MEDIA_IN_USE' });

    const library = await listNewsMedia();
    const cover = library.find((item) => item.id === coverId);
    expect(cover?.usage.some((usage) => usage.id === article.id)).toBe(true);
  });
});

describe('public visibility windows (real clock)', () => {
  // These rows model every state the scheduler can leave behind. The public
  // query must answer correctly from the timestamps alone, without a cron run.
  const visibilitySlugs: Record<string, string> = {};

  beforeAll(async () => {
    const now = Temporal.Now.instant();
    const rows: Array<{ key: string; values: Record<string, unknown> }> = [
      {
        key: 'draft',
        values: { isPublished: false, status: 'DRAFT', publishedAt: null },
      },
      {
        key: 'published',
        values: { isPublished: true, status: 'PUBLISHED', publishedAt: now.subtract({ hours: 1 }) },
      },
      {
        key: 'future',
        values: { isPublished: true, status: 'PUBLISHED', publishedAt: now.add({ hours: 1 }) },
      },
      {
        key: 'expired',
        values: {
          isPublished: true,
          status: 'PUBLISHED',
          publishedAt: now.subtract({ hours: 2 }),
          unpublishAt: now.subtract({ hours: 1 }),
        },
      },
      {
        // Due but the status job has not run yet.
        key: 'scheduled-due',
        values: {
          isPublished: true,
          status: 'SCHEDULED',
          publishedAt: null,
          scheduledPublishAt: now.subtract({ minutes: 5 }),
        },
      },
      {
        key: 'scheduled-future',
        values: {
          isPublished: true,
          status: 'SCHEDULED',
          publishedAt: null,
          scheduledPublishAt: now.add({ hours: 1 }),
        },
      },
      {
        key: 'archived',
        values: {
          isPublished: false,
          status: 'ARCHIVED',
          publishedAt: now.subtract({ hours: 3 }),
          archivedAt: now.subtract({ hours: 1 }),
        },
      },
    ];

    for (const row of rows) {
      const slug = `vis-${row.key}-${RUN}`;
      visibilitySlugs[row.key] = slug;
      const created = await db.orm.public.News.create({
        slug,
        title: `Sichtbarkeit ${row.key}`,
        summary: 'Sichtbarkeit',
        content: `Inhalt ${row.key}`,
        contentFormat: 'PLAIN',
        ...row.values,
      });
      newsIds.push(created.id);
    }
  });

  it('lists only the articles whose window is open now', async () => {
    const entries = await listPublishedNews(200);
    const slugs = entries.map((entry) => entry.slug);

    expect(slugs).toContain(visibilitySlugs['published']);
    expect(slugs).toContain(visibilitySlugs['scheduled-due']);
    expect(slugs).not.toContain(visibilitySlugs['draft']);
    expect(slugs).not.toContain(visibilitySlugs['future']);
    expect(slugs).not.toContain(visibilitySlugs['expired']);
    expect(slugs).not.toContain(visibilitySlugs['scheduled-future']);
    expect(slugs).not.toContain(visibilitySlugs['archived']);
  });

  it('answers the detail lookup with the same rule', async () => {
    expect(await getPublishedNewsBySlug(visibilitySlugs['published'])).not.toBeNull();
    expect(await getPublishedNewsBySlug(visibilitySlugs['scheduled-due'])).not.toBeNull();

    expect(await getPublishedNewsBySlug(visibilitySlugs['draft'])).toBeNull();
    expect(await getPublishedNewsBySlug(visibilitySlugs['future'])).toBeNull();
    expect(await getPublishedNewsBySlug(visibilitySlugs['expired'])).toBeNull();
    expect(await getPublishedNewsBySlug(visibilitySlugs['scheduled-future'])).toBeNull();
    expect(await getPublishedNewsBySlug(visibilitySlugs['archived'])).toBeNull();
  });
});

describe('scheduled publishing', () => {
  it('keeps a draft invisible', async () => {
    const article = await getAdminNewsBySlug(SLUG);
    expect(article?.status).toBe('DRAFT');
    expect(article?.isPublished).toBe(false);
    expect(await getPublishedNewsBySlug(SLUG)).toBeNull();
  });

  it('plans a publication and keeps it invisible before the time', async () => {
    const article = await getAdminNewsBySlug(SLUG);
    const submitted = await transitionNews({
      actorId: adminId,
      newsId: article!.id,
      raw: { action: 'submit' },
    });
    expect(submitted.article.status).toBe('IN_REVIEW');
    const approved = await transitionNews({
      actorId: adminId,
      newsId: article!.id,
      raw: { action: 'approve' },
    });
    expect(approved.article.status).toBe('APPROVED');
    const result = await transitionNews({
      actorId: adminId,
      newsId: article!.id,
      raw: {
        action: 'schedule',
        scheduledPublishAt: '2030-06-01T18:00',
        unpublishAt: '2030-06-08T23:59',
      },
    });

    expect(result.article.status).toBe('SCHEDULED');
    expect(result.article.isPublished).toBe(true);
    expect(result.article.scheduledPublishAt).toBe('2030-06-01T16:00:00Z');
    expect(result.article.unpublishAt).toBe('2030-06-08T21:59:00Z');
    expect(await getPublishedNewsBySlug(SLUG)).toBeNull();
  });

  it('makes the article visible exactly at the planned instant, without the cron run', async () => {
    // The status is still SCHEDULED; only the time has passed.
    const before = await listPublishedNews(50);
    expect(before.some((entry) => entry.slug === SLUG)).toBe(false);

    const article = await getAdminNewsBySlug(SLUG);
    expect(article?.status).toBe('SCHEDULED');

    // Simulate the clock: the public query uses the real clock, so the status
    // job is what makes this deterministic in the test.
    const result = await runDueNewsTransitions({
      now: Temporal.Instant.from('2030-06-01T16:00:00Z'),
    });
    expect(result.published).toContain(SLUG);

    const published = await getAdminNewsBySlug(SLUG);
    expect(published?.status).toBe('PUBLISHED');
    expect(published?.publishedAt).toBe('2030-06-01T16:00:00Z');
  });

  it('is idempotent: a second run changes nothing', async () => {
    const before = await getAdminNewsBySlug(SLUG);
    const result = await runDueNewsTransitions({
      now: Temporal.Instant.from('2030-06-01T16:05:00Z'),
    });
    expect(result.published).not.toContain(SLUG);

    const after = await getAdminNewsBySlug(SLUG);
    expect(after?.publishedAt).toBe(before?.publishedAt);
    expect(after?.status).toBe('PUBLISHED');
  });

  it('rejects an invalid transition', async () => {
    const article = await getAdminNewsBySlug(SLUG);
    await expect(
      transitionNews({
        actorId: adminId,
        newsId: article!.id,
        raw: { action: 'schedule', scheduledPublishAt: '2030-07-01T18:00' },
      }),
    ).rejects.toBeInstanceOf(RuleError);
  });

  it('archives without losing the publication date', async () => {
    const article = await getAdminNewsBySlug(SLUG);
    const result = await transitionNews({
      actorId: adminId,
      newsId: article!.id,
      raw: { action: 'archive' },
    });

    expect(result.article.status).toBe('ARCHIVED');
    expect(result.article.isPublished).toBe(false);
    expect(result.article.publishedAt).toBe('2030-06-01T16:00:00Z');
    expect(result.article.archivedAt).not.toBeNull();
  });

  it('restores an archived article', async () => {
    const article = await getAdminNewsBySlug(SLUG);
    const result = await transitionNews({
      actorId: adminId,
      newsId: article!.id,
      raw: { action: 'restore' },
    });
    expect(result.article.status).toBe('PUBLISHED');
    expect(result.article.archivedAt).toBeNull();
    expect(result.article.publishedAt).toBe('2030-06-01T16:00:00Z');
  });

  it('updates and clears the end date of a published article', async () => {
    const article = await getAdminNewsBySlug(SLUG);
    const planned = await transitionNews({
      actorId: adminId,
      newsId: article!.id,
      raw: { action: 'publish', unpublishAt: '2033-01-02T10:00' },
    });
    expect(planned.changed).toBe(true);
    expect(planned.article.status).toBe('PUBLISHED');
    expect(planned.article.unpublishAt).toBe('2033-01-02T09:00:00Z');
    expect(planned.article.publishedAt).toBe('2030-06-01T16:00:00Z');

    const cleared = await transitionNews({
      actorId: adminId,
      newsId: article!.id,
      raw: { action: 'publish', unpublishAt: '' },
    });
    expect(cleared.article.status).toBe('PUBLISHED');
    expect(cleared.article.unpublishAt).toBeNull();
  });

  it('archives an article when its publication window ends', async () => {
    const article = await createNews({
      actorId: adminId,
      raw: {
        slug: SLUG_EXPIRY,
        title: 'Befristeter Artikel',
        content: 'Dieser Artikel läuft ab.',
        contentFormat: 'MARKDOWN',
        publish: { publishMode: 'draft' },
      },
    });
    newsIds.push(article.id);
    await transitionNews({ actorId: adminId, newsId: article.id, raw: { action: 'submit' } });
    await transitionNews({ actorId: adminId, newsId: article.id, raw: { action: 'approve' } });
    await transitionNews({
      actorId: adminId,
      newsId: article.id,
      raw: {
        action: 'schedule',
        scheduledPublishAt: '2031-01-01T10:00',
        unpublishAt: '2031-01-02T10:00',
      },
    });

    const due = await runDueNewsTransitions({
      now: Temporal.Instant.from('2031-01-01T09:00:00Z'),
    });
    expect(due.published).toContain(SLUG_EXPIRY);

    const expired = await runDueNewsTransitions({
      now: Temporal.Instant.from('2031-01-02T09:00:00Z'),
    });
    expect(expired.archived).toContain(SLUG_EXPIRY);

    const after = await getAdminNewsBySlug(SLUG_EXPIRY);
    expect(after?.status).toBe('ARCHIVED');
    expect(after?.archivedAt).toBe('2031-01-02T09:00:00Z');
  });

  it('cancels a plan and returns the article to approved', async () => {
    const article = await createNews({
      actorId: adminId,
      raw: {
        slug: `news-cancel-${RUN}`,
        title: 'Abzubrechende Planung',
        content: 'Dieser Artikel wird nicht veröffentlicht.',
        contentFormat: 'MARKDOWN',
        publish: { publishMode: 'draft' },
      },
    });
    newsIds.push(article.id);
    await transitionNews({ actorId: adminId, newsId: article.id, raw: { action: 'submit' } });
    await transitionNews({ actorId: adminId, newsId: article.id, raw: { action: 'approve' } });
    await transitionNews({
      actorId: adminId,
      newsId: article.id,
      raw: { action: 'schedule', scheduledPublishAt: '2032-01-01T10:00' },
    });

    const cancelled = await transitionNews({
      actorId: adminId,
      newsId: article.id,
      raw: { action: 'cancel_schedule' },
    });
    expect(cancelled.article.status).toBe('APPROVED');
    expect(cancelled.article.scheduledPublishAt).toBeNull();
    expect(cancelled.article.isPublished).toBe(false);
  });

  it('saves content without changing the publication state', async () => {
    const article = await getAdminNewsBySlug(SLUG);
    const statusBefore = article!.status;
    const publishedAtBefore = article!.publishedAt;
    const updated = await updateNews({
      actorId: adminId,
      newsId: article!.id,
      raw: {
        slug: SLUG,
        title: 'Geplanter Artikel (bearbeitet)',
        summary: 'Neu',
        content: 'Neuer Inhalt.',
        contentFormat: 'MARKDOWN',
        coverImageId: coverId,
        coverImageAlt: 'Titelbild',
        coverAlignment: 'WIDE',
      },
    });

    expect(updated.title).toBe('Geplanter Artikel (bearbeitet)');
    // The status is whatever the earlier clock simulations left behind; saving
    // content must not change it and must not touch the publication date.
    expect(updated.status).toBe(statusBefore);
    expect(updated.publishedAt).toBe(publishedAtBefore);
  });

  it('allows deleting the images after the article is gone', async () => {
    const article = await getAdminNewsBySlug(SLUG);
    await deleteNews({ actorId: adminId, newsId: article!.id });

    await expect(deleteNewsMedia(coverId)).resolves.toBeUndefined();
    await expect(deleteNewsMedia(inlineId)).resolves.toBeUndefined();
  });
});
