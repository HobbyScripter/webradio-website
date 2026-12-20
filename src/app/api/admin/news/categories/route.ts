import { NextResponse } from 'next/server';
import { requireAnyPermissionSession } from '@/lib/server-auth';
import { errorResponse, noStoreJson, readJsonObject } from '@/lib/api-response';
import { authorizePermissionMutation } from '@/lib/admin-api';
import {
  createNewsCategory,
  listNewsCategories,
  NewsCategoryConflictError,
  updateNewsCategory,
} from '@/lib/news/categories';
import { revalidateNews } from '@/lib/revalidate';

/** GET /api/admin/news/categories — all categories, including inactive ones. */
export async function GET() {
  try {
    await requireAnyPermissionSession(['news.view', 'news.categories.manage']);
    const categories = await listNewsCategories();
    return noStoreJson({ categories });
  } catch (error) {
    return errorResponse('api:admin:news:categories:GET', error);
  }
}

/** POST /api/admin/news/categories — requires `news.categories.manage`. */
export async function POST(request: Request) {
  const authorized = await authorizePermissionMutation(
    request,
    'contentWrite',
    'news.categories.manage',
  );
  if ('response' in authorized) {
    return authorized.response;
  }

  const parsed = await readJsonObject(request);
  if ('response' in parsed) {
    return parsed.response;
  }

  try {
    const category = await createNewsCategory({
      actorId: authorized.user.id,
      raw: parsed.body,
      meta: { userAgent: request.headers.get('user-agent') ?? undefined },
    });
    revalidateNews(null);
    return noStoreJson({ category }, 201);
  } catch (error) {
    if (error instanceof NewsCategoryConflictError) {
      return NextResponse.json(
        { error: 'SLUG_EXISTS', message: error.message },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return errorResponse('api:admin:news:categories:POST', error);
  }
}

/**
 * PATCH /api/admin/news/categories — update one category.
 * Body: `{ "id": "...", "slug": "...", "name": "...", "isActive": true, "sortOrder": 0 }`
 */
export async function PATCH(request: Request) {
  const authorized = await authorizePermissionMutation(
    request,
    'contentWrite',
    'news.categories.manage',
  );
  if ('response' in authorized) {
    return authorized.response;
  }

  const parsed = await readJsonObject(request);
  if ('response' in parsed) {
    return parsed.response;
  }

  const id = parsed.body['id'];
  if (typeof id !== 'string' || id.trim() === '') {
    return NextResponse.json(
      { error: 'VALIDATION_ERROR', message: 'Kategorie-ID fehlt.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const category = await updateNewsCategory({
      actorId: authorized.user.id,
      categoryId: id,
      raw: parsed.body,
      meta: { userAgent: request.headers.get('user-agent') ?? undefined },
    });
    revalidateNews(null);
    return noStoreJson({ category });
  } catch (error) {
    if (error instanceof NewsCategoryConflictError) {
      return NextResponse.json(
        { error: 'SLUG_EXISTS', message: error.message },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return errorResponse('api:admin:news:categories:PATCH', error);
  }
}
