import type { Metadata } from 'next';
import Link from '@/i18n/navigation';
import { notFound } from 'next/navigation';
import { requireAdminSession } from '@/lib/server-auth';
import { getAdminNewsBySlug } from '@/lib/news-service';
import { loadNewsMediaViews } from '@/lib/catalog';
import { uniqueMediaIds } from '@/lib/news/content';
import { NEWS_STATUS_LABELS } from '@/lib/news/status';
import { formatDateTime } from '@/lib/format';
import { NewsArticle } from '@/components/news/NewsArticle';
import { ArrowLeftIcon, PencilIcon } from '@/components/ui/icons';

/**
 * Admin preview of the future public page.
 *
 * Authorization is resolved on the server from the database session before a
 * single row is read, and the page is never prerendered. A draft is therefore
 * not reachable by guessing a URL, and search engines are excluded twice
 * (metadata plus `X-Robots-Tag` is not needed because the page is admin-only).
 */
export const instant = false;

export const metadata: Metadata = {
  title: 'Vorschau',
  robots: { index: false, follow: false, nocache: true },
};

export default async function NewsPreviewPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  await requireAdminSession('news.view');

  const article = await getAdminNewsBySlug(slug);
  if (!article) {
    notFound();
  }

  const media = await loadNewsMediaViews(uniqueMediaIds(article.content));

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] px-4 py-3">
        <p className="text-sm font-semibold text-amber-200">
          Vorschau · {NEWS_STATUS_LABELS[article.status]} · nicht öffentlich
        </p>
        <p className="mt-1 text-xs text-amber-100/70">
          So erscheint der Artikel auf der öffentlichen Seite.
          {article.status === 'SCHEDULED' && article.scheduledPublishAt
            ? ` Geplant für ${formatDateTime(article.scheduledPublishAt) ?? '—'} (Europe/Berlin).`
            : ''}
          {article.unpublishAt
            ? ` Ende: ${formatDateTime(article.unpublishAt) ?? '—'} (Europe/Berlin).`
            : ''}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={`/admin/news/${article.slug}/edit`}
          className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 px-3 py-2 text-sm font-medium text-zinc-200 transition-colors hover:bg-zinc-800"
        >
          <PencilIcon className="h-4 w-4" /> Bearbeiten
        </Link>
        <Link
          href="/admin/news"
          className="inline-flex items-center gap-2 text-sm font-medium text-zinc-400 transition-colors hover:text-white"
        >
          <ArrowLeftIcon className="h-4 w-4" /> Zur Übersicht
        </Link>
      </div>

      <div className="rounded-3xl border border-white/[0.07] bg-[#09090b] px-5 py-10 sm:px-10">
        <div className="mx-auto max-w-3xl">
          <NewsArticle
            breadcrumb={false}
            showBackLink={false}
            article={{
              title: article.title,
              summary: article.summary ?? '',
              content: article.content,
              contentFormat: article.contentFormat,
              publishedAt: article.publishedAt,
              cover: article.cover
                ? {
                    id: article.cover.id,
                    url: article.cover.url,
                    width: article.cover.width,
                    height: article.cover.height,
                    altText: article.coverImageAlt ?? article.cover.altText,
                    caption: article.coverImageCaption ?? article.cover.caption,
                    alignment: article.coverAlignment,
                  }
                : null,
              media,
              isFeatured: article.isFeatured,
              category: article.category
                ? { slug: article.category.slug, name: article.category.name }
                : null,
              authorName: article.author?.name ?? null,
            }}
          />
        </div>
      </div>
    </div>
  );
}
