/**
 * Download event tracking (privacy-preserving and data-minimized).
 *
 * One row per tracked call to the website download endpoint. Only product and
 * entry-point dimensions are stored: which release asset was requested, in
 * which channel/format/platform, and from which allowlisted entry point.
 *
 * Deliberately NOT stored in this per-request table:
 *   - IP address, cookies, user id or any other identifier,
 *   - full or parsed user agent, browser name, browser version, operating
 *     system or device class,
 *   - referrer hostname or country (those exist only as coarser daily
 *     aggregates in `WebsiteDownloadRequestDaily` / `WebsiteDownloadStat`).
 *
 * DNT/GPC, bots and prefetches are filtered before this function is called;
 * the download redirect still works for those visitors.
 *
 * The website can only observe the download *request* and the redirect. GitHub
 * serves the file itself, so a completed transfer can not be confirmed here.
 */
import 'temporal-polyfill/global';
import type * as DbModule from './db';

async function getDb(): Promise<typeof DbModule.db> {
  const mod = await import('./db');
  return mod.db;
}

export const UNKNOWN = 'unknown';

/** Entry points the download page may pass as `?src=`. Anything else is unknown. */
export const DOWNLOAD_ENTRY_POINTS = [
  'releases',
  'home',
  'download-button',
  'release-card',
] as const;

export type DownloadEntryPoint = (typeof DOWNLOAD_ENTRY_POINTS)[number];

export function sanitizeEntryPoint(raw: string | null | undefined): DownloadEntryPoint | 'unknown' {
  if (!raw) return UNKNOWN;
  const value = raw.trim().toLowerCase().slice(0, 40);
  return (DOWNLOAD_ENTRY_POINTS as readonly string[]).includes(value)
    ? (value as DownloadEntryPoint)
    : UNKNOWN;
}

const MAX_FIELD_LENGTH = 60;

function clean(value: string | null | undefined): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed.slice(0, MAX_FIELD_LENGTH) : UNKNOWN;
}

export type DownloadEventInput = {
  assetRecordId: string | null;
  githubAssetId: bigint | number;
  releaseTag: string;
  releaseChannel: string;
  fileName: string;
  platform: string | null;
  format: string | null;
  entryPoint?: string | null;
  now?: Date;
};

/**
 * Persists one download event. Throws on database failure; the caller must
 * treat tracking as best effort so the download itself is never blocked.
 */
export async function recordDownloadEvent(input: DownloadEventInput): Promise<void> {
  const db = await getDb();

  await db.orm.public.DownloadEvent.create({
    occurredAt: Temporal.Instant.from((input.now ?? new Date()).toISOString()),
    releaseTag: clean(input.releaseTag),
    releaseChannel: clean(input.releaseChannel),
    githubAssetId: BigInt(input.githubAssetId),
    assetId: (input.assetRecordId ?? '').slice(0, 100),
    fileName: clean(input.fileName),
    platform: clean(input.platform ?? undefined),
    format: clean(input.format ?? undefined),
    entrySource: 'website',
    entryPoint: sanitizeEntryPoint(input.entryPoint),
  });
}
