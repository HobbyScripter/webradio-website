#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f/contract';
import endContract from '../../snapshots/06df28366f9beda389b0c2f0a413f78e888e4d52fea5a0433ac60bdc14b7b79f/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/54dabe3531cee8f15f34ce593176264e14e7db1cefb19c84bcd12f75ad99a33f/contract';
import startContract from '../../snapshots/54dabe3531cee8f15f34ce593176264e14e7db1cefb19c84bcd12f75ad99a33f/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropColumn({ schema: 'public', table: 'DownloadEvent', column: 'browser' }),
      this.dropColumn({ schema: 'public', table: 'DownloadEvent', column: 'browserVersion' }),
      this.dropColumn({ schema: 'public', table: 'DownloadEvent', column: 'countryCode' }),
      this.dropColumn({ schema: 'public', table: 'DownloadEvent', column: 'deviceClass' }),
      this.dropColumn({ schema: 'public', table: 'DownloadEvent', column: 'os' }),
      this.dropColumn({ schema: 'public', table: 'DownloadEvent', column: 'referrerHost' }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
