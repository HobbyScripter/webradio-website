import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdminSession } from '@/lib/server-auth';
import { authorizeAdminMutation } from '@/lib/admin-api';
import { errorResponse, noStoreJson, readJsonObject } from '@/lib/api-response';
import { deleteNewsMedia, getNewsMedia, updateNewsMedia } from '@/lib/news/media-service';
import { NotFoundError } from '@/lib/auth-service';

const updateSchema = z.object({
  altText: z.string().max(300).optional().nullable(),
  caption: z.string().max(300).optional().nullable(),
});

/** GET /api/admin/news/media/[id] — one image with its usage. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    await requireAdminSession('news.view');
    const media = await getNewsMedia(id);
    if (!media) {
      throw new NotFoundError('Bild nicht gefunden.');
    }
    return noStoreJson({ media });
  } catch (error) {
    return errorResponse('api:admin:news:media:[id]:GET', error);
  }
}

/** PATCH /api/admin/news/media/[id] — alt text and caption only. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const authorized = await authorizeAdminMutation(request, 'contentWrite', 'news.media.manage');
  if ('response' in authorized) {
    return authorized.response;
  }

  const parsed = await readJsonObject(request);
  if ('response' in parsed) {
    return parsed.response;
  }

  const body = updateSchema.safeParse(parsed.body);
  if (!body.success) {
    return NextResponse.json(
      { error: 'VALIDATION_ERROR', message: 'Alternativtext oder Bildunterschrift ist ungültig.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const { id } = await params;
    const media = await updateNewsMedia({ id, ...body.data });
    return noStoreJson({ media });
  } catch (error) {
    return errorResponse('api:admin:news:media:[id]:PATCH', error);
  }
}

/**
 * DELETE /api/admin/news/media/[id] — refused with 409 while an article uses
 * the image. The check and the delete run in the service, not here.
 */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const authorized = await authorizeAdminMutation(request, 'contentWrite', 'news.media.manage');
  if ('response' in authorized) {
    return authorized.response;
  }

  try {
    const { id } = await params;
    await deleteNewsMedia(id);
    return noStoreJson({ success: true });
  } catch (error) {
    return errorResponse('api:admin:news:media:[id]:DELETE', error);
  }
}
