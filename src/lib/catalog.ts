/**
 * Public catalogue reads.
 *
 * Every query filters on `isPublished` AND the approval status, so drafts,
 * pending and rejected entries can never reach a public page or API route.
 * Only whitelisted fields are mapped into the DTOs below.
 */
import { cache } from 'react';
import { and, or } from '@prisma/orm-postgres/orm-client';
import { db } from './db';
import { pageOffset, type CatalogSort } from './catalog-query';
import { uniqueMediaIds } from './news/content';
import { WEBRADIO_PRODUCT } from './product';
import { DEFAULT_LOCALE, type Locale } from '@/i18n/config';
import { localizeRecord, localizeRecords } from './content-translations';

export type PluginSummary = {
  id: string;
  slug: string;
  name: string;
  description: string;
  developerName: string;
  tags: string[];
  downloads: number;
  latestVersion: string | null;
  updatedAt: string;
  /** First preview screenshot, when the catalogue entry has one. */
  imageUrl?: string | null;
};

export type PluginDetail = PluginSummary & {
  /** Canonical repository of the plugin, when the developer declared one. */
  sourceUrl: string | null;
  developer: {
    displayName: string;
    githubUrl: string | null;
    websiteUrl: string | null;
    bio: string | null;
  };
  screenshots: { url: string; caption: string | null }[];
  versions: {
    version: string;
    description: string | null;
    fileUrl: string;
    fileSize: number;
    checksum: string;
    minWebradioVersion: string | null;
    maxWebradioVersion: string | null;
    releasedAt: string;
    isLatest: boolean;
  }[];
};

export type ThemeSummary = {
  id: string;
  slug: string;
  name: string;
  description: string;
  developerName: string;
  tags: string[];
  downloads: number;
  latestVersion: string | null;
  updatedAt: string;
  /** First preview screenshot, when the catalogue entry has one. */
  imageUrl?: string | null;
};

export type ThemeDetail = ThemeSummary & {
  /** Themes carry no repository field; the developer profile link is used. */
  sourceUrl: null;
  developer: PluginDetail['developer'];
  screenshots: { url: string; caption: string | null }[];
  versions: {
    version: string;
    description: string | null;
    fileUrl: string;
    fileSize: number;
    checksum: string;
    minWebradioVersion: string | null;
    maxWebradioVersion: string | null;
    releasedAt: string;
    isLatest: boolean;
  }[];
};

export type ReleaseEntry = {
  id: string;
  version: string;
  title: string;
  description: string;
  releaseDate: string;
  isLatest: boolean;
  downloadUrl: string | null;
  fileSize: number | null;
  checksum: string | null;
  changelogs: { category: string; text: string }[];
};

export type NewsMediaView = {
  id: string;
  url: string;
  width: number;
  height: number;
  altText: string | null;
  caption: string | null;
};

export type NewsCoverView = NewsMediaView & {
  caption: string | null;
  alignment: 'WIDE' | 'SQUARE' | 'PORTRAIT' | 'FULL';
};

export type NewsCategoryView = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  icon: string | null;
  color: string | null;
  image: { url: string; alt: string } | null;
  seoTitle: string | null;
  seoDescription: string | null;
  isActive: boolean;
};

export type NewsEntry = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  content: string;
  contentFormat: 'PLAIN' | 'MARKDOWN';
  /** First public start (scheduled start while pending, publication time after). */
  publishedAt: string | null;
  /** Cover image, when the editor set one. */
  cover: NewsCoverView | null;
  /** Inline images referenced by `media:<id>` in the body, keyed by id. */
  media: Record<string, NewsMediaView>;
  isFeatured: boolean;
  category: NewsCategoryView | null;
  /** Display name only; e-mail addresses are never exposed publicly. */
  author: { name: string } | null;
  seoTitle: string;
  seoDescription: string;
  /** True when the active locale falls back to the German original. */
  translationFallback: boolean;
};

