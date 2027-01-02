import { GITHUB_REPOSITORY } from '@/lib/github';

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const GITHUB_ASSET_ID_PATTERN = /^\d{1,20}$/;

export function isValidAssetId(value: string): boolean {
  return UUID_PATTERN.test(value) || GITHUB_ASSET_ID_PATTERN.test(value);
}

/**
 * Validates that the target URL points strictly at an asset of the official
 * WebRadio repository, release tag and file name. Prevents Open Redirects:
 * no other host, protocol, repository, tag or file is accepted.
 */
export function isValidGitHubReleaseDownloadUrl(
  url: string,
  releaseTag: string,
  fileName: string,
): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'github.com') {
      return false;
    }
    if (parsed.port !== '' || parsed.username !== '' || parsed.password !== '') {
      return false;
    }
    if (!releaseTag || !fileName || releaseTag.includes('/') || fileName.includes('/')) {
      return false;
    }
    const expectedPath = `/${GITHUB_REPOSITORY}/releases/download/${releaseTag}/${fileName}`;
    return decodeURIComponent(parsed.pathname) === expectedPath;
  } catch {
    return false;
  }
}
