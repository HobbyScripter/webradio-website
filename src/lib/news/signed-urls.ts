/**
 * Signed URL generation for Vercel Blob private storage.
 *
 * This module provides functions to generate short-lived signed URLs
 * for private blob access. The signed URLs are used to deliver media
 * to authorized users without exposing the storage credentials.
 */

import { issueSignedToken, presignUrl } from '@vercel/blob';

/**
 * Signed URL options.
 */
export type SignedUrlOptions = {
  /**
   * The pathname of the blob within the store.
   */
  pathname: string;
  /**
   * Access level (always 'private' for our use case).
   */
  access: 'public' | 'private';
  /**
   * Validity duration in seconds (default: 300 = 5 minutes).
   */
  validForSeconds?: number;
  /**
   * Whether to use CDN cache (default: true).
   */
  useCache?: boolean;
};

/**
 * Generate a signed URL for private blob access.
 *
 * @param options - Signed URL options
 * @returns The signed URL
 */
export async function generateSignedUrl(options: SignedUrlOptions): Promise<string> {
  const { pathname, access, validForSeconds = 300, useCache = true } = options;

  // Calculate expiry time
  const validUntil = Date.now() + validForSeconds * 1000;

  // Issue a signed token
  const signedToken = await issueSignedToken({
    pathname,
    operations: ['get'],
    validUntil,
  });

  // Generate the presigned URL
  const { presignedUrl } = await presignUrl(
    {
      delegationToken: signedToken.delegationToken,
      clientSigningToken: signedToken.clientSigningToken,
    },
    {
      operation: 'get',
      pathname,
      access,
      validUntil,
      useCache,
    },
  );

  return presignedUrl;
}

/**
 * Check if a URL is a Vercel Blob signed URL.
 *
 * @param url - The URL to check
 * @returns True if the URL appears to be a Vercel Blob signed URL
 */
export function isVercelBlobSignedUrl(url: string): boolean {
  return url.includes('.blob.vercel-storage.com') && url.includes('vercel-blob-delegation');
}