export type PublicNewsCategory = NewsCategoryView & { sortOrder: number };

export type PublicNewsPage = {
  items: NewsEntry[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
};

export type RoadmapEntry = {
  id: string;
  title: string;
  description: string;
  status: string;
  priority: number;
  targetDate: string | null;
  completedAt: string | null;
};

type PluginRow = Awaited<ReturnType<typeof fetchPluginList>>[number];
type ThemeRow = Awaited<ReturnType<typeof fetchThemeList>>[number];

function latestVersion(versions: readonly { version: string; isLatest: boolean }[]): string | null {
  const latest = versions.find((entry) => entry.isLatest);
  return latest ? latest.version : null;
}

function fetchPluginList(input: {
  q: string;
  sort: CatalogSort;
  offset: number;
  take: number;
}) {
  const pattern = input.q ? `%${input.q}%` : null;

  const base = db.orm.public.Plugin.where((p) =>
    pattern
      ? and(
          p.isPublished.eq(true),
          p.status.eq('APPROVED'),
          p.product.eq(WEBRADIO_PRODUCT),
          or(p.name.ilike(pattern), p.description.ilike(pattern)),
        )
      : and(
          p.isPublished.eq(true),
          p.status.eq('APPROVED'),
          p.product.eq(WEBRADIO_PRODUCT),
        ),
  )
    .include('developer', (developer) => developer.select('displayName'))
    .include('tags', (tags) => tags.select('tag'))
    .include('screenshots', (screenshots) =>
      screenshots.select('url').orderBy((s) => s.order.asc()),
    )
    .include('versions', (versions) => versions.select('version', 'isLatest'));

  if (input.sort === 'name') {
    return base
      .orderBy([(p) => p.name.asc(), (p) => p.id.asc()])
      .offset(input.offset)
      .limit(input.take)
      .all();
  }
  if (input.sort === 'downloads') {
    return base
      .orderBy([(p) => p.downloads.desc(), (p) => p.name.asc()])
      .offset(input.offset)
      .limit(input.take)
      .all();
  }
  return base
    .orderBy([(p) => p.updatedAt.desc(), (p) => p.id.desc()])
    .offset(input.offset)
    .limit(input.take)
    .all();
}

function fetchThemeList(input: {
  q: string;
  sort: CatalogSort;
  offset: number;
  take: number;
}) {
  const pattern = input.q ? `%${input.q}%` : null;

  const base = db.orm.public.Theme.where((t) =>
    pattern
      ? and(
          t.isPublished.eq(true),
          t.status.eq('APPROVED'),
          t.product.eq(WEBRADIO_PRODUCT),
          or(t.name.ilike(pattern), t.description.ilike(pattern)),
        )
      : and(
          t.isPublished.eq(true),
          t.status.eq('APPROVED'),
          t.product.eq(WEBRADIO_PRODUCT),
        ),
  )
    .include('developer', (developer) => developer.select('displayName'))
    .include('tags', (tags) => tags.select('tag'))
    .include('screenshots', (screenshots) =>
      screenshots.select('url').orderBy((s) => s.order.asc()),
    )
    .include('versions', (versions) => versions.select('version', 'isLatest'));

  if (input.sort === 'name') {
    return base
      .orderBy([(t) => t.name.asc(), (t) => t.id.asc()])
      .offset(input.offset)
      .limit(input.take)
      .all();
  }
  if (input.sort === 'downloads') {
    return base
      .orderBy([(t) => t.downloads.desc(), (t) => t.name.asc()])
      .offset(input.offset)
      .limit(input.take)
      .all();
  }
  return base
    .orderBy([(t) => t.updatedAt.desc(), (t) => t.id.desc()])
    .offset(input.offset)
    .limit(input.take)
    .all();
}

function toPluginSummary(row: PluginRow): PluginSummary {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    developerName: row.developer?.displayName ?? 'Unbekannt',
    tags: row.tags.map((tag) => tag.tag).sort((a, b) => a.localeCompare(b, 'de')),
    downloads: row.downloads,
    latestVersion: latestVersion(row.versions),
    updatedAt: row.updatedAt.toString(),
    imageUrl: row.screenshots?.[0]?.url ?? null,
  };
}

