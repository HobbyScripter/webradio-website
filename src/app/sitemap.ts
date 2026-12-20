import type { MetadataRoute } from 'next';
import { and, or } from '@prisma/orm-postgres/orm-client';
import { absoluteUrl } from '@/lib/site';
import { LOCALES, localizePath } from '@/i18n/config';
import { db } from '@/lib/db';

const PUBLIC_PATHS = [
  { path: '/', changeFrequency: 'weekly', priority: 1 },
  { path: '/plugins', changeFrequency: 'daily', priority: 0.9 },
  { path: '/themes', changeFrequency: 'daily', priority: 0.9 },
  { path: '/releases', changeFrequency: 'weekly', priority: 0.8 },
  { path: '/docs', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/news', changeFrequency: 'weekly', priority: 0.6 },
  { path: '/roadmap', changeFrequency: 'monthly', priority: 0.5 },
  { path: '/partners', changeFrequency: 'monthly', priority: 0.5 },
  { path: '/advertising', changeFrequency: 'monthly', priority: 0.4 },
  { path: '/impressum', changeFrequency: 'yearly', priority: 0.3 },
  { path: '/datenschutz', changeFrequency: 'yearly', priority: 0.3 },
  { path: '/nutzungsbedingungen', changeFrequency: 'yearly', priority: 0.3 },
] as const;

function languageCluster(path: string): Record<string, string> {
  const languages: Record<string, string> = {};
  for (const locale of LOCALES) {
    const url = absoluteUrl(localizePath(locale, path));
    if (url) {
      languages[locale] = url;
    }
  }
  const xDefault = absoluteUrl(localizePath('de', path));
  if (xDefault) {
    languages['x-default'] = xDefault;
  }
  return languages;
}

async function publicNewsSitemapEntries(): Promise<MetadataRoute.Sitemap> {
  try {
    const now = Temporal.Now.instant();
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
      .select('slug', 'updatedAt')
      .all();

    return rows.flatMap((row) => {
      const path = `/news/${row.slug}`;
      const languages = languageCluster(path);
      const alternates = Object.keys(languages).length > 0 ? { languages } : undefined;
      return LOCALES.flatMap((locale) => {
        const url = absoluteUrl(localizePath(locale, path));
        return url
          ? [
              {
                url,
                lastModified: row.updatedAt.toString(),
                changeFrequency: 'weekly' as const,
                priority: 0.6,
                alternates,
              },
            ]
          : [];
      });
    });
  } catch {
    // Sitemap stays usable even when the database is unavailable at build time.
    return [];
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Without an explicitly configured public base URL, emitting relative or
  // guessed URLs would be wrong, so the sitemap stays empty.
  const staticEntries = PUBLIC_PATHS.flatMap((entry) => {
    const languages = languageCluster(entry.path);
    return LOCALES.flatMap((locale) => {
      const url = absoluteUrl(localizePath(locale, entry.path));
      return url
        ? [
            {
              url,
              changeFrequency: entry.changeFrequency,
              priority: entry.priority,
              alternates: Object.keys(languages).length > 0 ? { languages } : undefined,
            },
          ]
        : [];
    });
  });

  return [...staticEntries, ...(await publicNewsSitemapEntries())];
}
