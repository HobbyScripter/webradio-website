#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/3b0153f89753853e2818fd5122b95bd7202426ad147dcd9e5a67b908e2de5aa5/contract';
import startContract from '../../snapshots/3b0153f89753853e2818fd5122b95bd7202426ad147dcd9e5a67b908e2de5aa5/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/e6c3759825132526a2273af0f8cea3827856a33ee3760487d9b9530e90134370/contract';
import endContract from '../../snapshots/e6c3759825132526a2273af0f8cea3827856a33ee3760487d9b9530e90134370/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit, primaryKey, rawSql, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'NewsMedia',
        columns: [
          col('altText', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('byteSize', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('caption', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('checksum', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('createdById', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('fileName', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('height', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('mimeType', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('storageKey', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('width', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'News',
        column: col('archivedAt', 'timestamptz', {
          codecRef: { codecId: 'pg/timestamptz-temporal@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'News',
        column: col('contentFormat', 'text', {
          notNull: true,
          default: lit('PLAIN'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'News',
        column: col('coverAlignment', 'text', {
          notNull: true,
          default: lit('WIDE'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'News',
        column: col('coverImageAlt', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'News',
        column: col('coverImageCaption', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'News',
        column: col('coverImageId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'News',
        column: col('scheduledPublishAt', 'timestamptz', {
          codecRef: { codecId: 'pg/timestamptz-temporal@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'News',
        column: col('status', 'text', {
          notNull: true,
          default: lit('DRAFT'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      // Backfill: every article that is already public today keeps its
      // visibility. Without this step the new `status` default (DRAFT) would
      // hide published articles, because the public queries filter on it.
      // Idempotent by construction: the SQL only reads `isPublished`, so a
      // second run writes the same values.
      rawSql({
        id: 'data.News.status',
        label: 'Backfill "News"."status" from "isPublished"',
        summary: 'Marks existing published articles as PUBLISHED',
        operationClass: 'data',
        target: {
          id: 'postgres',
          details: { schema: 'public', objectType: 'table', name: 'News' },
        },
        precheck: [],
        execute: [
          {
            description: 'set status=PUBLISHED for rows with isPublished=true',
            sql: `UPDATE "public"."News" SET "status" = 'PUBLISHED' WHERE "isPublished" = true AND "status" = 'DRAFT'`,
            params: [],
          },
        ],
        postcheck: [],
      }),
      this.addColumn({
        schema: 'public',
        table: 'News',
        column: col('unpublishAt', 'timestamptz', {
          codecRef: { codecId: 'pg/timestamptz-temporal@1' },
        }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'News',
        constraint: 'News_contentFormat_check_515e4ecd',
        expression: sql`"contentFormat" IN ('PLAIN', 'MARKDOWN')`,
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'News',
        constraint: 'News_coverAlignment_check_1ffb3ee8',
        expression: sql`"coverAlignment" IN ('WIDE', 'SQUARE', 'PORTRAIT', 'FULL')`,
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'News',
        constraint: 'News_status_check_2c4291bb',
        expression: sql`"status" IN ('DRAFT', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED')`,
      }),
      this.addUnique({
        schema: 'public',
        table: 'NewsMedia',
        constraint: 'NewsMedia_storageKey_key',
        columns: ['storageKey'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'News',
        index: 'News_coverImageId_idx_d3a925cc',
        columns: ['coverImageId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'News',
        index: 'News_status_idx_e98638ab',
        columns: ['status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'News',
        index: 'News_status_publishedAt_idx_4d4b1960',
        columns: ['status', 'publishedAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'News',
        index: 'News_status_scheduledPublishAt_idx_e809f8d5',
        columns: ['status', 'scheduledPublishAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'News',
        index: 'News_status_unpublishAt_idx_a4cdace6',
        columns: ['status', 'unpublishAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'NewsMedia',
        index: 'NewsMedia_checksum_idx_bad26039',
        columns: ['checksum'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'NewsMedia',
        index: 'NewsMedia_createdAt_idx_9575dbd7',
        columns: ['createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'NewsMedia',
        index: 'NewsMedia_createdById_idx_8bf640ed',
        columns: ['createdById'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'News',
        foreignKey: {
          name: 'News_coverImageId_fkey',
          columns: ['coverImageId'],
          references: { schema: 'public', table: 'NewsMedia', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