function toThemeSummary(row: ThemeRow): ThemeSummary {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    developerName: row.developer?.displayName ?? 'Unbekannt',
    tags: row.tags.map((tag) => tag.tag).sort((a, b) => a.localeCompare(b, 'de')),
    downloads: row.downloads,
    latestVersion: latestVersion(row.versions),
    updatedAt: row.updatedAt.toString(),
    imageUrl: row.screenshots?.[0]?.url ?? null,
  };
}

export async function listPublishedPlugins(input: {
  q: string;
  sort: CatalogSort;
  page: number;
  pageSize: number;
  /** Interface locale; approved translations are applied, German is the source. */
  locale?: Locale;
}): Promise<{ items: PluginSummary[]; hasNext: boolean }> {
  const rows = await fetchPluginList({
    q: input.q,
    sort: input.sort,
    offset: pageOffset(input.page, input.pageSize),
    take: input.pageSize + 1,
  });

  const items = await localizeRecords(
    'Plugin',
    input.locale ?? DEFAULT_LOCALE,
    rows.slice(0, input.pageSize).map(toPluginSummary),
    { fallbackLocale: 'en' },
  );

  return {
    items,
    hasNext: rows.length > input.pageSize,
  };
}

export async function listPublishedThemes(input: {
  q: string;
  sort: CatalogSort;
  page: number;
  pageSize: number;
  /** Interface locale; approved translations are applied, German is the source. */
  locale?: Locale;
}): Promise<{ items: ThemeSummary[]; hasNext: boolean }> {
  const rows = await fetchThemeList({
    q: input.q,
    sort: input.sort,
    offset: pageOffset(input.page, input.pageSize),
    take: input.pageSize + 1,
  });

  const items = await localizeRecords(
    'Theme',
    input.locale ?? DEFAULT_LOCALE,
    rows.slice(0, input.pageSize).map(toThemeSummary),
    { fallbackLocale: 'en' },
  );

  return {
    items,
    hasNext: rows.length > input.pageSize,
  };
}

async function queryPublishedPluginBySlug(
  slug: string,
  locale: Locale = DEFAULT_LOCALE,
): Promise<PluginDetail | null> {
  const row = await db.orm.public.Plugin.where((p) =>
    and(
      p.slug.eq(slug),
      p.isPublished.eq(true),
      p.status.eq('APPROVED'),
      p.product.eq(WEBRADIO_PRODUCT),
    ),
  )
    .include('developer')
    .include('tags', (tags) => tags.select('tag'))
    .include('screenshots', (screenshots) =>
      screenshots.select('url', 'caption', 'order').orderBy((s) => s.order.asc()),
    )
    .include('versions', (versions) =>
      versions
        .select(
          'version',
          'description',
          'fileUrl',
          'fileSize',
          'checksum',
          'minWebradioVersion',
          'maxWebradioVersion',
          'releasedAt',
          'isLatest',
        )
        .orderBy((v) => v.releasedAt.desc()),
    )
    .first();

  if (!row) {
    return null;
  }

  const summary = toPluginSummary(row);

  const detail: PluginDetail = {
    ...summary,
    sourceUrl: (row as { repositoryUrl?: string | null }).repositoryUrl ?? null,
    developer: {
      displayName: row.developer?.displayName ?? 'Unbekannt',
      githubUrl: row.developer?.githubUrl ?? null,
      websiteUrl: row.developer?.websiteUrl ?? null,
      bio: row.developer?.bio ?? null,
    },
    screenshots: row.screenshots.map((shot) => ({ url: shot.url, caption: shot.caption })),
    versions: row.versions.map((version) => ({
      version: version.version,
      description: version.description,
      fileUrl: version.fileUrl,
      fileSize: version.fileSize,
      checksum: version.checksum,
      minWebradioVersion: version.minWebradioVersion,
      maxWebradioVersion: version.maxWebradioVersion,
      releasedAt: version.releasedAt.toString(),
      isLatest: version.isLatest,
    })),
  };

  // Only the allowlisted fields (name, description) can be replaced; versions,
  // developer data and URLs keep their source values.
  return (await localizeRecord(
    'Plugin',
    detail.id,
    locale,
    detail as unknown as Record<string, unknown>,
    { fallbackLocale: 'en' },
  )) as unknown as PluginDetail;
}

