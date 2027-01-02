import type { Locale } from '@/i18n/config';
import { getCachedLegalDocument } from './cached-content';
import type { LegalDocumentType } from './legal-document-service';
import { findLegalContentProblems } from './legal-template';

type LegalRobots = { index: false; follow: false };

/**
 * Legal pages stay out of search indexes while operator details are missing or
 * the published database text fails the content guard (placeholders, foreign
 * responsible party). The page itself still renders; only `robots` changes.
 */
export async function legalPageRobots(
  type: LegalDocumentType,
  locale: Locale,
  complete: boolean,
): Promise<LegalRobots | undefined> {
  if (!complete) return { index: false, follow: false };
  if (process.env['NEXT_PHASE'] === 'phase-production-build') {
    return { index: false, follow: false };
  }
  try {
    const published = await getCachedLegalDocument(type, locale);
    const content = published?.content?.trim() ?? '';
    if (content !== '' && findLegalContentProblems(content).length > 0) {
      return { index: false, follow: false };
    }
    return undefined;
  } catch {
    return { index: false, follow: false };
  }
}
