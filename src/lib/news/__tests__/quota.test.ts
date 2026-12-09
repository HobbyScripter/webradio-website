/**
 * Unit tests for the news storage quota.
 *
 * These cover the configuration and the pure decision. The database-backed
 * enforcement (including two parallel uploads) is covered by
 * `news-quota.integration.test.ts`.
 */

import { describe, it, expect, afterEach, jest } from '@jest/globals';
import {
  DEFAULT_STORAGE_LIMIT_BYTES,
  MAX_STORAGE_LIMIT_BYTES,
  MediaStorageQuotaError,
  QUOTA_REFERENCE,
  describeStorageQuota,
  evaluateUpload,
  formatBytes,
  readStorageLimitBytes,
  recordQuotaUsage,
  totalMediaBytes,
} from '../quota';

const MB = 1024 * 1024;

describe('quota configuration', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('defaults to 700 MB', () => {
    expect(readStorageLimitBytes({})).toBe(700 * MB);
    expect(DEFAULT_STORAGE_LIMIT_BYTES).toBe(700 * MB);
  });

  it('reads megabytes and bytes, bytes win', () => {
    expect(readStorageLimitBytes({ NEWS_MEDIA_STORAGE_LIMIT_MB: '250' })).toBe(250 * MB);
    expect(
      readStorageLimitBytes({
        NEWS_MEDIA_STORAGE_LIMIT_MB: '250',
        NEWS_MEDIA_STORAGE_LIMIT_BYTES: '123456',
      }),
    ).toBe(123456);
  });

  it('keeps the default for invalid values', () => {
    expect(readStorageLimitBytes({ NEWS_MEDIA_STORAGE_LIMIT_MB: 'abc' })).toBe(
      DEFAULT_STORAGE_LIMIT_BYTES,
    );
    expect(readStorageLimitBytes({ NEWS_MEDIA_STORAGE_LIMIT_BYTES: '-5' })).toBe(
      DEFAULT_STORAGE_LIMIT_BYTES,
    );
    expect(readStorageLimitBytes({ NEWS_MEDIA_STORAGE_LIMIT_BYTES: '1.5' })).toBe(
      DEFAULT_STORAGE_LIMIT_BYTES,
    );
  });

  it('accepts zero to stop all uploads', () => {
    expect(readStorageLimitBytes({ NEWS_MEDIA_STORAGE_LIMIT_BYTES: '0' })).toBe(0);
  });

  it('never allows a limit above the plan ceiling', () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    expect(readStorageLimitBytes({ NEWS_MEDIA_STORAGE_LIMIT_MB: '5000' })).toBe(
      MAX_STORAGE_LIMIT_BYTES,
    );
    expect(MAX_STORAGE_LIMIT_BYTES).toBe(1024 * MB);
    expect(console.warn).toHaveBeenCalled();
  });

  it('keeps the reference values for operations and transfer', () => {
    expect(QUOTA_REFERENCE.ADVANCED_OPERATIONS_PER_MONTH).toBe(1400);
    expect(QUOTA_REFERENCE.SIMPLE_OPERATIONS_PER_MONTH).toBe(7000);
    expect(QUOTA_REFERENCE.TRANSFER_BYTES_PER_MONTH).toBe(7 * 1024 * MB);
  });
});

describe('usage and decisions', () => {
  it('sums stored sizes and ignores broken values', () => {
    expect(totalMediaBytes([{ byteSize: 10 }, { byteSize: 32 }])).toBe(42);
    expect(totalMediaBytes([])).toBe(0);
    expect(totalMediaBytes([{ byteSize: Number.NaN }])).toBe(0);
  });

  it('allows an upload that fits exactly', () => {
    expect(evaluateUpload(500, 500, 1000)).toEqual({ allowed: true });
  });

  it('refuses an upload that crosses the limit and names the sizes', () => {
    const decision = evaluateUpload(900, 200, 1000);
    expect(decision.allowed).toBe(false);
    if (!decision.allowed) {
      expect(decision.usedBytes).toBe(900);
      expect(decision.limitBytes).toBe(1000);
      expect(decision.reason).toContain('900.00 B');
      expect(decision.reason).toContain('1000.00 B');
      expect(decision.reason).toContain('200.00 B');
      expect(decision.reason).toContain('nichts gelöscht');
    }
  });

  it('refuses an upload with no valid size', () => {
    expect(evaluateUpload(0, 0, 1000).allowed).toBe(false);
  });

  it('reports the quota state', () => {
    expect(describeStorageQuota(0, 1000).state).toBe('ok');
    expect(describeStorageQuota(860, 1000).state).toBe('warning');
    expect(describeStorageQuota(1000, 1000).state).toBe('full');
    expect(describeStorageQuota(1200, 1000).remainingBytes).toBe(0);
    expect(describeStorageQuota(1200, 1000).usedRatio).toBeCloseTo(1.2);
  });

  it('carries a 507 status and a stable code', () => {
    const error = new MediaStorageQuotaError('voll', 900, 1000);
    expect(error.statusCode).toBe(507);
    expect(error.code).toBe('MEDIA_STORAGE_QUOTA_EXCEEDED');
    expect(error.usedBytes).toBe(900);
  });
});

describe('logging and formatting', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('logs an upload as an advanced operation with its size', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    await recordQuotaUsage('upload', 2048);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('erweiterte Operation: upload'));
    expect(log).toHaveBeenCalledWith(expect.stringContaining('2.00 KB'));
  });

  it('logs metadata as a simple operation', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    await recordQuotaUsage('metadata');
    expect(log).toHaveBeenCalledWith(expect.stringContaining('einfache Operation: metadata'));
  });

  it('formats bytes', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1024)).toBe('1.00 KB');
    expect(formatBytes(700 * MB)).toBe('700.00 MB');
  });
});
