import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requirePermissionSession } from '@/lib/server-auth';
import { errorResponse, noStoreJson, readJsonObject } from '@/lib/api-response';
import { authorizeAnyPermissionMutation } from '@/lib/admin-api';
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
    await requirePermissionSession('news.view');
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
  const authorized = await authorizeAnyPermissionMutation(request, 'contentWrite', [
    'news.edit_any',
    'news.edit_own',
  ]);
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
 *   { "action": "submit" | "withdraw" | "approve" | "request_changes" |
 *                "publish" | "schedule" | "cancel_schedule" | "archive" | "restore",
 *     "scheduledPublishAt"?: "YYYY-MM-DDTHH:mm", "unpublishAt"?: "YYYY-MM-DDTHH:mm",
 *     "reason"?: "..." }
 *
 * The permission is resolved from the requested action before the service is
 * called; the service re-checks it inside the transaction. The older
 * `{ "published": true|false }` form is still accepted: `true` publishes now
 * (requires APPROVED/SCHEDULED and `news.publish`), `false` archives
 * (`news.archive`).
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const precheck = await authorizeAnyPermissionMutation(request, 'contentWrite', [
    'news.submit',
    'news.review',
    'news.publish',
    'news.archive',
  ]);
  if ('response' in precheck) {
    return precheck.response;
  }

  const parsed = await readJsonObject(request);
  if ('response' in parsed) {
    return parsed.response;
  }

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
    const meta = { userAgent: request.headers.get('user-agent') ?? undefined };

    if (usesLegacyFlag && legacy.success) {
      // The service checks the exact permission again per action; this early
      // guard returns 403 before any database write for the common case.
      const article = await setNewsPublished({
        actorId: precheck.user.id,
        newsId: id,
        published: legacy.data.published,
        meta,
      });
      revalidateNews(article.slug);
      return noStoreJson({ article });
    }

    if (!transition.success) {
      return NextResponse.json(
        { error: 'VALIDATION_ERROR', message: 'Ungültige Aktion oder Zeitangabe.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    const result = await transitionNews({
      actorId: precheck.user.id,
      newsId: id,
      raw: parsed.body,
      meta,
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
  const authorized = await authorizeAnyPermissionMutation(request, 'contentWrite', [
    'news.edit_any',
    'news.edit_own',
  ]);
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
