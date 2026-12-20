import Image from 'next/image';
import Link from '@/i18n/navigation';
import type { NewsBlock, NewsInline } from '@/lib/news/content';
import { parseNewsContent } from '@/lib/news/content';
import type { NewsCoverView, NewsMediaView } from '@/lib/catalog';
import { CategoryIcon } from '@/components/news/CategoryIcon';
import { DEFAULT_NEWS_CATEGORY_COLOR } from '@/lib/news/category-meta';
import { formatDate } from '@/lib/format';
import { CalendarIcon, ArrowRightIcon } from '@/components/ui/icons';

/**
 * The article as a reader sees it.
 *
 * Rendered as React elements only — the content is never inserted as HTML and
 * there is no `dangerouslySetInnerHTML` in this file. Inline images are looked
 * up in the `media` map the server loaded for this article; an id that is not
 * in the map renders nothing, so a stale reference can never become a broken
 * or external image.
 *
 * The same component renders the admin preview, so what the editor sees is what
 * the public page shows.
 */

const COVER_FRAME: Record<NewsCoverView['alignment'], string> = {
  WIDE: 'aspect-[16/9]',
  SQUARE: 'aspect-square sm:max-w-md',
  PORTRAIT: 'aspect-[3/4] sm:max-w-sm',
  FULL: 'aspect-[21/9]',
};

export function NewsCoverImage({
  cover,
  priority = false,
  className = '',
}: {
  cover: NewsCoverView;
  priority?: boolean;
  className?: string;
}) {
  return (
    <figure className={`overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.02] ${className}`}>
      <div className={`relative w-full ${COVER_FRAME[cover.alignment]}`}>
        <Image
          src={cover.url}
          alt={cover.altText ?? ''}
          fill
          sizes="(min-width: 1024px) 48rem, 100vw"
          priority={priority}
          unoptimized
          className="object-cover"
        />
      </div>
      {cover.caption ? (
        <figcaption className="border-t border-white/[0.05] px-4 py-2.5 text-xs leading-relaxed text-zinc-500">
          {cover.caption}
        </figcaption>
      ) : null}
    </figure>
  );
}

function InlineImage({
  media,
  alt,
  caption,
}: {
  media: NewsMediaView;
  alt: string;
  caption: string | null;
}) {
  const altText = alt.trim() || media.altText || '';
  const captionText = caption ?? media.caption;
  return (
    <figure className="my-8">
      <div className="relative w-full overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.02]">
        <Image
          src={media.url}
          alt={altText}
          width={media.width}
          height={media.height}
          sizes="(min-width: 1024px) 48rem, 100vw"
          unoptimized
          className="h-auto w-full object-cover"
        />
      </div>
      {captionText ? (
        <figcaption className="mt-2 text-xs leading-relaxed text-zinc-500">{captionText}</figcaption>
      ) : null}
    </figure>
  );
}

function renderInline(nodes: readonly NewsInline[], keyPrefix = 'i'): React.ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (node.type) {
      case 'text':
        return node.value;
      case 'code':
        return (
          <code
            key={key}
            className="rounded bg-white/[0.06] px-1 py-0.5 font-mono text-[0.9em] text-zinc-200"
          >
            {node.value}
          </code>
        );
      case 'strong':
        return (
          <strong key={key} className="font-semibold text-white">
            {renderInline(node.children, key)}
          </strong>
        );
      case 'em':
        return <em key={key}>{renderInline(node.children, key)}</em>;
      case 'link':
        return (
          <a
            key={key}
            href={node.href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="text-violet-300 underline underline-offset-2 transition-colors hover:text-violet-200"
          >
            {renderInline(node.children, key)}
          </a>
        );
    }
  });
}

function renderBlock(
  block: NewsBlock,
  index: number,
  media: Record<string, NewsMediaView>,
): React.ReactNode {
  switch (block.type) {
    case 'heading':
      return block.level === 2 ? (
        <h2 key={index} className="mt-10 text-xl font-semibold text-white first:mt-0">
          {renderInline(block.children, `h-${index}`)}
        </h2>
      ) : (
        <h3 key={index} className="mt-8 text-lg font-semibold text-white first:mt-0">
          {renderInline(block.children, `h-${index}`)}
        </h3>
      );
    case 'paragraph':
      return (
        <p key={index} className="mt-4 whitespace-pre-line first:mt-0">
          {renderInline(block.children, `p-${index}`)}
        </p>
      );
    case 'quote':
      return (
        <blockquote
          key={index}
          className="mt-6 border-l-2 border-violet-500/40 pl-4 whitespace-pre-line text-zinc-300 italic"
        >
          {renderInline(block.children, `q-${index}`)}
        </blockquote>
      );
    case 'list': {
      const Tag = block.ordered ? 'ol' : 'ul';
      return (
        <Tag
          key={index}
          className={`mt-4 space-y-1.5 pl-5 ${block.ordered ? 'list-decimal' : 'list-disc'}`}
        >
          {block.items.map((item, itemIndex) => (
            <li key={itemIndex}>{renderInline(item, `l-${index}-${itemIndex}`)}</li>
          ))}
        </Tag>
      );
    }
    case 'image': {
      const entry = media[block.mediaId];
      if (!entry) {
        return null;
      }
      return (
        <InlineImage
          key={index}
          media={entry}
          alt={block.alt}
          caption={block.caption}
        />
      );
    }
  }
}

