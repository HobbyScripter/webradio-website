import Link from '@/i18n/navigation';
import { getServerAuthSession } from '@/lib/server-auth';
import { listOutstandingLegalConsents } from '@/lib/legal-document-service';
import { describeErrorChain } from '@/lib/db-error-diagnostics';
import { LEGAL_PAGE_PATHS } from '@/lib/legal-labels';
import { legalPageTitle } from '@/lib/legal-page-labels';
import { acceptLegalVersionAction } from '@/app/[locale]/(public)/legal-consent-action';
import { CheckIcon } from '@/components/ui/icons';
import { getI18n } from '@/i18n/server';

/**
 * Notice for signed-in users after a new terms or privacy version has been
 * published with "renewed consent" enabled. It is rendered inside a Suspense
 * boundary, so public pages keep their partial prerender.
 *
 * Read errors are not swallowed: an unreadable legal document must not look
 * like "no consent needed". The failure is shown as an inline error state in
 * the banner instead of escalating the whole public page to the global error
 * boundary.
 */
export default async function LegalConsentNotice() {
  const session = await getServerAuthSession();
  if (!session) return null;

  let outstanding: Awaited<ReturnType<typeof listOutstandingLegalConsents>>;
  try {
    outstanding = await listOutstandingLegalConsents(session.user.id);
  } catch (error) {
    console.error('[legal-consent-notice] load failure', describeErrorChain(error));
    const { t } = await getI18n();
    return (
      <div role="alert" className="border-b border-rose-400/20 bg-rose-500/[0.07]">
        <div className="mx-auto w-full max-w-7xl px-4 py-3 text-sm text-rose-100 sm:px-6 lg:px-8">
          {t('legal.consentNoticeError')}
        </div>
      </div>
    );
  }
  if (outstanding.length === 0) return null;

  const { t } = await getI18n();
  const names = outstanding.map((document) => legalPageTitle(document.type, t));
  const joined = names.join(` ${t('legal.documentAnd')} `);
  const body =
    outstanding.length === 1
      ? t('legal.consentNoticeBodyOne', { document: joined })
      : t('legal.consentNoticeBodyMany', { documents: joined });

  return (
    <div className="border-b border-amber-400/20 bg-amber-500/[0.07]">
      <div className="mx-auto w-full max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold text-amber-100">{t('legal.consentNoticeTitle')}</p>
            <p className="mt-1 text-sm leading-relaxed text-amber-100/80">{body}</p>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {outstanding.map((document) => (
                <Link
                  key={document.id}
                  href={LEGAL_PAGE_PATHS[document.type]}
                  className="text-amber-200 underline underline-offset-4 hover:text-white"
                >
                  {t('legal.consentNoticeRead', {
                    document: legalPageTitle(document.type, t),
                    version: document.versionNumber,
                  })}
                </Link>
              ))}
            </div>
          </div>

          <form action={acceptLegalVersionAction} className="shrink-0">
            <input type="hidden" name="next" value="/" />
            {outstanding.map((document) => (
              <input key={document.id} type="hidden" name="documentId" value={document.id} />
            ))}
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-amber-950 transition-colors hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200"
            >
              <CheckIcon className="h-4 w-4" /> {t('legal.consentNoticeConfirm')}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
