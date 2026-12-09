import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Container } from '@/components/ui/layout';
import { ErrorState } from '@/components/ui/states';
import { NewsArticle } from '@/components/news/NewsArticle';
import { getPublishedNewsBySlug } from '@/lib/catalog';
import { absoluteUrl } from '@/lib/site';
import { socialImagesFor } from '@/lib/metadata';
import { alternatesFor } from '@/lib/seo';
import { localizePath } from '@/i18n/config';
import { getLocaleFromParams } from '@/i18n/server';

export const instant = false;

type PageProps = { params: Promise<{ locale: string; slug: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const locale = await getLocaleFromParams(params);

  try {
    const entry = await getPublishedNewsBySlug(slug, locale);
    if (!entry) {
      // Called before the page streams, so the response keeps a real 404 status.
      notFound();
    }

    const description =
      entry.summary.length > 155 ? `${entry.summary.slice(0, 152)}…` : entry.summary;
    const path = `/news/${entry.slug}`;
    const canonical = absoluteUrl(localizePath(locale, path));
    const alternates = alternatesFor(locale, path);

    return {
      title: entry.title,
      description,
      openGraph: {
        type: 'article',
        title: entry.title,
        description,
        // The cover image wins; the site default applies when there is none.
        images: socialImagesFor(entry.cover ? absoluteUrl(entry.cover.url) : null),
        ...(canonical ? { url: canonical } : {}),
        ...(entry.publishedAt ? { publishedTime: entry.publishedAt } : {}),
      },
      twitter: {
        card: 'summary_large_image',
        title: entry.title,
        description,
      },
      alternates,
    };
  } catch {
    return { title: 'Neuigkeit', robots: { index: false, follow: false } };
  }
}

export default async function NewsDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const locale = await getLocaleFromParams(params);

  let entry;
  try {
    entry = await getPublishedNewsBySlug(slug, locale);
  } catch {
    return (
      <Container className="py-16">
        <ErrorState
          title="Beitrag konnte nicht geladen werden"
          description="Die Datenbank ist momentan nicht erreichbar."
          retryHref={`/news/${encodeURIComponent(slug)}`}
        />
      </Container>
    );
  }

  if (!entry) {
    notFound();
  }

  return (
    <div className="py-12 sm:py-16">
      <Container className="max-w-3xl">
        <NewsArticle
          article={{
            title: entry.title,
            summary: entry.summary,
            content: entry.content,
            contentFormat: entry.contentFormat,
            publishedAt: entry.publishedAt,
            cover: entry.cover,
            media: entry.media,
          }}
        />
      </Container>
    </div>
  );
}
