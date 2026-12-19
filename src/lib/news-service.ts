/**
 * News management service (Phase 3).
 *
 * Responsibilities:
 *
 *   - validate input (one schema per operation, no mass assignment),
 *   - authorize every read/write with the granular `news.*` permissions from
 *     PostgreSQL, including ownership checks for `news.edit_own`,
 *   - enforce the editorial workflow DRAFT -> IN_REVIEW -> APPROVED ->
 *     PUBLISHED -> ARCHIVED inside transactions that lock the article row,
 *   - convert German wall-clock times to UTC instants,
 *   - keep `isPublished` in sync with `status`,
 *   - never overwrite `publishedAt` once it is set (it is history),
 *   - write one audit entry per state change.
 */
import { and, or } from '@prisma/orm-postgres/orm-client';
import { db } from './db';
import { AuthError, ForbiddenError, NotFoundError } from './auth-service';
import { RuleError } from './rule-error';
import {
  newsCreateSchema,
  newsPublicationSchema,
  newsUpdateSchema,
  type Role,
} from './validations';
import {
  NEWS_ACTION_PERMISSIONS,
  NEWS_STATUS_LABELS,
  NEWS_TRANSITIONS,
  canTransition,
  mirrorIsPublished,
  visibilityHint,
  type NewsAction,
  type NewsStatusValue,
} from './news/status';
import { berlinLocalToInstant, instantToBerlinLocalInput } from './news/timezone';
import { uniqueMediaIds } from './news/content';
import { assertMediaReferencesExist, newsMediaUrl } from './news/media-service';
import { getEffectivePermissionsWithOrm } from './permission-service';
import { hasPermissionKey, type PermissionKey } from './permissions';
import {
  filterRecipientsForNewsCategory,
  notifyMany,
  resolveNotificationAudience,
} from './notifications/service';

export class NewsConflictError extends AuthError {
  constructor(message: string, code = 'CONFLICT') {
    super(message, 409, code);
    this.name = 'NewsConflictError';
  }
}

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type OrmClient = typeof db.orm;

const NEWS_AUDIT_ACTIONS: Record<NewsAction, string> = {
  submit: 'NEWS_SUBMITTED_FOR_REVIEW',
  withdraw: 'NEWS_REVIEW_WITHDRAWN',
  approve: 'NEWS_REVIEW_APPROVED',
  request_changes: 'NEWS_REVIEW_REJECTED',
  publish: 'NEWS_PUBLISHED',
  schedule: 'NEWS_SCHEDULED',
  cancel_schedule: 'NEWS_SCHEDULE_CANCELLED',
  archive: 'NEWS_ARCHIVED',
  restore: 'NEWS_RESTORED',
};

export type RequestMeta = { ipAddress?: string | null; userAgent?: string | null };

async function requireNewsActor(
  tx: Transaction,
  actorId: string,
  permission: PermissionKey,
): Promise<{ id: string; role: Role; effective: Set<PermissionKey> }> {
  const actor = await tx.orm.public.User.first({ id: actorId });
  if (!actor) {
    throw new NotFoundError('Benutzerkonto nicht gefunden.');
  }
  const effective = await getEffectivePermissionsWithOrm(tx.orm, {
    id: actor.id,
    role: actor.role as Role,
  });
  if (!hasPermissionKey(effective, permission)) {
    throw new ForbiddenError(
      `Für diese News-Aktion ist die Berechtigung „${permission}“ erforderlich.`,
    );
  }
  return { id: actor.id, role: actor.role as Role, effective };
}

async function writeAudit(
  tx: Transaction,
  actorId: string | null,
  action: string,
  details: unknown,
  meta?: RequestMeta,
): Promise<void> {
  await tx.orm.public.AuditLog.create({
    userId: actorId,
    action,
    details: details ? JSON.stringify(details) : null,
    ipAddress: meta?.ipAddress ?? null,
    userAgent: meta?.userAgent ?? null,
  });
}

function parseOrThrow<T>(
  result: { success: true; data: T } | { success: false; error: { issues: { message: string }[] } },
): T {
  if (!result.success) {
    throw new AuthError(
      result.error.issues.map((issue) => issue.message).join(' '),
      400,
      'VALIDATION_ERROR',
    );
  }
  return result.data;
}

export type AdminNewsCover = {
  id: string;
  url: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  width: number;
  height: number;
  altText: string | null;
  caption: string | null;
  createdAt: string;
};

export type AdminNewsItem = {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  content: string;
  contentFormat: 'PLAIN' | 'MARKDOWN';
  status: NewsStatusValue;
  /** Mirror of status; kept for older readers. */
  isPublished: boolean;
  isFeatured: boolean;
  publishedAt: string | null;
  scheduledPublishAt: string | null;
  unpublishAt: string | null;
  archivedAt: string | null;
  /** Prefilled values for the German `datetime-local` inputs. */
  scheduledPublishLocal: string;
  unpublishLocal: string;
  cover: AdminNewsCover | null;
  coverImageAlt: string | null;
  coverImageCaption: string | null;
  coverAlignment: 'WIDE' | 'SQUARE' | 'PORTRAIT' | 'FULL';
  /** Referenced inline images, resolved for the editor preview. */
  inlineMedia: { id: string; mediaId: string; alt: string; caption: string | null }[];
  /** Null when the article is publicly visible now. */
  visibilityHint: string | null;
  // Phase 3 workflow metadata.
  categoryId: string | null;
  category: { id: string; slug: string; name: string; isActive: boolean } | null;
  authorId: string | null;
  author: { id: string; name: string } | null;
  reviewedById: string | null;
  reviewerName: string | null;
  reviewRequestedAt: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  createdAt: string;
  updatedAt: string;
};

