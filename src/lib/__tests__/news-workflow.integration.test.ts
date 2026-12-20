/**
 * @jest-environment node
 *
 * Real PostgreSQL integration tests for the Phase 3 news workflow:
 * granular permissions, ownership, review/approval, rejection reason, audit
 * entries, category management, search/filter/pagination, SEO and translation
 * fallback. Runs only against the disposable `_test` database.
 */
import {
  AuthError,
  ForbiddenError,
  ensureTestDatabase,
  hashPassword,
} from '../auth-service';
import { db } from '../db';
import {
  createNews,
  deleteNews,
  getAdminNewsById,
  listAdminNews,
  transitionNews,
  updateNews,
} from '../news-service';
import {
  createNewsCategory,
  listActiveNewsCategories,
  listNewsCategories,
  updateNewsCategory,
} from '../news/categories';
import {
  getActivePublicNewsCategory,
  getPublishedNewsBySlug,
  listActivePublicNewsCategories,
  listPublishedNewsPage,
} from '../catalog';
import {
  deleteNewsMedia,
  listNewsMedia,
  MediaInUseError,
} from '../news/media-service';
import {
  filterRecipientsForNewsCategory,
  getNotificationPreferences,
  updateNotificationPreferences,
} from '../notifications/service';
import { RuleError } from '../rule-error';
import type { PermissionKey } from '../permissions';

const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const PASSWORD = 'NewsWorkflow2026!';

const userIds: string[] = [];
const newsIds: string[] = [];
const categoryIds: string[] = [];
const translationIds: string[] = [];
const mediaIds: string[] = [];

let adminId = '';
let authorId = '';
let secondAuthorId = '';
let reviewerId = '';
let publisherId = '';
let plainUserId = '';

async function createUser(label: string, grant: PermissionKey[]): Promise<string> {
  const user = await db.orm.public.User.create({
    email: `newsflow_${label}_${RUN}@webradio.test`,
    passwordHash: await hashPassword(PASSWORD),
    role: 'USER',
    emailVerified: Temporal.Now.instant(),
    name: `Newsflow ${label}`,
  });
  userIds.push(user.id);
  for (const key of grant) {
    const permission = await db.orm.public.Permission.first({ key });
    if (!permission) throw new Error(`permission ${key} missing`);
    await db.orm.public.UserPermissionOverride.create({
      userId: user.id,
      permissionId: permission.id,
      effect: 'GRANT',
      reason: 'News workflow integration test',
      grantedById: adminId,
    });
  }
  return user.id;
}

function rawArticle(overrides: Record<string, unknown> = {}) {
  return {
    slug: `newsflow-${Math.random().toString(36).slice(2, 8)}-${RUN}`,
    title: 'Workflow Artikel',
    summary: 'Zusammenfassung',
    content: 'Ein ausreichend langer Inhalt für den Workflow-Test.',
    contentFormat: 'MARKDOWN',
    ...overrides,
  };
}

async function createTracked(actorId: string, overrides: Record<string, unknown> = {}) {
  const article = await createNews({ actorId, raw: rawArticle(overrides) });
  newsIds.push(article.id);
  return article;
}

async function toApproved(actorId: string, newsId: string): Promise<void> {
  await transitionNews({ actorId, newsId, raw: { action: 'submit' } });
  await transitionNews({ actorId: reviewerId, newsId, raw: { action: 'approve' } });
}

async function auditActions(actorId: string): Promise<string[]> {
  const rows = await db.orm.public.AuditLog.where({ userId: actorId }).all();
  return rows.map((row) => row.action);
}

beforeAll(async () => {
  ensureTestDatabase();
  adminId = (await db.orm.public.User.first({ role: 'ADMIN' }))?.id ?? '';
  if (!adminId) {
    const admin = await db.orm.public.User.create({
      email: `newsflow_admin_${RUN}@webradio.test`,
      passwordHash: await hashPassword(PASSWORD),
      role: 'ADMIN',
      emailVerified: Temporal.Now.instant(),
      name: 'Newsflow Admin',
    });
    adminId = admin.id;
    userIds.push(adminId);
  }
  authorId = await createUser('author', [
    'news.view',
    'news.create',
    'news.edit_own',
    'news.submit',
  ]);
  secondAuthorId = await createUser('second', [
    'news.view',
    'news.create',
    'news.edit_own',
    'news.submit',
  ]);
  reviewerId = await createUser('reviewer', ['news.view', 'news.review']);
  publisherId = await createUser('publisher', ['news.view', 'news.publish', 'news.archive']);
  plainUserId = await createUser('plain', []);
});

