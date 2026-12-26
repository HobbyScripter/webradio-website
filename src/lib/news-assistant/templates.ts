/**
 * Optional local prompt templates.
 *
 * Templates live only in the administrator's browser (`localStorage`) and are
 * keyed per account. No database table, no server request and no cross-user
 * sharing are involved. Every value read from storage is re-validated and
 * clamped before it reaches the form.
 */
import { LOCALES, isLocale, type Locale } from '@/i18n/config';
import {
  NEWS_ASSISTANT_AUDIENCES,
  NEWS_ASSISTANT_LENGTHS,
  NEWS_ASSISTANT_LIMITS,
  NEWS_ASSISTANT_TONES,
  defaultNewsAssistantValues,
  type NewsAssistantAudience,
  type NewsAssistantFormValues,
  type NewsAssistantLength,
  type NewsAssistantTone,
} from './schema';

export const NEWS_ASSISTANT_TEMPLATES_KEY_PREFIX = 'webradio-news-assistant-templates:';
export const NEWS_ASSISTANT_TEMPLATES_MAX = NEWS_ASSISTANT_LIMITS.maxTemplates;

export type NewsAssistantTemplate = {
  id: string;
  name: string;
  createdAt: string;
  values: NewsAssistantFormValues;
};

/** Browser storage key scoped to one administrator account. */
export function templatesStorageKey(userId: string): string {
  return `${NEWS_ASSISTANT_TEMPLATES_KEY_PREFIX}${userId}`;
}

function cleanText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function enumValue<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function uniqueLocales(value: unknown, language: Locale): Locale[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const locales: Locale[] = [];
  for (const entry of value) {
    if (isLocale(entry) && entry !== language && !locales.includes(entry)) {
      locales.push(entry);
    }
  }
  return locales.slice(0, LOCALES.length);
}

/**
 * Accept an untrusted object (from localStorage) and return complete form
 * values. Unknown keys are ignored and every field is clamped to its schema
 * limit, so a modified storage entry cannot bypass validation.
 */
export function normalizeTemplateValues(
  raw: unknown,
  fallbackLanguage: Locale = 'de',
): NewsAssistantFormValues {
  const base = defaultNewsAssistantValues(fallbackLanguage);
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return base;
  }
  const source = raw as Record<string, unknown>;
  const language = isLocale(source['language']) ? source['language'] : fallbackLanguage;
  const length: NewsAssistantLength = enumValue(
    source['length'],
    NEWS_ASSISTANT_LENGTHS,
    'medium',
  );
  const tone: NewsAssistantTone = enumValue(source['tone'], NEWS_ASSISTANT_TONES, 'professional');
  const audience: NewsAssistantAudience = enumValue(
    source['audience'],
    NEWS_ASSISTANT_AUDIENCES,
    'community',
  );

  return {
    topic: cleanText(source['topic'], NEWS_ASSISTANT_LIMITS.topic),
    instructions: cleanText(source['instructions'], NEWS_ASSISTANT_LIMITS.instructions),
    language,
    category: cleanText(source['category'], NEWS_ASSISTANT_LIMITS.category),
    length,
    tone,
    audience,
    timing: cleanText(source['timing'], NEWS_ASSISTANT_LIMITS.timing),
    facts: cleanText(source['facts'], NEWS_ASSISTANT_LIMITS.facts),
    sources: cleanText(source['sources'], NEWS_ASSISTANT_LIMITS.sources),
    requiredTerms: cleanText(source['requiredTerms'], NEWS_ASSISTANT_LIMITS.terms),
    avoidTerms: cleanText(source['avoidTerms'], NEWS_ASSISTANT_LIMITS.terms),
    seoEnabled: typeof source['seoEnabled'] === 'boolean' ? source['seoEnabled'] : true,
    seoInstructions: cleanText(source['seoInstructions'], NEWS_ASSISTANT_LIMITS.seoInstructions),
    socialTeaser: typeof source['socialTeaser'] === 'boolean' ? source['socialTeaser'] : false,
    targetLanguages: uniqueLocales(source['targetLanguages'], language),
  };
}

/** Parse the stored JSON list; corrupt or foreign data yields an empty list. */
export function parseStoredTemplates(raw: string | null): NewsAssistantTemplate[] {
  if (!raw) {
    return [];
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) {
    return [];
  }

  const templates: NewsAssistantTemplate[] = [];
  const seenIds = new Set<string>();

  for (const entry of parsed) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      continue;
    }
    const row = entry as Record<string, unknown>;
    const id = typeof row['id'] === 'string' ? row['id'].trim().slice(0, 80) : '';
    const name = typeof row['name'] === 'string' ? row['name'].trim().slice(0, NEWS_ASSISTANT_LIMITS.templateName) : '';
    if (!id || !name || seenIds.has(id)) {
      continue;
    }
    seenIds.add(id);
    templates.push({
      id,
      name,
      createdAt:
        typeof row['createdAt'] === 'string' && !Number.isNaN(Date.parse(row['createdAt']))
          ? row['createdAt']
          : '',
      values: normalizeTemplateValues(row['values']),
    });
    if (templates.length >= NEWS_ASSISTANT_TEMPLATES_MAX) {
      break;
    }
  }

  return templates;
}

/** Add or replace one template (newest first) and enforce the limit. */
export function addStoredTemplate(
  templates: readonly NewsAssistantTemplate[],
  template: NewsAssistantTemplate,
): NewsAssistantTemplate[] {
  return [template, ...templates.filter((entry) => entry.id !== template.id)].slice(
    0,
    NEWS_ASSISTANT_TEMPLATES_MAX,
  );
}

/** Remove one template by id. */
export function removeStoredTemplate(
  templates: readonly NewsAssistantTemplate[],
  id: string,
): NewsAssistantTemplate[] {
  return templates.filter((entry) => entry.id !== id);
}

/** Stable-enough id for a browser-local template. */
export function createTemplateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `template-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
