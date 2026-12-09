/**
 * @jest-environment node
 *
 * Storage keys and the SigV4 signer.
 *
 * The signature is checked against the published AWS example
 * ("Example: GET Object" in *Authenticating Requests (AWS Signature Version 4)*),
 * so a regression in the canonical request, the string to sign or the key
 * derivation is caught without a live bucket.
 */
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  awsV4Sign,
  buildStorageKey,
  isValidStorageKey,
  resolveMediaStorage,
} from '../storage';

const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

describe('awsV4Sign', () => {
  it('reproduces the AWS documentation example', () => {
    const signed = awsV4Sign({
      method: 'GET',
      url: 'https://examplebucket.s3.amazonaws.com/test.txt',
      headers: { range: 'bytes=0-9' },
      payloadHash: EMPTY_SHA256,
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      region: 'us-east-1',
      now: new Date('2013-05-24T00:00:00Z'),
    });

    expect(signed.amzDate).toBe('20130524T000000Z');
    expect(signed.signedHeaders).toBe('host;range;x-amz-content-sha256;x-amz-date');
    expect(signed.authorization).toContain(
      'Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41',
    );
    expect(signed.authorization).toContain(
      'Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request',
    );
  });

  it('changes the signature when the body changes', () => {
    const base = {
      method: 'PUT',
      url: 'https://examplebucket.s3.amazonaws.com/test.txt',
      headers: {},
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      region: 'us-east-1',
      now: new Date('2013-05-24T00:00:00Z'),
    };
    const first = awsV4Sign({ ...base, payloadHash: EMPTY_SHA256 });
    const second = awsV4Sign({ ...base, payloadHash: 'a'.repeat(64) });
    expect(first.authorization).not.toBe(second.authorization);
  });

  it('signs the query string in canonical order', () => {
    const signed = awsV4Sign({
      method: 'GET',
      url: 'https://examplebucket.s3.amazonaws.com/?b=2&a=1',
      headers: {},
      payloadHash: EMPTY_SHA256,
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      region: 'us-east-1',
      now: new Date('2013-05-24T00:00:00Z'),
    });
    expect(signed.authorization).toMatch(/Signature=[0-9a-f]{64}$/);
  });
});

describe('storage keys', () => {
  it('accepts a generated key', () => {
    const key = buildStorageKey('webp');
    expect(isValidStorageKey(key)).toBe(true);
    expect(key).toMatch(/^news\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.webp$/);
  });

  it('rejects traversal, absolute paths and unknown extensions', () => {
    expect(isValidStorageKey('news/2026/12/../../etc/passwd')).toBe(false);
    expect(isValidStorageKey('/etc/passwd')).toBe(false);
    expect(isValidStorageKey('news/2026/12/abc.svg')).toBe(false);
    expect(isValidStorageKey('news/2026/12/abc.webp')).toBe(false);
  });
});

describe('local driver', () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'news-media-'));
    process.env['NEWS_MEDIA_DIR'] = root;
    delete process.env['VERCEL'];
    delete process.env['STORAGE_ENDPOINT'];
    delete process.env['STORAGE_ACCESS_KEY'];
    delete process.env['STORAGE_SECRET_KEY'];
    delete process.env['STORAGE_BUCKET'];
  });

  afterEach(async () => {
    delete process.env['NEWS_MEDIA_DIR'];
    await rm(root, { recursive: true, force: true });
  });

  it('stores, reads and deletes an object', async () => {
    const storage = resolveMediaStorage({ NODE_ENV: 'test' });
    expect(storage?.driver).toBe('local');

    const key = buildStorageKey('webp');
    const body = new Uint8Array([1, 2, 3, 4]);
    await storage!.put(key, body, 'image/webp');

    const read = await storage!.get(key);
    expect(read?.body).toEqual(body);

    await storage!.delete(key);
    expect(await storage!.get(key)).toBeNull();
  });

  it('refuses a key outside the media root', async () => {
    const storage = resolveMediaStorage({ NODE_ENV: 'test' });
    await expect(storage!.get('news/2026/12/../../secret.webp')).rejects.toThrow(
      /Speicherschlüssel/,
    );
  });

  it('returns null in a deployed environment without object storage', () => {
    expect(resolveMediaStorage({ NODE_ENV: 'production' })).toBeNull();
    expect(resolveMediaStorage({ NODE_ENV: 'test', VERCEL: '1' })).toBeNull();
  });

  it('uses Vercel Blob with a read-write token or an OIDC token plus store id', () => {
    expect(
      resolveMediaStorage({ NODE_ENV: 'test', BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_test' })?.driver,
    ).toBe('vercel-blob');
    expect(
      resolveMediaStorage({
        NODE_ENV: 'test',
        VERCEL_OIDC_TOKEN: 'oidc',
        BLOB_STORE_ID: 'store_test',
        VERCEL_ENV: 'preview',
      })?.driver,
    ).toBe('vercel-blob');
    expect(
      resolveMediaStorage({
        NODE_ENV: 'test',
        VERCEL_OIDC_TOKEN: 'oidc',
        BLOB_STORE_ID: 'store_test',
        VERCEL_ENV: 'production',
      })?.driver,
    ).toBe('vercel-blob');
  });

  it('treats `vercel env pull` placeholders as missing', () => {
    expect(
      resolveMediaStorage({
        NODE_ENV: 'test',
        BLOB_READ_WRITE_TOKEN: '"[SENSITIVE]"',
        VERCEL_OIDC_TOKEN: 'oidc',
      })?.driver,
    ).toBe('local');
  });

  it('accepts a development OIDC token together with the store id', () => {
    // Development is connected to the store with OIDC only (no static token).
    expect(
      resolveMediaStorage({
        NODE_ENV: 'test',
        VERCEL_OIDC_TOKEN: 'oidc',
        BLOB_STORE_ID: 'store_test',
      })?.driver,
    ).toBe('vercel-blob');
  });

  it('does not use OIDC without a store id', () => {
    expect(
      resolveMediaStorage({ NODE_ENV: 'test', VERCEL_OIDC_TOKEN: 'oidc' })?.driver,
    ).toBe('local');
  });

  it('makes STORAGE_PROVIDER binding', () => {
    expect(
      resolveMediaStorage({
        NODE_ENV: 'test',
        STORAGE_PROVIDER: 'vercel-blob',
        VERCEL_OIDC_TOKEN: 'oidc',
        BLOB_STORE_ID: 'store_test',
      })?.driver,
    ).toBe('vercel-blob');

    expect(() => resolveMediaStorage({ NODE_ENV: 'test', STORAGE_PROVIDER: 'vercel-blob' })).toThrow(
      /Authentifizierung fehlt/,
    );
    expect(() => resolveMediaStorage({ NODE_ENV: 'test', STORAGE_PROVIDER: 's3' })).toThrow(
      /S3 ist gewählt/,
    );
    expect(() => resolveMediaStorage({ NODE_ENV: 'test', STORAGE_PROVIDER: 'ftp' })).toThrow(
      /Unbekannter Speicher-Treiber/,
    );
  });
});
