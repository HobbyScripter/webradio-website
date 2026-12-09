/**
 * Storage quota for news images.
 *
 * The limit is **enforced**, not only logged:
 *
 *   - the current usage is the sum of `NewsMedia.byteSize` in the database,
 *   - an upload is refused before any byte is written when it would cross the
 *     limit,
 *   - the check and the insert run in one transaction with a PostgreSQL
 *     advisory lock, so two parallel uploads cannot both pass,
 *   - nothing is ever deleted automatically to make room.
 *
 * Configuration:
 *
 *   - `NEWS_MEDIA_STORAGE_LIMIT_BYTES` — exact limit in bytes (wins),
 *   - `NEWS_MEDIA_STORAGE_LIMIT_MB` — limit in megabytes,
 *   - default: 700 MB, ceiling: 1 GB (the Hobby plan's included storage).
 *
 * An invalid value falls back to the default. A value above the ceiling is
 * clamped down, so a typo can never raise the limit above the paid plan.
 *
 * Operations and transfer are not blocked here. Blocking reads would take
 * published articles offline. Their reference values are kept in
 * `docs/NEWS_MEDIA_AND_SCHEDULING.md` so the operator can watch them.
 */
import { AuthError } from '@/lib/auth-service';
import { db } from '@/lib/db';

export const DEFAULT_STORAGE_LIMIT_BYTES = 700 * 1024 * 1024;
/** Hobby plan includes 1 GB. Never allow an internal limit above it. */
export const MAX_STORAGE_LIMIT_BYTES = 1024 * 1024 * 1024;
export const STORAGE_WARN_RATIO = 0.85;
export const STORAGE_LIMIT_BYTES_ENV = 'NEWS_MEDIA_STORAGE_LIMIT_BYTES';
export const STORAGE_LIMIT_MB_ENV = 'NEWS_MEDIA_STORAGE_LIMIT_MB';

/** Reference values for the operator; not enforced. */
export const QUOTA_REFERENCE = {
  SIMPLE_OPERATIONS_PER_MONTH: 7000,
  ADVANCED_OPERATIONS_PER_MONTH: 1400,
  TRANSFER_BYTES_PER_MONTH: 7 * 1024 * 1024 * 1024,
} as const;

export type QuotaOperationType = 'upload' | 'download' | 'delete' | 'metadata';

export type StorageQuotaSnapshot = {
  usedBytes: number;
  limitBytes: number;
  remainingBytes: number;
  usedRatio: number;
  state: 'ok' | 'warning' | 'full';
};

function parsePositiveInteger(value: string | undefined): number | null {
  const trimmed = value?.trim() ?? '';
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

/**
 * Resolve the hard storage limit. Safe defaults, no exceptions: a bad value
 * must never remove the protection.
 */
export function readStorageLimitBytes(env: Record<string, string | undefined> = process.env): number {
  const bytes = parsePositiveInteger(env[STORAGE_LIMIT_BYTES_ENV]);
  const megabytes = parsePositiveInteger(env[STORAGE_LIMIT_MB_ENV]);

  let limit: number;
  if (bytes !== null) {
    limit = bytes;
  } else if (megabytes !== null) {
    limit = megabytes * 1024 * 1024;
  } else {
    limit = DEFAULT_STORAGE_LIMIT_BYTES;
  }

  if (limit > MAX_STORAGE_LIMIT_BYTES) {
    console.warn(
      `[Quota] ${STORAGE_LIMIT_BYTES_ENV}/${STORAGE_LIMIT_MB_ENV} liegt über dem Tarif-Limit und wird auf ${MAX_STORAGE_LIMIT_BYTES} Bytes begrenzt.`,
    );
    return MAX_STORAGE_LIMIT_BYTES;
  }

  return limit;
}

/** Sum of all stored image sizes. */
export function totalMediaBytes(rows: readonly { byteSize: number }[]): number {
  return rows.reduce((sum, row) => sum + (Number.isFinite(row.byteSize) ? row.byteSize : 0), 0);
}

/** Current usage from the database. This is the authoritative internal value. */
export async function readStorageUsage(): Promise<number> {
  const rows = (await db.orm.public.NewsMedia.select('byteSize').all()) as { byteSize: number }[];
  return totalMediaBytes(rows);
}

export async function readStorageQuota(): Promise<StorageQuotaSnapshot> {
  const usedBytes = await readStorageUsage();
  return describeStorageQuota(usedBytes, readStorageLimitBytes());
}

export function describeStorageQuota(usedBytes: number, limitBytes: number): StorageQuotaSnapshot {
  const safeLimit = Math.max(limitBytes, 1);
  const ratio = usedBytes / safeLimit;
  return {
    usedBytes,
    limitBytes: safeLimit,
    remainingBytes: Math.max(safeLimit - usedBytes, 0),
    usedRatio: ratio,
    state: ratio >= 1 ? 'full' : ratio >= STORAGE_WARN_RATIO ? 'warning' : 'ok',
  };
}

export type UploadDecision =
  | { allowed: true }
  | { allowed: false; reason: string; usedBytes: number; limitBytes: number };

/**
 * Pure decision for one upload. `incomingBytes` is the size the object will
 * have after re-encoding, not the size the browser sent.
 */
export function evaluateUpload(
  usedBytes: number,
  incomingBytes: number,
  limitBytes: number,
): UploadDecision {
  if (!Number.isFinite(incomingBytes) || incomingBytes <= 0) {
    return { allowed: false, reason: 'Das Bild hat keine gültige Größe.', usedBytes, limitBytes };
  }
  const next = usedBytes + incomingBytes;
  if (next > limitBytes) {
    return {
      allowed: false,
      reason:
        `Der Bildspeicher ist voll: ${formatBytes(usedBytes)} von ${formatBytes(limitBytes)} sind belegt, ` +
        `das Bild braucht ${formatBytes(incomingBytes)}. Es wurde nichts hochgeladen und nichts gelöscht.`,
      usedBytes,
      limitBytes,
    };
  }
  return { allowed: true };
}

export class MediaStorageQuotaError extends AuthError {
  constructor(
    message: string,
    readonly usedBytes: number,
    readonly limitBytes: number,
  ) {
    super(message, 507, 'MEDIA_STORAGE_QUOTA_EXCEEDED');
    this.name = 'MediaStorageQuotaError';
  }
}

/**
 * Log an operation for the operator. Kept separate from enforcement: the
 * storage limit is computed from the database, not from these counters.
 */
export async function recordQuotaUsage(
  operationType: QuotaOperationType,
  bytes: number = 0,
): Promise<void> {
  const isAdvanced = operationType === 'upload' || operationType === 'delete';
  const size = bytes > 0 ? `, ${formatBytes(bytes)}` : '';
  console.log(`[Quota] ${isAdvanced ? 'erweiterte' : 'einfache'} Operation: ${operationType}${size}`);
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
  return `${(bytes / Math.pow(k, i)).toFixed(2)} ${sizes[i]}`;
}
