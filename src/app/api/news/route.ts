import type { NextRequest } from 'next/server';
import { errorResponse } from '@/lib/api-response';
import { listPublishedNews } from '@/lib/catalog';
import { parseLocale } from '@/i18n/config';
import { publicJson } from '@/lib/public-api';

/**
 * GET /api/news
 *
 * Public, read-only. Only articles whose publication window is open right now
 * are returned; the rule is applied in the data layer, so drafts, future and
 * expired articles never appear in this response.
 */
export async function GET(request: NextRequest) {
  try {
    const locale = parseLocale(request.nextUrl.searchParams.get('locale') ?? undefined);
    const entries = await listPublishedNews(50, locale ?? undefined);

    return publicJson({
      data: entries.map((entry) => ({
        id: entry.id,
        slug: entry.slug,
        title: entry.title,
        summary: entry.summary,
        content: entry.content,
        contentFormat: entry.contentFormat,
        publishedAt: entry.publishedAt,
        coverImage: entry.cover
          ? {
              url: entry.cover.url,
              alt: entry.cover.altText,
              caption: entry.cover.caption,
              width: entry.cover.width,
              height: entry.cover.height,
            }
          : null,
      })),
    });
  } catch (error) {
    const response = errorResponse('api.news', error);
    response.headers.set('Cache-Control', 'no-store');
    return response;
  }
}
