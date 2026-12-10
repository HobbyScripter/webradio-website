/**
 * @jest-environment node
 */
import 'temporal-polyfill/global';

jest.mock('@/lib/db', () => {
  const { fakeDb } = require('../test-support/fake-db');
  return { db: fakeDb };
});

import {
  PartnerService,
  PartnerStatusError,
  isPartnerStatus,
} from '../partner-service';
import { DataSourceService, DataSourceError } from '../datasource-service';
import { fakeDb, resetFakeDb } from '../test-support/fake-db';

const tables = fakeDb.orm.public;

beforeEach(() => {
  resetFakeDb();
});

async function seedStation(overrides: Record<string, unknown> = {}) {
  return tables.RadioStation.create({
    name: 'Station',
    slug: 'station',
    country: 'DE',
    status: 'PUBLISHED',
    partnerStatus: 'NONE',
    ...overrides,
  });
}

describe('partner management', () => {
  it('validates the fixed partner vocabulary', () => {
    expect(isPartnerStatus('PARTNER')).toBe(true);
    expect(isPartnerStatus('FORMER_PARTNER')).toBe(true);
    expect(isPartnerStatus('partner')).toBe(false);
    expect(isPartnerStatus('VIP')).toBe(false);
  });

  it('derives the public badge from the status and records history', async () => {
    const station = await seedStation();

    const updated = await PartnerService.setPartnerStatus(station.id, 'PARTNER', 'admin-1');

    expect(updated.partnerStatus).toBe('PARTNER');
    expect(updated.isVerifiedPartner).toBe(true);
    expect(tables.RadioStationPartnerHistory.rows[0]).toMatchObject({
      stationId: station.id,
      action: 'PARTNER',
      performedBy: 'admin-1',
    });
  });

  it('removes the badge when a partnership ends', async () => {
    const station = await seedStation({ partnerStatus: 'PARTNER', isVerifiedPartner: true });

    const updated = await PartnerService.setPartnerStatus(station.id, 'FORMER_PARTNER');

    expect(updated.partnerStatus).toBe('FORMER_PARTNER');
    expect(updated.isVerifiedPartner).toBe(false);
  });

  it('rejects an unknown status and an unknown station', async () => {
    const station = await seedStation();
    await expect(
      PartnerService.setPartnerStatus(station.id, 'VIP'),
    ).rejects.toBeInstanceOf(PartnerStatusError);
    await expect(
      PartnerService.setPartnerStatus('missing', 'PARTNER'),
    ).rejects.toBeInstanceOf(PartnerStatusError);
  });

  it('lists only published partners publicly', async () => {
    await seedStation({ name: 'Partner', slug: 'partner', partnerStatus: 'PARTNER' });
    await seedStation({
      name: 'Former',
      slug: 'former',
      partnerStatus: 'FORMER_PARTNER',
    });
    await seedStation({
      name: 'Hidden partner',
      slug: 'hidden',
      partnerStatus: 'PARTNER',
      status: 'SUSPENDED',
    });

    const partners = await PartnerService.getPartners();
    expect(partners.map((entry) => entry.name)).toEqual(['Partner']);
  });

  it('exposes every station to the administration view', async () => {
    await seedStation({ name: 'A', slug: 'a' });
    await seedStation({ name: 'B', slug: 'b', status: 'DRAFT' });

    await expect(PartnerService.listForAdmin()).resolves.toHaveLength(2);
  });
});

describe('data sources', () => {
  const valid = {
    name: 'Freie Radios',
    websiteUrl: 'https://example.com/directory',
    country: 'de',
    sourceType: 'DIRECTORY',
    canImport: true,
  };

  it('creates a source with normalized country and an import flag', async () => {
    const source = await DataSourceService.createSource(valid);

    expect(source.country).toBe('DE');
    expect(source.canImport).toBe(true);
    expect(source.lastImportAt).toBeNull();
  });

  it('defaults canImport to false', async () => {
    const source = await DataSourceService.createSource({ ...valid, canImport: undefined });
    expect(source.canImport).toBe(false);
  });

  it('refuses a non-HTTP source URL', async () => {
    await expect(
      DataSourceService.createSource({ ...valid, websiteUrl: 'ftp://example.com' }),
    ).rejects.toBeInstanceOf(DataSourceError);
    await expect(
      DataSourceService.createSource({ ...valid, websiteUrl: 'http://127.0.0.1/x' }),
    ).rejects.toBeInstanceOf(DataSourceError);
  });

  it('serializes dates as ISO strings for the API', async () => {
    await DataSourceService.createSource(valid);
    const sources = await DataSourceService.getSources();

    expect(sources).toHaveLength(1);
    expect(sources[0]!.lastImportAt).toBeNull();
    expect(typeof sources[0]!.name).toBe('string');
  });

  it('records an import result', async () => {
    const source = await DataSourceService.createSource(valid);
    const updated = await DataSourceService.recordImport(source.id, 'FAILED', 'rate limited');

    expect(updated?.lastImportStatus).toBe('FAILED');
    expect(updated?.errorLog).toBe('rate limited');
    expect(updated?.lastImportAt).not.toBeNull();
  });

  it('refuses to update a missing source', async () => {
    await expect(DataSourceService.updateSource('missing', { name: 'X' })).rejects.toBeInstanceOf(
      DataSourceError,
    );
  });

  it('validates an updated URL', async () => {
    const source = await DataSourceService.createSource(valid);
    await expect(
      DataSourceService.updateSource(source.id, { websiteUrl: 'http://10.0.0.1/x' }),
    ).rejects.toBeInstanceOf(DataSourceError);
  });
});
