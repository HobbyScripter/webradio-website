import type { Metadata } from 'next';
import { connection } from 'next/server';
import LegalDocument from '@/components/public/LegalDocument';
import ContactForm from '@/components/public/ContactForm';
import { getLegalDetails, impressumSections } from '@/lib/legal';
import { isContactFormEnabled } from '@/lib/contact';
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
    path: '/impressum',
    title: legalPageTitle('IMPRESSUM', t),
    description: legalPageDescription('IMPRESSUM', t),
    robots: await legalPageRobots('IMPRESSUM', locale, complete),
  });
}

export default async function ImpressumPage({ params }: { params: Promise<{ locale: string }> }) {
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
      published = await getCachedLegalDocument('IMPRESSUM', locale);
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
    <>
      <LegalDocument
        title={legalPageTitle('IMPRESSUM', t)}
        description={legalPageDescription('IMPRESSUM', t)}
        details={details}
        sections={details.complete ? impressumSections(details.operator) : []}
        content={published?.content ?? null}
        unavailable={unavailable}
        languageNotice={languageNotice}
        labels={legalDocumentLabels(t)}
      />
      {isContactFormEnabled() ? (
        <div className="mx-auto -mt-16 w-full max-w-3xl px-4 sm:px-6 lg:px-8">
          <ContactForm />
        </div>
      ) : null}
    </>
  );
}
