#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/0793812eed8b7da0d5eab5b0f6344b5a8d2da1152a90b02e5a57ce4fa14364f7/contract';
import startContract from '../../snapshots/0793812eed8b7da0d5eab5b0f6344b5a8d2da1152a90b02e5a57ce4fa14364f7/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/8a2e5add292b2fd8351606c01308cddc7cb596b8b060986390929ee6e8aaab92/contract';
import endContract from '../../snapshots/8a2e5add292b2fd8351606c01308cddc7cb596b8b060986390929ee6e8aaab92/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit, primaryKey, rawSql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'NewsCategoryNotificationPreference',
        columns: [
          col('categoryId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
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
        constraints: [primaryKey(['id'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'NewsCategory',
        column: col('color', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'NewsCategory',
        column: col('description', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'NewsCategory',
        column: col('icon', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'NewsCategory',
        column: col('imageId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'NewsCategory',
        column: col('seoDescription', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'NewsCategory',
        column: col('seoTitle', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'NewsCategoryNotificationPreference',
        constraint: 'NewsCategoryNotificationPreference_userId_categoryId_key',
        columns: ['userId', 'categoryId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'NewsCategory',
        index: 'NewsCategory_imageId_idx_9d3c09ba',
        columns: ['imageId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'NewsCategoryNotificationPreference',
        index: 'NewsCategoryNotificationPreference_categoryId_idx_15c304f2',
        columns: ['categoryId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'NewsCategoryNotificationPreference',
        index: 'NewsCategoryNotificationPreference_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'NewsCategory',
        foreignKey: {
          name: 'NewsCategory_imageId_fkey',
          columns: ['imageId'],
          references: { schema: 'public', table: 'NewsMedia', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'NewsCategoryNotificationPreference',
        foreignKey: {
          name: 'NewsCategoryNotificationPreference_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'NewsCategoryNotificationPreference',
        foreignKey: {
          name: 'NewsCategoryNotificationPreference_categoryId_fkey',
          columns: ['categoryId'],
          references: { schema: 'public', table: 'NewsCategory', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      rawSql({
        id: 'data.NewsCategory.initialCategories',
        label: 'Seed suggested news categories',
        summary: 'Adds the twelve suggested categories idempotently; existing categories are preserved',
        operationClass: 'data',
        target: { id: 'postgres', details: { schema: 'public', objectType: 'table', name: 'NewsCategory' } },
        precheck: [],
        execute: [
          {
            description: 'insert missing suggested news categories',
            sql: `INSERT INTO "public"."NewsCategory" ("id", "slug", "name", "description", "icon", "color", "sortOrder", "isActive", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, v."slug", v."name", v."description", v."icon", v."color", v."sortOrder", true, now(), now()
FROM (VALUES
          ('ankuendigungen', 'Ankündigungen', 'Offizielle Ankündigungen und wichtige Neuigkeiten rund um WebRadio.', 'megaphone', '#8b5cf6', 10),
          ('updates-releases', 'Updates & Releases', 'Neue Versionen, Release-Hinweise und Aktualisierungen.', 'package', '#06b6d4', 20),
          ('neue-funktionen', 'Neue Funktionen', 'Neue Features und Verbesserungen im Überblick.', 'sparkles', '#ec4899', 30),
          ('wartung-status', 'Wartung & Status', 'Geplante Wartungen, Betriebsstatus und Verfügbarkeitshinweise.', 'server', '#f59e0b', 40),
          ('sicherheit', 'Sicherheit', 'Sicherheitshinweise, Empfehlungen und Schutzmaßnahmen.', 'shield', '#ef4444', 50),
          ('community', 'Community', 'Neuigkeiten aus der WebRadio-Community und rund um Mitwirkende.', 'users', '#10b981', 60),
          ('entwickler-news', 'Entwickler-News', 'Informationen für Entwickler von Plugins, Themes und Integrationen.', 'code', '#6366f1', 70),
          ('plugins-themes', 'Plugins & Themes', 'Neuigkeiten zu Plugins, Themes und Erweiterungen im Store.', 'plug', '#14b8a6', 80),
          ('tutorials-anleitungen', 'Tutorials & Anleitungen', 'Schritt-für-Schritt-Anleitungen und Tipps zur Nutzung.', 'book', '#f97316', 90),
          ('behind-the-scenes', 'Behind the Scenes', 'Einblicke in die Entwicklung und den Alltag hinter WebRadio.', 'eye', '#a855f7', 100),
          ('roadmap-entwicklung', 'Roadmap & Entwicklung', 'Geplante Vorhaben, Meilensteine und der aktuelle Entwicklungsstand.', 'layers', '#3b82f6', 110),
          ('wichtige-hinweise', 'Wichtige Hinweise', 'Wichtige Informationen, die alle Nutzer beachten sollten.', 'alert', '#eab308', 120)
) AS v("slug", "name", "description", "icon", "color", "sortOrder")
ON CONFLICT ("slug") DO NOTHING`,
            params: [],
          },
        ],
        postcheck: [],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
