/**
 * Input contract for the WebRadio AI news assistant.
 *
 * Shared by the browser form, the POST route and unit tests. Only the fields
 * needed to build a news prompt are accepted; unknown keys are stripped so a
 * tampered request cannot smuggle actor ids, publication flags or other
 * internal fields into the prompt.
 *
 * Validation messages are message keys (see `newsAssistant.validation.*`) so
 * the browser can show them in the active locale. The generated prompt itself
 * is a German working document for the editorial team; the requested article
 * language is a separate field.
 */
import { z } from 'zod';
import { LOCALES, type Locale } from '@/i18n/config';

export const NEWS_ASSISTANT_LENGTHS = ['short', 'medium', 'long'] as const;
export const NEWS_ASSISTANT_TONES = [
  'professional',
  'friendly',
  'technical',
  'informative',
  'promotional',
] as const;
export const NEWS_ASSISTANT_AUDIENCES = [
  'community',
  'existing_users',
  'new_users',
  'developers',
] as const;

export type NewsAssistantLength = (typeof NEWS_ASSISTANT_LENGTHS)[number];
export type NewsAssistantTone = (typeof NEWS_ASSISTANT_TONES)[number];
export type NewsAssistantAudience = (typeof NEWS_ASSISTANT_AUDIENCES)[number];

export const NEWS_ASSISTANT_LIMITS = {
  topic: 200,
  instructions: 2000,
  category: 120,
  timing: 300,
  facts: 8000,
  sources: 4000,
  terms: 1000,
  seoInstructions: 1000,
  templateName: 80,
  maxTemplates: 20,
} as const;

/** Every validation message key used by the shared schema. */
export const NEWS_ASSISTANT_VALIDATION_KEYS = {
  topicMin: 'newsAssistant.validation.topicMin',
  topicMax: 'newsAssistant.validation.topicMax',
  instructionsRequired: 'newsAssistant.validation.instructionsRequired',
  instructionsMax: 'newsAssistant.validation.instructionsMax',
  languageInvalid: 'newsAssistant.validation.languageInvalid',
  categoryRequired: 'newsAssistant.validation.categoryRequired',
  categoryMax: 'newsAssistant.validation.categoryMax',
  lengthInvalid: 'newsAssistant.validation.lengthInvalid',
  toneInvalid: 'newsAssistant.validation.toneInvalid',
  audienceInvalid: 'newsAssistant.validation.audienceInvalid',
  timingMax: 'newsAssistant.validation.timingMax',
  factsMax: 'newsAssistant.validation.factsMax',
  sourcesInvalid: 'newsAssistant.validation.sourcesInvalid',
  sourcesMax: 'newsAssistant.validation.sourcesMax',
  requiredTermsMax: 'newsAssistant.validation.requiredTermsMax',
  avoidTermsMax: 'newsAssistant.validation.avoidTermsMax',
  seoInstructionsMax: 'newsAssistant.validation.seoInstructionsMax',
  targetLanguagesDuplicate: 'newsAssistant.validation.targetLanguagesDuplicate',
  targetLanguagesInvalid: 'newsAssistant.validation.targetLanguagesInvalid',
  templateNameMax: 'newsAssistant.validation.templateNameMax',
} as const;

const KEYS = NEWS_ASSISTANT_VALIDATION_KEYS;

const localeSchema = z.enum(LOCALES as unknown as [Locale, ...Locale[]], {
  message: KEYS.languageInvalid,
});

/**
 * Find lines that look like a URL but are not a safe HTTP(S)-URL.
 *
 * Free-text references (for example “Release Notes vom 18.12.2026”) are
 * allowed. Anything with a scheme or a leading `www.` must be http(s), so
 * `javascript:`, `data:`, `file:` and similar schemes never end up in a prompt.
 */
export function invalidSourceLines(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .filter((line) => {
      const looksLikeUrl =
        /^[a-z][a-z0-9+.-]*:/i.test(line) ||
        /^www\./i.test(line) ||
        line.includes('://');
      if (!looksLikeUrl) {
        return false;
      }
      if (!/^https?:\/\/\S+$/i.test(line)) {
        return true;
      }
      try {
        const parsed = new URL(line);
        return parsed.protocol !== 'https:' && parsed.protocol !== 'http:';
      } catch {
        return true;
      }
    });
}

const optionalText = (max: number, messageKey: string) =>
  z.string().trim().max(max, messageKey).default('');

export const newsAssistantInputSchema = z.object({
  topic: z
    .string()
    .trim()
    .min(3, KEYS.topicMin)
    .max(NEWS_ASSISTANT_LIMITS.topic, KEYS.topicMax),
  instructions: z
    .string()
    .trim()
    .min(1, KEYS.instructionsRequired)
    .max(NEWS_ASSISTANT_LIMITS.instructions, KEYS.instructionsMax),
  language: localeSchema,
  category: z
    .string()
    .trim()
    .min(1, KEYS.categoryRequired)
    .max(NEWS_ASSISTANT_LIMITS.category, KEYS.categoryMax),
  length: z.enum(NEWS_ASSISTANT_LENGTHS, { message: KEYS.lengthInvalid }).default('medium'),
  tone: z.enum(NEWS_ASSISTANT_TONES, { message: KEYS.toneInvalid }).default('professional'),
  audience: z
    .enum(NEWS_ASSISTANT_AUDIENCES, { message: KEYS.audienceInvalid })
    .default('community'),
  timing: optionalText(NEWS_ASSISTANT_LIMITS.timing, KEYS.timingMax),
  facts: optionalText(NEWS_ASSISTANT_LIMITS.facts, KEYS.factsMax),
  sources: optionalText(NEWS_ASSISTANT_LIMITS.sources, KEYS.sourcesMax).superRefine(
    (value, ctx) => {
      if (invalidSourceLines(value).length > 0) {
        ctx.addIssue({
          code: 'custom',
          message: KEYS.sourcesInvalid,
        });
      }
    },
  ),
  requiredTerms: optionalText(NEWS_ASSISTANT_LIMITS.terms, KEYS.requiredTermsMax),
  avoidTerms: optionalText(NEWS_ASSISTANT_LIMITS.terms, KEYS.avoidTermsMax),
  seoEnabled: z.boolean().default(true),
  seoInstructions: optionalText(NEWS_ASSISTANT_LIMITS.seoInstructions, KEYS.seoInstructionsMax),
  socialTeaser: z.boolean().default(false),
  targetLanguages: z
    .array(localeSchema)
    .max(LOCALES.length, KEYS.targetLanguagesInvalid)
    .refine((values) => new Set(values).size === values.length, {
      message: KEYS.targetLanguagesDuplicate,
    })
    .default([]),
});

export type NewsAssistantInput = z.infer<typeof newsAssistantInputSchema>;

/** Values held by the form and saved in local templates. */
export type NewsAssistantFormValues = NewsAssistantInput;

/** Clean initial values for a fresh form in the given UI/desired language. */
export function defaultNewsAssistantValues(language: Locale = 'de'): NewsAssistantFormValues {
  return {
    topic: '',
    instructions: '',
    language,
    category: '',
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
  };
}
