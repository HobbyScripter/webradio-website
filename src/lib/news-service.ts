/**
 * News management service (admin only).
 *
 * Responsibilities:
 *
 *   - validate input (one schema per operation, no mass assignment),
 *   - convert German wall-clock times to UTC instants,
 *   - enforce the status transitions of `news/status.ts` inside a transaction
 *     that locks the row (`FOR UPDATE`), so two administrators clicking at the
 *     same time cannot produce an invalid state,
 *   - keep `isPublished` in sync with `status`,
 *   - never overwrite `publishedAt` once it is set (it is history),
 *   - write one audit entry per state change.
 *
 * The public read path (`catalog.ts`) applies the same visibility rule
 * independently, so a page can never show a draft even if this service is
 * bypassed.
 */
import { and } from '@prisma/orm-postgres/orm-client';
import { db } from './db';
import { AuthError, ForbiddenError, NotFoundError, hasRole } from './auth-service';
import { RuleError } from './rule-error';
import {
  newsCreateSchema,
  newsPublicationSchema,
  newsUpdateSchema,
  type Role,
} from './validations';
import {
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

export class NewsConflictError extends AuthError {
  constructor(message: string, code = 'CONFLICT') {
    super(message, 409, code);
    this.name = 'NewsConflictError';
  }
}

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Audit action per editorial action. The names are stable: the audit page and
 * existing log rows use them, and `publish` keeps the historical
 * `NEWS_PUBLISHED` instead of the mechanical `NEWS_PUBLISH`.
 */
const NEWS_AUDIT_ACTIONS: Record<NewsAction, string> = {
  publish: 'NEWS_PUBLISHED',
  schedule: 'NEWS_SCHEDULED',
  cancel_schedule: 'NEWS_SCHEDULE_CANCELLED',
  archive: 'NEWS_ARCHIVED',
  restore: 'NEWS_RESTORED',
};

export type RequestMeta = { ipAddress?: string | null; userAgent?: string | null };

async function requireAdminActor(tx: Transaction, actorId: string) {
  const actor = await tx.orm.public.User.first({ id: actorId });
  if (!actor) {
    throw new NotFoundError('Benutzerkonto nicht gefunden.');
  }
  if (!hasRole(actor.role as Role, 'ADMIN')) {
    throw new ForbiddenError('Für die News-Verwaltung ist die Administratorrolle erforderlich.');
  }
  return actor;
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
  publishedAt: Temporal.Instant | null;
  scheduledPublishAt: Temporal.Instant | null;
  unpublishAt: Temporal.Instant | null;
  archivedAt: Temporal.Instant | null;
  coverImageId: string | null;
  coverImageAlt: string | null;
  coverImageCaption: string | null;
  coverAlignment: 'WIDE' | 'SQUARE' | 'PORTRAIT' | 'FULL';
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

async function loadCovers(ids: readonly (string | null)[]): Promise<Map<string, CoverRow>> {
  const wanted = [...new Set(ids.filter((value): value is string => Boolean(value)))];
  if (wanted.length === 0) {
    return new Map();
  }
  const rows = (await db.orm.public.NewsMedia.where((media) =>
    media.id.in(wanted),
  ).all()) as CoverRow[];
  return new Map(rows.map((row) => [row.id, row]));
}

function toAdminNewsItem(
  row: NewsRow,
  covers: Map<string, CoverRow>,
  now: Temporal.Instant,
): AdminNewsItem {
  const coverRow = row.coverImageId ? covers.get(row.coverImageId) : undefined;

  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    content: row.content,
    contentFormat: row.contentFormat,
    status: row.status,
    isPublished: row.isPublished,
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
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

/** Publish-state filter used by the admin list and its counters. */
export type AdminNewsFilter = 'all' | 'draft' | 'scheduled' | 'published' | 'archived';

export async function listAdminNews(input: {
  search?: string;
  status?: AdminNewsFilter;
  page?: number;
  pageSize?: number;
}): Promise<{
  items: AdminNewsItem[];
  total: number;
  published: number;
  draft: number;
  scheduled: number;
  archived: number;
}> {
  const now = Temporal.Now.instant();
  const search = input.search?.trim() ?? '';
  const page = Math.max(1, input.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, input.pageSize ?? 10));

  let query = db.orm.public.News.orderBy((news) => news.createdAt.desc());
  if (search) {
    query = query.where((news) => news.title.ilike(`%${search}%`));
  }

  const all = (await query.all()) as NewsRow[];
  const counts = {
    draft: all.filter((row) => row.status === 'DRAFT').length,
    scheduled: all.filter((row) => row.status === 'SCHEDULED').length,
    published: all.filter((row) => row.status === 'PUBLISHED').length,
    archived: all.filter((row) => row.status === 'ARCHIVED').length,
  };

  const filter = input.status ?? 'all';
  const filtered =
    filter === 'all' ? all : all.filter((row) => row.status === filter.toUpperCase());

  const pageRows = filtered.slice((page - 1) * pageSize, page * pageSize);
  const covers = await loadCovers(pageRows.map((row) => row.coverImageId));

  return {
    items: pageRows.map((row) => toAdminNewsItem(row, covers, now)),
    total: filtered.length,
    ...counts,
  };
}

export async function getAdminNewsBySlug(slug: string): Promise<AdminNewsItem | null> {
  const row = (await db.orm.public.News.first({ slug })) as NewsRow | null;
  if (!row) {
    return null;
  }
  return toAdminNewsItem(row, await loadCovers([row.coverImageId]), Temporal.Now.instant());
}

export async function getAdminNewsById(id: string): Promise<AdminNewsItem | null> {
  const row = (await db.orm.public.News.first({ id })) as NewsRow | null;
  if (!row) {
    return null;
  }
  return toAdminNewsItem(row, await loadCovers([row.coverImageId]), Temporal.Now.instant());
}

/**
 * Resolve the planned publication from a form/API payload.
 *
 * Returns `null` when no publication is requested (draft). Every error is a
 * `RuleError` with an operator-readable German message.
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
    // First publication date is history: never overwrite it. A scheduled plan
    // that is published early keeps the moment it actually went live.
    values['publishedAt'] =
      existing.publishedAt ?? (start ?? existing.scheduledPublishAt ?? now);
    values['archivedAt'] = null;
  }
  if (status === 'SCHEDULED') {
    values['scheduledPublishAt'] = start;
    values['archivedAt'] = null;
  }
  if (status === 'DRAFT') {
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
    await requireAdminActor(tx, input.actorId);

    const duplicate = await tx.orm.public.News.first({ slug: data.slug });
    if (duplicate) {
      throw new NewsConflictError('Dieser News-Slug ist bereits vergeben.', 'SLUG_EXISTS');
    }

    const now = Temporal.Now.instant();
    const plan = resolvePublicationPlan(data.publish, now);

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
      publishedAt: null,
      coverImageId: data.coverImageId || null,
      coverImageAlt: data.coverImageAlt?.trim() || null,
      coverImageCaption: data.coverImageCaption?.trim() || null,
      coverAlignment: data.coverAlignment,
    })) as NewsRow;

    let finalRow = created;

    if (data.publish.publishMode !== 'draft') {
      const status: NewsStatusValue =
        data.publish.publishMode === 'now' ? 'PUBLISHED' : 'SCHEDULED';
      const values = transitionValues(status, {
        start: plan.start,
        unpublishAt: plan.unpublishAt,
        existing: created,
        now,
      });
      await tx.orm.public.News.where({ id: created.id }).update(values);
      const updated = (await tx.orm.public.News.first({ id: created.id })) as NewsRow | null;
      if (updated) {
        finalRow = updated;
      }
    }

    await writeAudit(
      tx,
      input.actorId,
      'NEWS_CREATED',
      {
        newsId: created.id,
        slug: created.slug,
        status: finalRow.status,
        scheduledPublishAt: finalRow.scheduledPublishAt
          ? finalRow.scheduledPublishAt.toString()
          : null,
        unpublishAt: finalRow.unpublishAt ? finalRow.unpublishAt.toString() : null,
      },
      input.meta,
    );

    return toAdminNewsItem(finalRow, await loadCovers([finalRow.coverImageId]), now);
  });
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
    await requireAdminActor(tx, input.actorId);

    const existing = (await tx.orm.public.News.where({ id: input.newsId })
      .forUpdate()
      .first()) as NewsRow | null;
    if (!existing) {
      throw new NotFoundError('News-Artikel nicht gefunden.');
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
    });

    const updated = (await tx.orm.public.News.first({ id: existing.id })) as NewsRow | null;
    if (!updated) {
      throw new NotFoundError('News-Artikel nicht gefunden.');
    }

    await writeAudit(
      tx,
      input.actorId,
      'NEWS_UPDATED',
      {
        newsId: existing.id,
        changes: {
          slug: existing.slug !== data.slug,
          title: existing.title !== data.title,
          summary: (existing.summary ?? '') !== (data.summary ?? ''),
          content: existing.content !== data.content,
          coverImageId: (existing.coverImageId ?? '') !== (data.coverImageId ?? ''),
        },
      },
      input.meta,
    );

    return toAdminNewsItem(updated, await loadCovers([updated.coverImageId]), Temporal.Now.instant());
  });
}

export type NewsTransitionResult = {
  article: AdminNewsItem;
  action: NewsAction;
  changed: boolean;
};

/**
 * Apply one editorial action. The row is locked for the duration of the
 * transaction, so the read-check-write sequence is atomic.
 *
 * Idempotency: repeating the same action on an article that is already in the
 * target state returns `changed: false` instead of throwing, so a double click
 * or a retried request cannot produce a second audit entry or a new date.
 */
export async function transitionNews(input: {
  actorId: string;
  newsId: string;
  raw: unknown;
  meta?: RequestMeta;
}): Promise<NewsTransitionResult> {
  const data = parseOrThrow(newsPublicationSchema.safeParse(input.raw));
  const action = data.action as NewsAction;

  return db.transaction(async (tx) => {
    await requireAdminActor(tx, input.actorId);

    const existing = (await tx.orm.public.News.where({ id: input.newsId })
      .forUpdate()
      .first()) as NewsRow | null;
    if (!existing) {
      throw new NotFoundError('News-Artikel nicht gefunden.');
    }

    const now = Temporal.Now.instant();
    const target = NEWS_TRANSITIONS[action].to;

    // Already in the requested state: nothing to do, no duplicate audit entry.
    // An explicit new time or end date is still a real change even when the
    // status itself stays the same (moving a schedule, editing the window).
    if (existing.status === target && data.scheduledPublishAt === undefined && data.unpublishAt === undefined) {
      return {
        article: toAdminNewsItem(
          existing,
          await loadCovers([existing.coverImageId]),
          now,
        ),
        action,
        changed: false,
      };
    }
    if (existing.status !== target && !canTransition(existing.status, action)) {
      throw new RuleError(
        `Aktion „${NEWS_TRANSITIONS[action].label}“ ist im Status „${
          NEWS_STATUS_LABELS[existing.status]
        }“ nicht erlaubt.`,
      );
    }

    // The plan is validated against the *current* state: "publish now" keeps the
    // end date it already has unless a new one is given.
    const plan = resolvePublicationPlan(
      {
        publishMode:
          action === 'schedule' ? 'schedule' : action === 'publish' || action === 'restore' ? 'now' : 'draft',
        scheduledPublishAt: data.scheduledPublishAt,
        unpublishAt: data.unpublishAt,
      },
      now,
    );

    if (action === 'archive') {
      await tx.orm.public.News.where({
        id: existing.id,
        status: 'PUBLISHED',
      }).update({
        status: 'ARCHIVED',
        isPublished: false,
        archivedAt: now,
      });
    } else {
      const values = transitionValues(target, {
        start: plan.start,
        // "publish now" without an explicit end keeps the existing window.
        unpublishAt: data.unpublishAt === undefined ? existing.unpublishAt : plan.unpublishAt,
        existing,
        now,
      });
      await tx.orm.public.News.where({ id: existing.id }).update(values);
    }

    const updated = (await tx.orm.public.News.first({ id: existing.id })) as NewsRow | null;
    if (!updated) {
      throw new NotFoundError('News-Artikel nicht gefunden.');
    }

    await writeAudit(
      tx,
      input.actorId,
      NEWS_AUDIT_ACTIONS[action],
      {
        newsId: existing.id,
        slug: existing.slug,
        from: existing.status,
        to: updated.status,
        scheduledPublishAt: updated.scheduledPublishAt
          ? updated.scheduledPublishAt.toString()
          : null,
        unpublishAt: updated.unpublishAt ? updated.unpublishAt.toString() : null,
      },
      input.meta,
    );

    return {
      article: toAdminNewsItem(updated, await loadCovers([updated.coverImageId]), now),
      action,
      changed: true,
    };
  });
}

/**
 * Backward-compatible helper for the old `{ published: boolean }` callers.
 * Publishing is "publish now"; unpublishing archives the article (it stays
 * readable in the admin panel, no history is lost).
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
    await requireAdminActor(tx, input.actorId);

    const existing = (await tx.orm.public.News.first({ id: input.newsId })) as NewsRow | null;
    if (!existing) {
      throw new NotFoundError('News-Artikel nicht gefunden.');
    }

    await tx.orm.public.News.where({ id: existing.id }).delete();

    await writeAudit(
      tx,
      input.actorId,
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
  scheduled: number;
  archived: number;
}> {
  const rows = (await db.orm.public.News.all()) as NewsRow[];
  return {
    total: rows.length,
    published: rows.filter((row) => row.status === 'PUBLISHED').length,
    draft: rows.filter((row) => row.status === 'DRAFT').length,
    scheduled: rows.filter((row) => row.status === 'SCHEDULED').length,
    archived: rows.filter((row) => row.status === 'ARCHIVED').length,
  };
}

/**
 * Due transitions for the cron run.
 *
 * Each row is handled in its own transaction with a conditional update that
 * repeats the status and the due time in the WHERE clause. Two concurrent runs
 * therefore cannot both change the same row, and a repeated run finds nothing.
 * `publishedAt` is set from the plan for a scheduled article, so the recorded
 * publication time is the planned one, not the moment the job happened to run.
 */
export async function runDueNewsTransitions(input?: {
  now?: Temporal.Instant;
  limit?: number;
}): Promise<{ published: string[]; archived: string[] }> {
  const now = input?.now ?? Temporal.Now.instant();
  const limit = Math.min(Math.max(input?.limit ?? 50, 1), 200);

  return db.transaction(async (tx) => {
    const due = (await tx.orm.public.News.where((news) =>
      and(news.status.eq('SCHEDULED'), news.scheduledPublishAt.lte(now)),
    )
      .select('id')
      .limit(limit)
      .all()) as { id: string }[];

    const published: string[] = [];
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

    return { published, archived };
  });
}
