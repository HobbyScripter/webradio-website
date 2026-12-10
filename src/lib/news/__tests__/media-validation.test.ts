/**
 * @jest-environment node
 *
 * Upload validation. The bytes are created in memory with sharp, so the test
 * exercises the real decoder and the real re-encoding path.
 */
import sharp from 'sharp';
import {
  MAX_UPLOAD_BYTES,
  MediaValidationError,
  processImageUpload,
  sanitizeFileName,
} from '../media-service';

async function png(width = 200, height = 120): Promise<Uint8Array> {
  const buffer = await sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 20, g: 120, b: 200 },
    },
  })
    .png()
    .toBuffer();
  return new Uint8Array(buffer);
}

async function jpeg(width = 200, height = 120): Promise<Uint8Array> {
  const buffer = await sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 200, g: 120, b: 20 },
    },
  })
    .jpeg()
    .toBuffer();
  return new Uint8Array(buffer);
}

async function webp(width = 200, height = 120): Promise<Uint8Array> {
  const buffer = await sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 20, g: 200, b: 120 },
    },
  })
    .webp()
    .toBuffer();
  return new Uint8Array(buffer);
}

describe('processImageUpload', () => {
  it('accepts a PNG and re-encodes it as WebP', async () => {
    const result = await processImageUpload({ bytes: await png(200, 120) });
    expect(result.mimeType).toBe('image/webp');
    expect(result.extension).toBe('webp');
    expect(result.width).toBe(200);
    expect(result.height).toBe(120);
    expect(result.checksum).toMatch(/^[0-9a-f]{64}$/);

    const metadata = await sharp(result.bytes).metadata();
    expect(metadata.format).toBe('webp');
  });

  it('accepts a JPEG', async () => {
    const result = await processImageUpload({ bytes: await jpeg() });
    expect(result.width).toBe(200);
  });

  it('accepts a WebP', async () => {
    const result = await processImageUpload({ bytes: await webp() });
    expect(result.width).toBe(200);
  });

  it('drops metadata from the stored file', async () => {
    const withExif = await sharp({
      create: { width: 200, height: 120, channels: 3, background: '#123456' },
    })
      .jpeg()
      .withMetadata({ exif: { IFD0: { Copyright: 'secret' } } })
      .toBuffer();

    const result = await processImageUpload({ bytes: new Uint8Array(withExif) });
    const metadata = await sharp(result.bytes).metadata();
    expect(metadata.exif).toBeUndefined();
  });

  it('limits the stored width to 2560 pixels', async () => {
    const wide = await sharp({
      create: { width: 4000, height: 1000, channels: 3, background: '#abcdef' },
    })
      .png()
      .toBuffer();
    const result = await processImageUpload({ bytes: new Uint8Array(wide) });
    expect(result.width).toBe(2560);
    expect(result.height).toBe(640);
  });

  it('rejects a text file with an image name', async () => {
    const bytes = new TextEncoder().encode('not an image at all');
    await expect(processImageUpload({ bytes })).rejects.toBeInstanceOf(MediaValidationError);
  });

  it('rejects an SVG', async () => {
    const svg = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    );
    await expect(processImageUpload({ bytes: svg })).rejects.toThrow(/JPEG/);
  });

  it('rejects an empty file', async () => {
    await expect(processImageUpload({ bytes: new Uint8Array() })).rejects.toThrow(/leer/);
  });

  it('rejects a file above the size limit before decoding it', async () => {
    const oversized = new Uint8Array(MAX_UPLOAD_BYTES + 1);
    oversized.set([0xff, 0xd8, 0xff], 0);
    await expect(processImageUpload({ bytes: oversized })).rejects.toMatchObject({
      statusCode: 413,
    });
  });

  it('rejects an image that is too small', async () => {
    await expect(processImageUpload({ bytes: await png(16, 16) })).rejects.toThrow(/zu klein/);
  });

  it('rejects a truncated PNG', async () => {
    const full = await png();
    const truncated = full.slice(0, 40);
    await expect(processImageUpload({ bytes: truncated })).rejects.toBeInstanceOf(
      MediaValidationError,
    );
  });
});

describe('sanitizeFileName', () => {
  it('removes directories and control characters', () => {
    expect(sanitizeFileName('C:\\Users\\me\\Bild.png')).toBe('Bild.png');
    expect(sanitizeFileName('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFileName('a\u0000b.png')).toBe('ab.png');
  });

  it('falls back to a neutral name', () => {
    expect(sanitizeFileName('')).toBe('bild');
    expect(sanitizeFileName('   ')).toBe('bild');
  });

  it('limits the length', () => {
    expect(sanitizeFileName('x'.repeat(400)).length).toBe(120);
  });
});
