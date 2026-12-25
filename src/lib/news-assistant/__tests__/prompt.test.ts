/**
 * @jest-environment node
 *
 * Unit coverage for the news assistant contract: schema validation, central
 * editorial rules, prompt builder, local templates and message keys.
 */
import { LOCALES } from '@/i18n/config';
import { MESSAGES } from '@/i18n/messages';
import { lookupPath } from '@/i18n/translate';
import {
  NEWS_ASSISTANT_LIMITS,
  NEWS_ASSISTANT_VALIDATION_KEYS,
  defaultNewsAssistantValues,
  invalidSourceLines,
  newsAssistantInputSchema,
  type NewsAssistantInput,
} from '../schema';
import {
  WEBRADIO_EDITORIAL_RULE_GROUPS,
  WEBRADIO_PROJECT_DESCRIPTION,
  WEBRADIO_TARGET_AUDIENCE_DESCRIPTION,
  listEditorialRules,
} from '../editorial-rules';
import { buildNewsAssistantPrompt } from '../prompt';
import {
  NEWS_ASSISTANT_TEMPLATES_KEY_PREFIX,
  NEWS_ASSISTANT_TEMPLATES_MAX,
  addStoredTemplate,
  createTemplateId,
  normalizeTemplateValues,
  parseStoredTemplates,
  removeStoredTemplate,
  templatesStorageKey,
  type NewsAssistantTemplate,
} from '../templates';

const minimalRaw = {
  topic: 'WebRadio 1.0.8 veröffentlicht',
  instructions: 'Schreibe eine sachliche Ankündigung mit den wichtigsten Neuerungen.',
  language: 'de',
  category: 'Releases',
};

function parse(overrides: Record<string, unknown> = {}): NewsAssistantInput {
  return newsAssistantInputSchema.parse({ ...minimalRaw, ...overrides });
}

function promptFor(overrides: Record<string, unknown> = {}): string {
  return buildNewsAssistantPrompt(parse(overrides));
}

