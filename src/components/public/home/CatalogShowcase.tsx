import { io } from 'next/cache';
import Link from '@/i18n/navigation';
import { listCachedPlugins, listCachedThemes } from '@/lib/cached-content';
import { formatNumber } from '@/lib/format';
import { markdownToPlainText } from '@/components/public/MarkdownText';
import { ArrowRightIcon, PaletteIcon, PlugIcon } from '@/components/ui/icons';
import { safeHttpUrl } from '@/lib/site';
import type { Locale } from '@/i18n/config';

type Translate = (key: string, values?: Record<string, string | number>) => string;

export type ShowcaseCardItem = {
  id: string;
  slug: string;
  name: string;
  developerName: string;
  description: string;
  tags: string[];
  downloads: number;
  /** Optional real preview image. Falls back to a uniform placeholder. */
  imageUrl?: string | null;
};

export function ShowcaseCard({
  item,
  kind,
  href,
  labels,
  locale,
}: {
  item: ShowcaseCardItem;
  kind: 'plugin' | 'theme';
  href: string;
  labels: { by: string; details: string; noPreview: string };
  locale: Locale;
}) {
  const Icon = kind === 'plugin' ? PlugIcon : PaletteIcon;
  const summary = markdownToPlainText(item.description);
  const previewUrl = safeHttpUrl(item.imageUrl);

  return (
    <Link
      href={href}
      className="group flex h-full flex-col overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.02] transition-colors hover:border-violet-400/25 hover:bg-white/[0.035] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-4 focus-visible:ring-offset-[#07070a]"
    >
      <div className="relative aspect-video w-full overflow-hidden border-b border-white/[0.07] bg-[#0b0b10]">
        {previewUrl ? (
          // Preview thumbnails are arbitrary remote or uploaded URLs. A plain
          // lazy <img> avoids the Next Image remote-domain allowlist.
          <img
            src={previewUrl}
            alt={item.name}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02] motion-reduce:transition-none"
          />
        ) : (
          <div
            role="img"
            aria-label={`${item.name} – ${labels.noPreview}`}
            className="flex h-full w-full items-center justify-center bg-[radial-gradient(ellipse_70%_70%_at_50%_30%,rgba(124,58,237,0.16),transparent_70%)]"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-violet-300">
              <Icon className="h-6 w-6" />
            </span>
          </div>
        )}
        <span className="absolute left-3 top-3 rounded-md border border-white/10 bg-[#07070a]/80 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-300">
          {kind === 'plugin' ? 'Plugin' : 'Theme'}
        </span>
      </div>

      <div className="flex flex-1 flex-col p-5">
        <h3 className="text-base font-semibold text-white group-hover:text-violet-100">{item.name}</h3>
        <p className="mt-0.5 text-xs text-zinc-400">{labels.by.replace('{name}', item.developerName)}</p>
        <p className="mt-2.5 line-clamp-2 text-sm leading-relaxed text-zinc-400">{summary}</p>

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/[0.06] pt-3 text-[11px] text-zinc-500">
          <span>{item.downloads > 0 ? formatNumber(item.downloads, locale) : null}</span>
          <span className="inline-flex items-center gap-1 font-semibold text-zinc-300 transition-colors group-hover:text-violet-300">
            {labels.details} <ArrowRightIcon className="h-3.5 w-3.5" />
          </span>
        </div>
      </div>
    </Link>
  );
}

/**
 * Plugin and theme showcase for the homepage.
 *
 * Reads the same published catalogue as the dedicated catalogue pages. Empty
 * and error states never invent sample entries.
 */
