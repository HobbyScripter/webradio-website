/**
 * Localized chrome for the public legal pages.
 *
 * Only interface labels (titles, descriptions, navigation, notices) come from
 * the message catalogues. The legal texts themselves stay German originals or
 * approved translations from the database; no legal content is invented here.
 */
import type { Locale } from '@/i18n/config';
import type { Translator } from '@/i18n/translate';
import { LEGAL_PAGE_PATHS } from './legal-labels';

export type LegalPageKey = 'IMPRESSUM' | 'DATENSCHUTZ' | 'NUTZUNGSBEDINGUNGEN';

export type LegalDocumentLabels = {
  eyebrow: string;
  moreAria: string;
  pendingTitle: string;
  pendingBody: string;
  pendingMissing: string;
  unavailableTitle: string;
  unavailableBody: string;
  nav: { href: string; label: string }[];
};

export function legalPageTitle(type: LegalPageKey, t: Translator): string {
  if (type === 'IMPRESSUM') return t('legal.impressumTitle');
  if (type === 'DATENSCHUTZ') return t('legal.privacyTitle');
  return t('legal.termsTitle');
}

export function legalPageDescription(type: LegalPageKey, t: Translator): string {
  if (type === 'IMPRESSUM') return t('legal.impressumDescription');
  if (type === 'DATENSCHUTZ') return t('legal.privacyDescription');
  return t('legal.termsDescription');
}

export function legalDocumentLabels(t: Translator): LegalDocumentLabels {
  return {
    eyebrow: t('legal.eyebrow'),
    moreAria: t('legal.moreAria'),
    pendingTitle: t('legal.pendingTitle'),
    pendingBody: t('legal.pendingBody'),
    pendingMissing: t('legal.pendingMissing'),
    unavailableTitle: t('legal.unavailableTitle'),
    unavailableBody: t('legal.unavailableBody'),
    nav: [
      { href: LEGAL_PAGE_PATHS.IMPRESSUM, label: t('legal.impressumTitle') },
      { href: LEGAL_PAGE_PATHS.DATENSCHUTZ, label: t('legal.privacyTitle') },
      { href: LEGAL_PAGE_PATHS.NUTZUNGSBEDINGUNGEN, label: t('legal.termsTitle') },
    ],
  };
}

/**
 * Honest language notice: only an actually translated document is labelled as
 * a translation. When the German original is shown, the notice says exactly
 * that. German pages show no notice.
 */
export function legalLanguageNotice(
  locale: Locale,
  translated: boolean,
  t: Translator,
): string | null {
  if (locale === 'de') return null;
  return translated ? t('legal.translationNotice') : t('legal.germanOriginalNote');
}