describe('newsAssistantInputSchema', () => {
  it('accepts the minimal input and applies safe defaults', () => {
    const input = parse();
    expect(input).toMatchObject({
      topic: minimalRaw.topic,
      instructions: minimalRaw.instructions,
      language: 'de',
      category: 'Releases',
      length: 'medium',
      tone: 'professional',
      audience: 'community',
      timing: '',
      facts: '',
      sources: '',
      requiredTerms: '',
      avoidTerms: '',
      seoEnabled: true,
      seoInstructions: '',
      socialTeaser: false,
      targetLanguages: [],
    });
  });

  it('trims text fields and strips unknown or tampered keys', () => {
    const input = parse({
      topic: '  Thema mit Leerzeichen  ',
      actorId: 'forged-admin',
      isPublished: true,
      status: 'PUBLISHED',
      approved: true,
      id: 'news-1',
    });
    expect(input.topic).toBe('Thema mit Leerzeichen');
    expect(input).not.toHaveProperty('actorId');
    expect(input).not.toHaveProperty('isPublished');
    expect(input).not.toHaveProperty('status');
    expect(input).not.toHaveProperty('approved');
    expect(input).not.toHaveProperty('id');
  });

  it.each([
    ['missing topic', { topic: '' }, 'topic'],
    ['short topic', { topic: 'ab' }, 'topic'],
    ['long topic', { topic: 'x'.repeat(NEWS_ASSISTANT_LIMITS.topic + 1) }, 'topic'],
    ['empty instructions', { instructions: '   ' }, 'instructions'],
    [
      'long instructions',
      { instructions: 'x'.repeat(NEWS_ASSISTANT_LIMITS.instructions + 1) },
      'instructions',
    ],
    ['unknown language', { language: 'pt' }, 'language'],
    ['empty category', { category: ' ' }, 'category'],
    ['long category', { category: 'x'.repeat(NEWS_ASSISTANT_LIMITS.category + 1) }, 'category'],
    ['unknown length', { length: 'huge' }, 'length'],
    ['unknown tone', { tone: 'sarcastic' }, 'tone'],
    ['unknown audience', { audience: 'press' }, 'audience'],
    ['string seo flag', { seoEnabled: 'yes' }, 'seoEnabled'],
    ['duplicate target languages', { targetLanguages: ['fr', 'fr'] }, 'targetLanguages'],
    ['unsupported target language', { targetLanguages: ['pt'] }, 'targetLanguages'],
    ['non-array target languages', { targetLanguages: 'fr' }, 'targetLanguages'],
  ])('rejects %s', (_label, overrides, path) => {
    const result = newsAssistantInputSchema.safeParse({ ...minimalRaw, ...overrides });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path[0] === path)).toBe(true);
      for (const issue of result.error.issues) {
        expect(issue.message).toMatch(/^newsAssistant\.validation\.|^Invalid input/);
      }
    }
  });

  it('uses translation keys for every custom validation failure', () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ topic: 'ab' }, NEWS_ASSISTANT_VALIDATION_KEYS.topicMin],
      [{ instructions: '' }, NEWS_ASSISTANT_VALIDATION_KEYS.instructionsRequired],
      [{ language: 'xx' }, NEWS_ASSISTANT_VALIDATION_KEYS.languageInvalid],
      [{ category: '' }, NEWS_ASSISTANT_VALIDATION_KEYS.categoryRequired],
      [{ sources: 'javascript:alert(1)' }, NEWS_ASSISTANT_VALIDATION_KEYS.sourcesInvalid],
      [{ targetLanguages: ['es', 'es'] }, NEWS_ASSISTANT_VALIDATION_KEYS.targetLanguagesDuplicate],
    ];
    for (const [overrides, key] of cases) {
      const result = newsAssistantInputSchema.safeParse({ ...minimalRaw, ...overrides });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues.map((issue) => issue.message)).toContain(key);
      }
    }
  });

  it('accepts all optional fields at their limits', () => {
    const input = parse({
      length: 'long',
      tone: 'technical',
      audience: 'developers',
      timing: 'x'.repeat(NEWS_ASSISTANT_LIMITS.timing),
      facts: 'f'.repeat(NEWS_ASSISTANT_LIMITS.facts),
      sources: `https://example.com/${'a'.repeat(NEWS_ASSISTANT_LIMITS.sources - 20)}`,
      requiredTerms: 'r'.repeat(NEWS_ASSISTANT_LIMITS.terms),
      avoidTerms: 'v'.repeat(NEWS_ASSISTANT_LIMITS.terms),
      seoEnabled: false,
      seoInstructions: 's'.repeat(NEWS_ASSISTANT_LIMITS.seoInstructions),
      socialTeaser: true,
      targetLanguages: ['en', 'fr', 'es', 'it', 'pl', 'nl'],
    });
    expect(input.targetLanguages).toHaveLength(6);
    expect(input.facts).toHaveLength(NEWS_ASSISTANT_LIMITS.facts);
    expect(input.requiredTerms).toHaveLength(NEWS_ASSISTANT_LIMITS.terms);
  });

  it('rejects values over each optional limit', () => {
    expect(newsAssistantInputSchema.safeParse({ ...minimalRaw, timing: 'x'.repeat(301) }).success).toBe(false);
    expect(newsAssistantInputSchema.safeParse({ ...minimalRaw, facts: 'x'.repeat(8001) }).success).toBe(false);
    expect(newsAssistantInputSchema.safeParse({ ...minimalRaw, sources: 'x'.repeat(4001) }).success).toBe(false);
    expect(newsAssistantInputSchema.safeParse({ ...minimalRaw, requiredTerms: 'x'.repeat(1001) }).success).toBe(false);
    expect(newsAssistantInputSchema.safeParse({ ...minimalRaw, avoidTerms: 'x'.repeat(1001) }).success).toBe(false);
    expect(newsAssistantInputSchema.safeParse({ ...minimalRaw, seoInstructions: 'x'.repeat(1001) }).success).toBe(false);
  });

  it('defaults the desired article language to the supplied UI locale', () => {
    expect(defaultNewsAssistantValues('fr').language).toBe('fr');
    expect(defaultNewsAssistantValues().language).toBe('de');
    expect(defaultNewsAssistantValues('pl').targetLanguages).toEqual([]);
  });
});

