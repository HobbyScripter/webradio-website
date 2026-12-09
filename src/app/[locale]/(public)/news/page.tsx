import type { Metadata } from 'next';
import Image from 'next/image';
import Link from '@/i18n/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { io } from 'next/cache';
import { ButtonLink } from '@/components/ui/button';
import { Container, PageHeader } from '@/components/ui/layout';
import { ArrowRightIcon, CalendarIcon, ExternalLinkIcon, GitHubIcon, NewsIcon } from '@/components/ui/icons';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { listPublishedNews } from '@/lib/catalog';
import { formatDate } from '@/lib/format';
import { pageMetadata } from '@/lib/seo';
import { createServerI18n, getLocaleFromParams } from '@/i18n/server';
import { PRODUCT_DISCUSSIONS_URL, PRODUCT_RELEASES_URL } from '@/lib/site';

const TITLE = 'Neuigkeiten';

// The page decides per request whether articles exist (navigation and robots),
// so it must not be prerendered with an empty database.
export const instant = false;

/**
 * The section stays out of search indexes while it has no articles: a list of
 * nothing is not useful for a visitor arriving from a search engine.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  await connection();
  const locale = await getLocaleFromParams(params);
  const { t } = createServerI18n(locale);
  let hasEntries = false;
  try {
    const entries = await listPublishedNews(1);
    hasEntries = entries.length > 0;
  } catch {
    hasEntries = false;
  }

  return pageMetadata({
    locale,
    path: '/news',
    title: t('nav.news'),
    description: t('meta.siteDescription'),
    robots: hasEntries ? undefined : { index: false, follow: true },
  });
}

async function NewsContent({ params }: { params: Promise<{ locale: string }> }) {
  await io();
  const locale = await getLocaleFromParams(params);

  let entries;
  try {
    entries = await listPublishedNews(50, locale);
  } catch {
    return (
      <ErrorState
        title="Neuigkeiten konnten nicht geladen werden"
        description="Die Beiträge sind momentan nicht erreichbar. Bitte versuche es später erneut."
        retryHref="/news"
      />
    );
  }

  if (entries.length === 0) {
    return (
      <EmptyState
        icon={<NewsIcon className="h-5 w-5" />}
        title="Hier gibt es noch nichts zu lesen"
        description="Neue Beiträge erscheinen, sobald es etwas zu berichten gibt. Aktuelle Versionen und den Austausch findest du solange an diesen Stellen:"
        action={
          <div className="flex flex-wrap gap-2">
            <ButtonLink href={PRODUCT_RELEASES_URL} variant="secondary" size="sm">
              <GitHubIcon className="h-4 w-4" /> Releases <ExternalLinkIcon className="h-3 w-3" />
            </ButtonLink>
            <ButtonLink
              href={`${PRODUCT_RELEASES_URL}.atom`}
              variant="ghost"
              size="sm"
            >
              Release-Feed <ExternalLinkIcon className="h-3 w-3" />
            </ButtonLink>
            <ButtonLink href={PRODUCT_DISCUSSIONS_URL} variant="ghost" size="sm">
              Austausch <ExternalLinkIcon className="h-3 w-3" />
            </ButtonLink>
          </div>
        }
      />
    );
  }

  return (
    <div className="space-y-5">
      {entries.map((entry) => (
        <article
          key={entry.id}
          className="overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.02] transition-colors hover:border-white/[0.12]"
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
              <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-500">
                {formatDate(entry.publishedAt) ? (
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarIcon className="h-3.5 w-3.5" />
                    {formatDate(entry.publishedAt)}
                  </span>
                ) : null}
              </div>
              <h2 className="mt-2 text-xl font-semibold text-white">
                <Link href={`/news/${entry.slug}`} className="transition-colors hover:text-violet-200">
                  {entry.title}
                </Link>
              </h2>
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
  );
}

export default function NewsPage({ params }: { params: Promise<{ locale: string }> }) {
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
          <NewsContent params={params} />
        </Suspense>
      </Container>
    </>
  );
}