type NewsRow = {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  content: string;
  contentFormat: 'PLAIN' | 'MARKDOWN';
  status: NewsStatusValue;
  isPublished: boolean;
  isFeatured: boolean;
  publishedAt: Temporal.Instant | null;
  scheduledPublishAt: Temporal.Instant | null;
  unpublishAt: Temporal.Instant | null;
  archivedAt: Temporal.Instant | null;
  coverImageId: string | null;
  coverImageAlt: string | null;
  coverImageCaption: string | null;
  coverAlignment: 'WIDE' | 'SQUARE' | 'PORTRAIT' | 'FULL';
  categoryId: string | null;
  authorId: string | null;
  reviewedById: string | null;
  reviewRequestedAt: Temporal.Instant | null;
  reviewedAt: Temporal.Instant | null;
  rejectionReason: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  createdAt: Temporal.Instant;
  updatedAt: Temporal.Instant;
};

type CoverRow = {
  id: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  width: number;
  height: number;
  altText: string | null;
  caption: string | null;
  createdAt: Temporal.Instant;
};

type UserRow = { id: string; name: string | null };
type CategoryRow = { id: string; slug: string; name: string; isActive: boolean };

function displayAuthorName(name: string | null | undefined): string {
  return name?.trim() || 'WebRadio Redaktion';
}

async function loadCovers(orm: OrmClient, ids: readonly (string | null)[]): Promise<Map<string, CoverRow>> {
  const wanted = [...new Set(ids.filter((value): value is string => Boolean(value)))];
  if (wanted.length === 0) {
    return new Map();
  }
  const rows = (await orm.public.NewsMedia.where((media) =>
    media.id.in(wanted),
  ).all()) as CoverRow[];
  return new Map(rows.map((row) => [row.id, row]));
}

async function loadUsers(orm: OrmClient, ids: readonly (string | null)[]): Promise<Map<string, UserRow>> {
  const wanted = [...new Set(ids.filter((value): value is string => Boolean(value)))];
  if (wanted.length === 0) {
    return new Map();
  }
  const rows = (await orm.public.User.where((user) => user.id.in(wanted))
    .select('id', 'name')
    .all()) as UserRow[];
  return new Map(rows.map((row) => [row.id, row]));
}

async function loadCategories(
  orm: OrmClient,
  ids: readonly (string | null)[],
): Promise<Map<string, CategoryRow>> {
  const wanted = [...new Set(ids.filter((value): value is string => Boolean(value)))];
  if (wanted.length === 0) {
    return new Map();
  }
  const rows = (await orm.public.NewsCategory.where((category) => category.id.in(wanted))
    .select('id', 'slug', 'name', 'isActive')
    .all()) as CategoryRow[];
  return new Map(rows.map((row) => [row.id, row]));
}

type NewsMeta = {
  covers: Map<string, CoverRow>;
  users: Map<string, UserRow>;
  categories: Map<string, CategoryRow>;
};

async function loadNewsMeta(orm: OrmClient, rows: readonly NewsRow[]): Promise<NewsMeta> {
  const [covers, users, categories] = await Promise.all([
    loadCovers(orm, rows.map((row) => row.coverImageId)),
    loadUsers(
      orm,
      rows.flatMap((row) => [row.authorId, row.reviewedById]),
    ),
    loadCategories(orm, rows.map((row) => row.categoryId)),
  ]);
  return { covers, users, categories };
}