describe('invalidSourceLines', () => {
  it('allows plain text references and http(s) URLs', () => {
    expect(
      invalidSourceLines(
        'Release Notes vom 18.12.2026\nhttps://webradio.example/news\nhttp://example.org/doc',
      ),
    ).toEqual([]);
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    'ftp://example.com/file',
    'www.example.com',
    'https://',
  ])('rejects unsafe or malformed URL line %s', (line) => {
    expect(invalidSourceLines(line)).toEqual([line]);
  });

  it('ignores empty lines and detects mixed valid/invalid input', () => {
    expect(
      invalidSourceLines('\n  \nhttps://example.com/a\nmailto:test@example.com\n'),
    ).toEqual(['mailto:test@example.com']);
  });
});

describe('central editorial rules', () => {
  it('contains the required rule groups and key editorial standards', () => {
    expect(WEBRADIO_EDITORIAL_RULE_GROUPS.length).toBeGreaterThanOrEqual(5);
    const rules = listEditorialRules();
    const text = rules.join('\n');
    expect(rules.length).toBeGreaterThan(10);
    expect(text).toContain('professionell, glaubwürdig und natürlich');
    expect(text).toContain('Vermeide übertriebene Werbung');
    expect(text).toContain('Erfinde keine Produktfunktionen, Termine, Zahlen');
    expect(text).toContain('Unterscheide klar zwischen Fakten, Planungen, Ankündigungen und Vermutungen');
    expect(text).toContain('Sicherheitsstatus, Datenschutz');
    expect(text).toContain('Blähe den Text nicht künstlich auf');
    expect(text).toContain('unnötige Wiederholungen');
    expect(text).toContain('Überschriften und Zwischenüberschriften');
    expect(WEBRADIO_EDITORIAL_RULE_GROUPS.map((group) => group.title).join('\n')).toContain(
      'WebRadio-Terminologie',
    );
    expect(text).toContain('Erfinde keine Quellen und keine Zitate');
    expect(text).toContain('Veröffentliche nichts automatisch');
    expect(text).toContain('keine automatische Veröffentlichungsfreigabe');
    expect(WEBRADIO_PROJECT_DESCRIPTION).toContain('WebRadio');
    expect(WEBRADIO_TARGET_AUDIENCE_DESCRIPTION).toContain('Entwickler');
  });
});

