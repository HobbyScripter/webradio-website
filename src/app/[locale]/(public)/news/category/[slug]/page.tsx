import type { Metadata } from 'next';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import Link from '@/i18n/navigation';
import { Container } from '@/components/ui/layout';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { ArrowRightIcon, CalendarIcon, NewsIcon } from '@/components/ui/icons';
import { CategoryIcon } from '@/components/news/CategoryIcon';
import {
  getActivePublicNewsCategory,
  listPublishedNewsPage,
  type PublicNewsCategory,
} from '@/lib/catalog';
import { DEFAULT_NEWS_CATEGORY_COLOR } from '@/lib/news/category-meta';
import { formatDate } from '@/lib/format';
import { pageMetadata } from '@/lib/seo';
import { absoluteUrl } from '@/lib/site';
import { socialImagesFor } from '@/lib/metadata';
import { getLocaleFromParams } from '@/i18n/server';

export const instant = false;

const PAGE_SIZE = 9;

type PageProps = {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<{ page?: string }>;
};

function parsePage(value: string | undefined): number {
  const parsed = Number.parseInt(value ?? '1', 10);
  return Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 10_000) : 1;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  await connection();
  const { slug } = await params;
  const locale = await getLocaleFromParams(params);
  const category = await getActivePublicNewsCategory(slug, locale);
  if (!category) {
    return { title: 'Kategorie nicht gefunden', robots: { index: false, follow: false } };
  }
  const title = category.seoTitle?.trim() || category.name;
  const description =
    category.seoDescription?.trim() ||
    category.description?.trim() ||
    `Alle Neuigkeiten in der Kategorie ${category.name}.`;
  const path = `/news/category/${category.slug}`;
  const base = pageMetadata({ locale, path, title, description });
  return {
    ...base,
    openGraph: {
      ...base.openGraph,
      images: socialImagesFor(category.image ? absoluteUrl(category.image.url) : null),
    },
  };
}

function CategoryHero({ category }: { category: PublicNewsCategory }) {
  const color = category.color ?? DEFAULT_NEWS_CATEGORY_COLOR;
  return (
    <section
      className="overflow-hidden rounded-3xl border border-white/[0.07] bg-white/[0.02]"
      style={{ borderColor: `${color}44` }}
    >
      <div className="flex flex-col sm:flex-row">
        {category.image ? (
          <div className="relative aspect-[16/8] w-full shrink-0 bg-white/[0.03] sm:aspect-auto sm:w-64">
            <Image
              src={category.image.url}
              alt={category.image.alt}
              fill
              priority
              sizes="(min-width: 640px) 16rem, 100vw"
              unoptimized
              className="object-cover"
            />
          </div>
        ) : null}
        <div className="min-w-0 p-6 sm:p-8">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-zinc-400">
            <Link href="/news" className="transition-colors hover:text-white">
              Neuigkeiten
            </Link>
            <span aria-hidden="true">/</span>
            <span>Kategorie</span>
          </div>
          <div className="mt-3 flex items-center gap-3">
            <span
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-zinc-950/50"
              style={{ color }}
            >
              <CategoryIcon name={category.icon} className="h-6 w-6" />
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {category.name}
            </h1>
          </div>
          {category.description ? (
            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-zinc-400">
              {category.description}
            </p>
          ) : null}
          <div className="mt-5 flex flex-wrap gap-2">
            <ButtonLink href="/news" variant="secondary" size="sm">
              Alle Neuigkeiten
            </ButtonLink>
            <ButtonLink href={`/news?category=${encodeURIComponent(category.slug)}`} variant="ghost" size="sm">
              In der News-Übersicht filtern
            </ButtonLink>
          </div>
        </div>
      </div>
    </section>
  );
}

export default async function NewsCategoryPage({ params, searchParams }: PageProps) {
  await connection();
  const { slug } = await params;
  const locale = await getLocaleFromParams(params);
  const query = await searchParams;
  const requestedPage = parsePage(query.page);

  let category: PublicNewsCategory | null;
  try {
    category = await getActivePublicNewsCategory(slug, locale);
  } catch {
    return (
      <Container className="py-16">
        <ErrorState
          title="Kategorie konnte nicht geladen werden"
          description="Die Datenbank ist momentan nicht erreichbar."
          retryHref={`/news/category/${encodeURIComponent(slug)}`}
        />
      </Container>
    );
  }

  if (!category) {
    notFound();
  }

  let pageResult;
  try {
    pageResult = await listPublishedNewsPage({
      categorySlug: category.slug,
      page: requestedPage,
      pageSize: PAGE_SIZE,
      locale,
    });
  } catch {
    return (
      <Container className="py-16">
        <ErrorState
          title="Beiträge konnten nicht geladen werden"
          description="Die Beiträge sind momentan nicht erreichbar. Bitte versuche es später erneut."
          retryHref={`/news/category/${encodeURIComponent(category.slug)}`}
        />
      </Container>
    );
  }

  const pageHref = (page: number) =>
    page > 1
      ? `/news/category/${encodeURIComponent(category.slug)}?page=${page}`
      : `/news/category/${encodeURIComponent(category.slug)}`;

  return (
    <div className="py-10 sm:py-14">
      <Container className="space-y-8">
        <CategoryHero category={category} />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-zinc-500" role="status">
            {pageResult.total === 0
              ? 'Noch keine Artikel in dieser Kategorie.'
              : `${pageResult.total} ${pageResult.total === 1 ? 'Artikel' : 'Artikel'} in ${category.name}`}
            {pageResult.totalPages > 1 ? ` · Seite ${pageResult.page} von ${pageResult.totalPages}` : ''}
          </p>
        </div>

        {pageResult.total === 0 ? (
          <EmptyState
            icon={<NewsIcon className="h-5 w-5" />}
            title="Noch keine Beiträge"
            description={`In der Kategorie „${category.name}“ gibt es momentan keine veröffentlichten Artikel.`}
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
                          href={`/news/category/${encodeURIComponent(entry.category.slug)}`}
                          className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-zinc-300 transition-colors hover:text-white"
                          style={{ color: entry.category.color ?? undefined }}
                        >
                          <CategoryIcon name={entry.category.icon} className="h-3.5 w-3.5" />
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
                  href={pageHref(pageResult.page - 1)}
                  className="rounded-xl border border-white/[0.1] px-3 py-1.5 text-sm text-zinc-300 transition-colors hover:border-white/[0.2] hover:text-white"
                >
                  Zurück
                </Link>
              ) : null}
              {pageResult.hasNext ? (
                <Link
                  href={pageHref(pageResult.page + 1)}
                  className="rounded-xl border border-white/[0.1] px-3 py-1.5 text-sm text-zinc-300 transition-colors hover:border-white/[0.2] hover:text-white"
                >
                  Weiter
                </Link>
              ) : null}
            </div>
          </nav>
        ) : null}
      </Container>
    </div>
  );
}