function toAdminNewsItem(row: NewsRow, meta: NewsMeta, now: Temporal.Instant): AdminNewsItem {
  const coverRow = row.coverImageId ? meta.covers.get(row.coverImageId) : undefined;
  const author = row.authorId ? meta.users.get(row.authorId) : undefined;
  const category = row.categoryId ? meta.categories.get(row.categoryId) : undefined;
  const reviewer = row.reviewedById ? meta.users.get(row.reviewedById) : undefined;

  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    content: row.content,
    contentFormat: row.contentFormat,
    status: row.status,
    isPublished: row.isPublished,
    isFeatured: row.isFeatured,
    publishedAt: row.publishedAt ? row.publishedAt.toString() : null,
    scheduledPublishAt: row.scheduledPublishAt ? row.scheduledPublishAt.toString() : null,
    unpublishAt: row.unpublishAt ? row.unpublishAt.toString() : null,
    archivedAt: row.archivedAt ? row.archivedAt.toString() : null,
    scheduledPublishLocal: instantToBerlinLocalInput(row.scheduledPublishAt),
    unpublishLocal: instantToBerlinLocalInput(row.unpublishAt),
    cover: coverRow
      ? {
          id: coverRow.id,
          url: newsMediaUrl(coverRow.id),
          fileName: coverRow.fileName,
          mimeType: coverRow.mimeType,
          byteSize: coverRow.byteSize,
          width: coverRow.width,
          height: coverRow.height,
          altText: coverRow.altText,
          caption: coverRow.caption,
          createdAt: coverRow.createdAt.toString(),
        }
      : null,
    coverImageAlt: row.coverImageAlt,
    coverImageCaption: row.coverImageCaption,
    coverAlignment: row.coverAlignment,
    inlineMedia: uniqueMediaIds(row.content).map((mediaId) => ({
      id: mediaId,
      mediaId,
      alt: '',
      caption: null,
    })),
    visibilityHint: visibilityHint(
      {
        status: row.status,
        publishedAt: row.publishedAt,
        scheduledPublishAt: row.scheduledPublishAt,
        unpublishAt: row.unpublishAt,
      },
      now,
    ),
    categoryId: row.categoryId,
    category: category
      ? { id: category.id, slug: category.slug, name: category.name, isActive: category.isActive }
      : null,
    authorId: row.authorId,
    author: row.authorId
      ? { id: row.authorId, name: displayAuthorName(author?.name ?? null) }
      : null,
    reviewedById: row.reviewedById,
    reviewerName: reviewer ? displayAuthorName(reviewer.name) : null,
    reviewRequestedAt: row.reviewRequestedAt ? row.reviewRequestedAt.toString() : null,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toString() : null,
    rejectionReason: row.rejectionReason,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

/** Publish/review-state filter used by the admin list and its counters. */
export type AdminNewsFilter =
  | 'all'
  | 'draft'
  | 'in_review'
  | 'approved'
  | 'scheduled'
  | 'published'
  | 'archived';

export async function listAdminNews(input: {
  search?: string;
  status?: AdminNewsFilter;
  categoryId?: string;
  page?: number;
  pageSize?: number;
}): Promise<{
  items: AdminNewsItem[];
  total: number;
  draft: number;
  inReview: number;
  approved: number;
  scheduled: number;
  published: number;
  archived: number;
}> {
  const now = Temporal.Now.instant();
  const search = input.search?.trim() ?? '';
  const page = Math.max(1, input.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, input.pageSize ?? 10));

  let query = db.orm.public.News.orderBy((news) => news.createdAt.desc());
  if (search) {
    query = query.where((news) =>
      or(news.title.ilike(`%${search}%`), news.slug.ilike(`%${search}%`)),
    );
  }
  if (input.categoryId) {
    query = query.where({ categoryId: input.categoryId });
  }

  const all = (await query.all()) as NewsRow[];
  const counts = {
    draft: all.filter((row) => row.status === 'DRAFT').length,
    inReview: all.filter((row) => row.status === 'IN_REVIEW').length,
    approved: all.filter((row) => row.status === 'APPROVED').length,
    scheduled: all.filter((row) => row.status === 'SCHEDULED').length,
    published: all.filter((row) => row.status === 'PUBLISHED').length,
    archived: all.filter((row) => row.status === 'ARCHIVED').length,
  };

  const filter = input.status ?? 'all';
  const filtered =
    filter === 'all' ? all : all.filter((row) => row.status === filter.toUpperCase());

  const pageRows = filtered.slice((page - 1) * pageSize, page * pageSize);
  const meta = await loadNewsMeta(db.orm, pageRows);

  return {
    items: pageRows.map((row) => toAdminNewsItem(row, meta, now)),
    total: filtered.length,
    ...counts,
  };
}

export async function getAdminNewsBySlug(slug: string): Promise<AdminNewsItem | null> {
  const row = (await db.orm.public.News.first({ slug })) as NewsRow | null;
  if (!row) {
    return null;
  }
  return toAdminNewsItem(row, await loadNewsMeta(db.orm, [row]), Temporal.Now.instant());
}

export async function getAdminNewsById(id: string): Promise<AdminNewsItem | null> {
  const row = (await db.orm.public.News.first({ id })) as NewsRow | null;
  if (!row) {
    return null;
  }
  return toAdminNewsItem(row, await loadNewsMeta(db.orm, [row]), Temporal.Now.instant());
}

/** Author choices for the editor. Labels use display name, falling back to e-mail (admin only). */
export async function listNewsAuthorOptions(): Promise<{ id: string; label: string }[]> {
  const rows = await db.orm.public.User.where((user) =>
    or(user.role.eq('ADMIN'), user.role.eq('DEVELOPER')),
  )
    .select('id', 'name')
    .all();
  return rows
    .map((row) => ({ id: row.id, name: typeof row.name === 'string' ? row.name : '' }))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'))
    .map((row) => ({ id: row.id, label: displayAuthorName(row.name) }));
}

async function validateCategory(
  tx: Transaction,
  categoryId: string | null | undefined,
  existingCategoryId?: string | null,
): Promise<string | null> {
  const value = categoryId?.trim() ?? '';
  if (!value) {
    return null;
  }
  const category = await tx.orm.public.NewsCategory.first({ id: value });
  if (!category) {
    throw new RuleError('Die gewählte Kategorie existiert nicht.');
  }
  if (category.isActive === false && value !== existingCategoryId) {
    throw new RuleError('Die gewählte Kategorie ist deaktiviert.');
  }
  return category.id;
}

