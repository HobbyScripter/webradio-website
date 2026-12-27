import { NextRequest, NextResponse } from 'next/server';
import type * as DbModule from '@/lib/db';
import { enforceIpRateLimit } from '@/lib/rate-limit-http';
import { trackWebsiteDownload } from '@/lib/download-analytics-service';
import { countryCodeFromHeaders, recordDownloadRequest } from '@/lib/analytics/website';
import { channelFor } from '@/lib/analytics/channel';
import { recordDownloadEvent } from '@/lib/download-tracking';
import { GITHUB_REPOSITORY, getReleases } from '@/lib/github';

async function getDb(): Promise<typeof DbModule.db> {
  const mod = await import('@/lib/db');
  return mod.db;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GITHUB_ASSET_ID_PATTERN = /^\d{1,20}$/;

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

type DownloadTarget = {
  assetRecordId: string | null;
  githubAssetId: bigint;
  releaseTag: string;
  releaseChannel: string;
  fileName: string;
  platform: string | null;
  format: string | null;
  downloadUrl: string;
};

/**
 * Resolves the asset from the website database. When the record is missing
 * (for example before the first download sync) or the database is unreachable,
 * a numeric GitHub asset id is resolved against the live release feed instead,
 * so a visitor can still download. The URL is validated afterwards in every case.
 */
async function resolveTarget(assetId: string): Promise<DownloadTarget | null> {
  try {
    const db = await getDb();
    const asset = UUID_PATTERN.test(assetId)
      ? await db.orm.public.GitHubReleaseAsset.first({ id: assetId })
      : await db.orm.public.GitHubReleaseAsset.first({ githubAssetId: BigInt(assetId) });

    if (asset) {
      return {
        assetRecordId: asset.id,
        githubAssetId: asset.githubAssetId,
        releaseTag: asset.releaseTag,
        releaseChannel: asset.releaseChannel,
        fileName: asset.fileName,
        platform: asset.platform,
        format: asset.format,
        downloadUrl: asset.downloadUrl,
      };
    }
  } catch {
    // Database unavailable: fall through to the live feed for numeric ids.
  }

  if (!GITHUB_ASSET_ID_PATTERN.test(assetId)) {
    return null;
  }

  const numericId = Number(assetId);
  if (!Number.isSafeInteger(numericId)) {
    return null;
  }

  try {
    const { data } = await getReleases();
    for (const release of data) {
      for (const asset of release.assets) {
        if (asset.id === numericId) {
          return {
            assetRecordId: null,
            githubAssetId: BigInt(numericId),
            releaseTag: release.tagName,
            releaseChannel: channelFor(release.tagName, release.isPrerelease),
            fileName: asset.name,
            platform: asset.platform,
            format: asset.format,
            downloadUrl: asset.downloadUrl,
          };
        }
      }
    }
  } catch {
    // GitHub unreachable: nothing to redirect to.
  }

  return null;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ assetId: string }> },
): Promise<NextResponse> {
  // 1. Rate limiting
  const rateLimitResponse = await enforceIpRateLimit(request, 'downloadRequestIp');
  if (rateLimitResponse) {
    return rateLimitResponse;
  }

  const { assetId } = await context.params;
  if (!assetId || typeof assetId !== 'string' || !isValidAssetId(assetId)) {
    return NextResponse.json(
      { error: 'INVALID_ASSET_ID', message: 'Ungültige Asset-ID.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  // 2. Resolve the asset (website database first, live GitHub feed as fallback)
  const target = await resolveTarget(assetId);

  if (!target) {
    return NextResponse.json(
      { error: 'ASSET_NOT_FOUND', message: 'Die angeforderte Datei existiert nicht oder wurde entfernt.' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  // 3. Security check: the destination must be an official WebRadio release asset
  if (!isValidGitHubReleaseDownloadUrl(target.downloadUrl, target.releaseTag, target.fileName)) {
    return NextResponse.json(
      { error: 'INVALID_DOWNLOAD_TARGET', message: 'Download-Ziel ungültig.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  // 4. Track the request. Tracking is best effort: a failure never blocks the
  //    redirect. No client IP is stored; the country comes from hoster headers.
  const countryCode = countryCodeFromHeaders(request.headers);
  const entryPoint = request.nextUrl.searchParams.get('src');
  await Promise.allSettled([
    recordDownloadEvent({
      assetRecordId: target.assetRecordId,
      githubAssetId: target.githubAssetId,
      releaseTag: target.releaseTag,
      releaseChannel: target.releaseChannel,
      fileName: target.fileName,
      platform: target.platform,
      format: target.format,
      headers: request.headers,
      entryPoint,
      countryCode,
    }),
    target.assetRecordId
      ? trackWebsiteDownload(target.assetRecordId, countryCode)
      : Promise.resolve(),
    target.assetRecordId
      ? recordDownloadRequest({
          assetId: target.assetRecordId,
          releaseTag: target.releaseTag,
          channel: target.releaseChannel,
          platform: target.platform,
          fileName: target.fileName,
          referrer: request.headers.get('referer'),
          headers: request.headers,
        })
      : Promise.resolve(),
  ]);

  // 5. Secure redirect (HTTP 307 Temporary Redirect) to GitHub
  return NextResponse.redirect(target.downloadUrl, {
    status: 307,
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
