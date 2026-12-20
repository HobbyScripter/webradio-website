/**
 * News media: validation, re-encoding, storage and lifecycle.
 *
 * Rules implemented here:
 *
 *   - only authenticated administrators reach this code (the route layer
 *     enforces it before the first byte is read),
 *   - the type is decided from the file content, never from the name or the
 *     `Content-Type` the client sent,
 *   - only JPEG, PNG and WebP are accepted; SVG and animated images are refused,
 *   - size and dimensions are bounded before the image is decoded,
 *   - every accepted image is re-encoded (EXIF, GPS, ICC and other metadata are
 *     dropped), so a crafted file cannot carry metadata to the public site,
 *   - the stored object key is random and validated again on every access,
 *   - a media row is deleted only when no stored, scheduled, published or
 *     archived article references it.
 */
import { createHash } from 'node:crypto';
import sharp, { type Metadata, type OutputInfo } from 'sharp';
import { db } from '@/lib/db';
import { AuthError, NotFoundError } from '@/lib/auth-service';
import { RuleError } from '@/lib/rule-error';
import { isPubliclyVisibleAt } from './status';
import { uniqueMediaIds } from './content';
import { buildStorageKey, resolveMediaStorage, MediaStorageError } from './storage';
import {
  MediaStorageQuotaError,
  evaluateUpload,
  readStorageLimitBytes,
  totalMediaBytes,
} from './quota';

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
export const MAX_INPUT_PIXELS = 40_000_000;
export const MAX_OUTPUT_WIDTH = 2560;
export const MIN_IMAGE_DIMENSION = 32;

/** Public URL of one stored image. The route streams the bytes. */
export function newsMediaUrl(mediaId: string): string {
  return `/api/news/media/${mediaId}`;
}

export class MediaValidationError extends AuthError {
  constructor(message: string, code = 'MEDIA_INVALID', statusCode = 400) {
    super(message, statusCode, code);
    this.name = 'MediaValidationError';
  }
}

export class MediaInUseError extends AuthError {
  constructor(message: string) {
    super(message, 409, 'MEDIA_IN_USE');
    this.name = 'MediaInUseError';
  }
}

/**
 * Magic bytes. The extension and the client-provided MIME type are ignored; the
 * signature is checked first and sharp confirms the decode afterwards.
 */
function sniffImageType(bytes: Uint8Array): 'jpeg' | 'png' | 'webp' | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 8 && png.every((value, index) => bytes[index] === value)) {
    return 'png';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50 //  P
  ) {
    return 'webp';
  }
  return null;
}

/** Strips directories and control characters from the uploaded name. */
export function sanitizeFileName(input: string): string {
  const base = input.split(/[\\/]/).pop() ?? 'bild';
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return (cleaned === '' ? 'bild' : cleaned).slice(0, 120);
}

export type ProcessedImage = {
  bytes: Uint8Array;
  mimeType: 'image/webp';
  extension: 'webp';
  width: number;
  height: number;
  checksum: string;
};

/**
 * Validate and re-encode one uploaded file. Pure with respect to the database
 * and the storage: it only needs the bytes.
 */