async function validateAuthor(
  tx: Transaction,
  authorId: string,
  actorId: string,
  actorCanEditAny: boolean,
): Promise<string> {
  if (authorId === actorId) {
    return actorId;
  }
  if (!actorCanEditAny) {
    throw new ForbiddenError(
      'Nur Redakteure mit „news.edit_any“ dürfen Artikel anderen Autoren zuordnen.',
    );
  }
  const author = await tx.orm.public.User.first({ id: authorId });
  if (!author) {
    throw new RuleError('Die gewählte Autorin oder der gewählte Autor existiert nicht.');
  }
  return author.id;
}

/**
 * Resolve the planned publication from a payload. Only the minutes of a German
 * wall-clock value are accepted; conversion is done here so the browser cannot
 * choose the offset.
 */
function resolvePublicationPlan(
  input: {
    publishMode: 'draft' | 'now' | 'schedule';
    scheduledPublishAt?: string;
    unpublishAt?: string;
  },
  now: Temporal.Instant,
): { start: Temporal.Instant | null; unpublishAt: Temporal.Instant | null } {
  const unpublish = input.unpublishAt?.trim();
  let unpublishAt: Temporal.Instant | null = null;
  if (unpublish) {
    const parsed = berlinLocalToInstant(unpublish);
    if (!parsed.ok) {
      throw new RuleError(`Veröffentlichungsende: ${parsed.error}`);
    }
    unpublishAt = parsed.instant;
    if (Temporal.Instant.compare(unpublishAt, now) <= 0) {
      throw new RuleError('Das Veröffentlichungsende muss in der Zukunft liegen.');
    }
  }

  if (input.publishMode === 'draft') {
    if (unpublishAt) {
      throw new RuleError(
        'Ein Veröffentlichungsende ist nur zusammen mit einer Veröffentlichung möglich.',
      );
    }
    return { start: null, unpublishAt: null };
  }

  if (input.publishMode === 'now') {
    if (unpublishAt && Temporal.Instant.compare(unpublishAt, now) <= 0) {
      throw new RuleError('Das Veröffentlichungsende muss nach dem Veröffentlichungszeitpunkt liegen.');
    }
    return { start: now, unpublishAt };
  }

  const local = input.scheduledPublishAt?.trim() ?? '';
  if (local === '') {
    throw new RuleError('Bitte Datum und Uhrzeit für die geplante Veröffentlichung angeben.');
  }
  const parsed = berlinLocalToInstant(local);
  if (!parsed.ok) {
    throw new RuleError(parsed.error);
  }
  if (Temporal.Instant.compare(parsed.instant, now) <= 0) {
    throw new RuleError('Der Veröffentlichungszeitpunkt muss in der Zukunft liegen.');
  }
  if (unpublishAt && Temporal.Instant.compare(unpublishAt, parsed.instant) <= 0) {
    throw new RuleError('Das Veröffentlichungsende muss nach dem Veröffentlichungszeitpunkt liegen.');
  }
  return { start: parsed.instant, unpublishAt };
}

/** Values written for a transition. Central, so `isPublished` cannot drift. */
function transitionValues(
  status: NewsStatusValue,
  fields: {
    start: Temporal.Instant | null;
    unpublishAt: Temporal.Instant | null;
    existing: NewsRow;
    now: Temporal.Instant;
  },
): Record<string, unknown> {
  const { start, unpublishAt, existing, now } = fields;
  const values: Record<string, unknown> = {
    status,
    isPublished: mirrorIsPublished(status),
    unpublishAt,
  };

  if (status === 'PUBLISHED') {
    values['publishedAt'] =
      existing.publishedAt ?? (start ?? existing.scheduledPublishAt ?? now);
    values['archivedAt'] = null;
  }
  if (status === 'SCHEDULED') {
    values['scheduledPublishAt'] = start;
    values['archivedAt'] = null;
  }
  if (status === 'DRAFT' || status === 'IN_REVIEW' || status === 'APPROVED') {
    values['scheduledPublishAt'] = null;
    values['archivedAt'] = null;
  }
  if (status === 'ARCHIVED') {
    values['archivedAt'] = now;
  }

  return values;
}

