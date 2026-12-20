#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/960ad7310baa0ed256dd01e0af1ccc9bc4bf6b697b702ce3880ba8d28d81e584/contract';
import startContract from '../../snapshots/960ad7310baa0ed256dd01e0af1ccc9bc4bf6b697b702ce3880ba8d28d81e584/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/a4c81a81ea2a688c1c0a9a28963f29e657306d7e1e0d9328754e4292d550d500/contract';
import endContract from '../../snapshots/a4c81a81ea2a688c1c0a9a28963f29e657306d7e1e0d9328754e4292d550d500/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit, primaryKey, rawSql, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'News',
        constraint: 'News_status_check_2c4291bb',
      }),
      this.createTable({
        schema: 'public',
        table: 'NewsCategory',
        columns: [
          col('createdAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('isActive', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('slug', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('sortOrder', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('updatedAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'News',
        column: col('authorId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'News',
        column: col('categoryId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'News',
        column: col('isFeatured', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'News',
        column: col('rejectionReason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'News',
        column: col('reviewRequestedAt', 'timestamptz', {
          codecRef: { codecId: 'pg/timestamptz-temporal@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'News',
        column: col('reviewedAt', 'timestamptz', {
          codecRef: { codecId: 'pg/timestamptz-temporal@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'News',
        column: col('reviewedById', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'News',
        column: col('seoDescription', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'News',
        column: col('seoTitle', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'News',
        constraint: 'News_status_check_9c1490b2',
        expression: sql`"status" IN ('DRAFT', 'IN_REVIEW', 'APPROVED', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED')`,
      }),
      this.addUnique({
        schema: 'public',
        table: 'NewsCategory',
        constraint: 'NewsCategory_slug_key',
        columns: ['slug'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'News',
        index: 'News_authorId_idx_e47547ed',
        columns: ['authorId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'News',
        index: 'News_categoryId_idx_15c304f2',
        columns: ['categoryId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'News',
        index: 'News_categoryId_status_idx_89e9b532',
        columns: ['categoryId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'News',
        index: 'News_reviewedById_idx_e2835478',
        columns: ['reviewedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'News',
        index: 'News_status_isFeatured_publishedAt_idx_a8bf9305',
        columns: ['status', 'isFeatured', 'publishedAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'NewsCategory',
        index: 'NewsCategory_isActive_sortOrder_idx_43c1fe34',
        columns: ['isActive', 'sortOrder'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'News',
        foreignKey: {
          name: 'News_authorId_fkey',
          columns: ['authorId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'News',
        foreignKey: {
          name: 'News_reviewedById_fkey',
          columns: ['reviewedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'News',
        foreignKey: {
          name: 'News_categoryId_fkey',
          columns: ['categoryId'],
          references: { schema: 'public', table: 'NewsCategory', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      rawSql({
        id: 'data.Permission.newsWorkflow',
        label: 'Seed news workflow permissions',
        summary: 'Adds news.submit and news.review idempotently',
        operationClass: 'data',
        target: { id: 'postgres', details: { schema: 'public', objectType: 'table', name: 'Permission' } },
        precheck: [],
        execute: [
          {
            description: 'insert missing news workflow permissions',
            sql: `INSERT INTO "public"."Permission" ("id", "key", "module", "description", "protected", "createdAt")
SELECT gen_random_uuid()::text, v."key", v."module", v."description", v."protected", now()
FROM (VALUES
          ('news.submit', 'news', 'News-Artikel zur Prüfung einreichen', false),
          ('news.review', 'news', 'News-Artikel prüfen, freigeben und Änderungen anfordern', false)
) AS v("key", "module", "description", "protected")
ON CONFLICT ("key") DO NOTHING`,
            params: [],
          },
        ],
        postcheck: [],
      }),
      rawSql({
        id: 'data.RolePermission.newsWorkflowAdmin',
        label: 'Grant news workflow permissions to ADMIN bundle',
        summary: 'Preserves existing administrator capabilities',
        operationClass: 'data',
        target: { id: 'postgres', details: { schema: 'public', objectType: 'table', name: 'RolePermission' } },
        precheck: [],
        execute: [
          {
            description: 'insert ADMIN bundle rows for new permissions',
            sql: `INSERT INTO "public"."RolePermission" ("id", "role", "permissionId", "createdAt")
SELECT gen_random_uuid()::text, r."role", p."id", now()
FROM (VALUES
          ('ADMIN', 'news.submit'),
          ('ADMIN', 'news.review')
) AS r("role", "key")
JOIN "public"."Permission" p ON p."key" = r."key"
ON CONFLICT ("role", "permissionId") DO NOTHING`,
            params: [],
          },
        ],
        postcheck: [],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