export async function processImageUpload(input: {
  bytes: Uint8Array;
  declaredType?: string | null;
}): Promise<ProcessedImage> {
  if (input.bytes.byteLength === 0) {
    throw new MediaValidationError('Die Datei ist leer.');
  }
  if (input.bytes.byteLength > MAX_UPLOAD_BYTES) {
    throw new MediaValidationError(
      `Die Datei ist zu groß. Erlaubt sind höchstens ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB.`,
      'MEDIA_TOO_LARGE',
      413,
    );
  }

  const sniffed = sniffImageType(input.bytes);
  if (!sniffed) {
    throw new MediaValidationError(
      'Nur JPEG-, PNG- und WebP-Bilder werden akzeptiert. Der Dateiinhalt ist kein unterstütztes Bild.',
      'MEDIA_UNSUPPORTED_TYPE',
    );
  }

  let metadata: Metadata;
  try {
    metadata = await sharp(input.bytes, {
      limitInputPixels: MAX_INPUT_PIXELS,
      failOn: 'error',
    }).metadata();
  } catch {
    throw new MediaValidationError(
      'Das Bild konnte nicht gelesen werden. Die Datei ist möglicherweise beschädigt.',
      'MEDIA_UNREADABLE',
    );
  }

  if (metadata.format !== sniffed) {
    throw new MediaValidationError(
      'Dateiendung und Dateiinhalt passen nicht zusammen.',
      'MEDIA_TYPE_MISMATCH',
    );
  }
  if ((metadata.pages ?? 1) > 1) {
    throw new MediaValidationError(
      'Bewegte Bilder werden nicht unterstützt. Bitte lade ein Einzelbild hoch.',
      'MEDIA_ANIMATED',
    );
  }

  const width = metadata.width ?? 0;
  const height = metadata.height ?? 0;
  if (width < MIN_IMAGE_DIMENSION || height < MIN_IMAGE_DIMENSION) {
    throw new MediaValidationError(
      `Das Bild ist zu klein. Mindestens ${MIN_IMAGE_DIMENSION} × ${MIN_IMAGE_DIMENSION} Pixel sind nötig.`,
    );
  }
  if (width * height > MAX_INPUT_PIXELS) {
    throw new MediaValidationError('Das Bild hat zu viele Pixel.', 'MEDIA_TOO_LARGE');
  }

  let output: Buffer;
  let info: OutputInfo & { width: number; height: number };
  try {
    const result = await sharp(input.bytes, {
      limitInputPixels: MAX_INPUT_PIXELS,
      failOn: 'error',
    })
      // Apply the EXIF orientation before the metadata is dropped.
      .rotate()
      .resize({ width: MAX_OUTPUT_WIDTH, withoutEnlargement: true })
      // Re-encoding writes a fresh file without EXIF/GPS/ICC chunks.
      .webp({ quality: 82, effort: 4 })
      .toBuffer({ resolveWithObject: true });
    output = result.data;
    info = result.info as OutputInfo & { width: number; height: number };
  } catch {
    throw new MediaValidationError(
      'Das Bild konnte nicht verarbeitet werden.',
      'MEDIA_PROCESSING_FAILED',
    );
  }

  if (!output || output.byteLength === 0) {
    throw new MediaValidationError('Das Bild konnte nicht verarbeitet werden.');
  }

  return {
    bytes: new Uint8Array(output),
    mimeType: 'image/webp',
    extension: 'webp',
    width: info.width,
    height: info.height,
    checksum: createHash('sha256').update(output).digest('hex'),
  };
}

export type NewsMediaItem = {
  id: string;
  url: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  width: number;
  height: number;
  altText: string | null;
  caption: string | null;
  createdAt: string;
  /** Articles and categories that use this image. */
  usage: {
    id: string;
    slug: string;
    title: string;
    status: string;
    public: boolean;
    kind?: 'article' | 'category';
  }[];
};

type CategoryRowForUsage = {
  id: string;
  slug: string;
  name: string;
  isActive: boolean;
  imageId: string | null;
};

type MediaRow = {
  id: string;
  storageKey: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  width: number;
  height: number;
  altText: string | null;
  caption: string | null;
  createdAt: Temporal.Instant;
};

type NewsRowForUsage = {
  id: string;
  slug: string;
  title: string;
  status: string;
  contentFormat: 'PLAIN' | 'MARKDOWN';
  publishedAt: Temporal.Instant | null;
  scheduledPublishAt: Temporal.Instant | null;
  unpublishAt: Temporal.Instant | null;
  coverImageId: string | null;
  content: string;
};

/** Inline references exist only in the Markdown format. */
function inlineIds(article: NewsRowForUsage): string[] {
  return article.contentFormat === 'MARKDOWN' ? uniqueMediaIds(article.content) : [];
}

function toMediaItem(
  row: MediaRow,
  usage: NewsRowForUsage[],
  now: Temporal.Instant,
  categories: CategoryRowForUsage[] = [],
): NewsMediaItem {
  const usedBy = usage.filter(
    (article) => article.coverImageId === row.id || inlineIds(article).includes(row.id),
  );
  const categoryUsage = categories.filter((category) => category.imageId === row.id);

  return {
    id: row.id,
    url: newsMediaUrl(row.id),
    fileName: row.fileName,
    mimeType: row.mimeType,
    byteSize: row.byteSize,
    width: row.width,
    height: row.height,
    altText: row.altText,
    caption: row.caption,
    createdAt: row.createdAt.toString(),
    usage: [
      ...usedBy.map((article) => ({
        id: article.id,
        slug: article.slug,
        title: article.title,
        status: article.status,
        kind: 'article' as const,
        public: isPubliclyVisibleAt(
          {
            status: article.status as 'DRAFT' | 'SCHEDULED' | 'PUBLISHED' | 'ARCHIVED',
            publishedAt: article.publishedAt,
            scheduledPublishAt: article.scheduledPublishAt,
            unpublishAt: article.unpublishAt,
          },
          now,
        ),
      })),
      ...categoryUsage.map((category) => ({
        id: category.id,
        slug: category.slug,
        title: `Kategorie: ${category.name}`,
        status: category.isActive ? 'ACTIVE' : 'INACTIVE',
        kind: 'category' as const,
        public: category.isActive,
      })),
    ],
  };
}

