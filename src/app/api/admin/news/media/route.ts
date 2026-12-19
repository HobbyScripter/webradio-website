import { NextResponse } from 'next/server';
import { requireAdminSession } from '@/lib/server-auth';
import { authorizeAdminMutation } from '@/lib/admin-api';
import { errorResponse, noStoreJson } from '@/lib/api-response';
import { MAX_UPLOAD_BYTES, createNewsMedia, listNewsMedia } from '@/lib/news/media-service';
import { mediaStorageRoot, resolveMediaStorage } from '@/lib/news/storage';

/**
 * GET  /api/admin/news/media — every uploaded news image with its usage.
 * POST /api/admin/news/media — upload one image (multipart/form-data).
 *
 * Both are admin-only. The upload never trusts the file name or the client's
 * `Content-Type`: the bytes are typed by their signature, decoded and
 * re-encoded, and only afterwards stored under a random key.
 */
export async function GET() {
  try {
    await requireAdminSession('news.view');
    const media = await listNewsMedia();
    return noStoreJson({ media });
  } catch (error) {
    return errorResponse('api:admin:news:media:GET', error);
  }
}

export async function POST(request: Request) {
  const authorized = await authorizeAdminMutation(request, 'contentWrite', 'news.media.manage');
  if ('response' in authorized) {
    return authorized.response;
  }

  if (!resolveMediaStorage()) {
    return NextResponse.json(
      {
        error: 'STORAGE_NOT_CONFIGURED',
        message:
          'Bildspeicher ist nicht konfiguriert. Bitte entweder Vercel Blob (BLOB_READ_WRITE_TOKEN oder VERCEL_OIDC_TOKEN + BLOB_STORE_ID) oder S3-kompatiblen Storage (STORAGE_ENDPOINT, STORAGE_ACCESS_KEY, STORAGE_SECRET_KEY, STORAGE_BUCKET) konfigurieren.',
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  // Reject an oversized body before it is buffered.
  const contentLength = Number.parseInt(request.headers.get('content-length') ?? '', 10);
  if (Number.isFinite(contentLength) && contentLength > MAX_UPLOAD_BYTES + 64 * 1024) {
    return NextResponse.json(
      {
        error: 'MEDIA_TOO_LARGE',
        message: `Die Datei ist zu groß. Erlaubt sind höchstens ${
          MAX_UPLOAD_BYTES / (1024 * 1024)
        } MB.`,
      },
      { status: 413, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json(
      { error: 'INVALID_BODY', message: 'Es wird ein multipart/form-data Upload erwartet.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const file = form.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: 'MEDIA_MISSING', message: 'Bitte eine Bilddatei auswählen.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const altText = form.get('altText');
  const caption = form.get('caption');

  try {
    const media = await createNewsMedia({
      actorId: authorized.user.id,
      fileName: file.name,
      bytes: new Uint8Array(await file.arrayBuffer()),
      declaredType: file.type,
      altText: typeof altText === 'string' ? altText : null,
      caption: typeof caption === 'string' ? caption : null,
    });
    return noStoreJson({ media }, 201);
  } catch (error) {
    // A storage outage must be visible as such, not as a generic 500.
    if (error && typeof error === 'object' && 'code' in error && error.code === 'NOT_CONFIGURED') {
      console.error(
        JSON.stringify({
          event: 'news.media.upload',
          reason: 'STORAGE_NOT_CONFIGURED',
          root: mediaStorageRoot(),
        }),
      );
      return NextResponse.json(
        { error: 'STORAGE_NOT_CONFIGURED', message: 'Bildspeicher ist nicht konfiguriert.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return errorResponse('api:admin:news:media:POST', error);
  }
}
