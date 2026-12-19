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

export type NewsEntry = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  content: string;
  contentFormat: 'PLAIN' | 'MARKDOWN';
  publishedAt: string | null;
  /** Cover image, when the editor set one. */
  cover: NewsCoverView | null;
  /** Inline images referenced by `media:<id>` in the body, keyed by id. */
  media: Record<string, NewsMediaView>;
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

export async function listPublishedNews(
  limit = 20,
  locale: Locale = DEFAULT_LOCALE,
): Promise<NewsEntry[]> {
  const now = Temporal.Now.instant();
  // Public rule (mirrored in `src/proxy.ts`): the status must allow publication,
  // the start must have passed and the optional end must not have passed. A
  // scheduled article that is due is included even when the cron job that
  // flips its status has not run yet, so visibility never depends on cron.
  const rows = await db.orm.public.News.where((n) =>
    and(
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
    .orderBy([(n) => n.publishedAt.desc(), (n) => n.id.desc()])
    .limit(limit)
    .all();

  return localizeRecords(
    'News',
    locale,
    rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      title: row.title,
      summary: row.summary ?? '',
      content: row.content,
      contentFormat: row.contentFormat as 'PLAIN' | 'MARKDOWN',
      publishedAt: row.publishedAt ? row.publishedAt.toString() : null,
      cover: toCoverView(
        row.coverMedia,
        row.coverImageAlt,
        row.coverImageCaption,
        row.coverAlignment,
      ),
      media: {},
    })),
  );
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
  const row = await db.orm.public.News.where((n) =>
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
    .first();

  if (!row) {
    return null;
  }

  const entry: NewsEntry = {
    id: row.id,
    slug: row.slug,
    title: row.title,
    summary: row.summary ?? '',
    content: row.content,
    contentFormat: row.contentFormat as 'PLAIN' | 'MARKDOWN',
    publishedAt: row.publishedAt ? row.publishedAt.toString() : null,
    cover: toCoverView(
      row.coverMedia,
      row.coverImageAlt,
      row.coverImageCaption,
      row.coverAlignment,
    ),
    media: await loadNewsMediaViews(uniqueMediaIds(row.content)),
  };

  return (await localizeRecord(
    'News',
    entry.id,
    locale,
    entry as unknown as Record<string, unknown>,
  )) as unknown as NewsEntry;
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
