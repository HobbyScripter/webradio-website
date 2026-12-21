/**
 * @jest-environment node
 *
 * REAL database and REAL local filesystem. Verifies that the news storage
 * limit is enforced, that a rejected upload writes nothing, that deleting an
 * image frees space again, and that two parallel uploads cannot both pass.
 *
 * Runs through `npm run test:integration` against the disposable `_test`
 * database. Every row, user and file is created and removed here.
 */
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { registerUser } from '../auth-service';
import { db } from '../db';
import {
  createNewsMedia,
  deleteNewsMedia,
  processImageUpload,
} from '../news/media-service';
import {
  evaluateUpload,
  readStorageLimitBytes,
  readStorageUsage,
} from '../news/quota';

const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const PASSWORD = 'QuotaIntegration2026!';

const ENV_KEYS = [
  'STORAGE_PROVIDER',
  'NEWS_MEDIA_DIR',
  'NEWS_MEDIA_STORAGE_LIMIT_BYTES',
  'NEWS_MEDIA_STORAGE_LIMIT_MB',
] as const;

const savedEnv = new Map<string, string | undefined>();
const mediaIds: string[] = [];
let userId = '';
let root = '';

async function png(width: number, height: number, color: { r: number; g: number; b: number }) {
  return new Uint8Array(
    await sharp({
      create: { width, height, channels: 3, background: color },
    })
      .png()
      .toBuffer(),
  );
}

async function upload(bytes: Uint8Array) {
  const media = await createNewsMedia({
    actorId: userId,
    fileName: 'quota-test.png',
    bytes,
    declaredType: 'image/png',
  });
  mediaIds.push(media.id);
  return media;
}

async function countFiles(dir: string): Promise<number> {
  try {
    const entries = await readdir(dir, { withFileTypes: true, recursive: true });
    return entries.filter((entry) => entry.isFile()).length;
  } catch {
    return 0;
  }
}

function setLimit(bytes: number) {
  process.env['NEWS_MEDIA_STORAGE_LIMIT_BYTES'] = String(bytes);
  delete process.env['NEWS_MEDIA_STORAGE_LIMIT_MB'];
}

beforeAll(async () => {
  for (const key of ENV_KEYS) {
    savedEnv.set(key, process.env[key]);
  }
  root = await mkdtemp(path.join(tmpdir(), 'news-quota-'));
  process.env['STORAGE_PROVIDER'] = 'local';
  process.env['NEWS_MEDIA_DIR'] = root;

  const user = await registerUser({
    acceptedTerms: true,
    acceptedPrivacy: true,
    email: `quota_${RUN}@webradio.test`,
    password: PASSWORD,
    confirmPassword: PASSWORD,
    name: 'Quota Admin',
  });
  userId = user.id;
  await db.orm.public.User.where({ id: userId }).update({
    role: 'ADMIN',
    emailVerified: Temporal.Now.instant(),
  });
});

afterAll(async () => {
  for (const id of mediaIds) {
    await db.orm.public.NewsMedia.where({ id }).delete().catch(() => undefined);
  }
  if (userId) {
    await db.orm.public.User.where({ id: userId }).delete().catch(() => undefined);
  }
  for (const [key, value] of savedEnv) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  if (root) {
    await rm(root, { recursive: true, force: true });
  }
  await db.close();
});

describe('news storage quota enforcement', () => {
  it('refuses an upload when the limit is already reached and writes nothing', async () => {
    const image = await png(320, 240, { r: 120, g: 30, b: 40 });
    const size = (await processImageUpload({ bytes: image })).bytes.byteLength;
    const used = await readStorageUsage();
    setLimit(used);

    const filesBefore = await countFiles(root);
    await expect(upload(image)).rejects.toMatchObject({
      code: 'MEDIA_STORAGE_QUOTA_EXCEEDED',
      statusCode: 507,
    });

    expect(await readStorageUsage()).toBe(used);
    expect(await countFiles(root)).toBe(filesBefore);
    expect(evaluateUpload(used, size, used).allowed).toBe(false);
  });

  it('accepts an upload that fits, then refuses the next one until space is freed', async () => {
    const image = await png(400, 300, { r: 20, g: 90, b: 60 });
    const size = (await processImageUpload({ bytes: image })).bytes.byteLength;
    const used = await readStorageUsage();
    setLimit(used + size);

    const created = await upload(image);
    expect(created.byteSize).toBe(size);
    expect(await readStorageUsage()).toBe(used + size);

    await expect(upload(image)).rejects.toMatchObject({
      code: 'MEDIA_STORAGE_QUOTA_EXCEEDED',
    });

    // Deleting an unused image frees space; nothing else is removed.
    await deleteNewsMedia(created.id);
    mediaIds.splice(mediaIds.indexOf(created.id), 1);
    expect(await readStorageUsage()).toBe(used);

    const again = await upload(image);
    expect(again.byteSize).toBe(size);
  });

  it('lets only one of two parallel uploads through when both do not fit', async () => {
    const imageA = await png(300, 200, { r: 200, g: 10, b: 10 });
    const imageB = await png(520, 340, { r: 10, g: 10, b: 200 });
    const sizeA = (await processImageUpload({ bytes: imageA })).bytes.byteLength;
    const sizeB = (await processImageUpload({ bytes: imageB })).bytes.byteLength;
    const used = await readStorageUsage();

    // Each image fits alone, both together do not.
    setLimit(used + Math.max(sizeA, sizeB));
    const limit = readStorageLimitBytes();
    expect(sizeA + sizeB).toBeGreaterThan(limit - used);

    const filesBefore = await countFiles(root);
    const results = await Promise.allSettled([upload(imageA), upload(imageB)]);

    const accepted = results.filter(
      (result) => result.status === 'fulfilled',
    ) as PromiseFulfilledResult<Awaited<ReturnType<typeof upload>>>[];
    const rejected = results.filter((result) => result.status === 'rejected');
    expect(accepted).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
      code: 'MEDIA_STORAGE_QUOTA_EXCEEDED',
    });

    const after = await readStorageUsage();
    expect(after).toBeLessThanOrEqual(limit);
    expect(after).toBe(used + accepted[0]!.value.byteSize);
    expect(await countFiles(root)).toBe(filesBefore + 1);
  });
});
