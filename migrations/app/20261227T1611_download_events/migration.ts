#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/54dabe3531cee8f15f34ce593176264e14e7db1cefb19c84bcd12f75ad99a33f/contract';
import endContract from '../../snapshots/54dabe3531cee8f15f34ce593176264e14e7db1cefb19c84bcd12f75ad99a33f/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/cc5b2ad5e684fd04da445a39fa94079e55458e5739caf1ec25ad570dc29bb523/contract';
import startContract from '../../snapshots/cc5b2ad5e684fd04da445a39fa94079e55458e5739caf1ec25ad570dc29bb523/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'DownloadEvent',
        columns: [
          col('assetId', 'text', {
            notNull: true,
            default: lit(''),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('browser', 'text', {
            notNull: true,
            default: lit('unknown'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('browserVersion', 'text', {
            notNull: true,
            default: lit('unknown'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('countryCode', 'text', {
            notNull: true,
            default: lit('XX'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('deviceClass', 'text', {
            notNull: true,
            default: lit('unknown'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('entryPoint', 'text', {
            notNull: true,
            default: lit('unknown'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('entrySource', 'text', {
            notNull: true,
            default: lit('website'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('fileName', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('format', 'text', {
            notNull: true,
            default: lit('unknown'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('githubAssetId', 'int8', { notNull: true, codecRef: { codecId: 'pg/int8@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('occurredAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('os', 'text', {
            notNull: true,
            default: lit('unknown'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('platform', 'text', {
            notNull: true,
            default: lit('unknown'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('referrerHost', 'text', {
            notNull: true,
            default: lit(''),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('releaseChannel', 'text', {
            notNull: true,
            default: lit('unknown'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('releaseTag', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createIndex({
        schema: 'public',
        table: 'DownloadEvent',
        index: 'DownloadEvent_entrySource_idx_f49e24a1',
        columns: ['entrySource'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'DownloadEvent',
        index: 'DownloadEvent_githubAssetId_idx_dfc5542c',
        columns: ['githubAssetId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'DownloadEvent',
        index: 'DownloadEvent_occurredAt_idx_c6b89167',
        columns: ['occurredAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'DownloadEvent',
        index: 'DownloadEvent_releaseTag_idx_eb9e1f83',
        columns: ['releaseTag'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
