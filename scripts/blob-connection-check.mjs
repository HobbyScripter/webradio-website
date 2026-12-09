#!/usr/bin/env node
/**
 * Connection check for the connected Vercel Blob store.
 *
 * It uses only the official `@vercel/blob` SDK, writes under `news-test/` and
 * removes its own object again. No existing news image is read, changed or
 * deleted.
 *
 * Run with the store credentials in `.env.local`:
 *
 *   VERCEL_OIDC_TOKEN=...  +  BLOB_STORE_ID=...   (development, `vercel env pull`)
 *   or BLOB_READ_WRITE_TOKEN=...
 *
 * The script never prints a secret. It prints PASS/FAIL lines and exits 1 when
 * a check fails.
 */
import fs from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';

function loadEnvFile(file) {
  if (!fs.existsSync(file)) {
    return;
  }
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line);
    if (!match) {
      continue;
    }
    const key = match[1];
    let value = match[2].trim();
    if (value.startsWith('"') && value.endsWith('"')) {
      value = value.slice(1, -1);
    }
    // `vercel env pull` writes unreadable secrets as `[SENSITIVE]`.
    if (!value || value === '[SENSITIVE]') {
      continue;
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadEnvFile('.env');
loadEnvFile('.env.local');

const hasReadWriteToken = Boolean(process.env['BLOB_READ_WRITE_TOKEN']?.trim());
const hasOidc =
  Boolean(process.env['VERCEL_OIDC_TOKEN']?.trim()) && Boolean(process.env['BLOB_STORE_ID']?.trim());

if (!hasReadWriteToken && !hasOidc) {
  console.error('Blob-Zugang fehlt.');
  console.error('Setze VERCEL_OIDC_TOKEN + BLOB_STORE_ID oder BLOB_READ_WRITE_TOKEN in .env.local.');
  process.exit(2);
}

const { put, get, del, issueSignedToken, presignUrl } = await import('@vercel/blob');

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const readAll = async (result) => Buffer.from(await new Response(result.stream).arrayBuffer());

const pathname = `news-test/${randomUUID()}.webp`;
const invalidPathname = `news-test/${randomUUID()}-invalid.webp`;

// 32x32 WebP, built without an extra dependency.
function webp() {
  return Buffer.from(
    'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAUAmJQBOgCHwAP7+4AAAAA==',
    'base64',
  );
}

const body = webp();
const expected = sha256(body);
let failed = false;
let created = false;

function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
  if (!ok) {
    failed = true;
  }
}

try {
  const uploaded = await put(pathname, body, {
    access: 'private',
    contentType: 'image/webp',
    addRandomSuffix: false,
  });
  created = true;
  check(
    'private upload',
    uploaded.pathname === pathname && uploaded.url.includes('.blob.vercel-storage.com'),
    'host=blob',
  );

  const anonymous = await fetch(uploaded.url);
  check(
    'unsigned request is blocked',
    anonymous.status === 401 || anonymous.status === 403,
    `status=${anonymous.status}`,
  );

  const object = await get(pathname, { access: 'private' });
  const bytes = object ? await readAll(object) : Buffer.alloc(0);
  check('private read', Boolean(object) && sha256(bytes) === expected, `bytes=${bytes.length}`);

  const validUntil = Date.now() + 120_000;
  const token = await issueSignedToken({ pathname, operations: ['get'], validUntil });
  const signed = await presignUrl(token, {
    operation: 'get',
    pathname,
    access: 'private',
    validUntil,
    useCache: false,
  });
  const signedResponse = await fetch(signed.presignedUrl);
  const signedBytes = Buffer.from(await signedResponse.arrayBuffer());
  check(
    'signed GET URL',
    signedResponse.status === 200 && sha256(signedBytes) === expected,
    `status=${signedResponse.status}`,
  );

  const shortUntil = Date.now() + 5_000;
  const shortToken = await issueSignedToken({ pathname, operations: ['get'], validUntil: shortUntil });
  const shortUrl = await presignUrl(shortToken, {
    operation: 'get',
    pathname,
    access: 'private',
    validUntil: shortUntil,
    // Without this the CDN can answer from cache after the URL expired.
    useCache: false,
  });
  const issuedAt = Date.now();
  const beforeExpiry = await fetch(shortUrl.presignedUrl);
  // Vercel allows a short grace period after `validUntil` (about 15-20 s).
  const waitUntil = issuedAt + 35_000 - Date.now();
  if (waitUntil > 0) {
    await new Promise((resolve) => setTimeout(resolve, waitUntil));
  }
  const afterExpiry = await fetch(shortUrl.presignedUrl);
  check(
    'signed URL expires',
    beforeExpiry.status === 200 && afterExpiry.status === 403,
    `before=${beforeExpiry.status} after=${afterExpiry.status}`,
  );

  await del(pathname);
  created = false;
  check('test object deleted', (await get(pathname, { access: 'private' })) === null);

  try {
    await put(invalidPathname, body, {
      access: 'private',
      token: 'vercel_blob_rw_invalid0000000000000000',
    });
    check('invalid credentials rejected', false, 'unexpected success');
  } catch (error) {
    check('invalid credentials rejected', true, `error=${error?.constructor?.name ?? 'Error'}`);
  }
} catch (error) {
  check('connection', false, `error=${error?.constructor?.name ?? 'Error'}`);
} finally {
  if (created) {
    try {
      await del(pathname);
      console.log('cleanup: test object removed');
    } catch {
      console.log('cleanup: could not remove the test object');
    }
  }
}

process.exit(failed ? 1 : 0);
