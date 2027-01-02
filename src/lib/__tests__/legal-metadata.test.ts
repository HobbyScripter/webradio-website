import { legalPageRobots } from '../legal-metadata';

const mockGetCachedLegalDocument = jest.fn();
jest.mock('@/lib/cached-content', () => ({
  getCachedLegalDocument: (...args: unknown[]) => mockGetCachedLegalDocument(...args),
}));

const savedNextPhase = process.env['NEXT_PHASE'];

beforeEach(() => {
  mockGetCachedLegalDocument.mockReset();
  delete process.env['NEXT_PHASE'];
});

afterAll(() => {
  if (savedNextPhase === undefined) {
    delete process.env['NEXT_PHASE'];
  } else {
    process.env['NEXT_PHASE'] = savedNextPhase;
  }
});

describe('legalPageRobots', () => {
  it('keeps pages out of indexes while operator details are incomplete', async () => {
    await expect(legalPageRobots('IMPRESSUM', 'de', false)).resolves.toEqual({
      index: false,
      follow: false,
    });
    expect(mockGetCachedLegalDocument).not.toHaveBeenCalled();
  });

  it('keeps pages out of indexes during the production build phase', async () => {
    process.env['NEXT_PHASE'] = 'phase-production-build';

    await expect(legalPageRobots('IMPRESSUM', 'de', true)).resolves.toEqual({
      index: false,
      follow: false,
    });
    expect(mockGetCachedLegalDocument).not.toHaveBeenCalled();
  });

  it('allows indexing when details are complete and no published text exists', async () => {
    mockGetCachedLegalDocument.mockResolvedValue(null);

    await expect(legalPageRobots('IMPRESSUM', 'de', true)).resolves.toBeUndefined();
  });

  it('keeps pages out of indexes when published content contains a placeholder', async () => {
    mockGetCachedLegalDocument.mockResolvedValue({
      content: 'Anbieter: [Vollständiger Anbietername]',
    });

    await expect(legalPageRobots('DATENSCHUTZ', 'de', true)).resolves.toEqual({
      index: false,
      follow: false,
    });
  });

  it('keeps pages out of indexes when the published text names a foreign responsible party', async () => {
    mockGetCachedLegalDocument.mockResolvedValue({
      content: 'Verantwortlicher: vercel.com',
    });

    await expect(legalPageRobots('DATENSCHUTZ', 'de', true)).resolves.toEqual({
      index: false,
      follow: false,
    });
  });

  it('keeps pages out of indexes when the database lookup fails', async () => {
    mockGetCachedLegalDocument.mockRejectedValue(new Error('database unavailable'));

    await expect(legalPageRobots('DATENSCHUTZ', 'de', true)).resolves.toEqual({
      index: false,
      follow: false,
    });
  });

  it('allows indexing when published content passes the content guard', async () => {
    mockGetCachedLegalDocument.mockResolvedValue({
      content: 'Gültiger Rechtstext mit vollständigen Angaben.',
    });

    await expect(legalPageRobots('IMPRESSUM', 'de', true)).resolves.toBeUndefined();
  });
});