async function queryPublishedThemeBySlug(
  slug: string,
  locale: Locale = DEFAULT_LOCALE,
): Promise<ThemeDetail | null> {
  const row = await db.orm.public.Theme.where((t) =>
    and(
      t.slug.eq(slug),
      t.isPublished.eq(true),
      t.status.eq('APPROVED'),
      t.product.eq(WEBRADIO_PRODUCT),
    ),
  )
    .include('developer')
    .include('tags', (tags) => tags.select('tag'))
    .include('screenshots', (screenshots) =>
      screenshots.select('url', 'caption', 'order').orderBy((s) => s.order.asc()),
    )
    .include('versions', (versions) =>
      versions
        .select(
          'version',
          'description',
          'fileUrl',
          'fileSize',
          'checksum',
          'minWebradioVersion',
          'maxWebradioVersion',
          'releasedAt',
          'isLatest',
        )
        .orderBy((v) => v.releasedAt.desc()),
    )
    .first();

  if (!row) {
    return null;
  }

  const summary = toThemeSummary(row);

  const detail: ThemeDetail = {
    ...summary,
    sourceUrl: null,
    developer: {
      displayName: row.developer?.displayName ?? 'Unbekannt',
      githubUrl: row.developer?.githubUrl ?? null,
      websiteUrl: row.developer?.websiteUrl ?? null,
      bio: row.developer?.bio ?? null,
    },
    screenshots: row.screenshots.map((shot) => ({ url: shot.url, caption: shot.caption })),
    versions: row.versions.map((version) => ({
      version: version.version,
      description: version.description,
      fileUrl: version.fileUrl,
      fileSize: version.fileSize,
      checksum: version.checksum,
      minWebradioVersion: version.minWebradioVersion,
      maxWebradioVersion: version.maxWebradioVersion,
      releasedAt: version.releasedAt.toString(),
      isLatest: version.isLatest,
    })),
  };

  return (await localizeRecord(
    'Theme',
    detail.id,
    locale,
    detail as unknown as Record<string, unknown>,
    { fallbackLocale: 'en' },
  )) as unknown as ThemeDetail;
}

/** Request-scoped dedupe between generateMetadata and the page render. */
export const getPublishedPluginBySlug = cache(queryPublishedPluginBySlug);
export const getPublishedThemeBySlug = cache(queryPublishedThemeBySlug);
export const getPublishedNewsBySlug = cache(queryPublishedNewsBySlug);

export async function listReleases(limit = 20): Promise<ReleaseEntry[]> {
  const rows = await db.orm.public.Release.where({
    product: WEBRADIO_PRODUCT,
  })
    .include('changelogs', (changelogs) =>
      changelogs.select('category', 'text', 'createdAt').orderBy((c) => c.createdAt.asc()),
    )
    .orderBy([(r) => r.releaseDate.desc(), (r) => r.id.desc()])
    .limit(limit)
    .all();

  return rows.map((row) => ({
    id: row.id,
    version: row.version,
    title: row.title,
    description: row.description,
    releaseDate: row.releaseDate.toString(),
    isLatest: row.isLatest,
    downloadUrl: row.downloadUrl,
    fileSize: row.fileSize,
    checksum: row.checksum,
    changelogs: row.changelogs.map((entry) => ({
      category: entry.category,
      text: entry.text,
    })),
  }));
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

type PublicCategoryRow = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  icon: string | null;
  color: string | null;
  imageId: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  isActive: boolean;
  sortOrder: number;
};

