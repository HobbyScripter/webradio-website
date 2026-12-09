/**
 * @jest-environment node
 *
 * Unit tests for signed URL generation. The node environment matches the
 * route that calls it and can load the `@vercel/blob` package.
 */

// The global `jest` object is used here on purpose: a factory that closes over
// the `jest` import from `@jest/globals` fails to load in this setup.
import { describe, it, expect, beforeEach } from '@jest/globals';

jest.mock('@vercel/blob', () => ({
  issueSignedToken: jest.fn(),
  presignUrl: jest.fn(),
}));

import { issueSignedToken, presignUrl } from '@vercel/blob';
import { generateSignedUrl, isVercelBlobSignedUrl } from '../signed-urls';

/**
 * The SDK functions are replaced by `jest.fn()`. Their own return types are
 * narrower than the fake values used here, so the mocks get a loose type.
 */
type AsyncMock = {
  mockResolvedValue: (value: unknown) => void;
  mock: { calls: unknown[][] };
};

const issueSignedTokenMock = issueSignedToken as unknown as AsyncMock;
const presignUrlMock = presignUrl as unknown as AsyncMock;

describe('signed-urls', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('generateSignedUrl', () => {
    it('should generate a signed URL with default options', async () => {
      const mockSignedToken = {
        delegationToken: 'mock-delegation-token',
        clientSigningToken: 'mock-client-signing-token',
        validUntil: Date.now() + 300000,
      };

      const mockPresignedUrl = {
        presignedUrl: 'https://mock-store.blob.vercel-storage.com/news/image.webp?token=abc',
      };

      issueSignedTokenMock.mockResolvedValue(mockSignedToken);
      presignUrlMock.mockResolvedValue(mockPresignedUrl);

      const url = await generateSignedUrl({
        pathname: 'news/image.webp',
        access: 'private',
      });

      expect(url).toBe(mockPresignedUrl.presignedUrl);
      expect(issueSignedToken).toHaveBeenCalledWith({
        pathname: 'news/image.webp',
        operations: ['get'],
        validUntil: expect.any(Number),
      });
      expect(presignUrl).toHaveBeenCalledWith(
        {
          delegationToken: mockSignedToken.delegationToken,
          clientSigningToken: mockSignedToken.clientSigningToken,
        },
        {
          operation: 'get',
          pathname: 'news/image.webp',
          access: 'private',
          validUntil: expect.any(Number),
          useCache: true,
        },
      );
    });

    it('should use custom validity duration', async () => {
      const mockSignedToken = {
        delegationToken: 'mock-delegation-token',
        clientSigningToken: 'mock-client-signing-token',
        validUntil: Date.now() + 600000,
      };

      const mockPresignedUrl = {
        presignedUrl: 'https://mock-store.blob.vercel-storage.com/news/image.webp?token=abc',
      };

      issueSignedTokenMock.mockResolvedValue(mockSignedToken);
      presignUrlMock.mockResolvedValue(mockPresignedUrl);

      await generateSignedUrl({
        pathname: 'news/image.webp',
        access: 'private',
        validForSeconds: 600,
      });

      const firstCall = issueSignedTokenMock.mock.calls[0]![0] as { validUntil: number };
      const expectedValidUntil = Date.now() + 600000;
      expect(firstCall.validUntil).toBeGreaterThan(expectedValidUntil - 1000);
      expect(firstCall.validUntil).toBeLessThan(expectedValidUntil + 1000);
    });

    it('should respect useCache option', async () => {
      const mockSignedToken = {
        delegationToken: 'mock-delegation-token',
        clientSigningToken: 'mock-client-signing-token',
        validUntil: Date.now() + 300000,
      };

      const mockPresignedUrl = {
        presignedUrl: 'https://mock-store.blob.vercel-storage.com/news/image.webp?token=abc',
      };

      issueSignedTokenMock.mockResolvedValue(mockSignedToken);
      presignUrlMock.mockResolvedValue(mockPresignedUrl);

      await generateSignedUrl({
        pathname: 'news/image.webp',
        access: 'private',
        useCache: false,
      });

      expect(presignUrl).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({
          useCache: false,
        }),
      );
    });
  });

  describe('isVercelBlobSignedUrl', () => {
    it('should return true for Vercel Blob signed URLs', () => {
      const url = 'https://store.blob.vercel-storage.com/news/image.webp?vercel-blob-delegation=abc';
      expect(isVercelBlobSignedUrl(url)).toBe(true);
    });

    it('should return false for non-Vercel Blob URLs', () => {
      const url = 'https://example.com/image.jpg';
      expect(isVercelBlobSignedUrl(url)).toBe(false);
    });

    it('should return false for Vercel Blob URLs without delegation token', () => {
      const url = 'https://store.blob.vercel-storage.com/news/image.webp';
      expect(isVercelBlobSignedUrl(url)).toBe(false);
    });

    it('should return false for URLs with delegation but not Vercel Blob', () => {
      const url = 'https://example.com/image.jpg?vercel-blob-delegation=abc';
      expect(isVercelBlobSignedUrl(url)).toBe(false);
    });
  });
});
