#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/8a2e5add292b2fd8351606c01308cddc7cb596b8b060986390929ee6e8aaab92/contract';
import startContract from '../../snapshots/8a2e5add292b2fd8351606c01308cddc7cb596b8b060986390929ee6e8aaab92/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/cc5b2ad5e684fd04da445a39fa94079e55458e5739caf1ec25ad570dc29bb523/contract';
import endContract from '../../snapshots/cc5b2ad5e684fd04da445a39fa94079e55458e5739caf1ec25ad570dc29bb523/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  lit,
  primaryKey,
  rawSql,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'DesktopAuthRequest',
        columns: [
          col('appVersion', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('approvedAt', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('clientId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('codeChallenge', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('codeChallengeMethod', 'text', {
            notNull: true,
            default: lit('S256'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('codeConsumedAt', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('codeExpiresAt', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('codeHash', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('deviceName', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('expiresAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('platform', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('redirectUri', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('scope', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('stateHash', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('PENDING'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('webSessionId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'DesktopAuthRequest_status_check_2e17e11e',
            sql`"status" IN ('PENDING', 'APPROVED', 'DENIED', 'EXPIRED', 'CONSUMED')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'DesktopClient',
        columns: [
          col('allowedScopes', 'text[]', {
            notNull: true,
            codecRef: { codecId: 'pg/text@1', many: true },
          }),
          col('clientId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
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
          col('minAppVersion', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'DesktopClient_allowedScopes_elem_not_null_161e9a52',
            sql`array_position("allowedScopes", NULL) IS NULL`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'DesktopDevice',
        columns: [
          col('appVersion', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('lastRefreshedAt', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('lastSeenAt', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('platform', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('revokedAt', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('revokedReason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'DesktopSession',
        columns: [
          col('absoluteExpiresAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('accessTokenExpiresAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('accessTokenHash', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('clientId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('deviceId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('idleExpiresAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('lastRefreshedAt', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('lastUsedAt', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('refreshTokenHash', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('revokedAt', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('revokedReason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'DesktopAuthRequest',
        constraint: 'DesktopAuthRequest_codeHash_key',
        columns: ['codeHash'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'DesktopClient',
        constraint: 'DesktopClient_clientId_key',
        columns: ['clientId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'DesktopSession',
        constraint: 'DesktopSession_accessTokenHash_key',
        columns: ['accessTokenHash'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'DesktopSession',
        constraint: 'DesktopSession_refreshTokenHash_key',
        columns: ['refreshTokenHash'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'DesktopAuthRequest',
        index: 'DesktopAuthRequest_clientId_idx_153a9a49',
        columns: ['clientId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'DesktopAuthRequest',
        index: 'DesktopAuthRequest_clientId_status_idx_a85608f5',
        columns: ['clientId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'DesktopAuthRequest',
        index: 'DesktopAuthRequest_expiresAt_idx_6b6b8c10',
        columns: ['expiresAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'DesktopAuthRequest',
        index: 'DesktopAuthRequest_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'DesktopAuthRequest',
        index: 'DesktopAuthRequest_userId_status_idx_e4a128ba',
        columns: ['userId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'DesktopDevice',
        index: 'DesktopDevice_userId_createdAt_idx_f726f04a',
        columns: ['userId', 'createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'DesktopDevice',
        index: 'DesktopDevice_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'DesktopDevice',
        index: 'DesktopDevice_userId_revokedAt_idx_eae4cbef',
        columns: ['userId', 'revokedAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'DesktopSession',
        index: 'DesktopSession_absoluteExpiresAt_idx_1b08abe9',
        columns: ['absoluteExpiresAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'DesktopSession',
        index: 'DesktopSession_accessTokenExpiresAt_idx_48e8d710',
        columns: ['accessTokenExpiresAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'DesktopSession',
        index: 'DesktopSession_clientId_idx_153a9a49',
        columns: ['clientId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'DesktopSession',
        index: 'DesktopSession_deviceId_idx_a7d461e8',
        columns: ['deviceId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'DesktopSession',
        index: 'DesktopSession_idleExpiresAt_idx_b6e96886',
        columns: ['idleExpiresAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'DesktopSession',
        index: 'DesktopSession_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'DesktopSession',
        index: 'DesktopSession_userId_revokedAt_idx_eae4cbef',
        columns: ['userId', 'revokedAt'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'DesktopAuthRequest',
        foreignKey: {
          name: 'DesktopAuthRequest_clientId_fkey',
          columns: ['clientId'],
          references: { schema: 'public', table: 'DesktopClient', columns: ['clientId'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'DesktopAuthRequest',
        foreignKey: {
          name: 'DesktopAuthRequest_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'DesktopDevice',
        foreignKey: {
          name: 'DesktopDevice_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'DesktopSession',
        foreignKey: {
          name: 'DesktopSession_deviceId_fkey',
          columns: ['deviceId'],
          references: { schema: 'public', table: 'DesktopDevice', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'DesktopSession',
        foreignKey: {
          name: 'DesktopSession_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'DesktopSession',
        foreignKey: {
          name: 'DesktopSession_clientId_fkey',
          columns: ['clientId'],
          references: { schema: 'public', table: 'DesktopClient', columns: ['clientId'] },
          onDelete: 'cascade',
        },
      }),
      rawSql({
        id: 'data.DesktopClient.webradioDesktop',
        label: 'Seed WebRadio Desktop client',
        summary: 'Adds the public desktop client with the minimal account:read scope idempotently',
        operationClass: 'data',
        target: { id: 'postgres', details: { schema: 'public', objectType: 'table', name: 'DesktopClient' } },
        precheck: [],
        execute: [
          {
            description: 'insert public desktop client when missing',
            sql: `INSERT INTO "public"."DesktopClient" ("id", "clientId", "name", "allowedScopes", "minAppVersion", "isActive", "createdAt", "updatedAt")
VALUES (gen_random_uuid()::text, 'webradio-desktop', 'WebRadio Desktop', ARRAY['account:read']::text[], NULL, true, now(), now())
ON CONFLICT ("clientId") DO NOTHING`,
            params: [],
          },
        ],
        postcheck: [],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