async function hydratePublicCategories(
  rows: PublicCategoryRow[],
  locale: Locale,
): Promise<PublicNewsCategory[]> {
  if (rows.length === 0) return [];
  const localized = await localizeRecords(
    'NewsCategory',
    locale,
    rows.map((row) => ({ ...row })),
  );
  const imageIds = [
    ...new Set(
      localized
        .map((row) => row.imageId)
        .filter((value): value is string => Boolean(value)),
    ),
  ];
  const mediaMap = new Map<string, { altText: string | null }>();
  if (imageIds.length > 0) {
    const mediaRows = await db.orm.public.NewsMedia.where((media) =>
      media.id.in(imageIds),
    )
      .select('id', 'altText')
      .all();
    for (const media of mediaRows) {
      mediaMap.set(media.id, { altText: media.altText ?? null });
    }
  }
  return localized.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description ?? null,
    icon: row.icon ?? null,
    color: row.color ?? null,
    image: row.imageId
      ? {
          url: `/api/news/media/${row.imageId}`,
          alt: mediaMap.get(row.imageId)?.altText ?? row.name,
        }
      : null,
    seoTitle: row.seoTitle ?? null,
    seoDescription: row.seoDescription ?? null,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
  }));
}

async function loadPublicCategoryMap(
  ids: readonly (string | null)[],
  locale: Locale,
): Promise<Map<string, NewsCategoryView>> {
  const wanted = [...new Set(ids.filter((value): value is string => Boolean(value)))];
  if (wanted.length === 0) {
    return new Map();
  }
  const rows = (await db.orm.public.NewsCategory.where((category) =>
    category.id.in(wanted),
  )
    .select(
      'id',
      'slug',
      'name',
      'description',
      'icon',
      'color',
      'imageId',
      'seoTitle',
      'seoDescription',
      'isActive',
      'sortOrder',
    )
    .all()) as unknown as PublicCategoryRow[];
  const hydrated = await hydratePublicCategories(rows, locale);
  return new Map(hydrated.map((row) => [row.id, row]));
}

async function loadPublicAuthorMap(
  ids: readonly (string | null)[],
): Promise<Map<string, { name: string }>> {
  const wanted = [...new Set(ids.filter((value): value is string => Boolean(value)))];
  if (wanted.length === 0) {
    return new Map();
  }
  const rows = (await db.orm.public.User.where((user) => user.id.in(wanted))
    .select('id', 'name')
    .all()) as { id: string; name: string | null }[];
  return new Map(
    rows.map((row) => [row.id, { name: row.name?.trim() || 'WebRadio Redaktion' }]),
  );
}

async function loadTranslatedNewsFields(
  locale: Locale,
  ids: readonly string[],
): Promise<Map<string, Set<string>>> {
  const result = new Map<string, Set<string>>();
  if (locale === 'de' || ids.length === 0) {
    return result;
  }
  try {
    const rows = await db.orm.public.ContentTranslation.where((row) =>
      and(
        row.entityType.eq('News'),
        row.locale.eq(locale),
        row.status.eq('APPROVED'),
        row.entityId.in([...ids]),
      ),
    )
      .select('entityId', 'field', 'value', 'outdated')
      .all();
    for (const raw of rows) {
      const row = raw as {
        entityId: string;
        field: string;
        value: string;
        outdated: boolean;
      };
      if (row.outdated === true) continue;
      if (typeof row.value !== 'string' || row.value.trim() === '') continue;
      const fields = result.get(row.entityId) ?? new Set<string>();
      fields.add(row.field);
      result.set(row.entityId, fields);
    }
  } catch {
    // Translation table missing — every article reports the fallback.
  }
  return result;
}

