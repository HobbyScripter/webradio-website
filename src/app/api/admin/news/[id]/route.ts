import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdminSession } from '@/lib/server-auth';
import { errorResponse, noStoreJson, readJsonObject } from '@/lib/api-response';
import { authorizeAdminMutation } from '@/lib/admin-api';
import {
  deleteNews,
  getAdminNewsById,
  setNewsPublished,
  transitionNews,
  updateNews,
} from '@/lib/news-service';
import { NotFoundError } from '@/lib/auth-service';
import { newsPublicationSchema } from '@/lib/validations';
import { revalidateNews } from '@/lib/revalidate';

const publishSchema = z.object({ published: z.boolean() });

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    await requireAdminSession();
    const { id } = await params;
    const article = await getAdminNewsById(id);
    if (!article) {
      throw new NotFoundError('News-Artikel nicht gefunden.');
    }
    return noStoreJson({ article });
  } catch (error) {
    return errorResponse('api:admin:news:[id]:GET', error);
  }
}

/** PUT — save the editable fields. Never changes the publication state. */
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const authorized = await authorizeAdminMutation(request);
  if ('response' in authorized) {
    return authorized.response;
  }

  const parsed = await readJsonObject(request);
  if ('response' in parsed) {
    return parsed.response;
  }

  try {
    const { id } = await params;
    const article = await updateNews({
      actorId: authorized.user.id,
      newsId: id,
      raw: parsed.body,
      meta: { userAgent: request.headers.get('user-agent') ?? undefined },
    });
    revalidateNews(article.slug);
    return noStoreJson({ article });
  } catch (error) {
    return errorResponse('api:admin:news:[id]:PUT', error);
  }
}

/**
 * PATCH — one editorial action:
 *
 *   { "action": "publish" | "schedule" | "cancel_schedule" | "archive" | "restore",
 *     "scheduledPublishAt"?: "YYYY-MM-DDTHH:mm", "unpublishAt"?: "YYYY-MM-DDTHH:mm" }
 *
 * The older `{ "published": true|false }` form is still accepted: `true`
 * publishes now, `false` archives.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const authorized = await authorizeAdminMutation(request);
  if ('response' in authorized) {
    return authorized.response;
  }

  const parsed = await readJsonObject(request);
  if ('response' in parsed) {
    return parsed.response;
  }

  // The body shape is decided before any service call, so an invalid payload
  // never reaches the database and always answers 400.
  const usesLegacyFlag = 'published' in parsed.body;
  const legacy = publishSchema.safeParse(parsed.body);
  const transition = newsPublicationSchema.safeParse(parsed.body);

  if (usesLegacyFlag ? !legacy.success : !transition.success) {
    return NextResponse.json(
      {
        error: 'VALIDATION_ERROR',
        message: usesLegacyFlag
          ? '„published“ muss ein Boolean sein.'
          : 'Ungültige Aktion oder Zeitangabe.',
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const { id } = await params;

    if (usesLegacyFlag && legacy.success) {
      const article = await setNewsPublished({
        actorId: authorized.user.id,
        newsId: id,
        published: legacy.data.published,
        meta: { userAgent: request.headers.get('user-agent') ?? undefined },
      });
      revalidateNews(article.slug);
      return noStoreJson({ article });
    }

    const result = await transitionNews({
      actorId: authorized.user.id,
      newsId: id,
      raw: parsed.body,
      meta: { userAgent: request.headers.get('user-agent') ?? undefined },
    });
    revalidateNews(result.article.slug);
    return noStoreJson({ article: result.article, action: result.action, changed: result.changed });
  } catch (error) {
    return errorResponse('api:admin:news:[id]:PATCH', error);
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const authorized = await authorizeAdminMutation(request);
  if ('response' in authorized) {
    return authorized.response;
  }

  try {
    const { id } = await params;
    const article = await getAdminNewsById(id);
    await deleteNews({
      actorId: authorized.user.id,
      newsId: id,
      meta: { userAgent: request.headers.get('user-agent') ?? undefined },
    });
    revalidateNews(article?.slug ?? null);
    return noStoreJson({ success: true });
  } catch (error) {
    return errorResponse('api:admin:news:[id]:DELETE', error);
  }
}
