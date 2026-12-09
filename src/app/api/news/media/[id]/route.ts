import { NextResponse } from 'next/server';
import { errorResponse } from '@/lib/api-response';
import { getServerAuthSession } from '@/lib/server-auth';
import { hasRole } from '@/lib/roles';
import { isNewsMediaPublic, readNewsMediaObject } from '@/lib/news/media-service';
import { resolveMediaStorage } from '@/lib/news/storage';
import { generateSignedUrl } from '@/lib/news/signed-urls';
import { db } from '@/lib/db';

/**
 * GET /api/news/media/[id] — the bytes of one news image.
 *
 * Access rule: an image is public only while it is referenced by an article
 * that is visible right now. A draft's image needs an administrator session,
 * so an editor's unpublished work cannot be fetched by guessing an id. A
 * rejected request answers 404 — it must not confirm that the id exists.
 *
 * For Vercel Blob private storage, this route generates a short-lived signed URL
 * and redirects to it. For S3 and local storage, it streams the bytes directly.
 *
 * Responses are immutable: the id is random and an image is never modified in
 * place (editing alt text does not change the bytes). A negative answer is
 * `no-store`, so a later publication is not hidden by a cached 404.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;

    if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) {
      return notFound();
    }

    const isPublic = await isNewsMediaPublic(id);
    if (!isPublic) {
      const session = await getServerAuthSession();
      if (!session || !hasRole(session.user.role, 'ADMIN')) {
        return notFound();
      }
    }

    // Check if using Vercel Blob storage
    const storage = resolveMediaStorage();
    const mediaRow = (await db.orm.public.NewsMedia.first({ id })) as {
      storageKey: string;
      storageProvider: string | null;
      fileName: string;
      mimeType: string;
    } | null;

    if (!mediaRow) {
      return notFound();
    }

    // For Vercel Blob, generate a signed URL and redirect
    if (storage?.driver === 'vercel-blob' && mediaRow.storageProvider === 'vercel-blob') {
      const signedUrl = await generateSignedUrl({
        pathname: mediaRow.storageKey,
        access: 'private',
        validForSeconds: 300, // 5 minutes
        useCache: isPublic,
      });

      return NextResponse.redirect(signedUrl, {
        status: 307,
        headers: {
          'Cache-Control': isPublic
            ? 'public, max-age=300, s-maxage=300' // Cache the redirect for 5 minutes
            : 'private, no-store',
        },
      });
    }

    // For S3 and local storage, stream the bytes directly
    const object = await readNewsMediaObject(id);
    if (!object) {
      return notFound();
    }

    return new NextResponse(new Uint8Array(object.body), {
      status: 200,
      headers: {
        'Content-Type': object.mimeType,
        'Content-Length': String(object.body.byteLength),
        'Content-Disposition': `inline; filename="${encodeURIComponent(object.fileName)}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': isPublic
          ? 'public, max-age=31536000, immutable'
          : 'private, no-store',
      },
    });
  } catch (error) {
    return errorResponse('api:news:media', error);
  }
}

function notFound() {
  return new NextResponse(null, {
    status: 404,
    headers: {
      'Cache-Control': 'no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