afterAll(async () => {
  for (const id of newsIds) {
    await db.orm.public.News.where({ id }).delete().catch(() => undefined);
  }
  for (const id of translationIds) {
    await db.orm.public.ContentTranslation.where({ id }).delete().catch(() => undefined);
  }
  for (const id of categoryIds) {
    await db.orm.public.News.where({ categoryId: id }).update({ categoryId: null }).catch(() => undefined);
    await db.orm.public.NewsCategory.where({ id }).delete().catch(() => undefined);
  }
  for (const id of mediaIds) {
    await db.orm.public.NewsMedia.where({ id }).delete().catch(() => undefined);
  }
  for (const id of userIds) {
    try {
      await db.orm.public.UserPermissionOverride.where({ userId: id }).deleteAll();
      await db.orm.public.AuditLog.where({ userId: id }).deleteAll();
      await db.orm.public.User.where({ id }).delete();
    } catch {
      // Best-effort cleanup of test rows.
    }
  }
  await db.close();
});

describe('news workflow and permissions', () => {
  it('creates every article as a draft by its author and rejects direct publishing', async () => {
    await expect(
      createNews({
        actorId: authorId,
        raw: { ...rawArticle(), publish: { publishMode: 'now' } },
      }),
    ).rejects.toBeInstanceOf(RuleError);

    const article = await createTracked(authorId);
    expect(article.status).toBe('DRAFT');
    expect(article.isPublished).toBe(false);
    expect(article.authorId).toBe(authorId);
    expect(article.author?.name).toBe('Newsflow author');
    expect(await getPublishedNewsBySlug(article.slug)).toBeNull();
  });

  it('requires news.create and refuses assigning another author without news.edit_any', async () => {
    await expect(
      createNews({ actorId: plainUserId, raw: rawArticle() }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    await expect(
      createNews({
        actorId: authorId,
        raw: { ...rawArticle(), authorId: secondAuthorId },
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const assigned = await createTracked(adminId, { authorId: secondAuthorId });
    expect(assigned.authorId).toBe(secondAuthorId);
  });

  it('allows news.edit_own only for own articles and blocks foreign edits', async () => {
    const own = await createTracked(secondAuthorId);
    const updated = await updateNews({
      actorId: secondAuthorId,
      newsId: own.id,
      raw: { ...rawArticle({ slug: own.slug, title: 'Eigener Entwurf bearbeitet' }) },
    });
    expect(updated.title).toBe('Eigener Entwurf bearbeitet');
    // Author stays the original owner; authorId is not silently changed.
    expect(updated.authorId).toBe(secondAuthorId);

    await expect(
      updateNews({
        actorId: authorId,
        newsId: own.id,
        raw: { ...rawArticle({ slug: own.slug, title: 'Fremder Zugriff' }) },
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    // Delegated editing needs news.edit_any.
    const adminUpdate = await updateNews({
      actorId: adminId,
      newsId: own.id,
      raw: { ...rawArticle({ slug: own.slug, title: 'Fremd bearbeitet (Admin)' }) },
    });
    expect(adminUpdate.title).toBe('Fremd bearbeitet (Admin)');
  });

  it('deletes own drafts with news.edit_own but not published articles', async () => {
    const draft = await createTracked(authorId);
    await deleteNews({ actorId: authorId, newsId: draft.id });
    expect(await getAdminNewsById(draft.id)).toBeNull();

    const published = await createTracked(authorId);
    await transitionNews({ actorId: authorId, newsId: published.id, raw: { action: 'submit' } });
    await transitionNews({ actorId: reviewerId, newsId: published.id, raw: { action: 'approve' } });
    await transitionNews({ actorId: publisherId, newsId: published.id, raw: { action: 'publish' } });

    await expect(
      deleteNews({ actorId: authorId, newsId: published.id }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      deleteNews({ actorId: plainUserId, newsId: published.id }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('enforces submit, review, publish and archive permissions with audit entries', async () => {
    const article = await createTracked(authorId);

    // Author cannot skip review.
    await expect(
      transitionNews({ actorId: authorId, newsId: article.id, raw: { action: 'approve' } }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    // Without news.publish the permission check already rejects.
    await expect(
      transitionNews({ actorId: authorId, newsId: article.id, raw: { action: 'publish' } }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    // With the permission, the workflow still rejects publishing a draft.
    await expect(
      transitionNews({ actorId: adminId, newsId: article.id, raw: { action: 'publish' } }),
    ).rejects.toBeInstanceOf(RuleError);

    const submitted = await transitionNews({
      actorId: authorId,
      newsId: article.id,
      raw: { action: 'submit' },
    });
    expect(submitted.article.status).toBe('IN_REVIEW');
    expect(submitted.article.reviewRequestedAt).not.toBeNull();
    expect(await auditActions(authorId)).toContain('NEWS_SUBMITTED_FOR_REVIEW');

    // Reviewer without publish right cannot publish, author cannot approve.
    await expect(
      transitionNews({ actorId: reviewerId, newsId: article.id, raw: { action: 'publish' } }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      transitionNews({ actorId: authorId, newsId: article.id, raw: { action: 'approve' } }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const approved = await transitionNews({
      actorId: reviewerId,
      newsId: article.id,
      raw: { action: 'approve' },
    });
    expect(approved.article.status).toBe('APPROVED');
    expect(approved.article.reviewedById).toBe(reviewerId);
    expect(approved.article.reviewedAt).not.toBeNull();
    expect(await auditActions(reviewerId)).toContain('NEWS_REVIEW_APPROVED');
    expect(await getPublishedNewsBySlug(article.slug)).toBeNull();

    // Publisher cannot approve; can publish an approved article.
    await expect(
      transitionNews({ actorId: publisherId, newsId: article.id, raw: { action: 'approve' } }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    const published = await transitionNews({
      actorId: publisherId,
      newsId: article.id,
      raw: { action: 'publish' },
    });
    expect(published.article.status).toBe('PUBLISHED');
    expect(published.article.isPublished).toBe(true);
    expect(published.article.publishedAt).not.toBeNull();
    expect(await auditActions(publisherId)).toContain('NEWS_PUBLISHED');
    expect((await getPublishedNewsBySlug(article.slug))?.id).toBe(article.id);

    // Reviewer has no archive permission; publisher can archive.
    await expect(
      transitionNews({ actorId: reviewerId, newsId: article.id, raw: { action: 'archive' } }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    const archived = await transitionNews({
      actorId: publisherId,
      newsId: article.id,
      raw: { action: 'archive' },
    });
    expect(archived.article.status).toBe('ARCHIVED');
    expect(await getPublishedNewsBySlug(article.slug)).toBeNull();
    expect(await auditActions(publisherId)).toContain('NEWS_ARCHIVED');
  });

  it('supports withdrawal and mandatory-reason change requests', async () => {
    const article = await createTracked(authorId);
    await transitionNews({ actorId: authorId, newsId: article.id, raw: { action: 'submit' } });
    const withdrawn = await transitionNews({
      actorId: authorId,
      newsId: article.id,
      raw: { action: 'withdraw' },
    });
    expect(withdrawn.article.status).toBe('DRAFT');
    expect(await auditActions(authorId)).toContain('NEWS_REVIEW_WITHDRAWN');

    await transitionNews({ actorId: authorId, newsId: article.id, raw: { action: 'submit' } });
    await expect(
      transitionNews({
        actorId: reviewerId,
        newsId: article.id,
        raw: { action: 'request_changes', reason: ' ' },
      }),
    ).rejects.toBeInstanceOf(AuthError);

    const rejected = await transitionNews({
      actorId: reviewerId,
      newsId: article.id,
      raw: { action: 'request_changes', reason: 'Bitte Quelle ergänzen.' },
    });
    expect(rejected.article.status).toBe('DRAFT');
    expect(rejected.article.rejectionReason).toBe('Bitte Quelle ergänzen.');
    expect(await auditActions(reviewerId)).toContain('NEWS_REVIEW_REJECTED');

    // Resubmitting after changes clears the rejection reason after approval.
    await transitionNews({ actorId: authorId, newsId: article.id, raw: { action: 'submit' } });
    const reapproved = await transitionNews({
      actorId: reviewerId,
      newsId: article.id,
      raw: { action: 'approve' },
    });
    expect(reapproved.article.status).toBe('APPROVED');
    expect(reapproved.article.rejectionReason).toBeNull();
  });

  it('resets an approved article to draft when its content changes materially', async () => {
    const article = await createTracked(authorId);
    await toApproved(authorId, article.id);
    await expect(
      transitionNews({ actorId: reviewerId, newsId: article.id, raw: { action: 'request_changes', reason: 'Text ändern' } }),
    ).resolves.toMatchObject({ article: { status: 'DRAFT' } });

    await toApproved(authorId, article.id);
    const updated = await updateNews({
      actorId: authorId,
      newsId: article.id,
      raw: { ...rawArticle({ slug: article.slug, title: 'Geändert nach Freigabe' }) },
    });
    expect(updated.status).toBe('DRAFT');
    expect(updated.reviewedById).toBeNull();
    expect(updated.rejectionReason).toBeNull();
  });
});

describe('dynamic categories', () => {
  it('requires news.categories.manage, rejects duplicate slugs and supports deactivation', async () => {
    const slug = `kategorie-${RUN}`;
    await expect(
      createNewsCategory({
        actorId: authorId,
        raw: { name: 'Verboten', slug, sortOrder: 1, isActive: true },
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const created = await createNewsCategory({
      actorId: adminId,
      raw: { name: 'Technik', slug, sortOrder: 5, isActive: true },
    });
    categoryIds.push(created.id);
    expect(created.slug).toBe(slug);

    await expect(
      createNewsCategory({
        actorId: adminId,
        raw: { name: 'Doppelt', slug, sortOrder: 1, isActive: true },
      }),
    ).rejects.toMatchObject({ code: 'SLUG_EXISTS', statusCode: 409 });

    const article = await createTracked(authorId, { categoryId: created.id });
    expect(article.category?.slug).toBe(slug);

    // Used categories keep their slug, otherwise public filter links break.
    await expect(
      updateNewsCategory({
        actorId: adminId,
        categoryId: created.id,
        raw: { name: 'Technik', slug: `changed-${RUN}`, sortOrder: 5, isActive: true },
      }),
    ).rejects.toBeInstanceOf(RuleError);

    const deactivated = await updateNewsCategory({
      actorId: adminId,
      categoryId: created.id,
      raw: { name: 'Technik & Wissen', slug, sortOrder: 5, isActive: false },
    });
    expect(deactivated.name).toBe('Technik & Wissen');
    expect(deactivated.isActive).toBe(false);

    const active = await listActiveNewsCategories();
    expect(active.some((category) => category.id === created.id)).toBe(false);
    expect((await listNewsCategories()).some((category) => category.id === created.id)).toBe(true);
    expect((await listActivePublicNewsCategories()).some((category) => category.slug === slug)).toBe(false);

    // Deactivating does not delete or hide the assigned article.
    expect((await listNewsCategories()).find((c) => c.id === created.id)?.isActive).toBe(false);
    expect(article.categoryId).toBe(created.id);
  });

  it('filters published articles by category', async () => {
    const category = await createNewsCategory({
      actorId: adminId,
      raw: { name: `Filter ${RUN}`, slug: `filter-${RUN}`, sortOrder: 10, isActive: true },
    });
    categoryIds.push(category.id);
    const article = await createTracked(authorId, {
      title: `Kategorie-Artikel ${RUN}`,
      categoryId: category.id,
    });
    await toApproved(authorId, article.id);
    await transitionNews({ actorId: publisherId, newsId: article.id, raw: { action: 'publish' } });

    const filtered = await listPublishedNewsPage({ categorySlug: category.slug, pageSize: 50 });
    expect(filtered.items.map((item) => item.id)).toEqual([article.id]);
    expect(filtered.items[0]?.category?.id).toBe(category.id);
  });
});

describe('search, filter, pagination, featured, SEO and translations', () => {
  const marker = `marker${RUN.replace(/[^a-z0-9]/gi, '')}`;

  beforeAll(async () => {
    for (let index = 1; index <= 4; index += 1) {
      const article = await createTracked(authorId, {
        title: `${marker} Artikel ${index}`,
        summary: index === 2 ? `Enthält Suchbegriff ${marker}` : 'Zusammenfassung',
        content: 'Ein längerer Inhalt für Suche, Pagination und Übersetzungen.',
        isFeatured: index === 3,
        seoTitle: index === 1 ? `SEO Titel ${marker}` : undefined,
        seoDescription: index === 1 ? `SEO Beschreibung ${marker}` : undefined,
      });
      await toApproved(authorId, article.id);
      await transitionNews({ actorId: publisherId, newsId: article.id, raw: { action: 'publish' } });
    }
  });

  it('searches title, summary and content and orders featured articles first', async () => {
    const result = await listPublishedNewsPage({ q: marker, pageSize: 10 });
    expect(result.total).toBe(4);
    expect(result.items[0]?.title).toContain('Artikel 3');
    expect(result.items[0]?.isFeatured).toBe(true);

    const summarySearch = await listPublishedNewsPage({ q: `Suchbegriff ${marker}`, pageSize: 10 });
    expect(summarySearch.items).toHaveLength(1);
    expect(summarySearch.items[0]?.title).toContain('Artikel 2');

    const none = await listPublishedNewsPage({ q: `${marker}-nicht-vorhanden` });
    expect(none.total).toBe(0);
    expect(none.items).toHaveLength(0);
  });

  it('paginates with fixed page size and exposes hasNext/hasPrevious', async () => {
    const first = await listPublishedNewsPage({ q: marker, page: 1, pageSize: 2 });
    expect(first.items).toHaveLength(2);
    expect(first.total).toBe(4);
    expect(first.totalPages).toBe(2);
    expect(first.hasNext).toBe(true);
    expect(first.hasPrevious).toBe(false);

    const second = await listPublishedNewsPage({ q: marker, page: 2, pageSize: 2 });
    expect(second.items).toHaveLength(2);
    expect(second.hasNext).toBe(false);
    expect(second.hasPrevious).toBe(true);
    const ids = new Set([...first.items, ...second.items].map((item) => item.id));
    expect(ids.size).toBe(4);
  });

  it('returns SEO fields and translates news + category with fallback flag', async () => {
    const category = await createNewsCategory({
      actorId: adminId,
      raw: { name: 'Wissenschaft', slug: `wissen-${RUN}`, sortOrder: 20, isActive: true },
    });
    categoryIds.push(category.id);
    const article = await createTracked(authorId, {
      title: `Original ${marker}`,
      content: 'Deutscher Originaltext für die Übersetzung.',
      categoryId: category.id,
      seoTitle: `SEO Original ${marker}`,
      seoDescription: 'SEO Beschreibung Original',
      isFeatured: false,
    });
    await toApproved(authorId, article.id);
    await transitionNews({ actorId: publisherId, newsId: article.id, raw: { action: 'publish' } });

    for (const [field, value] of [
      ['title', `Translated ${marker}`],
      ['content', 'Translated body for public delivery.'],
      ['seoTitle', `SEO Translated ${marker}`],
    ] as const) {
      const row = await db.orm.public.ContentTranslation.create({
        entityType: 'News',
        entityId: article.id,
        locale: 'en',
        field,
        value,
        status: 'APPROVED',
      });
      translationIds.push(row.id);
    }
    const categoryTranslation = await db.orm.public.ContentTranslation.create({
      entityType: 'NewsCategory',
      entityId: category.id,
      locale: 'en',
      field: 'name',
      value: 'Science',
      status: 'APPROVED',
    });
    translationIds.push(categoryTranslation.id);

    const localized = await listPublishedNewsPage({ q: marker, locale: 'en', pageSize: 50 });
    const translated = localized.items.find((item) => item.id === article.id);
    expect(translated?.title).toBe(`Translated ${marker}`);
    expect(translated?.seoTitle).toBe(`SEO Translated ${marker}`);
    expect(translated?.category?.name).toBe('Science');
    expect(translated?.translationFallback).toBe(false);

    // Other articles in the result have no English title/content → fallback.
    const fallback = localized.items.find((item) => item.id !== article.id);
    expect(fallback?.translationFallback).toBe(true);
    expect(fallback?.title).toContain(marker);

    // German detail read has SEO fields and never flags fallback.
    const german = await getPublishedNewsBySlug(article.slug, 'de');
    expect(german?.seoTitle).toBe(`SEO Original ${marker}`);
    expect(german?.seoDescription).toBe('SEO Beschreibung Original');
    expect(german?.translationFallback).toBe(false);

    const enDetail = await getPublishedNewsBySlug(article.slug, 'en');
    expect(enDetail?.title).toBe(`Translated ${marker}`);
    expect(enDetail?.category?.name).toBe('Science');
    expect(enDetail?.translationFallback).toBe(false);
  });

  it('lists admin news counters for all workflow states', async () => {
    const draft = await createTracked(authorId);
    const inReview = await createTracked(authorId);
    await transitionNews({ actorId: authorId, newsId: inReview.id, raw: { action: 'submit' } });
    const approved = await createTracked(authorId);
    await toApproved(authorId, approved.id);

    const list = await listAdminNews({ pageSize: 50 });
    expect(list.draft).toBeGreaterThanOrEqual(1);
    expect(list.inReview).toBeGreaterThanOrEqual(1);
    expect(list.approved).toBeGreaterThanOrEqual(1);
    expect(list.items.map((item) => item.id)).toEqual(
      expect.arrayContaining([draft.id, inReview.id, approved.id]),
    );

    const onlyReview = await listAdminNews({ status: 'in_review', pageSize: 50 });
    expect(onlyReview.items.every((item) => item.status === 'IN_REVIEW')).toBe(true);
    expect(onlyReview.items.map((item) => item.id)).toContain(inReview.id);
  });
});

describe('extended news category management', () => {
  it('stores metadata and images, localizes public category data and protects used images', async () => {
    const slug = `erweitert-${RUN}`;
    const media = await db.orm.public.NewsMedia.create({
      storageKey: `category-test-${RUN}`,
      fileName: 'kategorie.webp',
      mimeType: 'image/webp',
      byteSize: 128,
      width: 1200,
      height: 630,
      checksum: `checksum-${RUN}`,
      altText: 'Kategoriebild',
      createdById: adminId,
    });
    mediaIds.push(media.id);

    const created = await createNewsCategory({
      actorId: adminId,
      raw: {
        name: 'Sicherheit',
        slug,
        description: 'Sicherheitshinweise',
        icon: 'shield',
        color: '#123456',
        imageId: media.id,
        seoTitle: 'Sicherheit SEO',
        seoDescription: 'Sicherheits-SEO-Beschreibung',
        sortOrder: 15,
        isActive: true,
      },
    });
    categoryIds.push(created.id);
    expect(created).toMatchObject({
      description: 'Sicherheitshinweise',
      icon: 'shield',
      color: '#123456',
      imageId: media.id,
      imageUrl: `/api/news/media/${media.id}`,
      seoTitle: 'Sicherheit SEO',
      seoDescription: 'Sicherheits-SEO-Beschreibung',
    });

    // Invalid icon/colour are rejected by the shared validation.
    await expect(
      createNewsCategory({
        actorId: adminId,
        raw: { name: 'Ungültig', slug: `invalid-${RUN}`, icon: 'unknown-icon', color: 'red', sortOrder: 1, isActive: true },
      }),
    ).rejects.toBeInstanceOf(AuthError);

    const mediaList = await listNewsMedia();
    const mediaUsage = mediaList.find((item) => item.id === media.id)?.usage ?? [];
    expect(mediaUsage.some((entry) => entry.kind === 'category' && entry.slug === slug)).toBe(true);
    await expect(deleteNewsMedia(media.id)).rejects.toBeInstanceOf(MediaInUseError);

    for (const [field, value] of [
      ['name', 'Security'],
      ['description', 'Security guidance'],
      ['seoTitle', 'Security SEO'],
      ['seoDescription', 'Security SEO description'],
    ] as const) {
      const row = await db.orm.public.ContentTranslation.create({
        entityType: 'NewsCategory',
        entityId: created.id,
        locale: 'en',
        field,
        value,
        status: 'APPROVED',
      });
      translationIds.push(row.id);
    }

    const localized = await getActivePublicNewsCategory(slug, 'en');
    expect(localized).toMatchObject({
      name: 'Security',
      description: 'Security guidance',
      seoTitle: 'Security SEO',
      seoDescription: 'Security SEO description',
      icon: 'shield',
      color: '#123456',
      sortOrder: 15,
      isActive: true,
      image: { url: `/api/news/media/${media.id}`, alt: 'Kategoriebild' },
    });

    const updated = await updateNewsCategory({
      actorId: adminId,
      categoryId: created.id,
      raw: {
        name: 'Sicherheit',
        slug,
        description: 'Sicherheitshinweise',
        icon: 'shield',
        color: '#123456',
        imageId: null,
        seoTitle: 'Sicherheit SEO',
        seoDescription: 'Sicherheits-SEO-Beschreibung',
        sortOrder: 15,
        isActive: false,
      },
    });
    expect(updated.isActive).toBe(false);
    expect(updated.imageId).toBeNull();
    expect(await getActivePublicNewsCategory(slug, 'en')).toBeNull();
    expect((await listActivePublicNewsCategories('en')).some((c) => c.slug === slug)).toBe(false);
  });

  it('stores per-category notification opt-outs and filters news recipients', async () => {
    const category = await createNewsCategory({
      actorId: adminId,
      raw: { name: `Benachrichtigung ${RUN}`, slug: `notify-${RUN}`, sortOrder: 20, isActive: true },
    });
    categoryIds.push(category.id);
    const optedOutUser = await createUser('catpref', []);
    const defaultUser = await createUser('catdefault', []);

    const initial = await getNotificationPreferences(optedOutUser);
    const initialOption = initial.newsCategories?.find((c) => c.categoryId === category.id);
    expect(initialOption?.enabled).toBe(true);

    const updated = await updateNotificationPreferences({
      userId: optedOutUser,
      preferences: [],
      newsCategories: [{ categoryId: category.id, enabled: false }],
    });
    expect(updated.newsCategories?.find((c) => c.categoryId === category.id)?.enabled).toBe(false);

    const filtered = await filterRecipientsForNewsCategory([optedOutUser, defaultUser], category.id);
    expect(filtered).toEqual([defaultUser]);

    await expect(
      updateNotificationPreferences({
        userId: optedOutUser,
        preferences: [],
        newsCategories: [{ categoryId: 'missing-category', enabled: false }],
      }),
    ).rejects.toBeInstanceOf(AuthError);

    // Re-enabling restores the default without deleting the article category.
    const reEnabled = await updateNotificationPreferences({
      userId: optedOutUser,
      preferences: [],
      newsCategories: [{ categoryId: category.id, enabled: true }],
    });
    expect(reEnabled.newsCategories?.find((c) => c.categoryId === category.id)?.enabled).toBe(true);

    // End-to-end: publishing announces to default users but not to category opt-outs.
    await updateNotificationPreferences({
      userId: optedOutUser,
      preferences: [],
      newsCategories: [{ categoryId: category.id, enabled: false }],
    });
    const article = await createTracked(authorId, {
      title: `Kategorie-Benachrichtigung ${RUN}`,
      categoryId: category.id,
    });
    await toApproved(authorId, article.id);
    await transitionNews({ actorId: publisherId, newsId: article.id, raw: { action: 'publish' } });
    const linkPath = `/news/${article.slug}`;
    const defaultNotifications = await db.orm.public.Notification.where({
      userId: defaultUser,
      templateKey: 'news.published',
    }).all();
    const optOutNotifications = await db.orm.public.Notification.where({
      userId: optedOutUser,
      templateKey: 'news.published',
    }).all();
    expect(defaultNotifications.some((n) => n.linkPath === linkPath)).toBe(true);
    expect(optOutNotifications.some((n) => n.linkPath === linkPath)).toBe(false);
  });
});