export default async function CatalogShowcase({
  t,
  locale,
}: {
  t: Translate;
  locale: Locale;
}) {
  await io();

  let plugins;
  let themes;
  try {
    [plugins, themes] = await Promise.all([
      listCachedPlugins({ q: '', sort: 'newest', page: 1, pageSize: 3, locale }),
      listCachedThemes({ q: '', sort: 'newest', page: 1, pageSize: 3, locale }),
    ]);
  } catch {
    // A missing database is an infrastructure condition, not a broken page.
    // Render a calm catalogue entry point instead of an error alert.
    return (
      <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-6 sm:p-8">
        <p className="text-base font-semibold text-white">{t('home.catalog.errorTitle')}</p>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-zinc-400">
          {t('home.catalog.errorBody')}
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            href="/plugins"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-4 py-2 text-sm font-semibold text-zinc-100 transition-colors hover:border-white/20 hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#07070a]"
          >
            <PlugIcon className="h-4 w-4" /> {t('nav.plugins')}
          </Link>
          <Link
            href="/themes"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-4 py-2 text-sm font-semibold text-zinc-100 transition-colors hover:border-white/20 hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#07070a]"
          >
            <PaletteIcon className="h-4 w-4" /> {t('nav.themes')}
          </Link>
        </div>
      </div>
    );
  }

  const labels = {
    by: t('home.catalog.by'),
    details: t('home.catalog.details'),
    noPreview: t('home.catalog.noPreview'),
  };

  const hasAny = plugins.items.length > 0 || themes.items.length > 0;

  return (
    <div className="space-y-10">
      {hasAny ? (
        <>
          <div>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h3 className="inline-flex items-center gap-2 text-base font-semibold text-white">
                <span className="text-violet-400">
                  <PlugIcon className="h-4 w-4" />
                </span>
                {t('home.catalog.latestPlugins')}
              </h3>
              <Link
                href="/plugins"
                className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-300 transition-colors hover:text-white"
              >
                {t('home.catalog.viewAll')} <ArrowRightIcon className="h-3.5 w-3.5" />
              </Link>
            </div>
            {plugins.items.length === 0 ? (
              <p className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-sm text-zinc-400">
                {t('home.catalog.emptyPlugins')}
              </p>
            ) : (
              <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {plugins.items.map((item) => (
                  <li key={item.id}>
                    <ShowcaseCard
                      item={{ ...item, imageUrl: item.imageUrl ?? null }}
                      kind="plugin"
                      href={`/plugins/${item.slug}`}
                      labels={labels}
                      locale={locale}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h3 className="inline-flex items-center gap-2 text-base font-semibold text-white">
                <span className="text-violet-400">
                  <PaletteIcon className="h-4 w-4" />
                </span>
                {t('home.catalog.latestThemes')}
              </h3>
              <Link
                href="/themes"
                className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-300 transition-colors hover:text-white"
              >
                {t('home.catalog.viewAll')} <ArrowRightIcon className="h-3.5 w-3.5" />
              </Link>
            </div>
            {themes.items.length === 0 ? (
              <p className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-sm text-zinc-400">
                {t('home.catalog.emptyThemes')}
              </p>
            ) : (
              <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {themes.items.map((item) => (
                  <li key={item.id}>
                    <ShowcaseCard
                      item={{ ...item, imageUrl: item.imageUrl ?? null }}
                      kind="theme"
                      href={`/themes/${item.slug}`}
                      labels={labels}
                      locale={locale}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : (
        <div className="rounded-2xl border border-dashed border-white/12 bg-white/[0.02] px-6 py-10 text-center">
          <p className="text-base font-semibold text-white">{t('home.catalog.emptyTitle')}</p>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-zinc-400">
            {t('home.catalog.emptyBody')}
          </p>
        </div>
      )}

      <div className="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-violet-400/25 bg-violet-500/[0.04] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-violet-400/20 bg-violet-500/10 text-violet-200">
            <PlugIcon className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-base font-semibold text-white">{t('home.catalog.submitTitle')}</h3>
            <p className="mt-1 text-sm leading-relaxed text-zinc-400">{t('home.catalog.submitBody')}</p>
          </div>
        </div>
        <Link
          href="/plugin-einreichen"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-violet-400/30 bg-violet-500/10 px-4 py-2.5 text-sm font-semibold text-violet-100 transition-colors hover:bg-violet-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#07070a]"
        >
          {t('home.catalog.submitCta')} <ArrowRightIcon className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
