/**
 * @jest-environment node
 *
 * REAL S3-compatible object storage for news images.
 *
 * This suite talks to an actual S3 endpoint (AWS S3, Cloudflare R2, MinIO,
 * s3rver) — nothing about the storage is mocked. It is opt-in because it needs
 * a bucket and credentials:
 *
 *   S3_TEST_ENDPOINT=http://127.0.0.1:9123
 *   S3_TEST_ACCESS_KEY=S3RVER
 *   S3_TEST_SECRET_KEY=S3RVER
 *   S3_TEST_BUCKET=news-media-test        (optional, default below)
 *   S3_TEST_REGION=us-east-1              (optional, default `auto`)
 *
 * Without `S3_TEST_ENDPOINT` the suite is skipped, so the normal
 * `npm run test:integration` stays runnable without a bucket.
 *
 * Covered: upload, WebP conversion, metadata removal, download, access control
 * for images of non-public articles, rejected files and delete protection.
 */
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { db } from '../db';
import { registerUser } from '../auth-service';
import { awsV4Sign } from '../news/storage';
import {
  createNewsMedia,
  deleteNewsMedia,
  getNewsMedia,
  isNewsMediaPublic,
  processImageUpload,
  readNewsMediaObject,
} from '../news/media-service';
import { createNews, deleteNews, transitionNews } from '../news-service';

const ENDPOINT = process.env['S3_TEST_ENDPOINT']?.trim();
const ACCESS_KEY = process.env['S3_TEST_ACCESS_KEY']?.trim();
const SECRET_KEY = process.env['S3_TEST_SECRET_KEY']?.trim();
const BUCKET = process.env['S3_TEST_BUCKET']?.trim() || 'news-media-test';
const REGION = process.env['S3_TEST_REGION']?.trim() || 'auto';

const enabled = Boolean(ENDPOINT && ACCESS_KEY && SECRET_KEY);
const describeS3 = enabled ? describe : describe.skip;

const SAVED_ENV = {
  STORAGE_PROVIDER: process.env['STORAGE_PROVIDER'],
  STORAGE_ENDPOINT: process.env['STORAGE_ENDPOINT'],
  STORAGE_ACCESS_KEY: process.env['STORAGE_ACCESS_KEY'],
  STORAGE_SECRET_KEY: process.env['STORAGE_SECRET_KEY'],
  STORAGE_BUCKET: process.env['STORAGE_BUCKET'],
  STORAGE_REGION: process.env['STORAGE_REGION'],
};

const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const PASSWORD = 'NewsStorage2026!';
const SLUG = `storage-${RUN}`;

let adminId = '';
let articleId = '';
let coverId = '';
let inlineId = '';
const mediaIds: string[] = [];

function sha256Hex(body: Uint8Array): string {
  return createHash('sha256').update(body).digest('hex');
}

/**
 * Creates the test bucket with a real signed request. The application never
 * creates buckets, so the test brings its own; an already existing bucket is
 * fine (`200`).
 */
async function createBucket(): Promise<void> {
  const url = `${ENDPOINT}/${BUCKET}`;
  const payloadHash = sha256Hex(new Uint8Array());
  const signed = awsV4Sign({
    method: 'PUT',
    url,
    headers: {},
    payloadHash,
    accessKeyId: ACCESS_KEY!,
    secretAccessKey: SECRET_KEY!,
    region: REGION,
  });

  const response = await fetch(url, {
    method: 'PUT',
    headers: {
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': signed.amzDate,
      authorization: signed.authorization,
    },
  });

  if (!response.ok && response.status !== 409) {
    throw new Error(`Could not create test bucket ${BUCKET}: HTTP ${response.status}`);
  }
}

/** A JPEG with EXIF, so metadata removal can be observed. */
async function jpegWithExif(): Promise<Uint8Array> {
  const buffer = await sharp({
    create: { width: 800, height: 600, channels: 3, background: { r: 40, g: 90, b: 160 } },
  })
    .jpeg({ quality: 90 })
    .withMetadata()
    .toBuffer();
  return new Uint8Array(buffer);
}

