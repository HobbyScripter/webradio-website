import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { errorResponse } from '@/lib/api-response';
import { listActivePublicNewsCategories, listPublishedNewsPage } from '@/lib/catalog';
import { DEFAULT_LOCALE, parseLocale } from '@/i18n/config';
import { publicJson } from '@/lib/public-api';

const querySchema = z.object({
  q: z.string().max(200).trim().optional(),
  category: z
    .string()
    .max(64)
    .trim()
    .regex(/^[a-z0-9-]+$/, 'Ungültige Kategorie.')
    .optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(50),
});

/**
 * GET /api/news
 *
 * Public, read-only. Only articles whose publication window is open right now
 * are returned; the rule is applied in the data layer, so drafts, articles in
 * review, approved-but-unpublished, future and expired articles never appear.
 *
 * Query parameters (all optional, URL-encoded, validated):
 *   `q` full-text search in title/summary/content (German source),
 *   `category` category slug, `page` 1-based, `pageSize` 1..50, `locale`.
 *
 * `data` keeps the previous field set (plus additive metadata fields); `meta`
 * carries pagination and filter information.
 */
export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    const parsed = querySchema.safeParse({
      q: params.get('q') ?? undefined,
      category: params.get('category') ?? undefined,
      page: params.get('page') ?? undefined,
      pageSize: params.get('pageSize') ?? undefined,
    });
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'INVALID_QUERY',
          message: parsed.error.issues.map((issue) => issue.message).join(' '),
        },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const requestedLocale = parseLocale(params.get('locale') ?? undefined);
    const locale = requestedLocale ?? DEFAULT_LOCALE;
    const [page, categories] = await Promise.all([
      listPublishedNewsPage({
        q: parsed.data.q,
        categorySlug: parsed.data.category,
        page: parsed.data.page,
        pageSize: parsed.data.pageSize,
        locale,
      }),
      listActivePublicNewsCategories(locale),
    ]);

    return publicJson({
      data: page.items.map((entry) => ({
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
        // Additive Phase 3 fields.
        isFeatured: entry.isFeatured,
        category: entry.category
          ? { slug: entry.category.slug, name: entry.category.name }
          : null,
        author: entry.author ? { name: entry.author.name } : null,
        seoTitle: entry.seoTitle || null,
        seoDescription: entry.seoDescription || null,
        translationFallback: entry.translationFallback,
      })),
      meta: {
        q: parsed.data.q ?? null,
        category: parsed.data.category ?? null,
        locale,
        page: page.page,
        pageSize: page.pageSize,
        total: page.total,
        totalPages: page.totalPages,
        hasNext: page.hasNext,
        hasPrevious: page.hasPrevious,
        categories: categories.map((category) => ({
          slug: category.slug,
          name: category.name,
        })),
      },
    });
  } catch (error) {
    const response = errorResponse('api.news', error);
    response.headers.set('Cache-Control', 'no-store');
    return response;
  }
}
