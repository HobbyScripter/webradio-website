#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/960ad7310baa0ed256dd01e0af1ccc9bc4bf6b697b702ce3880ba8d28d81e584/contract';
import endContract from '../../snapshots/960ad7310baa0ed256dd01e0af1ccc9bc4bf6b697b702ce3880ba8d28d81e584/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/ca583034de34d76f2a01a5b7b01f6fc67ae4b2c4ff7c945d85baa69dec29fa9d/contract';
import startContract from '../../snapshots/ca583034de34d76f2a01a5b7b01f6fc67ae4b2c4ff7c945d85baa69dec29fa9d/contract.json' with { type: 'json' };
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
        table: 'Permission',
        columns: [
          col('createdAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('description', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('key', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('module', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('protected', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'RolePermission',
        columns: [
          col('createdAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('permissionId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('role', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'RolePermission_role_check_c07371c4',
            sql`"role" IN ('USER', 'DEVELOPER', 'ADMIN', 'SYSTEM_ADMIN')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'UserPermissionOverride',
        columns: [
          col('createdAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('effect', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('expiresAt', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('grantedById', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('permissionId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('reason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'UserPermissionOverride_effect_check_823827ef',
            sql`"effect" IN ('GRANT', 'DENY')`,
          ),
        ],
      }),
      this.addUnique({
        schema: 'public',
        table: 'Permission',
        constraint: 'Permission_key_key',
        columns: ['key'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'RolePermission',
        constraint: 'RolePermission_role_permissionId_key',
        columns: ['role', 'permissionId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'UserPermissionOverride',
        constraint: 'UserPermissionOverride_userId_permissionId_key',
        columns: ['userId', 'permissionId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Permission',
        index: 'Permission_module_idx_dc74a7ea',
        columns: ['module'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RolePermission',
        index: 'RolePermission_permissionId_idx_f46fcdf5',
        columns: ['permissionId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RolePermission',
        index: 'RolePermission_role_idx_2c1ddf83',
        columns: ['role'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'UserPermissionOverride',
        index: 'UserPermissionOverride_expiresAt_idx_6b6b8c10',
        columns: ['expiresAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'UserPermissionOverride',
        index: 'UserPermissionOverride_permissionId_idx_f46fcdf5',
        columns: ['permissionId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'UserPermissionOverride',
        index: 'UserPermissionOverride_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'RolePermission',
        foreignKey: {
          name: 'RolePermission_permissionId_fkey',
          columns: ['permissionId'],
          references: { schema: 'public', table: 'Permission', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'UserPermissionOverride',
        foreignKey: {
          name: 'UserPermissionOverride_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'UserPermissionOverride',
        foreignKey: {
          name: 'UserPermissionOverride_permissionId_fkey',
          columns: ['permissionId'],
          references: { schema: 'public', table: 'Permission', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      rawSql({
        id: 'data.Permission.catalog',
        label: 'Seed permission catalog',
        summary: 'Inserts every catalog permission idempotently',
        operationClass: 'data',
        target: {
          id: 'postgres',
          details: { schema: 'public', objectType: 'table', name: 'Permission' },
        },
        precheck: [],
        execute: [
          {
            description: 'insert missing permission rows',
            sql: `INSERT INTO "public"."Permission" ("id", "key", "module", "description", "protected", "createdAt")
SELECT gen_random_uuid()::text, v."key", v."module", v."description", v."protected", now()
FROM (VALUES
          ('users.view', 'users', 'Benutzerkonten ansehen', false),
          ('users.manage', 'users', 'Benutzerkonten und Profile bearbeiten', false),
          ('users.suspend', 'users', 'Konten sperren und entsperren', false),
          ('users.delete', 'users', 'Konten löschen', false),
          ('users.verify_email', 'users', 'E-Mail-Adressen manuell verifizieren', false),
          ('roles.view', 'roles', 'Rollen und Berechtigungen ansehen', false),
          ('roles.manage', 'roles', 'Berechtigungsbündel der Rollen ändern', true),
          ('roles.assign', 'roles', 'Rollen und Berechtigungen zuweisen', false),
          ('roles.revoke', 'roles', 'Rollen und Berechtigungen entziehen', false),
          ('news.view', 'news', 'News-Verwaltung ansehen', false),
          ('news.create', 'news', 'News-Artikel erstellen', false),
          ('news.edit_own', 'news', 'Eigene News-Artikel bearbeiten', false),
          ('news.edit_any', 'news', 'Alle News-Artikel bearbeiten', false),
          ('news.publish', 'news', 'News veröffentlichen und planen', false),
          ('news.archive', 'news', 'News archivieren und wiederherstellen', false),
          ('news.categories.manage', 'news', 'News-Kategorien verwalten', false),
          ('news.media.manage', 'news', 'News-Medien verwalten', false),
          ('store.view', 'store', 'Store-Verwaltung und Katalog ansehen', false),
          ('store.manage', 'store', 'Store-Inhalte verwalten', false),
          ('store.moderate', 'store', 'Store-Einreichungen moderieren', false),
          ('store.publish', 'store', 'Store-Inhalte veröffentlichen', false),
          ('developer.view', 'developer', 'Entwicklerportal ansehen', false),
          ('developer.manage', 'developer', 'Eigene Plugins, Themes und Profile verwalten', false),
          ('developer.publish', 'developer', 'Veröffentlichung eigener Inhalte beantragen', false),
          ('system.settings.manage', 'system', 'System- und Integrationseinstellungen verwalten', true),
          ('system.audit.view', 'system', 'Audit-Protokoll ansehen', false),
          ('system.notifications.manage', 'system', 'Systembenachrichtigungen und Vorlagen verwalten', true),
          ('system.translations.manage', 'system', 'Übersetzungen verwalten', false),
          ('system.legal.manage', 'system', 'Rechtstexte verwalten', false),
          ('system.custom_links.manage', 'system', 'Benutzerdefinierte Links verwalten', false),
          ('heartbeat.view', 'heartbeat', 'Heartbeat-Status ansehen', false),
          ('heartbeat.manage', 'heartbeat', 'Heartbeat-Einstellungen verwalten', true),
          ('discord.integration.manage', 'discord', 'Discord-Integration verwalten', false),
          ('discord.accounts.view', 'discord', 'Verknüpfte Discord-Konten einsehen', false),
          ('discord.bot.manage', 'discord', 'Discord-Bot-Zugänge verwalten', true),
          ('moderation.view', 'moderation', 'Moderationsaufgaben ansehen', false),
          ('moderation.decide', 'moderation', 'Moderationsentscheidungen treffen', false),
          ('reports.view', 'reports', 'Meldungen ansehen', false),
          ('reports.manage', 'reports', 'Meldungen bearbeiten und entscheiden', false),
          ('radio_stations.view', 'radio_stations', 'Senderverwaltung ansehen', false),
          ('radio_stations.moderate', 'radio_stations', 'Sender und Partnerstatus moderieren', false),
          ('partners.view', 'partners', 'Partner ansehen', false),
          ('partners.manage', 'partners', 'Partner und Beziehungen verwalten', false),
          ('advertising.view', 'advertising', 'Werbung und Kampagnen ansehen', false),
          ('advertising.manage', 'advertising', 'Werbekampagnen und Bewerbungen verwalten', false),
          ('analytics.view', 'analytics', 'Analytics und Datenquellen ansehen', false)
) AS v("key", "module", "description", "protected")
ON CONFLICT ("key") DO NOTHING`,
            params: [],
          },
        ],
        postcheck: [],
      }),
      rawSql({
        id: 'data.RolePermission.defaultBundles',
        label: 'Seed default role permission bundles',
        summary: 'Preserves every existing role capability through explicit bundles',
        operationClass: 'data',
        target: {
          id: 'postgres',
          details: { schema: 'public', objectType: 'table', name: 'RolePermission' },
        },
        precheck: [],
        execute: [
          {
            description: 'insert default role bundles',
            sql: `INSERT INTO "public"."RolePermission" ("id", "role", "permissionId", "createdAt")
SELECT gen_random_uuid()::text, r."role", p."id", now()
FROM (VALUES
          ('DEVELOPER', 'developer.view'),
          ('DEVELOPER', 'developer.manage'),
          ('DEVELOPER', 'developer.publish'),
          ('DEVELOPER', 'store.view'),
          ('ADMIN', 'users.view'),
          ('ADMIN', 'users.manage'),
          ('ADMIN', 'users.suspend'),
          ('ADMIN', 'users.delete'),
          ('ADMIN', 'users.verify_email'),
          ('ADMIN', 'roles.view'),
          ('ADMIN', 'roles.manage'),
          ('ADMIN', 'roles.assign'),
          ('ADMIN', 'roles.revoke'),
          ('ADMIN', 'news.view'),
          ('ADMIN', 'news.create'),
          ('ADMIN', 'news.edit_own'),
          ('ADMIN', 'news.edit_any'),
          ('ADMIN', 'news.publish'),
          ('ADMIN', 'news.archive'),
          ('ADMIN', 'news.categories.manage'),
          ('ADMIN', 'news.media.manage'),
          ('ADMIN', 'store.view'),
          ('ADMIN', 'store.manage'),
          ('ADMIN', 'store.moderate'),
          ('ADMIN', 'store.publish'),
          ('ADMIN', 'developer.view'),
          ('ADMIN', 'developer.manage'),
          ('ADMIN', 'developer.publish'),
          ('ADMIN', 'system.settings.manage'),
          ('ADMIN', 'system.audit.view'),
          ('ADMIN', 'system.notifications.manage'),
          ('ADMIN', 'system.translations.manage'),
          ('ADMIN', 'system.legal.manage'),
          ('ADMIN', 'system.custom_links.manage'),
          ('ADMIN', 'heartbeat.view'),
          ('ADMIN', 'heartbeat.manage'),
          ('ADMIN', 'discord.integration.manage'),
          ('ADMIN', 'discord.accounts.view'),
          ('ADMIN', 'discord.bot.manage'),
          ('ADMIN', 'moderation.view'),
          ('ADMIN', 'moderation.decide'),
          ('ADMIN', 'reports.view'),
          ('ADMIN', 'reports.manage'),
          ('ADMIN', 'radio_stations.view'),
          ('ADMIN', 'radio_stations.moderate'),
          ('ADMIN', 'partners.view'),
          ('ADMIN', 'partners.manage'),
          ('ADMIN', 'advertising.view'),
          ('ADMIN', 'advertising.manage'),
          ('ADMIN', 'analytics.view')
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
