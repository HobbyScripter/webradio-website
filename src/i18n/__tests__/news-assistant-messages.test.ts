/**
 * @jest-environment node
 *
 * Static i18n coverage for the news assistant: every `newsAssistant.*` key
 * referenced in the new UI/server code must exist in all seven catalogues with
 * the same placeholders, and the namespace must be structurally complete.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { LOCALES } from '../config';
import { MESSAGES } from '../messages';
import { collectKeys, compareMessages, lookupPath } from '../translate';
import { NEWS_ASSISTANT_VALIDATION_KEYS } from '@/lib/news-assistant/schema';

const ROOT = process.cwd();

const SOURCE_FILES = [
  'src/components/news-assistant/NewsAssistantForm.tsx',
  'src/app/[locale]/(admin)/admin/news/assistant/page.tsx',
  'src/app/[locale]/(admin)/admin/news/page.tsx',
  'src/app/[locale]/(admin)/layout.tsx',
  'src/lib/news-assistant/schema.ts',
  'src/lib/news-assistant/templates.ts',
  'src/app/api/admin/news/assistant/route.ts',
];

function referencedKeys(): string[] {
  const keys = new Set<string>();
  const pattern = /['"`](newsAssistant\.[A-Za-z0-9_.]+)['"`]/g;
  for (const relative of SOURCE_FILES) {
    const source = readFileSync(path.join(ROOT, relative), 'utf8');
    for (const match of source.matchAll(pattern)) {
      keys.add(match[1]!);
    }
  }
  for (const key of Object.values(NEWS_ASSISTANT_VALIDATION_KEYS)) {
    keys.add(key);
  }
  return [...keys].sort();
}

describe('newsAssistant i18n catalogue', () => {
  const sourceKeys = collectKeys(MESSAGES.de).filter((key) => key.startsWith('newsAssistant.'));
  const usedKeys = referencedKeys();

  it('finds a substantial set of referenced keys', () => {
    expect(usedKeys.length).toBeGreaterThanOrEqual(120);
    expect(sourceKeys.length).toBeGreaterThanOrEqual(120);
  });

  it.each(LOCALES)('%s defines every referenced newsAssistant key', (locale) => {
    const missing = usedKeys.filter((key) => {
      const value = lookupPath(MESSAGES[locale], key);
      return typeof value !== 'string' || value.trim().length === 0;
    });
    expect(missing).toEqual([]);
  });

  it.each(LOCALES.filter((locale) => locale !== 'de'))(
    '%s translates the complete newsAssistant namespace identically to German',
    (locale) => {
      const deTree = { newsAssistant: MESSAGES.de['newsAssistant'] };
      const localeTree = { newsAssistant: MESSAGES[locale]['newsAssistant'] };
      const { missing, extra } = compareMessages(deTree, localeTree);
      expect(missing).toEqual([]);
      expect(extra).toEqual([]);
      const placeholders = /\{(\w+)\}/g;
      const mismatches: string[] = [];
      for (const key of sourceKeys) {
        const source = lookupPath(MESSAGES.de, key) ?? '';
        const target = lookupPath(MESSAGES[locale], key) ?? '';
        const sourceNames = [...source.matchAll(placeholders)].map((m) => m[1]).sort().join(',');
        const targetNames = [...target.matchAll(placeholders)].map((m) => m[1]).sort().join(',');
        if (sourceNames !== targetNames) mismatches.push(key);
      }
      expect(mismatches).toEqual([]);
    },
  );

  it('does not leave German copy in non-German locales', () => {
    // A few spot checks for strings that would indicate an untranslated copy.
    expect(lookupPath(MESSAGES.en, 'newsAssistant.form.generate')).not.toBe('Prompt generieren');
    expect(lookupPath(MESSAGES.fr, 'newsAssistant.title')).not.toBe(
      lookupPath(MESSAGES.de, 'newsAssistant.title'),
    );
    expect(lookupPath(MESSAGES.pl, 'newsAssistant.form.reset')).not.toBe(
      lookupPath(MESSAGES.de, 'newsAssistant.form.reset'),
    );
    expect(lookupPath(MESSAGES.es, 'newsAssistant.prompt.copy')).not.toBe(
      lookupPath(MESSAGES.de, 'newsAssistant.prompt.copy'),
    );
  });

  it('uses no hard-coded German strings in the new form component', () => {
    const source = readFileSync(
      path.join(ROOT, 'src/components/news-assistant/NewsAssistantForm.tsx'),
      'utf8',
    );
    // Strip comments and translation key literals before checking for German words.
    const stripped = source
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '')
      .replace(/['"`]newsAssistant\.[A-Za-z0-9_.]+['"`]/g, '');
    const germanWords =
      /\b(?:der|die|das|und|oder|nicht|bitte|dein|für|über|kann|muss|alle|mehr|laden|löschen|speichern|zurück|weiter|fehler|erfolgreich|hinweis)\b|[äöüÄÖÜß]/;
    expect(stripped).not.toMatch(germanWords);
  });
});
