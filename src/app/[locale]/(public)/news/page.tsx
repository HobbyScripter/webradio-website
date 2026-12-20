import type { Metadata } from 'next';
import Image from 'next/image';
import Link from '@/i18n/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { io } from 'next/cache';
import { ButtonLink } from '@/components/ui/button';
import { Container, PageHeader } from '@/components/ui/layout';
import { ArrowRightIcon, CalendarIcon, ExternalLinkIcon, GitHubIcon, NewsIcon, SearchIcon } from '@/components/ui/icons';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { listActivePublicNewsCategories, listPublishedNews, listPublishedNewsPage } from '@/lib/catalog';
import { formatDate } from '@/lib/format';
import { pageMetadata } from '@/lib/seo';
import { createServerI18n, getLocaleFromParams } from '@/i18n/server';
import { CategoryIcon } from '@/components/news/CategoryIcon';
import { DEFAULT_NEWS_CATEGORY_COLOR } from '@/lib/news/category-meta';
import { PRODUCT_DISCUSSIONS_URL, PRODUCT_RELEASES_URL } from '@/lib/site';

const TITLE = 'Neuigkeiten';
const PAGE_SIZE = 9;

type RawNewsParams = {
  q?: string;
  category?: string;
  page?: string;
};

// The page decides per request whether articles exist (navigation and robots),
// so it must not be prerendered with an empty database.
export const instant = false;

function parsePage(value: string | undefined): number {
  const parsed = Number.parseInt(value ?? '1', 10);
  return Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 10_000) : 1;
}

function buildQuery(input: { q?: string; category?: string; page?: number }): string {
  const params = new URLSearchParams();
  if (input.q) params.set('q', input.q);
  if (input.category) params.set('category', input.category);
  if (input.page && input.page > 1) params.set('page', String(input.page));
  const suffix = params.toString();
  return suffix ? `/news?${suffix}` : '/news';
}

/**
 * The section stays out of search indexes while it has no articles or while a
 * visitor is looking at a filtered/search result page.
 */
export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<RawNewsParams>;
}): Promise<Metadata> {
  await connection();
  const locale = await getLocaleFromParams(params);
  const query = await searchParams;
  const { t } = createServerI18n(locale);
  let hasEntries = false;
  try {
    const entries = await listPublishedNews(1);
    hasEntries = entries.length > 0;
  } catch {
    hasEntries = false;
  }

  const filtered = Boolean(query.q?.trim() || query.category?.trim() || parsePage(query.page) > 1);

  return pageMetadata({
    locale,
    path: '/news',
    title: query.q?.trim() ? `Suche: ${query.q.trim()} – ${t('nav.news')}` : t('nav.news'),
    description: t('meta.siteDescription'),
    robots: hasEntries && !filtered ? undefined : { index: false, follow: true },
  });
}