describe('buildNewsAssistantPrompt', () => {
  it('includes all fifteen required sections with minimal input', () => {
    const prompt = promptFor();
    for (const heading of [
      '## 1. Rolle und Aufgabe',
      '## 2. WebRadio-Projekt und Zielgruppe',
      '## 3. Verbindliche WebRadio-Redaktionsregeln',
      '## 4. Thema und Anlass',
      '## 5. Individuelle Anweisungen der Redaktion',
      '## 6. Sprache',
      '## 7. Gewünschte Länge, Tonalität und Zielgruppe',
      '## 8. News-Kategorie',
      '## 9. Fakten und Referenzmaterial',
      '## 10. Vorgaben zur Gliederung',
      '## 11. Anforderungen an Titel, Einleitung und Schluss',
      '## 12. SEO-Anforderungen',
      '## 13. Umgang mit fehlenden Informationen',
      '## 14. Quellen und Verbot erfundener Fakten',
      '## 15. Erwartetes Ausgabeformat',
    ]) {
      expect(prompt).toContain(heading);
    }
    expect(prompt).toContain(WEBRADIO_PROJECT_DESCRIPTION);
    expect(prompt).toContain(WEBRADIO_TARGET_AUDIENCE_DESCRIPTION);
    for (const rule of listEditorialRules()) {
      expect(prompt).toContain(rule);
    }
  });

  it('guides ChatGPT through a manually reviewed, non-publishing workflow', () => {
    const prompt = promptFor();
    expect(prompt).toContain('manuell in den bestehenden News-Editor übernommen');
    expect(prompt).toContain('nicht automatisch veröffentlicht');
    expect(prompt).toContain('keine automatische Webrecherche');
    expect(prompt).toContain('keine automatische Quellenprüfung');
    expect(prompt).toContain('nicht automatisch verifiziert');
    expect(prompt).toContain('**Titel:**');
    expect(prompt).toContain('**Untertitel (optional):**');
    expect(prompt).toContain('**Kurzbeschreibung:**');
    expect(prompt).toContain('**Vollständiger News-Beitrag (Markdown):**');
    expect(prompt).toContain('**Zwischenüberschriften:**');
    expect(prompt).toContain('**SEO-Titel:**');
    expect(prompt).toContain('**Meta-Beschreibung:**');
    expect(prompt).toContain('**Schlagwörter:**');
    expect(prompt).not.toContain('http-equiv');
    expect(prompt).not.toContain('OPENAI_API_KEY');
    expect(prompt).not.toContain('NEXTAUTH_SECRET');
  });

  it('maps languages, categories, lengths, tones and audiences into the prompt', () => {
    const minimal = promptFor();
    expect(minimal).toContain('Deutsch (de)');
    expect(minimal).toContain('Kategorie: Releases');
    expect(minimal).toContain('mittel (ca. 600–900 Wörter)');
    expect(minimal).toContain('professionell und sachlich');
    expect(minimal).toContain('WebRadio-Community');
    expect(minimal).toContain('Zusätzliche Zielsprachen für Übersetzungen: keine.');
    expect(minimal).toContain('Keine zusätzlichen Fakten angegeben.');
    expect(minimal).toContain('Keine Quellen angegeben.');
    expect(minimal).toContain('Keine Vorgaben.');

    const detailed = promptFor({
      language: 'en',
      category: 'Sicherheit & Datenschutz',
      length: 'long',
      tone: 'technical',
      audience: 'developers',
      targetLanguages: ['fr', 'pl'],
    });
    expect(detailed).toContain('Englisch (en)');
    expect(detailed).toContain('Kategorie: Sicherheit & Datenschutz');
    expect(detailed).toContain('ausführlich (ca. 1.000–1.500 Wörter)');
    expect(detailed).toContain('technisch präzise');
    expect(detailed).toContain('Entwickler und Plugin-/Theme-Autoren');
    expect(detailed).toContain('Zusätzliche Zielsprachen für Übersetzungen: Französisch (fr), Polnisch (pl)');
    expect(detailed).toContain('**Übersetzung (Französisch (fr)):**');
    expect(detailed).toContain('**Übersetzung (Polnisch (pl)):**');
  });

  it.each([
    ['short', 'professional', 'community', 'kurz (ca. 300–500 Wörter)', 'professionell und sachlich', 'WebRadio-Community'],
    ['medium', 'friendly', 'existing_users', 'mittel (ca. 600–900 Wörter)', 'freundlich und nahbar', 'bestehende WebRadio-Benutzer'],
    ['long', 'informative', 'new_users', 'ausführlich (ca. 1.000–1.500 Wörter)', 'informativ und neutral', 'neue Interessenten und Benutzer'],
    ['medium', 'promotional', 'developers', 'mittel (ca. 600–900 Wörter)', 'werblich, aber zurückhaltend und ohne Übertreibung', 'Entwickler und Plugin-/Theme-Autoren'],
  ] as const)('renders %s / %s / %s', (length, tone, audience, lengthLabel, toneLabel, audienceLabel) => {
    const prompt = promptFor({ length, tone, audience });
    expect(prompt).toContain(`Länge: ${lengthLabel}`);
    expect(prompt).toContain(`Tonalität: ${toneLabel}`);
    expect(prompt).toContain(`Zielgruppe: ${audienceLabel}`);
  });

  it('includes facts, sources, required and avoided terms', () => {
    const prompt = promptFor({
      timing: 'Release am 15. Januar 2027',
      facts: 'Version 1.0.8 behebt zwei Fehler im Plugin-Loader.',
      sources: 'https://webradio.example/release-notes\nRelease Notes 1.0.8 (PDF)',
      requiredTerms: 'Plugin-Loader, WebRadio Desktop',
      avoidTerms: 'kostenlos, garantiert sicher',
    });
    expect(prompt).toContain('Veröffentlichungsanlass oder gewünschter Zeitpunkt: Release am 15. Januar 2027');
    expect(prompt).toContain('Version 1.0.8 behebt zwei Fehler im Plugin-Loader.');
    expect(prompt).toContain('https://webradio.example/release-notes');
    expect(prompt).toContain('Release Notes 1.0.8 (PDF)');
    expect(prompt).toContain('Plugin-Loader, WebRadio Desktop');
    expect(prompt).toContain('kostenlos, garantiert sicher');
  });

  it('adds SEO fields only when SEO is enabled', () => {
    const enabled = promptFor({ seoEnabled: true, seoInstructions: 'Fokus auf „WebRadio Update“' });
    expect(enabled).toContain('SEO-Anforderungen: aktiviert.');
    expect(enabled).toContain('Zusätzliche SEO-Anweisungen: Fokus auf „WebRadio Update“');
    expect(enabled).toContain('**SEO-Titel:**');
    expect(enabled).toContain('**Meta-Beschreibung:**');

    const disabled = promptFor({ seoEnabled: false, seoInstructions: 'wird ignoriert' });
    expect(disabled).toContain('SEO-Anforderungen: nicht aktiviert.');
    expect(disabled).toContain('Erzeuge keine separaten SEO-Felder und keine Meta-Beschreibung.');
    expect(disabled).not.toContain('**SEO-Titel:**');
    expect(disabled).not.toContain('**Meta-Beschreibung:**');
    expect(disabled).not.toContain('wird ignoriert');
  });

  it('adds the optional social teaser only when requested', () => {
    expect(promptFor({ socialTeaser: false })).not.toContain('**Social-Media-Teaser:**');
    expect(promptFor({ socialTeaser: true })).toContain('**Social-Media-Teaser:**');
  });

  it('omits SEO fields from translations when SEO is disabled', () => {
    const prompt = promptFor({ seoEnabled: false, targetLanguages: ['fr'] });
    const translationLine = prompt
      .split('\n')
      .find((line) => line.includes('**Übersetzung (Französisch (fr)):**'));
    expect(translationLine).toBeDefined();
    expect(translationLine).not.toContain('SEO-Titel');
    expect(translationLine).not.toContain('Meta-Beschreibung');
  });

  it('never duplicates target languages and never translates into the article language itself', () => {
    const valid = parse({ language: 'de', targetLanguages: ['de', 'fr'] });
    const prompt = buildNewsAssistantPrompt({
      ...valid,
      targetLanguages: ['de', 'fr', 'fr'],
    });
    expect(prompt).toContain('Zusätzliche Zielsprachen für Übersetzungen: Französisch (fr)');
    expect(prompt).not.toContain('Übersetzung (Deutsch (de))');
    expect(prompt.match(/Übersetzung \(Französisch \(fr\)\)/g)).toHaveLength(1);
    expect(prompt).toContain('Deutsch (de)');
  });

  it('keeps special characters and markup-like input as plain text data', () => {
    const malicious = '<script>alert("xss")</script> & "Anführungszeichen" – €';
    const prompt = promptFor({
      topic: malicious,
      instructions: malicious,
      facts: '${process.env.NEXTAUTH_SECRET}; DROP TABLE "News"; <!-- comment -->',
      requiredTerms: '`{{7*7}}`',
    });
    expect(prompt).toContain(`Thema oder Anlass: ${malicious}`);
    expect(prompt).toContain(malicious);
    expect(prompt).toContain('${process.env.NEXTAUTH_SECRET}; DROP TABLE "News"; <!-- comment -->');
    expect(prompt).toContain('`{{7*7}}`');
    expect(typeof prompt).toBe('string');
  });

  it('builds long prompts near the input limits without truncation', () => {
    const facts = `FACT-START-${'A'.repeat(NEWS_ASSISTANT_LIMITS.facts - 20)}-FACT-END`;
    const prompt = promptFor({ facts });
    expect(facts.length).toBe(NEWS_ASSISTANT_LIMITS.facts);
    expect(prompt).toContain('FACT-START-');
    expect(prompt).toContain('-FACT-END');
    expect(prompt.length).toBeGreaterThan(NEWS_ASSISTANT_LIMITS.facts);
  });

  it('is deterministic for the same input', () => {
    const overrides = {
      topic: 'Deterministischer Test',
      facts: 'Fakt A',
      targetLanguages: ['en', 'fr'],
    };
    expect(promptFor(overrides)).toBe(promptFor(overrides));
  });
});