async function loadUsageRows(): Promise<NewsRowForUsage[]> {
  const rows = await db.orm.public.News.select(
    'id',
    'slug',
    'title',
    'status',
    'contentFormat',
    'publishedAt',
    'scheduledPublishAt',
    'unpublishAt',
    'coverImageId',
    'content',
  ).all();
  return rows as unknown as NewsRowForUsage[];
}

async function loadCategoryUsageRows(): Promise<CategoryRowForUsage[]> {
  const rows = await db.orm.public.NewsCategory.select('id', 'slug', 'name', 'isActive', 'imageId').all();
  return rows as unknown as CategoryRowForUsage[];
}

export async function listNewsMedia(): Promise<NewsMediaItem[]> {
  const now = Temporal.Now.instant();
  const [mediaRows, usage, categories] = await Promise.all([
    db.orm.public.NewsMedia.orderBy((media) => media.createdAt.desc()).all(),
    loadUsageRows(),
    loadCategoryUsageRows(),
  ]);
  const rows = mediaRows as unknown as MediaRow[];
  return rows.map((row) => toMediaItem(row, usage, now, categories));
}

export async function getNewsMedia(id: string): Promise<NewsMediaItem | null> {
  const now = Temporal.Now.instant();
  const row = (await db.orm.public.NewsMedia.first({ id })) as MediaRow | null;
  if (!row) {
    return null;
  }
  const [usage, categories] = await Promise.all([loadUsageRows(), loadCategoryUsageRows()]);
  return toMediaItem(row, usage, now, categories);
}

/**
 * One lock for every upload. It serializes the size check and the insert, so
 * two parallel uploads cannot both see the same free space. The key is local
 * to this application; other features use their own namespace.
 */
const MEDIA_STORAGE_LOCK_NAMESPACE = 682341509;

/**
 * Reserve the space for one image: lock, read the current usage, decide, insert.
 * The object itself is written after this commits. A failed put removes the
 * row again, so a reservation never leaks.
 */
async function reserveMediaRow(input: {
  storageKey: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  width: number;
  height: number;
  checksum: string;
  altText: string | null;
  caption: string | null;
  actorId: string;
  driver: string;
}): Promise<MediaRow> {
  const limitBytes = readStorageLimitBytes();

  return db.transaction(async (tx) => {
    await tx.execute(
      tx.raw.sql`SELECT pg_advisory_xact_lock(${MEDIA_STORAGE_LOCK_NAMESPACE})`
        .affectedCount()
        .build(),
    );

    const rows = (await tx.orm.public.NewsMedia.select('byteSize').all()) as {
      byteSize: number;
    }[];
    const decision = evaluateUpload(totalMediaBytes(rows), input.byteSize, limitBytes);
    if (!decision.allowed) {
      throw new MediaStorageQuotaError(decision.reason, decision.usedBytes, decision.limitBytes);
    }

    return (await tx.orm.public.NewsMedia.create({
      storageKey: input.storageKey,
      fileName: input.fileName,
      mimeType: input.mimeType,
      byteSize: input.byteSize,
      width: input.width,
      height: input.height,
      checksum: input.checksum,
      altText: input.altText,
      caption: input.caption,
      createdById: input.actorId,
      storageProvider: input.driver,
      storagePath: input.storageKey,
      storageContentType: input.mimeType,
      storageSize: input.byteSize,
      storageStatus: 'active',
    })) as MediaRow;
  }) as Promise<MediaRow>;
}

/**
 * Store one uploaded image.
 *
 * The quota check and the row insert are one transaction. The bytes are written
 * only after the row commits; if the storage call fails, the row is removed so
 * no reserved space stays behind. If the quota is reached, nothing is written
 * and no existing image is deleted.
 */
export async function createNewsMedia(input: {
  actorId: string;
  fileName: string;
  bytes: Uint8Array;
  declaredType?: string | null;
  altText?: string | null;
  caption?: string | null;
}): Promise<NewsMediaItem> {
  const storage = resolveMediaStorage();
  if (!storage) {
    throw new MediaStorageError(
      'Bildspeicher ist nicht konfiguriert. Bitte entweder Vercel Blob (BLOB_READ_WRITE_TOKEN oder VERCEL_OIDC_TOKEN + BLOB_STORE_ID) oder S3-kompatiblen Storage (STORAGE_ENDPOINT, STORAGE_ACCESS_KEY, STORAGE_SECRET_KEY, STORAGE_BUCKET) konfigurieren.',
      'NOT_CONFIGURED',
    );
  }

  const processed = await processImageUpload({
    bytes: input.bytes,
    declaredType: input.declaredType,
  });
  const storageKey = buildStorageKey(processed.extension);

  const created = await reserveMediaRow({
    storageKey,
    fileName: sanitizeFileName(input.fileName),
    mimeType: processed.mimeType,
    byteSize: processed.bytes.byteLength,
    width: processed.width,
    height: processed.height,
    checksum: processed.checksum,
    altText: input.altText?.trim() || null,
    caption: input.caption?.trim() || null,
    actorId: input.actorId,
    driver: storage.driver,
  });

  try {
    await storage.put(storageKey, processed.bytes, processed.mimeType);
  } catch (error) {
    // Release the reservation: the image is not stored, so it must not count.
    await db.orm.public.NewsMedia.where({ id: created.id })
      .delete()
      .catch(() => undefined);
    throw error;
  }

  return toMediaItem(created, await loadUsageRows(), Temporal.Now.instant());
}