async function NewsContent({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<RawNewsParams>;
}) {
  await io();
  const locale = await getLocaleFromParams(params);
  const query = await searchParams;
  const q = (query.q ?? '').trim().slice(0, 200);
  const categorySlug = (query.category ?? '').trim().slice(0, 64);
  const requestedPage = parsePage(query.page);

  let pageResult;
  let categories;
  try {
    [pageResult, categories] = await Promise.all([
      listPublishedNewsPage({
        q,
        categorySlug,
        page: requestedPage,
        pageSize: PAGE_SIZE,
        locale,
      }),
      listActivePublicNewsCategories(locale),
    ]);
  } catch {
    return (
      <ErrorState
        title="Neuigkeiten konnten nicht geladen werden"
        description="Die Beiträge sind momentan nicht erreichbar. Bitte versuche es später erneut."
        retryHref="/news"
      />
    );
  }

  const activeCategory = categories.find((category) => category.slug === categorySlug) ?? null;
  const filtered = Boolean(q || categorySlug);
  const activeFilterLabels: string[] = [];
  if (q) activeFilterLabels.push(`Suche: „${q}“`);
  if (categorySlug) activeFilterLabels.push(`Kategorie: ${activeCategory?.name ?? categorySlug}`);

  const categoryOverview =
    categories.length > 0 ? (
      <section aria-labelledby="news-categories-heading" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="news-categories-heading" className="text-lg font-semibold text-white">
              Kategorien
            </h2>
            <p className="text-sm text-zinc-400">
              Alle Themen im Überblick – wähle eine Kategorie für die gefilterte Ansicht.
            </p>
          </div>
          {activeCategory ? (
            <Link
              href={buildQuery({ q, category: activeCategory.slug })}
              aria-current="page"
              className="inline-flex items-center gap-2 rounded-full border border-violet-400/40 bg-violet-500/15 px-3 py-1 text-xs font-medium text-violet-200"
            >
              <CategoryIcon name={activeCategory.icon} className="h-3.5 w-3.5" />
              Aktiv: {activeCategory.name}
            </Link>
          ) : null}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((category) => {
            const isActive = categorySlug === category.slug;
            const color = category.color ?? DEFAULT_NEWS_CATEGORY_COLOR;
            return (
              <Link
                key={category.id}
                href={`/news/category/${encodeURIComponent(category.slug)}`}
                aria-current={isActive ? 'page' : undefined}
                data-category={category.slug}
                className={`group overflow-hidden rounded-2xl border bg-white/[0.02] transition-colors ${
                  isActive
                    ? 'border-violet-400/60 bg-violet-500/[0.08] ring-1 ring-violet-400/30'
                    : 'border-white/[0.07] hover:border-white/[0.18]'
                }`}
                style={isActive ? { borderColor: `${color}99`, boxShadow: `0 0 0 1px ${color}55` } : undefined}
              >
                {category.image ? (
                  <div className="relative aspect-[16/6] w-full bg-white/[0.03]">
                    <Image
                      src={category.image.url}
                      alt={category.image.alt}
                      fill
                      sizes="(min-width: 1024px) 22rem, (min-width: 640px) 50vw, 100vw"
                      unoptimized
                      className="object-cover opacity-80 transition-opacity group-hover:opacity-100"
                    />
                  </div>
                ) : null}
                <div className="p-4">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-zinc-950/50"
                      style={{ color }}
                    >
                      <CategoryIcon name={category.icon} className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-white">
                      {category.name}
                    </span>
                    {isActive ? (
                      <span className="rounded-full bg-violet-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-violet-200">
                        Aktiv
                      </span>
                    ) : null}
                  </div>
                  {category.description ? (
                    <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                      {category.description}
                    </p>
                  ) : null}
                  <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-violet-300 transition-colors group-hover:text-violet-200">
                    Kategorie ansehen <ArrowRightIcon className="h-3.5 w-3.5" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    ) : null;

  const filterForm = (
    <form method="get" role="search" className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_14rem_auto] sm:items-end">
        <div>
          <label htmlFor="news-q" className="mb-1.5 block text-xs font-medium text-zinc-400">
            Suche
          </label>
          <div className="relative">
            <SearchIcon className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              id="news-q"
              type="search"
              name="q"
              defaultValue={q}
              maxLength={200}
              placeholder="Titel, Zusammenfassung oder Inhalt durchsuchen"
              className="w-full rounded-xl border border-white/[0.08] bg-black/30 py-2.5 pl-9 pr-3 text-sm text-white placeholder:text-zinc-600 focus:border-violet-500/60 focus:outline-none"
            />
          </div>
        </div>
        <div>
          <label htmlFor="news-category" className="mb-1.5 block text-xs font-medium text-zinc-400">
            Kategorie
          </label>
          <select
            id="news-category"
            name="category"
            defaultValue={categorySlug}
            className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm text-white focus:border-violet-500/60 focus:outline-none"
          >
            <option value="">Alle Kategorien</option>
            {categories.map((category) => (
              <option key={category.id} value={category.slug}>
                {category.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-2">
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-violet-500"
          >
            Anwenden
          </button>
          {filtered ? (
            <Link
              href="/news"
              className="inline-flex items-center rounded-xl border border-white/[0.1] px-4 py-2.5 text-sm font-medium text-zinc-300 transition-colors hover:border-white/[0.2] hover:text-white"
            >
              Zurücksetzen
            </Link>
          ) : null}
        </div>
      </div>
      {categories.length > 0 ? (
        <div className="mt-4 flex flex-wrap gap-2" aria-label="Kategorien">
          <Link
            href="/news"
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              !categorySlug
                ? 'border-violet-400/40 bg-violet-500/15 text-violet-200'
                : 'border-white/[0.08] bg-white/[0.02] text-zinc-400 hover:text-white'
            }`}
          >
            Alle
          </Link>
          {categories.map((category) => (
            <Link
              key={category.id}
              href={buildQuery({ q, category: category.slug })}
              aria-current={categorySlug === category.slug ? 'true' : undefined}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                categorySlug === category.slug
                  ? 'border-violet-400/40 bg-violet-500/15 text-violet-200'
                  : 'border-white/[0.08] bg-white/[0.02] text-zinc-400 hover:text-white'
              }`}
              style={
                categorySlug === category.slug
                  ? { color: category.color ?? undefined, borderColor: `${category.color ?? DEFAULT_NEWS_CATEGORY_COLOR}88` }
                  : undefined
              }
            >
              <CategoryIcon name={category.icon} className="h-3.5 w-3.5" />
              {category.name}
            </Link>
          ))}
        </div>
      ) : null}
    </form>
  );

  if (pageResult.total === 0 && !filtered) {
    return (
      <>
        {filterForm}
        {categoryOverview ? <div className="mt-6">{categoryOverview}</div> : null}
        <div className="mt-6">
          <EmptyState
            icon={<NewsIcon className="h-5 w-5" />}
            title="Hier gibt es noch nichts zu lesen"
            description="Neue Beiträge erscheinen, sobald es etwas zu berichten gibt. Aktuelle Versionen und den Austausch findest du solange an diesen Stellen:"
            action={
              <div className="flex flex-wrap gap-2">
                <ButtonLink href={PRODUCT_RELEASES_URL} variant="secondary" size="sm">
                  <GitHubIcon className="h-4 w-4" /> Releases <ExternalLinkIcon className="h-3 w-3" />
                </ButtonLink>
                <ButtonLink href={`${PRODUCT_RELEASES_URL}.atom`} variant="ghost" size="sm">
                  Release-Feed <ExternalLinkIcon className="h-3 w-3" />
                </ButtonLink>
                <ButtonLink href={PRODUCT_DISCUSSIONS_URL} variant="ghost" size="sm">
                  Austausch <ExternalLinkIcon className="h-3 w-3" />
                </ButtonLink>
              </div>
            }
          />
        </div>
      </>
    );
  }

  return (
    <div className="space-y-6">
      {filterForm}

      {categoryOverview}

      <p className="text-sm text-zinc-500" role="status">
        {pageResult.total === 0
          ? 'Keine Artikel gefunden.'
          : `${pageResult.total} ${pageResult.total === 1 ? 'Artikel' : 'Artikel'} gefunden${
              activeFilterLabels.length > 0 ? ` – ${activeFilterLabels.join(' · ')}` : ''
            }`}
        {pageResult.totalPages > 1 ? ` · Seite ${pageResult.page} von ${pageResult.totalPages}` : ''}
      </p>

      {pageResult.total === 0 ? (
        <EmptyState
          icon={<SearchIcon className="h-5 w-5" />}
          title="Keine passenden Artikel"
          description="Für diese Suche oder Kategorie gibt es momentan keine veröffentlichten Beiträge. Passe die Filter an oder setze sie zurück."
          action={
            <ButtonLink href="/news" variant="secondary" size="sm">
              Alle Neuigkeiten anzeigen
            </ButtonLink>
          }
        />
      ) : (
        <div className="space-y-5">
          {pageResult.items.map((entry) => (
            <article
              key={entry.id}
              className={`overflow-hidden rounded-2xl border bg-white/[0.02] transition-colors hover:border-white/[0.14] ${
                entry.isFeatured
                  ? 'border-violet-400/25 bg-violet-500/[0.04]'
                  : 'border-white/[0.07]'
              }`}
            >
              <div className={entry.cover ? 'grid gap-0 sm:grid-cols-[16rem_1fr]' : ''}>
                {entry.cover ? (
                  <div className="relative aspect-[16/10] w-full bg-white/[0.03] sm:aspect-auto sm:h-full sm:min-h-[10rem]">
                    <Image
                      src={entry.cover.url}
                      alt={entry.cover.altText ?? ''}
                      fill
                      sizes="(min-width: 640px) 16rem, 100vw"
                      unoptimized
                      className="object-cover"
                    />
                  </div>
                ) : null}

                <div className="p-5 sm:p-6">
                  <div className="flex flex-wrap items-center gap-2.5 text-xs text-zinc-500">
                    {entry.isFeatured ? (
                      <span className="rounded-full bg-violet-500/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-violet-200">
                        Hervorgehoben
                      </span>
                    ) : null}
                    {entry.category ? (
                      <Link
                        href={buildQuery({ q, category: entry.category.slug })}
                        className="rounded-full bg-white/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-zinc-300 transition-colors hover:text-white"
                      >
                        {entry.category.name}
                      </Link>
                    ) : null}
                    {formatDate(entry.publishedAt) ? (
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarIcon className="h-3.5 w-3.5" />
                        {formatDate(entry.publishedAt)}
                      </span>
                    ) : null}
                    {entry.author ? <span>{entry.author.name}</span> : null}
                  </div>
                  <h2 className="mt-2 text-xl font-semibold text-white">
                    <Link href={`/news/${entry.slug}`} className="transition-colors hover:text-violet-200">
                      {entry.title}
                    </Link>
                  </h2>
                  {entry.translationFallback && locale !== 'de' ? (
                    <p className="mt-2 text-[11px] text-zinc-500">
                      Übersetzung fehlt – deutscher Originaltext.
                    </p>
                  ) : null}
                  {entry.summary ? (
                    <p className="mt-2 text-sm leading-relaxed text-zinc-400">{entry.summary}</p>
                  ) : null}
                  <Link
                    href={`/news/${entry.slug}`}
                    className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-violet-300 transition-colors hover:text-violet-200"
                  >
                    Weiterlesen <ArrowRightIcon className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {pageResult.totalPages > 1 ? (
        <nav aria-label="Seitennavigation" className="flex items-center justify-between border-t border-white/[0.07] pt-5">
          <p className="text-sm text-zinc-500">
            Seite {pageResult.page} von {pageResult.totalPages}
          </p>
          <div className="flex gap-2">
            {pageResult.hasPrevious ? (
              <Link
                href={buildQuery({ q, category: categorySlug, page: pageResult.page - 1 })}
                className="rounded-xl border border-white/[0.1] px-3 py-1.5 text-sm text-zinc-300 transition-colors hover:border-white/[0.2] hover:text-white"
              >
                Zurück
              </Link>
            ) : null}
            {pageResult.hasNext ? (
              <Link
                href={buildQuery({ q, category: categorySlug, page: pageResult.page + 1 })}
                className="rounded-xl border border-white/[0.1] px-3 py-1.5 text-sm text-zinc-300 transition-colors hover:border-white/[0.2] hover:text-white"
              >
                Weiter
              </Link>
            ) : null}
          </div>
        </nav>
      ) : null}
    </div>
  );
}

export default function NewsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<RawNewsParams>;
}) {
  return (
    <>
      <PageHeader
        eyebrow="Projekt"
        title={TITLE}
        description="Projektupdates und Ankündigungen rund um WebRadio."
      />
      <Container className="py-10">
        <Suspense
          fallback={
            <div className="space-y-4" aria-hidden="true">
              {[0, 1].map((index) => (
                <div
                  key={index}
                  className="h-40 animate-pulse rounded-2xl border border-white/[0.06] bg-white/[0.03]"
                />
              ))}
            </div>
          }
        >
          <NewsContent params={params} searchParams={searchParams} />
        </Suspense>
      </Container>
    </>
  );
}