export type NewsArticleData = {
  title: string;
  summary: string;
  content: string;
  contentFormat: 'PLAIN' | 'MARKDOWN';
  publishedAt: string | null;
  cover: NewsCoverView | null;
  media: Record<string, NewsMediaView>;
  isFeatured?: boolean;
  category?: {
    slug: string;
    name: string;
    description?: string | null;
    icon?: string | null;
    color?: string | null;
    image?: { url: string; alt: string } | null;
    isActive?: boolean;
  } | null;
  authorName?: string | null;
  translationFallback?: boolean;
};

/**
 * The article body. `PLAIN` keeps the exact previous rendering (text with hard
 * line breaks); `MARKDOWN` uses the restricted parser.
 */
export function NewsBody({ article }: { article: NewsArticleData }) {
  if (article.contentFormat !== 'MARKDOWN') {
    return (
      <div className="whitespace-pre-line text-sm leading-7 text-zinc-300">{article.content}</div>
    );
  }

  const blocks = parseNewsContent(article.content);
  return (
    <div className="text-sm leading-7 text-zinc-300">
      {blocks.map((block, index) => renderBlock(block, index, article.media))}
    </div>
  );
}

export function NewsArticle({
  article,
  showBackLink = true,
  breadcrumb = true,
}: {
  article: NewsArticleData;
  showBackLink?: boolean;
  breadcrumb?: boolean;
}) {
  return (
    <article>
      {breadcrumb ? (
        <nav aria-label="Breadcrumb" className="mb-6 text-xs text-zinc-500">
          <ol className="flex flex-wrap items-center gap-2">
            <li>
              <Link href="/" className="hover:text-zinc-300">
                Startseite
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              <Link href="/news" className="hover:text-zinc-300">
                Neuigkeiten
              </Link>
            </li>
          </ol>
        </nav>
      ) : null}

      <div className="flex flex-wrap items-center gap-2.5 text-xs text-zinc-500">
        {article.isFeatured ? (
          <span className="rounded-full bg-violet-500/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-violet-200">
            Hervorgehoben
          </span>
        ) : null}
        {article.category ? (
          <Link
            href={
              article.category.isActive === false
                ? `/news?category=${encodeURIComponent(article.category.slug)}`
                : `/news/category/${encodeURIComponent(article.category.slug)}`
            }
            className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-zinc-300 transition-colors hover:text-white"
            style={{ color: article.category.color ?? undefined }}
          >
            <CategoryIcon name={article.category.icon} className="h-3.5 w-3.5" />
            {article.category.name}
          </Link>
        ) : null}
        {formatDate(article.publishedAt) ? (
          <span className="inline-flex items-center gap-1.5">
            <CalendarIcon className="h-3.5 w-3.5" />
            {formatDate(article.publishedAt)}
          </span>
        ) : null}
        {article.authorName ? <span>von {article.authorName}</span> : null}
      </div>

      <h1 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
        {article.title}
      </h1>

      {article.translationFallback ? (
        <p className="mt-3 text-xs text-zinc-500">Übersetzung fehlt – deutscher Originaltext.</p>
      ) : null}

      {article.summary ? (
        <p className="mt-4 text-base leading-relaxed text-zinc-400">{article.summary}</p>
      ) : null}

      {article.cover ? (
        <div className="mt-8">
          <NewsCoverImage cover={article.cover} priority />
        </div>
      ) : null}

      {article.category && (article.category.description || article.category.image) ? (
        <aside
          aria-label="Kategorieinformationen"
          className="mt-8 overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.02]"
          style={{ borderColor: `${article.category.color ?? DEFAULT_NEWS_CATEGORY_COLOR}33` }}
        >
          <div className="flex flex-col gap-4 sm:flex-row">
            {article.category.image ? (
              <div className="relative aspect-[16/9] w-full shrink-0 bg-white/[0.03] sm:aspect-square sm:w-36">
                <Image
                  src={article.category.image.url}
                  alt={article.category.image.alt}
                  fill
                  sizes="(min-width: 640px) 9rem, 100vw"
                  unoptimized
                  className="object-cover"
                />
              </div>
            ) : null}
            <div className="min-w-0 p-4 sm:py-4 sm:pr-5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-zinc-950/50"
                  style={{ color: article.category.color ?? DEFAULT_NEWS_CATEGORY_COLOR }}
                >
                  <CategoryIcon name={article.category.icon} className="h-4 w-4" />
                </span>
                <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
                  Kategorie
                </p>
                {article.category.isActive !== false ? (
                  <Link
                    href={`/news/category/${encodeURIComponent(article.category.slug)}`}
                    className="text-sm font-semibold text-white transition-colors hover:text-violet-200"
                  >
                    {article.category.name}
                  </Link>
                ) : (
                  <span className="text-sm font-semibold text-white">{article.category.name}</span>
                )}
              </div>
              {article.category.description ? (
                <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                  {article.category.description}
                </p>
              ) : null}
              {article.category.isActive !== false ? (
                <Link
                  href={`/news/category/${encodeURIComponent(article.category.slug)}`}
                  className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-violet-300 transition-colors hover:text-violet-200"
                >
                  Alle Beiträge dieser Kategorie <ArrowRightIcon className="h-3.5 w-3.5" />
                </Link>
              ) : null}
            </div>
          </div>
        </aside>
      ) : null}

      <div className="mt-8 border-t border-white/[0.07] pt-8">
        <NewsBody article={article} />
      </div>

      {showBackLink ? (
        <div className="mt-10 border-t border-white/[0.07] pt-6">
          <Link
            href="/news"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-violet-300 transition-colors hover:text-violet-200"
          >
            <ArrowRightIcon className="h-4 w-4 rotate-180" /> Alle Neuigkeiten
          </Link>
        </div>
      ) : null}
    </article>
  );
}
