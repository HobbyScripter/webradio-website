/**
 * @jest-environment node
 *
 * The station directory must be complete in German (source) and Dutch, and must
 * not break the other catalogues. These keys are pinned so a future edit cannot
 * silently drop a form label, a status or an e-mail text.
 */
import { LOCALES } from '../config';
import { MESSAGES } from '../messages';
import { collectKeys, lookupPath } from '../translate';

const REQUIRED = [
  'radioStation.title',
  'radioStation.submit.title',
  'radioStation.submit.contactEmail',
  'radioStation.submit.success',
  'radioStation.account.withdraw',
  'radioStation.admin.approve',
  'radioStation.admin.reject',
  'radioStation.admin.lift',
  'radioStation.status.PUBLISHED',
  'radioStation.status.REJECTED',
  'radioStation.status.SUSPENDED',
  'radioStation.status.WITHDRAWN',
  'radioStation.emails.submissionSubject',
  'radioStation.emails.rejectionBody',
  'radioStation.emails.suspensionBody',
  'radioStation.emails.liftBody',
  'nav.radioStations',
  'admin.navRadioStations',
  'admin.navDataSources',
  'account.navRadioStations',
] as const;

describe('station directory catalogue', () => {
  it.each(LOCALES)('%s carries every required key', (locale) => {
    for (const key of REQUIRED) {
      const value = lookupPath(MESSAGES[locale], key);
      expect(typeof value).toBe('string');
      expect(String(value).trim().length).toBeGreaterThan(0);
    }
  });

  it.each(LOCALES.filter((locale) => locale !== 'de'))(
    '%s keeps the German placeholder names',
    (locale) => {
      const placeholder = /\{(\w+)\}/g;
      const germanKeys = collectKeys(MESSAGES.de).filter((key) =>
        key.startsWith('radioStation.emails.'),
      );

      for (const key of germanKeys) {
        const german = String(lookupPath(MESSAGES.de, key) ?? '');
        const translated = String(lookupPath(MESSAGES[locale], key) ?? '');
        const expected = [...german.matchAll(placeholder)].map((match) => match[1]).sort();
        const actual = [...translated.matchAll(placeholder)].map((match) => match[1]).sort();
        expect({ key, actual }).toEqual({ key, actual: expected });
      }
    },
  );

  it('uses German as the source language for the directory', () => {
    expect(String(lookupPath(MESSAGES.de, 'radioStation.title'))).toContain('Senderverzeichnis');
    expect(String(lookupPath(MESSAGES.de, 'radioStation.account.withdraw'))).toBe('Zurückziehen');
  });

  it('provides Dutch for the directory', () => {
    expect(String(lookupPath(MESSAGES.nl, 'radioStation.title'))).toContain('zenderoverzicht');
    expect(String(lookupPath(MESSAGES.nl, 'radioStation.account.withdraw'))).toBe('Intrekken');
    expect(String(lookupPath(MESSAGES.nl, 'radioStation.status.SUSPENDED'))).toBe('Geschorst');
  });
});