export async function updateNewsMedia(input: {
  id: string;
  altText?: string | null;
  caption?: string | null;
}): Promise<NewsMediaItem> {
  const existing = (await db.orm.public.NewsMedia.first({ id: input.id })) as MediaRow | null;
  if (!existing) {
    throw new NotFoundError('Bild nicht gefunden.');
  }

  const changes: Record<string, string | null> = {};
  if (input.altText !== undefined) {
    changes['altText'] = input.altText?.trim() || null;
  }
  if (input.caption !== undefined) {
    changes['caption'] = input.caption?.trim() || null;
  }
  if (Object.keys(changes).length > 0) {
    await db.orm.public.NewsMedia.where({ id: input.id }).update(changes);
  }

  const updated = await getNewsMedia(input.id);
  if (!updated) {
    throw new NotFoundError('Bild nicht gefunden.');
  }
  return updated;
}

/**
 * Delete an image. Refused while any article references it, whatever its status:
 * deleting the cover of a draft would silently break the draft.
 */
export async function deleteNewsMedia(id: string): Promise<void> {
  const existing = (await db.orm.public.NewsMedia.first({ id })) as MediaRow | null;
  if (!existing) {
    throw new NotFoundError('Bild nicht gefunden.');
  }

  const usage = await listNewsMedia();
  const item = usage.find((entry) => entry.id === id);
  if (item && item.usage.length > 0) {
    const articleCount = item.usage.filter((entry) => entry.kind !== 'category').length;
    const categoryCount = item.usage.length - articleCount;
    const reasons = [
      articleCount > 0 ? `${articleCount} Artikel(n)` : null,
      categoryCount > 0 ? `${categoryCount} Kategorie(n)` : null,
    ].filter(Boolean);
    throw new MediaInUseError(
      `Das Bild wird noch von ${reasons.join(' und ')} verwendet und kann nicht gelöscht werden.`,
    );
  }

  await db.orm.public.NewsMedia.where({ id }).delete();

  const storage = resolveMediaStorage();
  if (storage) {
    try {
      await storage.delete(existing.storageKey);
    } catch {
      // The row is gone; a leftover object is reported by the maintenance notes.
    }
  }
}

/** Image bytes for the public/preview route. */
export async function readNewsMediaObject(id: string): Promise<{
  body: Uint8Array;
  mimeType: string;
  fileName: string;
} | null> {
  const row = (await db.orm.public.NewsMedia.first({ id })) as MediaRow | null;
  if (!row) {
    return null;
  }

  const storage = resolveMediaStorage();
  if (!storage) {
    return null;
  }

  const object = await storage.get(row.storageKey);
  if (!object) {
    return null;
  }

  return { body: object.body, mimeType: row.mimeType, fileName: row.fileName };
}

/**
 * True when the image is referenced by an article that is publicly visible
 * right now. A draft's image is therefore not downloadable without a session.
 */
export async function isNewsMediaPublic(id: string): Promise<boolean> {
  const now = Temporal.Now.instant();
  const rows = await loadUsageRows();
  return rows.some(
    (article) =>
      (article.coverImageId === id || inlineIds(article).includes(id)) &&
      isPubliclyVisibleAt(
        {
          status: article.status as 'DRAFT' | 'SCHEDULED' | 'PUBLISHED' | 'ARCHIVED',
          publishedAt: article.publishedAt,
          scheduledPublishAt: article.scheduledPublishAt,
          unpublishAt: article.unpublishAt,
        },
        now,
      ),
  );
}

/**
 * Every referenced media id must exist and every inline image must be part of
 * the news library. Called before an article is stored, so a body can never
 * point at an id that was deleted or never uploaded.
 */
export async function assertMediaReferencesExist(
  mediaIds: readonly (string | null | undefined)[],
): Promise<void> {
  const ids = [...new Set(mediaIds.filter((value): value is string => Boolean(value)))];
  if (ids.length === 0) {
    return;
  }

  const rows = await db.orm.public.NewsMedia.select('id').all();
  const known = new Set(rows.map((row) => String(row.id)));
  const missing = ids.filter((id) => !known.has(id));
  if (missing.length > 0) {
    throw new RuleError(
      'Mindestens ein Bild im Artikel existiert nicht mehr. Bitte entferne es und lade das Bild erneut hoch.',
    );
  }
}