type PublicNewsRow = {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  content: string;
  contentFormat: 'PLAIN' | 'MARKDOWN';
  isFeatured: boolean;
  publishedAt: Temporal.Instant | null;
  scheduledPublishAt: Temporal.Instant | null;
  coverImageAlt: string | null;
  coverImageCaption: string | null;
  coverAlignment: string;
  coverMedia: {
    id: string;
    width: number;
    height: number;
    altText?: string | null;
    caption?: string | null;
  } | null;
  categoryId: string | null;
  authorId: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
};

function publicNewsStart(row: PublicNewsRow): Temporal.Instant | null {
  return row.publishedAt ?? row.scheduledPublishAt;
}

function toNewsEntryBase(row: PublicNewsRow): Record<string, unknown> {
  const start = publicNewsStart(row);
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    summary: row.summary ?? '',
    content: row.content,
    contentFormat: row.contentFormat as 'PLAIN' | 'MARKDOWN',
    publishedAt: start ? start.toString() : null,
    cover: toCoverView(
      row.coverMedia,
      row.coverImageAlt,
      row.coverImageCaption,
      row.coverAlignment,
    ),
    media: {},
    isFeatured: row.isFeatured,
    category: null,
    author: null,
    seoTitle: row.seoTitle ?? '',
    seoDescription: row.seoDescription ?? '',
    translationFallback: false,
  };
}

/**
 * Filtered, paginated public news list.
 *
 * Sorting is fixed: highlighted articles first, then newest first with the ID
 * as a stable tie-breaker. The translation fallback flag is computed per
 * article from the approved, current translation rows of `title` and
 * `content`, so the page can show a clear hint without hiding the article.
 */
export async function listPublishedNewsPage(input?: {
  q?: string;
  categorySlug?: string;
  page?: number;
  pageSize?: number;
  locale?: Locale;
}): Promise<PublicNewsPage> {
  const now = Temporal.Now.instant();
  const locale = input?.locale ?? DEFAULT_LOCALE;
  const q = input?.q?.trim() ?? '';
  const categorySlug = input?.categorySlug?.trim() ?? '';
  const pageSize = Math.min(50, Math.max(1, input?.pageSize ?? 9));
  const requestedPage = Math.max(1, Math.floor(input?.page ?? 1));

  let categoryId: string | null = null;
  if (categorySlug) {
    const category = await db.orm.public.NewsCategory.first({ slug: categorySlug });
    if (!category) {
      return {
        items: [],
        total: 0,
        page: 1,
        pageSize,
        totalPages: 0,
        hasNext: false,
        hasPrevious: false,
      };
    }
    categoryId = category.id;
  }

  const pattern = q ? `%${escapeLikePattern(q)}%` : null;
  const rows = (await db.orm.public.News.where((n) => {
    const base = [
      n.isPublished.eq(true),
      or(n.status.eq('PUBLISHED'), n.status.eq('SCHEDULED')),
      or(
        and(n.status.eq('PUBLISHED'), n.publishedAt.lte(now)),
        and(n.status.eq('SCHEDULED'), n.scheduledPublishAt.lte(now)),
      ),
      or(n.unpublishAt.isNull(), n.unpublishAt.gt(now)),
    ];
    if (categoryId) {
      return and(
        ...base,
        n.categoryId.eq(categoryId),
        ...(pattern
          ? [or(n.title.ilike(pattern), n.summary.ilike(pattern), n.content.ilike(pattern))]
          : []),
      );
    }
    if (pattern) {
      return and(
        ...base,
        or(n.title.ilike(pattern), n.summary.ilike(pattern), n.content.ilike(pattern)),
      );
    }
    return and(...base);
  })
    .include('coverMedia', (media) =>
      media.select('id', 'width', 'height', 'altText', 'caption'),
    )
    .all()) as PublicNewsRow[];

  rows.sort((a, b) => {
    if (a.isFeatured !== b.isFeatured) {
      return a.isFeatured ? -1 : 1;
    }
    const aStart = publicNewsStart(a);
    const bStart = publicNewsStart(b);
    if (aStart && bStart) {
      const diff = Temporal.Instant.compare(bStart, aStart);
      if (diff !== 0) return diff;
    } else if (aStart || bStart) {
      return aStart ? -1 : 1;
    }
    return b.id.localeCompare(a.id);
  });

  const total = rows.length;
  const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);
  const page = totalPages === 0 ? 1 : Math.min(requestedPage, totalPages);
  const pageRows = rows.slice((page - 1) * pageSize, page * pageSize);

  const [categoryMap, authorMap, translatedMap] = await Promise.all([
    loadPublicCategoryMap(
      pageRows.map((row) => row.categoryId),
      locale,
    ),
    loadPublicAuthorMap(pageRows.map((row) => row.authorId)),
    loadTranslatedNewsFields(
      locale,
      pageRows.map((row) => row.id),
    ),
  ]);

  const localized = await localizeRecords(
    'News',
    locale,
    pageRows.map(toNewsEntryBase),
  );

  const items = localized.map((raw, index) => {
    const row = pageRows[index];
    const entry = raw as unknown as NewsEntry;
    const fields = translatedMap.get(row.id);
    entry.category = row.categoryId ? (categoryMap.get(row.categoryId) ?? null) : null;
    entry.author = row.authorId ? (authorMap.get(row.authorId) ?? null) : null;
    entry.translationFallback =
      locale !== 'de' && !(fields?.has('title') && fields?.has('content'));
    return entry;
  });

  return {
    items,
    total,
    page,
    pageSize,
    totalPages,
    hasNext: page < totalPages,
    hasPrevious: page > 1,
  };
}

