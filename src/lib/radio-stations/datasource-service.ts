/**
 * External directory sources (partners, public directories).
 *
 * A source is metadata about where station data may come from; nothing is
 * imported automatically here. `canImport` records whether the source's terms
 * allow an import, and every import attempt leaves a status and an error log.
 */
import 'temporal-polyfill/global';
import { z } from 'zod';
import { db } from '@/lib/db';
import { StreamSecurityService } from './stream-security';

const optionalText = (max: number) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().trim().max(max).optional(),
  );

const optionalEmail = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().trim().email().optional(),
);

export const dataSourceSchema = z.object({
  name: z.string().trim().min(2).max(120),
  websiteUrl: z.string().trim().url(),
  country: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z
      .string()
      .trim()
      .regex(/^[A-Za-z]{2}$/)
      .transform((value) => value.toUpperCase())
      .optional(),
  ),
  sourceType: z.string().trim().min(2).max(50),
  termsOfUse: optionalText(2000),
  contactEmail: optionalEmail,
  canImport: z.boolean().optional().default(false),
});

export type DataSourceInput = z.infer<typeof dataSourceSchema>;

export class DataSourceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DataSourceError';
  }
}

export type DataSourceDto = {
  id: string;
  name: string;
  websiteUrl: string;
  country: string | null;
  sourceType: string;
  termsOfUse: string | null;
  contactEmail: string | null;
  canImport: boolean;
  lastImportAt: string | null;
  lastImportStatus: string | null;
  errorLog: string | null;
};

/** Explicit serializer: never hand a raw Temporal.Instant to JSON. */
export function toDataSourceDto(row: {
  id: string;
  name: string;
  websiteUrl: string;
  country: string | null;
  sourceType: string;
  termsOfUse: string | null;
  contactEmail: string | null;
  canImport: boolean;
  lastImportAt: Temporal.Instant | null;
  lastImportStatus: string | null;
  errorLog: string | null;
}): DataSourceDto {
  return {
    id: row.id,
    name: row.name,
    websiteUrl: row.websiteUrl,
    country: row.country,
    sourceType: row.sourceType,
    termsOfUse: row.termsOfUse,
    contactEmail: row.contactEmail,
    canImport: row.canImport,
    lastImportAt: row.lastImportAt ? row.lastImportAt.toString() : null,
    lastImportStatus: row.lastImportStatus,
    errorLog: row.errorLog,
  };
}

export class DataSourceService {
  static async createSource(data: unknown) {
    const validated = dataSourceSchema.parse(data);

    const urlCheck = StreamSecurityService.validateOutboundUrl(validated.websiteUrl);
    if (!urlCheck.valid) {
      throw new DataSourceError(urlCheck.error ?? 'Ungültige Quellen-URL');
    }

    return db.orm.public.DataSource.create({
      name: validated.name,
      websiteUrl: validated.websiteUrl,
      country: validated.country ?? null,
      sourceType: validated.sourceType,
      termsOfUse: validated.termsOfUse ?? null,
      contactEmail: validated.contactEmail ?? null,
      canImport: validated.canImport,
    });
  }

  static async getSources(filters?: { country?: string; canImport?: boolean }) {
    const where: { country?: string; canImport?: boolean } = {};
    if (filters?.country) {
      where.country = filters.country.toUpperCase();
    }
    if (filters?.canImport !== undefined) {
      where.canImport = filters.canImport;
    }

    const rows = await db.orm.public.DataSource.where(where)
      .orderBy((source) => source.name.asc())
      .all();
    return rows.map(toDataSourceDto);
  }

  static async updateSource(id: string, data: unknown) {
    const existing = await db.orm.public.DataSource.first({ id });
    if (!existing) {
      throw new DataSourceError('Datenquelle nicht gefunden.');
    }

    const validated = dataSourceSchema.partial().parse(data);
    if (validated.websiteUrl) {
      const urlCheck = StreamSecurityService.validateOutboundUrl(validated.websiteUrl);
      if (!urlCheck.valid) {
        throw new DataSourceError(urlCheck.error ?? 'Ungültige Quellen-URL');
      }
    }

    return db.orm.public.DataSource.where({ id }).update(validated);
  }

  static async recordImport(sourceId: string, status: string, errorLog?: string) {
    return db.orm.public.DataSource.where({ id: sourceId }).update({
      lastImportAt: Temporal.Now.instant(),
      lastImportStatus: status,
      errorLog: errorLog ?? null,
    });
  }
}
