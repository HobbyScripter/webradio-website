import type { Metadata } from 'next';
import { connection } from 'next/server';
import LegalDocument from '@/components/public/LegalDocument';
import {
  getLegalDetails,
  isMailDeliveryConfigured,
  isTranslationConfigured,
  privacySections,
} from '@/lib/legal';
import { getCachedLegalDocument } from '@/lib/cached-content';
import { legalPageRobots } from '@/lib/legal-metadata';
import {
  legalDocumentLabels,
  legalLanguageNotice,
  legalPageDescription,
  legalPageTitle,
} from '@/lib/legal-page-labels';
import { pageMetadata } from '@/lib/seo';
import { createServerI18n, getLocaleFromParams } from '@/i18n/server';

export const instant = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { complete } = getLegalDetails();
  const locale = await getLocaleFromParams(params);
  const { t } = createServerI18n(locale);
  return pageMetadata({
    locale,
    path: '/datenschutz',
    title: legalPageTitle('DATENSCHUTZ', t),
    description: legalPageDescription('DATENSCHUTZ', t),
    robots: await legalPageRobots('DATENSCHUTZ', locale, complete),
  });
}

export default async function DatenschutzPage({ params }: { params: Promise<{ locale: string }> }) {
  if (process.env['NODE_ENV'] !== 'test') {
    await connection();
  }
  const details = getLegalDetails();
  const locale = await getLocaleFromParams(params);
  const { t } = createServerI18n(locale);

  let published: Awaited<ReturnType<typeof getCachedLegalDocument>> = null;
  let unavailable = false;
  if (process.env['NEXT_PHASE'] !== 'phase-production-build') {
    try {
      published = await getCachedLegalDocument('DATENSCHUTZ', locale);
    } catch {
      // A database failure must never fall back to the built-in template.
      unavailable = true;
    }
  }

  const hasPublishedContent = Boolean(published?.content && published.content.trim().length > 0);
  const languageNotice = unavailable
    ? null
    : hasPublishedContent
      ? legalLanguageNotice(locale, published?.translated === true, t)
      : details.complete
        ? legalLanguageNotice(locale, false, t)
        : null;

  return (
    <LegalDocument
      title={legalPageTitle('DATENSCHUTZ', t)}
      description={legalPageDescription('DATENSCHUTZ', t)}
      details={details}
      sections={
        details.complete
          ? privacySections(details.operator, isMailDeliveryConfigured(), isTranslationConfigured())
          : []
      }
      content={published?.content ?? null}
      unavailable={unavailable}
      languageNotice={languageNotice}
      labels={legalDocumentLabels(t)}
    />
  );
}