/** Active categories for the public news filter, localized. */
export async function listActivePublicNewsCategories(
  locale: Locale = DEFAULT_LOCALE,
): Promise<PublicNewsCategory[]> {
  const rows = (await db.orm.public.NewsCategory.where({ isActive: true })
    .select(
      'id',
      'slug',
      'name',
      'description',
      'icon',
      'color',
      'imageId',
      'seoTitle',
      'seoDescription',
      'isActive',
      'sortOrder',
    )
    .all()) as unknown as PublicCategoryRow[];
  const sorted = [...rows].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'de'),
  );
  return hydratePublicCategories(sorted, locale);
}

/** One active public category for the SEO category archive. */
export async function getActivePublicNewsCategory(
  slug: string,
  locale: Locale = DEFAULT_LOCALE,
): Promise<PublicNewsCategory | null> {
  const trimmed = slug.trim();
  if (!trimmed) return null;
  const row = (await db.orm.public.NewsCategory.where({
    slug: trimmed,
    isActive: true,
  }).first()) as PublicCategoryRow | null;
  if (!row) return null;
  const [category] = await hydratePublicCategories([row], locale);
  return category ?? null;
}

export async function listPublishedNews(
  limit = 20,
  locale: Locale = DEFAULT_LOCALE,
): Promise<NewsEntry[]> {
  const result = await listPublishedNewsPage({ page: 1, pageSize: limit, locale });
  return result.items;
}

function toCoverView(
  media:
    | {
        id: string;
        width: number;
        height: number;
        altText?: string | null;
        caption?: string | null;
      }
    | null
    | undefined,
  /**
   * Alt text and caption of this article. The editor sets them per article, so
   * they win over the values stored with the image itself; the media values are
   * the fallback for articles that never set their own.
   */
  altText: string | null,
  caption: string | null,
  alignment: string,
): NewsCoverView | null {
  if (!media) {
    return null;
  }
  return {
    id: media.id,
    url: `/api/news/media/${media.id}`,
    width: media.width,
    height: media.height,
    altText: altText ?? media.altText ?? null,
    caption: caption ?? media.caption ?? null,
    alignment:
      alignment === 'SQUARE' || alignment === 'PORTRAIT' || alignment === 'FULL'
        ? alignment
        : 'WIDE',
  };
}

