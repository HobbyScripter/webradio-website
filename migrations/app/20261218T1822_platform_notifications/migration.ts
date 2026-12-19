#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/0793812eed8b7da0d5eab5b0f6344b5a8d2da1152a90b02e5a57ce4fa14364f7/contract';
import endContract from '../../snapshots/0793812eed8b7da0d5eab5b0f6344b5a8d2da1152a90b02e5a57ce4fa14364f7/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/a4c81a81ea2a688c1c0a9a28963f29e657306d7e1e0d9328754e4292d550d500/contract';
import startContract from '../../snapshots/a4c81a81ea2a688c1c0a9a28963f29e657306d7e1e0d9328754e4292d550d500/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  lit,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'Notification',
        columns: [
          col('archivedAt', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('category', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('dedupeKey', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('expiresAt', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('linkPath', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('mandatory', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('params', 'text', {
            notNull: true,
            default: lit('{}'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('priority', 'text', {
            notNull: true,
            default: lit('INFO'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('readAt', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('templateKey', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'Notification_category_check_6390ce3a',
            sql`"category" IN ('ACCOUNT', 'SECURITY', 'NEWS', 'RELEASES', 'STORE', 'DEVELOPER', 'MODERATION', 'DISCORD', 'HEARTBEAT', 'SYSTEM')`,
          ),
          checkExpression(
            'Notification_priority_check_f19df9db',
            sql`"priority" IN ('INFO', 'SUCCESS', 'WARNING', 'CRITICAL')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'NotificationDelivery',
        columns: [
          col('attempts', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('channel', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('lastAttemptAt', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('lastErrorCode', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('maxAttempts', 'int4', {
            notNull: true,
            default: lit(5),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('nextAttemptAt', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('notificationId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('sentAt', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('PENDING'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('updatedAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'NotificationDelivery_channel_check_7ee321e2',
            sql`"channel" IN ('IN_APP', 'EMAIL', 'DESKTOP', 'DISCORD', 'PUSH')`,
          ),
          checkExpression(
            'NotificationDelivery_status_check_1664309e',
            sql`"status" IN ('PENDING', 'SENT', 'FAILED', 'RETRY', 'SKIPPED')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'NotificationPreference',
        columns: [
          col('category', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('channel', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('enabled', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'NotificationPreference_category_check_6390ce3a',
            sql`"category" IN ('ACCOUNT', 'SECURITY', 'NEWS', 'RELEASES', 'STORE', 'DEVELOPER', 'MODERATION', 'DISCORD', 'HEARTBEAT', 'SYSTEM')`,
          ),
          checkExpression(
            'NotificationPreference_channel_check_7ee321e2',
            sql`"channel" IN ('IN_APP', 'EMAIL', 'DESKTOP', 'DISCORD', 'PUSH')`,
          ),
        ],
      }),
      this.addUnique({
        schema: 'public',
        table: 'Notification',
        constraint: 'Notification_userId_dedupeKey_key',
        columns: ['userId', 'dedupeKey'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'NotificationDelivery',
        constraint: 'NotificationDelivery_notificationId_channel_key',
        columns: ['notificationId', 'channel'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'NotificationPreference',
        constraint: 'NotificationPreference_userId_category_channel_key',
        columns: ['userId', 'category', 'channel'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Notification',
        index: 'Notification_category_idx_f2600f8e',
        columns: ['category'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Notification',
        index: 'Notification_expiresAt_idx_6b6b8c10',
        columns: ['expiresAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Notification',
        index: 'Notification_userId_archivedAt_createdAt_idx_62168e30',
        columns: ['userId', 'archivedAt', 'createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Notification',
        index: 'Notification_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Notification',
        index: 'Notification_userId_readAt_idx_8bd92969',
        columns: ['userId', 'readAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'NotificationDelivery',
        index: 'NotificationDelivery_notificationId_idx_adfe2654',
        columns: ['notificationId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'NotificationDelivery',
        index: 'NotificationDelivery_status_nextAttemptAt_idx_8ba20615',
        columns: ['status', 'nextAttemptAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'NotificationPreference',
        index: 'NotificationPreference_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Notification',
        foreignKey: {
          name: 'Notification_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'NotificationDelivery',
        foreignKey: {
          name: 'NotificationDelivery_notificationId_fkey',
          columns: ['notificationId'],
          references: { schema: 'public', table: 'Notification', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'NotificationPreference',
        foreignKey: {
          name: 'NotificationPreference_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
