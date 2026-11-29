#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/3b0153f89753853e2818fd5122b95bd7202426ad147dcd9e5a67b908e2de5aa5/contract';
import endContract from '../../snapshots/3b0153f89753853e2818fd5122b95bd7202426ad147dcd9e5a67b908e2de5aa5/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/763e3b57bc99fa207bbd840d3b44199daed778109dc6e7ae6ee2f2c103ff70d6/contract';
import startContract from '../../snapshots/763e3b57bc99fa207bbd840d3b44199daed778109dc6e7ae6ee2f2c103ff70d6/contract.json' with { type: 'json' };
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
        table: 'DataSource',
        columns: [
          col('canImport', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('contactEmail', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('country', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('errorLog', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('lastImportAt', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('lastImportStatus', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('sourceType', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('termsOfUse', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('websiteUrl', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'RadioStation',
        columns: [
          col('country', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('description', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('genre', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('isVerifiedPartner', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('language', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('lastStreamCheck', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('logoUrl', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('partnerStatus', 'text', {
            notNull: true,
            default: lit('NONE'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('publicEmail', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('publishedAt', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('slug', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('socialMedia', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('DRAFT'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('streamFormat', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('streamIsReachable', 'bool', { codecRef: { codecId: 'pg/bool@1' } }),
          col('streamUrl', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('submittedAsSelf', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('submittedBy', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('suspendedAt', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('suspendedUntil', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('type', 'text', {
            notNull: true,
            default: lit('UNKNOWN'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('updatedAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('websiteUrl', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'RadioStation_status_check_3b1a7f78',
            sql`"status" IN ('DRAFT', 'SUBMITTED', 'PENDING_REVIEW', 'NEEDS_INFORMATION', 'CHANGES_REQUESTED', 'APPROVED', 'PUBLISHED', 'REJECTED', 'SUSPENDED', 'WITHDRAWN', 'ARCHIVED')`,
          ),
          checkExpression(
            'RadioStation_type_check_b37870ae',
            sql`"type" IN ('PIRATE', 'COMMUNITY', 'INTERNET', 'UNKNOWN')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'RadioStationMessage',
        columns: [
          col('createdAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('message', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('sender', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('submissionId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('userId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'RadioStationModeration',
        columns: [
          col('action', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('internalNote', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('performedBy', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('reason', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('stationId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'RadioStationPartnerHistory',
        columns: [
          col('action', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('details', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('performedBy', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('stationId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'RadioStationStream',
        columns: [
          col('createdAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('format', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('isPrimary', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('isReachable', 'bool', { codecRef: { codecId: 'pg/bool@1' } }),
          col('lastChecked', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('responseTime', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('stationId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('url', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'RadioStationSubmission',
        columns: [
          col('contactEmail', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('contactName', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('locale', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('moderationNote', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('rejectionReason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('stationId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('SUBMITTED'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('submittedAsSelf', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('updatedAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('userId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'RadioStationSubmission_status_check_3b1a7f78',
            sql`"status" IN ('DRAFT', 'SUBMITTED', 'PENDING_REVIEW', 'NEEDS_INFORMATION', 'CHANGES_REQUESTED', 'APPROVED', 'PUBLISHED', 'REJECTED', 'SUSPENDED', 'WITHDRAWN', 'ARCHIVED')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'RadioStationSuspension',
        columns: [
          col('createdAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('internalNote', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('liftedAt', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('liftedBy', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('reason', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('stationId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('suspendedAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('suspendedUntil', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'RadioStation',
        constraint: 'RadioStation_slug_key',
        columns: ['slug'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'DataSource',
        index: 'DataSource_canImport_idx_a799601c',
        columns: ['canImport'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'DataSource',
        index: 'DataSource_country_idx_c3994778',
        columns: ['country'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'DataSource',
        index: 'DataSource_lastImportAt_idx_92434c12',
        columns: ['lastImportAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RadioStation',
        index: 'RadioStation_country_idx_c3994778',
        columns: ['country'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RadioStation',
        index: 'RadioStation_isVerifiedPartner_idx_2fb9b08d',
        columns: ['isVerifiedPartner'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RadioStation',
        index: 'RadioStation_language_idx_28a6f524',
        columns: ['language'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RadioStation',
        index: 'RadioStation_partnerStatus_idx_88b2dabd',
        columns: ['partnerStatus'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RadioStation',
        index: 'RadioStation_status_idx_e98638ab',
        columns: ['status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RadioStation',
        index: 'RadioStation_submittedBy_idx_7a456627',
        columns: ['submittedBy'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RadioStation',
        index: 'RadioStation_type_idx_b6b604ea',
        columns: ['type'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RadioStationMessage',
        index: 'RadioStationMessage_createdAt_idx_9575dbd7',
        columns: ['createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RadioStationMessage',
        index: 'RadioStationMessage_submissionId_idx_89cd3f4e',
        columns: ['submissionId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RadioStationModeration',
        index: 'RadioStationModeration_createdAt_idx_9575dbd7',
        columns: ['createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RadioStationModeration',
        index: 'RadioStationModeration_performedBy_idx_bcb36e41',
        columns: ['performedBy'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RadioStationModeration',
        index: 'RadioStationModeration_stationId_idx_0626a60c',
        columns: ['stationId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RadioStationPartnerHistory',
        index: 'RadioStationPartnerHistory_createdAt_idx_9575dbd7',
        columns: ['createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RadioStationPartnerHistory',
        index: 'RadioStationPartnerHistory_stationId_idx_0626a60c',
        columns: ['stationId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RadioStationStream',
        index: 'RadioStationStream_isPrimary_idx_2ed7accb',
        columns: ['isPrimary'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RadioStationStream',
        index: 'RadioStationStream_stationId_idx_0626a60c',
        columns: ['stationId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RadioStationSubmission',
        index: 'RadioStationSubmission_stationId_idx_0626a60c',
        columns: ['stationId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RadioStationSubmission',
        index: 'RadioStationSubmission_status_idx_e98638ab',
        columns: ['status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RadioStationSubmission',
        index: 'RadioStationSubmission_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RadioStationSuspension',
        index: 'RadioStationSuspension_stationId_idx_0626a60c',
        columns: ['stationId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RadioStationSuspension',
        index: 'RadioStationSuspension_suspendedAt_idx_fcfce25f',
        columns: ['suspendedAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RadioStationSuspension',
        index: 'RadioStationSuspension_suspendedUntil_idx_2873e401',
        columns: ['suspendedUntil'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'RadioStation',
        foreignKey: {
          name: 'RadioStation_submittedBy_fkey',
          columns: ['submittedBy'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'RadioStationMessage',
        foreignKey: {
          name: 'RadioStationMessage_submissionId_fkey',
          columns: ['submissionId'],
          references: { schema: 'public', table: 'RadioStationSubmission', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'RadioStationModeration',
        foreignKey: {
          name: 'RadioStationModeration_stationId_fkey',
          columns: ['stationId'],
          references: { schema: 'public', table: 'RadioStation', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'RadioStationPartnerHistory',
        foreignKey: {
          name: 'RadioStationPartnerHistory_stationId_fkey',
          columns: ['stationId'],
          references: { schema: 'public', table: 'RadioStation', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'RadioStationStream',
        foreignKey: {
          name: 'RadioStationStream_stationId_fkey',
          columns: ['stationId'],
          references: { schema: 'public', table: 'RadioStation', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'RadioStationSubmission',
        foreignKey: {
          name: 'RadioStationSubmission_stationId_fkey',
          columns: ['stationId'],
          references: { schema: 'public', table: 'RadioStation', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'RadioStationSubmission',
        foreignKey: {
          name: 'RadioStationSubmission_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'RadioStationSuspension',
        foreignKey: {
          name: 'RadioStationSuspension_stationId_fkey',
          columns: ['stationId'],
          references: { schema: 'public', table: 'RadioStation', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