describe('i18n message keys', () => {
  it('defines every schema validation key in all seven locales', () => {
    for (const locale of LOCALES) {
      for (const key of Object.values(NEWS_ASSISTANT_VALIDATION_KEYS)) {
        const value = lookupPath(MESSAGES[locale], key);
        expect(typeof value).toBe('string');
        expect(value?.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('defines the newsAssistant namespace in all seven locales', () => {
    for (const locale of LOCALES) {
      expect(lookupPath(MESSAGES[locale], 'newsAssistant.title')).toBeTruthy();
      expect(lookupPath(MESSAGES[locale], 'newsAssistant.form.generate')).toBeTruthy();
      expect(lookupPath(MESSAGES[locale], 'newsAssistant.prompt.copy')).toBeTruthy();
    }
  });
});

describe('local templates', () => {
  const baseTemplate = (overrides: Partial<NewsAssistantTemplate> = {}): NewsAssistantTemplate => ({
    id: 'tpl-1',
    name: 'Release-Vorlage',
    createdAt: '2026-12-25T10:00:00.000Z',
    values: defaultNewsAssistantValues('de'),
    ...overrides,
  });

  it('uses an account-scoped localStorage key', () => {
    expect(templatesStorageKey('user-1')).toBe(`${NEWS_ASSISTANT_TEMPLATES_KEY_PREFIX}user-1`);
    expect(templatesStorageKey('a')).not.toBe(templatesStorageKey('b'));
  });

  it('creates unique ids', () => {
    const ids = new Set(Array.from({ length: 20 }, () => createTemplateId()));
    expect(ids.size).toBe(20);
  });

  it('normalizes untrusted template values and clamps every field', () => {
    const values = normalizeTemplateValues(
      {
        topic: 'x'.repeat(500),
        instructions: 42,
        language: 'xx',
        category: 'Technik',
        length: 'huge',
        tone: 'friendly',
        audience: 99,
        timing: 't'.repeat(500),
        facts: 'f'.repeat(9000),
        sources: 'https://example.com',
        requiredTerms: 'r'.repeat(2000),
        avoidTerms: 'a'.repeat(2000),
        seoEnabled: 'yes',
        seoInstructions: 's'.repeat(2000),
        socialTeaser: true,
        targetLanguages: ['en', 'en', 'de', 'fr', 'xx', null],
        actorId: 'forged',
      },
      'nl',
    );
    expect(values.topic).toHaveLength(NEWS_ASSISTANT_LIMITS.topic);
    expect(values.instructions).toBe('');
    expect(values.language).toBe('nl');
    expect(values.category).toBe('Technik');
    expect(values.length).toBe('medium');
    expect(values.tone).toBe('friendly');
    expect(values.audience).toBe('community');
    expect(values.timing).toHaveLength(NEWS_ASSISTANT_LIMITS.timing);
    expect(values.facts).toHaveLength(NEWS_ASSISTANT_LIMITS.facts);
    expect(values.requiredTerms).toHaveLength(NEWS_ASSISTANT_LIMITS.terms);
    expect(values.avoidTerms).toHaveLength(NEWS_ASSISTANT_LIMITS.terms);
    expect(values.seoInstructions).toHaveLength(NEWS_ASSISTANT_LIMITS.seoInstructions);
    expect(values.seoEnabled).toBe(true);
    expect(values.socialTeaser).toBe(true);
    expect(values.targetLanguages).toEqual(['en', 'de', 'fr']);
    expect(values).not.toHaveProperty('actorId');
  });

  it('returns defaults for non-object input', () => {
    expect(normalizeTemplateValues(null)).toEqual(defaultNewsAssistantValues('de'));
    expect(normalizeTemplateValues([])).toEqual(defaultNewsAssistantValues('de'));
    expect(normalizeTemplateValues('x')).toEqual(defaultNewsAssistantValues('de'));
  });

  it.each([null, '', 'not json', '{}', '[]', '"text"', 'null'])(
    'parseStoredTemplates returns an empty list for %p',
    (raw) => {
      expect(parseStoredTemplates(raw)).toEqual([]);
    },
  );

  it('parses valid templates, drops broken entries and caps the list', () => {
    const stored = [
      { id: 'a', name: ' Alpha ', createdAt: '2026-12-25T10:00:00.000Z', values: { topic: 'Thema A' } },
      { id: '', name: 'Ohne ID', values: {} },
      { id: 'a', name: 'Doppelte ID', values: {} },
      { id: 'b', name: '', values: {} },
      { id: 'c', name: 'Gamma', createdAt: 'not-a-date', values: { topic: 'x'.repeat(400) } },
      ...Array.from({ length: 30 }, (_, index) => ({
        id: `extra-${index}`,
        name: `Extra ${index}`,
        values: {},
      })),
    ];
    const parsed = parseStoredTemplates(JSON.stringify(stored));
    expect(parsed.length).toBe(NEWS_ASSISTANT_TEMPLATES_MAX);
    expect(parsed[0]).toMatchObject({ id: 'a', name: 'Alpha' });
    expect(parsed[0]?.values.topic).toBe('Thema A');
    expect(parsed[1]).toMatchObject({ id: 'c', name: 'Gamma', createdAt: '' });
    expect(parsed[1]?.values.topic).toHaveLength(NEWS_ASSISTANT_LIMITS.topic);
  });

  it('adds newest first, replaces by id, enforces the limit and removes by id', () => {
    const initial = [baseTemplate({ id: 'old', name: 'Alt' })];
    const added = addStoredTemplate(initial, baseTemplate({ id: 'new', name: 'Neu' }));
    expect(added.map((entry) => entry.id)).toEqual(['new', 'old']);

    const replaced = addStoredTemplate(added, baseTemplate({ id: 'old', name: 'Alt neu' }));
    expect(replaced.map((entry) => entry.id)).toEqual(['old', 'new']);
    expect(replaced[0]?.name).toBe('Alt neu');

    const full = Array.from({ length: NEWS_ASSISTANT_TEMPLATES_MAX }, (_, index) =>
      baseTemplate({ id: `t-${index}`, name: `T ${index}` }),
    );
    const capped = addStoredTemplate(full, baseTemplate({ id: 'fresh', name: 'Frisch' }));
    expect(capped).toHaveLength(NEWS_ASSISTANT_TEMPLATES_MAX);
    expect(capped[0]?.id).toBe('fresh');
    expect(capped.some((entry) => entry.id === `t-${NEWS_ASSISTANT_TEMPLATES_MAX - 1}`)).toBe(false);

    expect(removeStoredTemplate(capped, 'fresh').some((entry) => entry.id === 'fresh')).toBe(false);
    expect(removeStoredTemplate(capped, 'missing')).toHaveLength(NEWS_ASSISTANT_TEMPLATES_MAX);
  });
});