function fixedArray(value: number, length: number): Uint8Array {
  return new Uint8Array(length).fill(value);
}

beforeAll(async () => {
  if (!enabled) return;

  // The app may default to Vercel Blob; this suite tests the S3 driver.
  process.env['STORAGE_PROVIDER'] = 's3';
  process.env['STORAGE_ENDPOINT'] = ENDPOINT;
  process.env['STORAGE_ACCESS_KEY'] = ACCESS_KEY;
  process.env['STORAGE_SECRET_KEY'] = SECRET_KEY;
  process.env['STORAGE_BUCKET'] = BUCKET;
  process.env['STORAGE_REGION'] = REGION;

  await createBucket();

  const user = await registerUser({
    acceptedTerms: true,
    acceptedPrivacy: true,
    email: `news_storage_${RUN}@webradio.test`,
    password: PASSWORD,
    confirmPassword: PASSWORD,
    name: 'News Storage',
  });
  adminId = user.id;
  await db.orm.public.User.where({ id: adminId }).update({
    role: 'ADMIN',
    emailVerified: Temporal.Now.instant(),
  });
});

afterAll(async () => {
  if (!enabled) {
    await db.close();
    return;
  }

  if (articleId) {
    await db.orm.public.News.where({ id: articleId }).delete().catch(() => undefined);
  }
  for (const id of mediaIds) {
    await db.orm.public.NewsMedia.where({ id }).delete().catch(() => undefined);
  }
  if (adminId) {
    await db.orm.public.User.where({ id: adminId }).delete().catch(() => undefined);
  }

  for (const [key, value] of Object.entries(SAVED_ENV)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  await db.close();
});

describeS3('S3-compatible media storage', () => {
  it('uploads a JPEG, stores WebP and keeps the bytes retrievable', async () => {
    const source = await jpegWithExif();
    const sourceMetadata = await sharp(source).metadata();
    expect(sourceMetadata.exif).toBeDefined();

    const media = await createNewsMedia({
      actorId: adminId,
      fileName: '../../.\\Bild mit Ümlauten.JPG',
      bytes: source,
      declaredType: 'image/jpeg',
      altText: 'Ein Testbild',
    });
    coverId = media.id;
    mediaIds.push(media.id);

    expect(media.mimeType).toBe('image/webp');
    expect(media.byteSize).toBeGreaterThan(0);
    expect(media.width).toBe(800);
    expect(media.height).toBe(600);
    // Path separators and control characters never reach the stored name.
    expect(media.fileName).toBe('Bild mit Ümlauten.JPG');

    const row = (await db.orm.public.NewsMedia.first({ id: media.id })) as {
      storageKey: string;
    } | null;
    expect(row?.storageKey).toMatch(
      /^news\/\d{4}\/\d{2}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/,
    );

    const stored = await readNewsMediaObject(media.id);
    expect(stored).not.toBeNull();
    expect(stored!.mimeType).toBe('image/webp');
    expect(stored!.body.byteLength).toBe(media.byteSize);

    // Real WebP container, and every EXIF/GPS/ICC block is gone.
    const bytes = Buffer.from(stored!.body);
    expect(bytes.subarray(0, 4).toString('latin1')).toBe('RIFF');
    expect(bytes.subarray(8, 12).toString('latin1')).toBe('WEBP');
    const output = await sharp(stored!.body).metadata();
    expect(output.format).toBe('webp');
    expect(output.exif).toBeUndefined();
    expect(output.icc).toBeUndefined();
  });

  it('rejects files that are not supported images', async () => {
    await expect(
      createNewsMedia({
        actorId: adminId,
        fileName: 'notiz.txt',
        bytes: new TextEncoder().encode('Das ist kein Bild.'),
      }),
    ).rejects.toMatchObject({ code: 'MEDIA_UNSUPPORTED_TYPE' });

    const svg = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    );
    await expect(
      createNewsMedia({ actorId: adminId, fileName: 'bild.svg', bytes: svg }),
    ).rejects.toMatchObject({ code: 'MEDIA_UNSUPPORTED_TYPE' });

    // Correct JPEG signature, but the data is broken: sharp must fail.
    await expect(
      createNewsMedia({
        actorId: adminId,
        fileName: 'defekt.jpg',
        bytes: fixedArray(0xff, 4096),
      }),
    ).rejects.toBeDefined();

    await expect(
      createNewsMedia({ actorId: adminId, fileName: 'leer.jpg', bytes: new Uint8Array() }),
    ).rejects.toMatchObject({ code: 'MEDIA_INVALID' });
  });

  it('refuses an image that is too small', async () => {
    const tiny = await sharp({
      create: { width: 16, height: 16, channels: 3, background: { r: 0, g: 0, b: 0 } },
    })
      .png()
      .toBuffer();
    await expect(processImageUpload({ bytes: new Uint8Array(tiny) })).rejects.toBeDefined();
  });

  it('keeps the image of a draft private and hides it after archiving', async () => {
    const inlineSource = await jpegWithExif();
    const inline = await createNewsMedia({
      actorId: adminId,
      fileName: 'inline.jpg',
      bytes: inlineSource,
      altText: 'Bild im Text',
    });
    inlineId = inline.id;
    mediaIds.push(inline.id);

    const article = await createNews({
      actorId: adminId,
      raw: {
        slug: SLUG,
        title: 'Artikel mit Bildern',
        summary: 'Test',
        content: `Einleitung.\n\n![Inline](media:${inline.id} "Bildunterschrift")\n\nEnde.`,
        contentFormat: 'MARKDOWN',
        coverImageId: coverId,
        coverImageAlt: 'Titelbild',
        coverAlignment: 'WIDE',
        publish: { publishMode: 'draft' },
      },
    });
    articleId = article.id;

    expect(await isNewsMediaPublic(coverId)).toBe(false);
    expect(await isNewsMediaPublic(inlineId)).toBe(false);

    await transitionNews({ actorId: adminId, newsId: article.id, raw: { action: 'submit' } });
    await transitionNews({ actorId: adminId, newsId: article.id, raw: { action: 'approve' } });
    await transitionNews({ actorId: adminId, newsId: article.id, raw: { action: 'publish' } });
    expect(await isNewsMediaPublic(coverId)).toBe(true);
    expect(await isNewsMediaPublic(inlineId)).toBe(true);

    await transitionNews({ actorId: adminId, newsId: article.id, raw: { action: 'archive' } });
    expect(await isNewsMediaPublic(coverId)).toBe(false);
    expect(await isNewsMediaPublic(inlineId)).toBe(false);
  });

  it('does not delete an image that a stored article uses', async () => {
    await expect(deleteNewsMedia(coverId)).rejects.toMatchObject({ code: 'MEDIA_IN_USE' });
    await expect(deleteNewsMedia(inlineId)).rejects.toMatchObject({ code: 'MEDIA_IN_USE' });

    const usage = (await getNewsMedia(coverId))?.usage ?? [];
    expect(usage.map((entry) => entry.id)).toContain(articleId);
  });

  it('removes the stored object after the article and the image are deleted', async () => {
    await deleteNews({ actorId: adminId, newsId: articleId });
    articleId = '';

    await deleteNewsMedia(inlineId);
    expect(await readNewsMediaObject(inlineId)).toBeNull();
    expect(await getNewsMedia(inlineId)).toBeNull();

    await deleteNewsMedia(coverId);
    expect(await readNewsMediaObject(coverId)).toBeNull();
    expect(await getNewsMedia(coverId)).toBeNull();
  });
});