export async function createNews(input: {
  actorId: string;
  raw: unknown;
  meta?: RequestMeta;
}): Promise<AdminNewsItem> {
  const data = parseOrThrow(newsCreateSchema.safeParse(input.raw));

  return db.transaction(async (tx) => {
    const actor = await requireNewsActor(tx, input.actorId, 'news.create');
    const canEditAny = hasPermissionKey(actor.effective, 'news.edit_any');

    if (data.publish.publishMode !== 'draft') {
      throw new RuleError(
        'Neue Artikel werden als Entwurf angelegt und müssen vor der Veröffentlichung geprüft werden.',
      );
    }
    if (data.publish.unpublishAt?.trim()) {
      throw new RuleError(
        'Ein Veröffentlichungsende ist nur zusammen mit einer Veröffentlichung möglich.',
      );
    }

    const duplicate = await tx.orm.public.News.first({ slug: data.slug });
    if (duplicate) {
      throw new NewsConflictError('Dieser News-Slug ist bereits vergeben.', 'SLUG_EXISTS');
    }

    const now = Temporal.Now.instant();
    const categoryId = await validateCategory(tx, data.categoryId, null);
    const requestedAuthor = data.authorId?.trim() ?? '';
    const authorId = await validateAuthor(
      tx,
      requestedAuthor || actor.id,
      actor.id,
      canEditAny,
    );

    if (data.coverImageId && !data.coverImageAlt?.trim()) {
      throw new RuleError('Bitte einen Alternativtext für das Titelbild angeben.');
    }
    await assertMediaReferencesExist([
      data.coverImageId,
      ...uniqueMediaIds(data.content),
    ]);

    const created = (await tx.orm.public.News.create({
      slug: data.slug,
      title: data.title,
      summary: data.summary || null,
      content: data.content,
      contentFormat: data.contentFormat,
      status: 'DRAFT',
      isPublished: false,
      isFeatured: data.isFeatured ?? false,
      publishedAt: null,
      coverImageId: data.coverImageId || null,
      coverImageAlt: data.coverImageAlt?.trim() || null,
      coverImageCaption: data.coverImageCaption?.trim() || null,
      coverAlignment: data.coverAlignment,
      categoryId,
      authorId,
      seoTitle: data.seoTitle || null,
      seoDescription: data.seoDescription || null,
    })) as NewsRow;

    await writeAudit(
      tx,
      actor.id,
      'NEWS_CREATED',
      {
        newsId: created.id,
        slug: created.slug,
        status: created.status,
        authorId,
        categoryId,
        isFeatured: created.isFeatured,
      },
      input.meta,
    );

    return toAdminNewsItem(created, await loadNewsMeta(tx.orm, [created]), now);
  });
}

function materialNewsChange(existing: NewsRow, data: ReturnType<typeof newsUpdateSchema.parse>): boolean {
  return (
    existing.title !== data.title ||
    existing.slug !== data.slug ||
    (existing.summary ?? '') !== (data.summary ?? '') ||
    existing.content !== data.content ||
    existing.contentFormat !== data.contentFormat ||
    (existing.coverImageId ?? '') !== (data.coverImageId ?? '') ||
    (existing.coverImageAlt ?? '') !== (data.coverImageAlt?.trim() ?? '') ||
    (existing.coverImageCaption ?? '') !== (data.coverImageCaption?.trim() ?? '') ||
    (existing.seoTitle ?? '') !== (data.seoTitle ?? '') ||
    (existing.seoDescription ?? '') !== (data.seoDescription ?? '')
  );
}

/**
 * Save the editable fields. Publication state is deliberately not part of this
 * input: every change of visibility is a separate, audited transition.
 */
export async function updateNews(input: {
  actorId: string;
  newsId: string;
  raw: unknown;
  meta?: RequestMeta;
}): Promise<AdminNewsItem> {
  const data = parseOrThrow(newsUpdateSchema.safeParse(input.raw));

  return db.transaction(async (tx) => {
    const existing = (await tx.orm.public.News.where({ id: input.newsId })
      .forUpdate()
      .first()) as NewsRow | null;
    if (!existing) {
      throw new NotFoundError('News-Artikel nicht gefunden.');
    }

    const actor = await tx.orm.public.User.first({ id: input.actorId });
    if (!actor) {
      throw new NotFoundError('Benutzerkonto nicht gefunden.');
    }
    const effective = await getEffectivePermissionsWithOrm(tx.orm, {
      id: actor.id,
      role: actor.role as Role,
    });
    const canEditAny = hasPermissionKey(effective, 'news.edit_any');
    const canEditOwn = hasPermissionKey(effective, 'news.edit_own');
    const isOwnArticle = existing.authorId === actor.id;
    if (!canEditAny && !(canEditOwn && isOwnArticle)) {
      throw new ForbiddenError(
        'Du darfst nur eigene News-Artikel bearbeiten (Berechtigung „news.edit_own“).',
      );
    }

    if (data.slug !== existing.slug) {
      const duplicate = await tx.orm.public.News.first({ slug: data.slug });
      if (duplicate && duplicate.id !== existing.id) {
        throw new NewsConflictError('Dieser News-Slug ist bereits vergeben.', 'SLUG_EXISTS');
      }
    }

    if (data.coverImageId && !data.coverImageAlt?.trim()) {
      throw new RuleError('Bitte einen Alternativtext für das Titelbild angeben.');
    }
    await assertMediaReferencesExist([
      data.coverImageId,
      ...uniqueMediaIds(data.content),
    ]);

    const categoryId =
      data.categoryId === undefined
        ? existing.categoryId
        : await validateCategory(tx, data.categoryId, existing.categoryId);

    let authorId = existing.authorId ?? actor.id;
    if (data.authorId !== undefined) {
      const requested = data.authorId.trim() || existing.authorId || actor.id;
      authorId =
        requested === existing.authorId
          ? requested
          : await validateAuthor(tx, requested, actor.id, canEditAny);
    }

    const isFeatured = data.isFeatured ?? existing.isFeatured;
    const materialChange = materialNewsChange(existing, data);
    // Editing an approved article materially invalidates the approval: it goes
    // back to draft and must pass review again.
    const resetApproval = existing.status === 'APPROVED' && materialChange;

    const now = Temporal.Now.instant();
    await tx.orm.public.News.where({ id: existing.id }).update({
      slug: data.slug,
      title: data.title,
      summary: data.summary || null,
      content: data.content,
      contentFormat: data.contentFormat,
      coverImageId: data.coverImageId || null,
      coverImageAlt: data.coverImageAlt?.trim() || null,
      coverImageCaption: data.coverImageCaption?.trim() || null,
      coverAlignment: data.coverAlignment,
      categoryId,
      authorId,
      isFeatured,
      seoTitle: data.seoTitle || null,
      seoDescription: data.seoDescription || null,
      ...(resetApproval
        ? {
            status: 'DRAFT',
            isPublished: false,
            reviewedById: null,
            reviewedAt: null,
            rejectionReason: null,
          }
        : {}),
    });

    const updated = (await tx.orm.public.News.first({ id: existing.id })) as NewsRow | null;
    if (!updated) {
      throw new NotFoundError('News-Artikel nicht gefunden.');
    }

    await writeAudit(
      tx,
      actor.id,
      'NEWS_UPDATED',
      {
        newsId: existing.id,
        approvalReset: resetApproval,
        changes: {
          slug: existing.slug !== data.slug,
          title: existing.title !== data.title,
          summary: (existing.summary ?? '') !== (data.summary ?? ''),
          content: existing.content !== data.content,
          coverImageId: (existing.coverImageId ?? '') !== (data.coverImageId ?? ''),
          categoryId: existing.categoryId !== categoryId,
          authorId: existing.authorId !== authorId,
          isFeatured: existing.isFeatured !== isFeatured,
          seo: (existing.seoTitle ?? '') !== (data.seoTitle ?? '') ||
            (existing.seoDescription ?? '') !== (data.seoDescription ?? ''),
        },
      },
      input.meta,
    );

    return toAdminNewsItem(updated, await loadNewsMeta(tx.orm, [updated]), now);
  });
}

