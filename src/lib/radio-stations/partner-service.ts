/**
 * Partner management for directory stations.
 *
 * `partnerStatus` is a small, fixed vocabulary; `isVerifiedPartner` is derived
 * from it rather than edited independently, so the public badge can never
 * disagree with the administration view. Every change appends a history row.
 */
import 'temporal-polyfill/global';
import { db } from '@/lib/db';
import { instantToIso, toPublicStation, type PublicStation, type StationRow } from './policy';

export const PARTNER_STATUSES = ['NONE', 'REQUESTED', 'PARTNER', 'FORMER_PARTNER'] as const;

export type PartnerStatus = (typeof PARTNER_STATUSES)[number];

export function isPartnerStatus(value: unknown): value is PartnerStatus {
  return typeof value === 'string' && (PARTNER_STATUSES as readonly string[]).includes(value);
}

export class PartnerStatusError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PartnerStatusError';
  }
}

/** Serialized row for the administration partner list. */
export type PartnerAdminRow = {
  id: string;
  name: string;
  country: string;
  status: string;
  partnerStatus: string;
  isVerifiedPartner: boolean;
  publishedAt: string | null;
};

export function toPartnerAdminRow(row: StationRow): PartnerAdminRow {
  return {
    id: row.id,
    name: row.name,
    country: row.country,
    status: row.status,
    partnerStatus: row.partnerStatus,
    isVerifiedPartner: row.isVerifiedPartner,
    publishedAt: instantToIso(row.publishedAt),
  };
}

export class PartnerService {
  /** Change the partner status of a station and record who did it. */
  static async setPartnerStatus(
    stationId: string,
    status: string,
    performedBy?: string,
  ): Promise<StationRow> {
    if (!isPartnerStatus(status)) {
      throw new PartnerStatusError('Unbekannter Partnerstatus.');
    }

    const station = await db.orm.public.RadioStation.first({ id: stationId });
    if (!station) {
      throw new PartnerStatusError('Sender nicht gefunden.');
    }

    const updated = await db.orm.public.RadioStation.where({ id: stationId }).update({
      partnerStatus: status,
      isVerifiedPartner: status === 'PARTNER',
    });
    if (!updated) {
      throw new PartnerStatusError('Sender nicht gefunden.');
    }

    await db.orm.public.RadioStationPartnerHistory.create({
      stationId,
      action: status,
      details: `Von ${station.partnerStatus} zu ${status}`,
      performedBy: performedBy ?? null,
    });

    return updated;
  }

  static async getPartnerHistory(stationId: string) {
    return db.orm.public.RadioStationPartnerHistory.where({ stationId })
      .orderBy((entry) => entry.createdAt.desc())
      .all();
  }

  /** Public partners: verified partners that are also published. */
  static async getPartners(filters?: { country?: string }): Promise<PublicStation[]> {
    const where: {
      partnerStatus: string;
      status: 'PUBLISHED';
      country?: string;
    } = { partnerStatus: 'PARTNER', status: 'PUBLISHED' };

    if (filters?.country) {
      where.country = filters.country.toUpperCase();
    }

    const rows = await db.orm.public.RadioStation.where(where)
      .orderBy((station) => station.name.asc())
      .all();

    return rows.map(toPublicStation);
  }

  /** Administration view: every station, so a status can be set before publishing. */
  static async listForAdmin() {
    return db.orm.public.RadioStation.all();
  }
}