export async function loadNewsMediaViews(ids: readonly string[]): Promise<Record<string, NewsMediaView>> {
  const wanted = [...new Set(ids)];
  if (wanted.length === 0) {
    return {};
  }
  const rows = await db.orm.public.NewsMedia.where((media) => media.id.in(wanted))
    .select('id', 'width', 'height', 'altText', 'caption')
    .all();

  const map: Record<string, NewsMediaView> = {};
  for (const row of rows) {
    map[row.id] = {
      id: row.id,
      url: `/api/news/media/${row.id}`,
      width: row.width,
      height: row.height,
      altText: row.altText,
      caption: row.caption,
    };
  }
  return map;
}

/**
 * True when at least one published, dated article exists. The navigation uses
 * this to hide "Neuigkeiten" until there is something to read.
 */
export async function hasPublishedNews(): Promise<boolean> {
  try {
    const now = Temporal.Now.instant();
    const row = await db.orm.public.News.where((n) =>
      and(
        n.isPublished.eq(true),
        or(n.status.eq('PUBLISHED'), n.status.eq('SCHEDULED')),
        or(
          and(n.status.eq('PUBLISHED'), n.publishedAt.lte(now)),
          and(n.status.eq('SCHEDULED'), n.scheduledPublishAt.lte(now)),
        ),
        or(n.unpublishAt.isNull(), n.unpublishAt.gt(now)),
      ),
    ).first();
    return row !== null && row !== undefined;
  } catch {
    return false;
  }
}

async function queryPublishedNewsBySlug(
  slug: string,
  locale: Locale = DEFAULT_LOCALE,
): Promise<NewsEntry | null> {
  const now = Temporal.Now.instant();
  const row = (await db.orm.public.News.where((n) =>
    and(
      n.slug.eq(slug),
      n.isPublished.eq(true),
      or(n.status.eq('PUBLISHED'), n.status.eq('SCHEDULED')),
      or(
        and(n.status.eq('PUBLISHED'), n.publishedAt.lte(now)),
        and(n.status.eq('SCHEDULED'), n.scheduledPublishAt.lte(now)),
      ),
      or(n.unpublishAt.isNull(), n.unpublishAt.gt(now)),
    ),
  )
    .include('coverMedia', (media) =>
      media.select('id', 'width', 'height', 'altText', 'caption'),
    )
    .first()) as PublicNewsRow | null;

  if (!row) {
    return null;
  }

  const views = await loadNewsMediaViews(uniqueMediaIds(row.content));
  const [categoryMap, authorMap, translatedMap, localizedList] = await Promise.all([
    loadPublicCategoryMap([row.categoryId], locale),
    loadPublicAuthorMap([row.authorId]),
    loadTranslatedNewsFields(locale, [row.id]),
    localizeRecords('News', locale, [{ ...toNewsEntryBase(row), media: views }]),
  ]);

  const entry = localizedList[0] as unknown as NewsEntry;
  const fields = translatedMap.get(row.id);
  entry.category = row.categoryId ? (categoryMap.get(row.categoryId) ?? null) : null;
  entry.author = row.authorId ? (authorMap.get(row.authorId) ?? null) : null;
  entry.translationFallback =
    locale !== 'de' && !(fields?.has('title') && fields?.has('content'));
  return entry;
}

export async function listRoadmapItems(locale: Locale = DEFAULT_LOCALE): Promise<RoadmapEntry[]> {
  const rows = await db.orm.public.RoadmapItem.orderBy([
    (item) => item.priority.desc(),
    (item) => item.createdAt.asc(),
  ]).all();

  return localizeRecords(
    'RoadmapItem',
    locale,
    rows.map((row) => ({
      id: row.id,
      title: row.title,
      description: row.description,
      status: row.status,
      priority: row.priority,
      targetDate: row.targetDate ? row.targetDate.toString() : null,
      completedAt: row.completedAt ? row.completedAt.toString() : null,
    })),
  );
}
