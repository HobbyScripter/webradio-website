#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/ca583034de34d76f2a01a5b7b01f6fc67ae4b2c4ff7c945d85baa69dec29fa9d/contract';
import endContract from '../../snapshots/ca583034de34d76f2a01a5b7b01f6fc67ae4b2c4ff7c945d85baa69dec29fa9d/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/e6c3759825132526a2273af0f8cea3827856a33ee3760487d9b9530e90134370/contract';
import startContract from '../../snapshots/e6c3759825132526a2273af0f8cea3827856a33ee3760487d9b9530e90134370/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'NewsMedia',
        column: col('storageContentType', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'NewsMedia',
        column: col('storageEtag', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'NewsMedia',
        column: col('storagePath', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'NewsMedia',
        column: col('storageProvider', 'text', {
          default: lit('s3'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'NewsMedia',
        column: col('storageSize', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'NewsMedia',
        column: col('storageStatus', 'text', {
          default: lit('active'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      this.createIndex({
        schema: 'public',
        table: 'NewsMedia',
        index: 'NewsMedia_storageProvider_idx_3f5b810e',
        columns: ['storageProvider'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'NewsMedia',
        index: 'NewsMedia_storageStatus_idx_5da7735b',
        columns: ['storageStatus'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