export type NewsTransitionResult = {
  article: AdminNewsItem;
  action: NewsAction;
  changed: boolean;
};

/**
 * Announce a newly published article to every active user who has the NEWS
 * category enabled in-app. The central service applies preferences and
 * deduplicates per article/user, so publishing or the scheduler can retry
 * without creating a second notification.
 */
async function announceNewsPublished(article: {
  id: string;
  title: string;
  slug: string;
  authorId?: string | null;
  categoryId?: string | null;
}): Promise<void> {
  try {
    const recipients = await resolveNotificationAudience({});
    const allowed = await filterRecipientsForNewsCategory(recipients, article.categoryId);
    await notifyMany(
      allowed.filter((id) => id !== article.authorId),
      {
        templateKey: 'news.published',
        params: { title: article.title },
        linkPath: `/news/${article.slug}`,
        dedupeKey: `news:published:${article.id}`,
      },
    );
  } catch (error) {
    console.error('[news.notify] announcement failed', error instanceof Error ? error.name : 'unknown');
  }
}

/**
 * Apply one editorial action. The row is locked for the duration of the
 * transaction, the action's permission is resolved again from PostgreSQL and
 * the workflow transition is validated before anything is written.
 */
export async function transitionNews(input: {
  actorId: string;
  newsId: string;
  raw: unknown;
  meta?: RequestMeta;
}): Promise<NewsTransitionResult> {
  const data = parseOrThrow(newsPublicationSchema.safeParse(input.raw));
  const action = data.action as NewsAction;
  const requiredPermission = NEWS_ACTION_PERMISSIONS[action];

  const result = await db.transaction(async (tx) => {
    const actor = await requireNewsActor(tx, input.actorId, requiredPermission);

    const existing = (await tx.orm.public.News.where({ id: input.newsId })
      .forUpdate()
      .first()) as NewsRow | null;
    if (!existing) {
      throw new NotFoundError('News-Artikel nicht gefunden.');
    }

    const now = Temporal.Now.instant();
    const target = NEWS_TRANSITIONS[action].to;

    if (
      action !== 'request_changes' &&
      existing.status === target &&
      data.scheduledPublishAt === undefined &&
      data.unpublishAt === undefined
    ) {
      return {
        article: toAdminNewsItem(
          existing,
          await loadNewsMeta(tx.orm, [existing]),
          now,
        ),
        action,
        changed: false,
      };
    }
    // A published article can keep its status while the operator changes or
    // clears its end date. This is the only allowed "publish" from PUBLISHED.
    const isPublishedWindowUpdate =
      action === 'publish' && existing.status === 'PUBLISHED';
    if (
      !isPublishedWindowUpdate &&
      existing.status !== target &&
      !canTransition(existing.status, action)
    ) {
      throw new RuleError(
        `Aktion „${NEWS_TRANSITIONS[action].label}“ ist im Status „${
          NEWS_STATUS_LABELS[existing.status]
        }“ nicht erlaubt.`,
      );
    }
    if (
      !isPublishedWindowUpdate &&
      existing.status === target &&
      !canTransition(existing.status, action)
    ) {
      throw new RuleError(
        `Aktion „${NEWS_TRANSITIONS[action].label}“ ist im Status „${
          NEWS_STATUS_LABELS[existing.status]
        }“ nicht erlaubt.`,
      );
    }

    const auditDetails: Record<string, unknown> = {
      newsId: existing.id,
      slug: existing.slug,
      from: existing.status,
    };
    let updateValues: Record<string, unknown>;

    switch (action) {
      case 'submit': {
        updateValues = {
          status: 'IN_REVIEW',
          isPublished: false,
          reviewRequestedAt: now,
          reviewedById: null,
          reviewedAt: null,
          rejectionReason: null,
          scheduledPublishAt: null,
          archivedAt: null,
        };
        break;
      }
      case 'withdraw': {
        updateValues = {
          status: 'DRAFT',
          isPublished: false,
          reviewRequestedAt: null,
          archivedAt: null,
        };
        break;
      }
      case 'approve': {
        updateValues = {
          status: 'APPROVED',
          isPublished: false,
          reviewedById: actor.id,
          reviewedAt: now,
          rejectionReason: null,
          scheduledPublishAt: null,
          archivedAt: null,
        };
        break;
      }
      case 'request_changes': {
        const reason = (data.reason ?? '').trim();
        if (reason.length < 3) {
          throw new AuthError(
            'Bitte einen Grund für die Änderungen angeben (mindestens 3 Zeichen).',
            400,
            'VALIDATION_ERROR',
          );
        }
        updateValues = {
          status: 'DRAFT',
          isPublished: false,
          reviewRequestedAt: null,
          reviewedById: actor.id,
          reviewedAt: now,
          rejectionReason: reason,
          scheduledPublishAt: null,
          archivedAt: null,
        };
        auditDetails['reason'] = reason;
        break;
      }
      case 'schedule': {
        const plan = resolvePublicationPlan(
          {
            publishMode: 'schedule',
            scheduledPublishAt: data.scheduledPublishAt,
            unpublishAt: data.unpublishAt,
          },
          now,
        );
        updateValues = {
          ...transitionValues('SCHEDULED', {
            start: plan.start,
            unpublishAt: plan.unpublishAt,
            existing,
            now,
          }),
          rejectionReason: null,
        };
        break;
      }
      case 'cancel_schedule': {
        updateValues = {
          ...transitionValues('APPROVED', {
            start: null,
            unpublishAt: null,
            existing,
            now,
          }),
          unpublishAt: null,
        };
        break;
      }
      case 'publish': {
        const plan = resolvePublicationPlan(
          {
            publishMode: 'now',
            unpublishAt: data.unpublishAt,
          },
          now,
        );
        updateValues = transitionValues('PUBLISHED', {
          start: plan.start,
          unpublishAt: data.unpublishAt === undefined ? existing.unpublishAt : plan.unpublishAt,
          existing,
          now,
        });
        break;
      }
      case 'archive': {
        if (existing.status !== 'PUBLISHED') {
          throw new RuleError(
            `Aktion „Archivieren“ ist im Status „${NEWS_STATUS_LABELS[existing.status]}“ nicht erlaubt.`,
          );
        }
        updateValues = {
          status: 'ARCHIVED',
          isPublished: false,
          archivedAt: now,
        };
        break;
      }
      case 'restore': {
        const plan = resolvePublicationPlan(
          {
            publishMode: 'now',
            unpublishAt: data.unpublishAt,
          },
          now,
        );
        updateValues = transitionValues('PUBLISHED', {
          start: plan.start,
          unpublishAt: data.unpublishAt === undefined ? existing.unpublishAt : plan.unpublishAt,
          existing,
          now,
        });
        break;
      }
      default: {
        throw new RuleError('Unbekannte Aktion.');
      }
    }

    await tx.orm.public.News.where({ id: existing.id }).update(updateValues);
    const updated = (await tx.orm.public.News.first({ id: existing.id })) as NewsRow | null;
    if (!updated) {
      throw new NotFoundError('News-Artikel nicht gefunden.');
    }

    await writeAudit(
      tx,
      actor.id,
      NEWS_AUDIT_ACTIONS[action],
      {
        ...auditDetails,
        to: updated.status,
        scheduledPublishAt: updated.scheduledPublishAt
          ? updated.scheduledPublishAt.toString()
          : null,
        unpublishAt: updated.unpublishAt ? updated.unpublishAt.toString() : null,
        rejectionReason: updated.rejectionReason ?? null,
      },
      input.meta,
    );

    return {
      article: toAdminNewsItem(updated, await loadNewsMeta(tx.orm, [updated]), now),
      action,
      changed: true,
    };
  });

  if (
    result.changed &&
    (action === 'publish' || action === 'restore') &&
    result.article.status === 'PUBLISHED'
  ) {
    await announceNewsPublished(result.article);
  }

  return result;
}

