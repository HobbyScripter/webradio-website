/**
 * In-memory stand-in for the Prisma 8 collection API.
 *
 * Only the surface the station services use is implemented: `where`, `first`,
 * `all`, `create`, `orderBy`, `include` and `update`. Equality filters are
 * matched field by field; ordering is a no-op because the tests assert content,
 * not row order. The database is a singleton so a `jest.mock('@/lib/db')`
 * factory can hand the exact same instance to the module under test.
 */
import 'temporal-polyfill/global';

type Row = Record<string, unknown>;

/** A fake row always has an id, so tests can pass it to service methods. */
export type FakeRow = Row & { id: string };

let counter = 0;

function nextId(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter}`;
}

function matches(row: Row, conditions: Row): boolean {
  return Object.entries(conditions).every(([key, value]) => row[key] === value);
}

function makeQuery(rows: Row[], conditions: Row) {
  const list = () => rows.filter((row) => matches(row, conditions));

  const query = {
    where(next: Row) {
      return makeQuery(rows, { ...conditions, ...next });
    },
    orderBy() {
      return query;
    },
    include() {
      return query;
    },
    select() {
      return query;
    },
    async first(): Promise<FakeRow | null> {
      const row = list()[0];
      return row ? ({ ...row } as FakeRow) : null;
    },
    async all(): Promise<FakeRow[]> {
      return list().map((row) => ({ ...row }) as FakeRow);
    },
    async update(patch: Row): Promise<Row | null> {
      const row = list()[0];
      if (!row) {
        return null;
      }
      Object.assign(row, patch, { updatedAt: Temporal.Now.instant() });
      return { ...row };
    },
  };

  return query;
}

export function createTable(prefix: string, defaults: () => Row) {
  const rows: Row[] = [];

  return {
    rows,
    where(conditions: Row) {
      return makeQuery(rows, conditions);
    },
    async first(conditions: Row = {}): Promise<FakeRow | null> {
      const row = rows.find((entry) => matches(entry, conditions));
      return row ? ({ ...row } as FakeRow) : null;
    },
    async all(): Promise<FakeRow[]> {
      return rows.map((row) => ({ ...row }) as FakeRow);
    },
    async create(data: Row): Promise<FakeRow> {
      const now = Temporal.Now.instant();
      const row: Row = {
        id: nextId(prefix),
        createdAt: now,
        updatedAt: now,
        ...defaults(),
        ...data,
      };
      rows.push(row);
      return { ...row } as FakeRow;
    },
  };
}

function createTables() {
  return {
    RadioStation: createTable('station', () => ({
      description: null,
      language: null,
      genre: null,
      streamUrl: null,
      streamFormat: null,
      websiteUrl: null,
      publicEmail: null,
      socialMedia: null,
      logoUrl: null,
      type: 'UNKNOWN',
      isVerifiedPartner: false,
      partnerStatus: 'NONE',
      submittedBy: null,
      submittedAsSelf: false,
      publishedAt: null,
      suspendedAt: null,
      suspendedUntil: null,
      lastStreamCheck: null,
      streamIsReachable: null,
    })),
    RadioStationSubmission: createTable('submission', () => ({
      userId: null,
      contactEmail: null,
      contactName: null,
      locale: null,
      submittedAsSelf: false,
      rejectionReason: null,
      moderationNote: null,
    })),
    RadioStationModeration: createTable('moderation', () => ({
      internalNote: null,
      performedBy: 'admin-1',
    })),
    RadioStationSuspension: createTable('suspension', () => ({
      internalNote: null,
      suspendedUntil: null,
      liftedAt: null,
      liftedBy: null,
    })),
    RadioStationMessage: createTable('message', () => ({ userId: null })),
    RadioStationPartnerHistory: createTable('partner-history', () => ({
      details: null,
      performedBy: null,
    })),
    DataSource: createTable('source', () => ({
      country: null,
      termsOfUse: null,
      contactEmail: null,
      canImport: false,
      lastImportAt: null,
      lastImportStatus: null,
      errorLog: null,
    })),
    User: createTable('user', () => ({
      name: null,
      role: 'USER',
      locale: null,
      status: 'ACTIVE',
    })),
  };
}

export type FakeTables = ReturnType<typeof createTables>;

export const fakeDb = {
  orm: {
    public: createTables(),
  },
};

/** Clear every table and the id counter between tests. */
export function resetFakeDb(): void {
  counter = 0;
  const publicTables = fakeDb.orm.public as unknown as Record<
    string,
    { rows: Row[] }
  >;
  for (const value of Object.values(publicTables)) {
    value.rows.length = 0;
  }
}
