/**
 * @jest-environment node
 *
 * Published legal document reads: a missing document returns null, a database
 * failure throws a typed error (never silently "no document") and the log entry
 * contains only error names/codes, never messages or SQL.
 */
import 'temporal-polyfill/global';
import * as dbModule from '@/lib/db';
import {
  LegalDocumentUnavailableError,
  getPublishedLegalDocument,
} from '../legal-document-service';

jest.mock('@/lib/db', () => {
  const state: { rows: Record<string, unknown>[]; fail: Error | null } = {
    rows: [],
    fail: null,
  };
  return {
    __legalState: state,
    db: {
      orm: {
        public: {
          LegalDocument: {
            where: () => ({
              orderBy: () => ({
                all: async () => {
                  if (state.fail) throw state.fail;
                  return state.rows;
                },
              }),
            }),
          },
        },
      },
    },
  };
});

const state = (
  dbModule as unknown as {
    __legalState: { rows: Record<string, unknown>[]; fail: Error | null };
  }
).__legalState;

const NOW = Temporal.Instant.from('2026-12-29T12:00:00Z');

const row = {
  id: 'legal-1',
  type: 'DATENSCHUTZ',
  versionNumber: 3,
  title: 'Datenschutzerklärung',
  content: '## Datenschutz\n\nText.',
  changeDescription: null,
  status: 'PUBLISHED',
  requiresConsent: false,
  createdBy: 'admin-1',
  publishedBy: 'admin-1',
  createdAt: NOW,
  updatedAt: NOW,
  publishedAt: NOW,
};

let consoleError: jest.SpyInstance;

beforeEach(() => {
  state.rows = [];
  state.fail = null;
  consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  consoleError.mockRestore();
});

describe('getPublishedLegalDocument', () => {
  it('returns null only when no published document exists', async () => {
    await expect(getPublishedLegalDocument('DATENSCHUTZ')).resolves.toBeNull();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('returns the published version for the German default locale', async () => {
    state.rows = [row];

    const version = await getPublishedLegalDocument('DATENSCHUTZ');

    expect(version).toMatchObject({
      id: 'legal-1',
      type: 'DATENSCHUTZ',
      versionNumber: 3,
      content: row.content,
    });
    expect(version).not.toHaveProperty('translated');
  });

  it('throws LegalDocumentUnavailableError instead of returning null on a database failure', async () => {
    state.fail = Object.assign(new Error('password=super-secret connection failed'), {
      code: '08006',
    });

    await expect(getPublishedLegalDocument('DATENSCHUTZ')).rejects.toBeInstanceOf(
      LegalDocumentUnavailableError,
    );
  });

  it('logs only error names and codes, never the raw error message', async () => {
    state.fail = Object.assign(new Error('password=super-secret connection failed'), {
      code: '08006',
    });

    await expect(getPublishedLegalDocument('DATENSCHUTZ')).rejects.toThrow(
      LegalDocumentUnavailableError,
    );

    expect(consoleError).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(consoleError.mock.calls);
    expect(logged).toContain('legal-document:getPublished:DATENSCHUTZ');
    expect(logged).toContain('08006');
    expect(logged).not.toContain('super-secret');
    expect(logged).not.toContain('password=');
  });
});