/**
 * Backward-compatible helper for the old `{ published: boolean }` callers.
 * Publishing requires an approved or scheduled article; unpublishing archives.
 */
export async function setNewsPublished(input: {
  actorId: string;
  newsId: string;
  published: boolean;
  meta?: RequestMeta;
}): Promise<AdminNewsItem> {
  const result = await transitionNews({
    actorId: input.actorId,
    newsId: input.newsId,
    raw: { action: input.published ? 'publish' : 'archive' },
    meta: input.meta,
  });
  return result.article;
}

export async function deleteNews(input: {
  actorId: string;
  newsId: string;
  meta?: RequestMeta;
}): Promise<void> {
  await db.transaction(async (tx) => {
    const existing = (await tx.orm.public.News.where({ id: input.newsId })
      .forUpdate()
      .first()) as NewsRow | null;
    if (!existing) {
      throw new NotFoundError('News-Artikel nicht gefunden.');
    }
    const actor = await tx.orm.public.User.first({ id: input.actorId });
    if (!actor) {
      throw new NotFoundError('Benutzerkonto nicht gefunden.');
    }
    const effective = await getEffectivePermissionsWithOrm(tx.orm, {
      id: actor.id,
      role: actor.role as Role,
    });
    const canEditAny = hasPermissionKey(effective, 'news.edit_any');
    const canEditOwn = hasPermissionKey(effective, 'news.edit_own');
    if (
      !canEditAny &&
      !(canEditOwn && existing.authorId === actor.id && existing.status === 'DRAFT')
    ) {
      throw new ForbiddenError(
        'Artikel löschen erfordert „news.edit_any“ oder „news.edit_own“ bei eigenen Entwürfen.',
      );
    }

    await tx.orm.public.News.where({ id: existing.id }).delete();

    await writeAudit(
      tx,
      actor.id,
      'NEWS_DELETED',
      {
        newsId: existing.id,
        slug: existing.slug,
        status: existing.status,
        wasPublished: existing.isPublished,
      },
      input.meta,
    );
  });
}

/** Dashboard counts; no rows are fabricated when the table is empty. */
export async function getNewsStats(): Promise<{
  total: number;
  published: number;
  draft: number;
  inReview: number;
  approved: number;
  scheduled: number;
  archived: number;
}> {
  const rows = (await db.orm.public.News.all()) as NewsRow[];
  return {
    total: rows.length,
    published: rows.filter((row) => row.status === 'PUBLISHED').length,
    draft: rows.filter((row) => row.status === 'DRAFT').length,
    inReview: rows.filter((row) => row.status === 'IN_REVIEW').length,
    approved: rows.filter((row) => row.status === 'APPROVED').length,
    scheduled: rows.filter((row) => row.status === 'SCHEDULED').length,
    archived: rows.filter((row) => row.status === 'ARCHIVED').length,
  };
}

/**
 * Due transitions for the cron run.
 *
 * Only scheduled (therefore approved) articles become public; expired
 * published or scheduled articles are archived. Each row is handled with a
 * conditional update so concurrent runs cannot change the same row twice.
 */
export async function runDueNewsTransitions(input?: {
  now?: Temporal.Instant;
  limit?: number;
}): Promise<{ published: string[]; archived: string[] }> {
  const now = input?.now ?? Temporal.Now.instant();
  const limit = Math.min(Math.max(input?.limit ?? 50, 1), 200);

  const result = await db.transaction(async (tx) => {
    const due = (await tx.orm.public.News.where((news) =>
      and(news.status.eq('SCHEDULED'), news.scheduledPublishAt.lte(now)),
    )
      .select('id')
      .limit(limit)
      .all()) as { id: string }[];

    const published: string[] = [];
    const publishedArticles: {
      id: string;
      title: string;
      slug: string;
      authorId: string | null;
      categoryId: string | null;
    }[] = [];
    for (const row of due) {
      const start = (await tx.orm.public.News.where({ id: row.id })
        .forUpdate()
        .first()) as NewsRow | null;
      if (!start || start.status !== 'SCHEDULED' || !start.scheduledPublishAt) {
        continue;
      }
      if (Temporal.Instant.compare(start.scheduledPublishAt, now) > 0) {
        continue;
      }
      await tx.orm.public.News.where({ id: start.id, status: 'SCHEDULED' }).update({
        status: 'PUBLISHED',
        isPublished: true,
        publishedAt: start.publishedAt ?? start.scheduledPublishAt,
        archivedAt: null,
      });
      await writeAudit(tx, null, 'NEWS_AUTO_PUBLISHED', {
        newsId: start.id,
        slug: start.slug,
        scheduledPublishAt: start.scheduledPublishAt.toString(),
      });
      published.push(start.slug);
      publishedArticles.push({
        id: start.id,
        title: start.title,
        slug: start.slug,
        authorId: start.authorId,
        categoryId: start.categoryId,
      });
    }

    const expired = (await tx.orm.public.News.where((news) =>
      and(
        news.status.in(['PUBLISHED', 'SCHEDULED'] as const),
        news.unpublishAt.lte(now),
      ),
    )
      .select('id')
      .limit(limit)
      .all()) as { id: string }[];

    const archived: string[] = [];
    for (const row of expired) {
      const article = (await tx.orm.public.News.where({ id: row.id })
        .forUpdate()
        .first()) as NewsRow | null;
      if (!article || !article.unpublishAt) {
        continue;
      }
      if (Temporal.Instant.compare(article.unpublishAt, now) > 0) {
        continue;
      }
      if (article.status !== 'PUBLISHED' && article.status !== 'SCHEDULED') {
        continue;
      }
      await tx.orm.public.News.where({ id: article.id }).update({
        status: 'ARCHIVED',
        isPublished: false,
        archivedAt: article.unpublishAt,
      });
      await writeAudit(tx, null, 'NEWS_AUTO_ARCHIVED', {
        newsId: article.id,
        slug: article.slug,
        unpublishAt: article.unpublishAt.toString(),
      });
      archived.push(article.slug);
    }

    return { published, archived, publishedArticles };
  });

  for (const article of result.publishedArticles) {
    await announceNewsPublished(article);
  }

  return { published: result.published, archived: result.archived };
}
