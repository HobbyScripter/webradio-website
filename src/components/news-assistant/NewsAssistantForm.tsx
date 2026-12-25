'use client';

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import Link from '@/i18n/navigation';
import { LOCALE_META, LOCALES, type Locale } from '@/i18n/config';
import { useI18n } from '@/i18n/provider';
import type { Translator } from '@/i18n/translate';
import {
  AlertIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  BookIcon,
  CheckIcon,
  ChevronDownIcon,
  NewsIcon,
  PencilIcon,
  TrashIcon,
} from '@/components/ui/icons';
import {
  NEWS_ASSISTANT_LIMITS,
  NEWS_ASSISTANT_VALIDATION_KEYS,
  defaultNewsAssistantValues,
  newsAssistantInputSchema,
  type NewsAssistantAudience,
  type NewsAssistantFormValues,
  type NewsAssistantLength,
  type NewsAssistantTone,
} from '@/lib/news-assistant/schema';
import {
  NEWS_ASSISTANT_TEMPLATES_MAX,
  addStoredTemplate,
  createTemplateId,
  normalizeTemplateValues,
  parseStoredTemplates,
  removeStoredTemplate,
  templatesStorageKey,
  type NewsAssistantTemplate,
} from '@/lib/news-assistant/templates';

type CategoryOption = { id: string; name: string };

type FieldErrors = Partial<Record<keyof NewsAssistantFormValues, string>>;

type FormAlert = {
  title: string;
  details?: string[];
};

type CopyFeedback = 'copied' | 'error' | null;

const VALIDATION_KEY_SET = new Set<string>(Object.values(NEWS_ASSISTANT_VALIDATION_KEYS));

const FIELD_NAMES = [
  'topic',
  'instructions',
  'language',
  'category',
  'length',
  'tone',
  'audience',
  'timing',
  'facts',
  'sources',
  'requiredTerms',
  'avoidTerms',
  'seoEnabled',
  'seoInstructions',
  'socialTeaser',
  'targetLanguages',
] as const satisfies readonly (keyof NewsAssistantFormValues)[];

const FIELD_IDS: Record<keyof NewsAssistantFormValues, string> = {
  topic: 'assistant-topic',
  instructions: 'assistant-instructions',
  language: 'assistant-language',
  category: 'assistant-category',
  length: 'assistant-length',
  tone: 'assistant-tone',
  audience: 'assistant-audience',
  timing: 'assistant-timing',
  facts: 'assistant-facts',
  sources: 'assistant-sources',
  requiredTerms: 'assistant-required-terms',
  avoidTerms: 'assistant-avoid-terms',
  seoEnabled: 'assistant-seo-enabled',
  seoInstructions: 'assistant-seo-instructions',
  socialTeaser: 'assistant-social-teaser',
  targetLanguages: 'assistant-target-languages',
};

const LENGTH_OPTIONS: readonly {
  value: NewsAssistantLength;
  labelKey: string;
}[] = [
  { value: 'short', labelKey: 'newsAssistant.form.lengthShort' },
  { value: 'medium', labelKey: 'newsAssistant.form.lengthMedium' },
  { value: 'long', labelKey: 'newsAssistant.form.lengthLong' },
];

const TONE_OPTIONS: readonly {
  value: NewsAssistantTone;
  labelKey: string;
}[] = [
  { value: 'professional', labelKey: 'newsAssistant.form.toneProfessional' },
  { value: 'friendly', labelKey: 'newsAssistant.form.toneFriendly' },
  { value: 'technical', labelKey: 'newsAssistant.form.toneTechnical' },
  { value: 'informative', labelKey: 'newsAssistant.form.toneInformative' },
  { value: 'promotional', labelKey: 'newsAssistant.form.tonePromotional' },
];

const AUDIENCE_OPTIONS: readonly {
  value: NewsAssistantAudience;
  labelKey: string;
}[] = [
  { value: 'community', labelKey: 'newsAssistant.form.audienceCommunity' },
  { value: 'existing_users', labelKey: 'newsAssistant.form.audienceExistingUsers' },
  { value: 'new_users', labelKey: 'newsAssistant.form.audienceNewUsers' },
  { value: 'developers', labelKey: 'newsAssistant.form.audienceDevelopers' },
];

const PRIMARY_BUTTON =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950';
const SECONDARY_BUTTON =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900/60 px-3.5 py-2.5 text-sm font-medium text-zinc-200 transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950';
const SMALL_BUTTON =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 disabled:cursor-not-allowed disabled:opacity-50';
const FIELD_BASE =
  'w-full rounded-lg border bg-zinc-950/70 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-400 transition-colors focus:border-transparent focus:outline-none focus:ring-2 focus:ring-rose-400 disabled:cursor-not-allowed disabled:opacity-60';
const LABEL_CLASS = 'mb-1.5 block text-sm font-medium text-zinc-200';
const HELP_CLASS = 'mt-1.5 text-xs leading-5 text-zinc-400';
const ERROR_CLASS = 'mt-1.5 text-xs font-medium text-rose-300';

function fieldClass(hasError: boolean): string {
  return `${FIELD_BASE} ${hasError ? 'border-rose-400/70' : 'border-zinc-700'}`;
}

function isFormField(value: string): value is keyof NewsAssistantFormValues {
  return (FIELD_NAMES as readonly string[]).includes(value);
}

function translateIssueKey(key: string, t: Translator): string {
  return VALIDATION_KEY_SET.has(key) ? t(key) : t('newsAssistant.errors.validation');
}

function mapZodIssues(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
  t: Translator,
): { fieldErrors: FieldErrors; summary: string[] } {
  const fieldErrors: FieldErrors = {};
  const summary: string[] = [];
  for (const issue of issues) {
    const message = translateIssueKey(issue.message, t);
    const first = issue.path[0];
    if (typeof first === 'string' && isFormField(first)) {
      fieldErrors[first] ??= message;
    }
    if (!summary.includes(message)) {
      summary.push(message);
    }
  }
  if (summary.length === 0) {
    summary.push(t('newsAssistant.errors.validation'));
  }
  return { fieldErrors, summary };
}

function mapServerIssues(
  payload: unknown,
  t: Translator,
): { fieldErrors: FieldErrors; summary: string[] } {
  const fieldErrors: FieldErrors = {};
  const summary: string[] = [];
  const rawIssues =
    typeof payload === 'object' && payload !== null
      ? (payload as { issues?: unknown }).issues
      : undefined;
  if (!Array.isArray(rawIssues)) {
    return { fieldErrors, summary: [t('newsAssistant.errors.validation')] };
  }
  for (const entry of rawIssues) {
    if (typeof entry !== 'object' || entry === null) continue;
    const row = entry as Record<string, unknown>;
    const rawPath = typeof row['path'] === 'string' ? row['path'] : '';
    const rawKey = typeof row['key'] === 'string' ? row['key'] : '';
    const field = rawPath.split('.')[0] ?? '';
    const message = translateIssueKey(rawKey, t);
    if (field && isFormField(field)) {
      fieldErrors[field] ??= message;
    }
    if (!summary.includes(message)) {
      summary.push(message);
    }
  }
  if (summary.length === 0) {
    summary.push(t('newsAssistant.errors.validation'));
  }
  return { fieldErrors, summary };
}

function fallbackCopyToClipboard(text: string): boolean {
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, text.length);
    const exec = (document as Document & { execCommand?: (command: string) => boolean })
      .execCommand;
    const copied = typeof exec === 'function' ? exec.call(document, 'copy') : false;
    document.body.removeChild(area);
    return copied;
  } catch {
    return false;
  }
}

function CopyIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
    </svg>
  );
}

function SparklesIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path d="m12 3 1.6 4.7L18.5 9l-4.9 1.3L12 15l-1.6-4.7L5.5 9l4.9-1.3L12 3Z" />
      <path d="m18.5 14 .9 2.4 2.6.8-2.6.7-.9 2.4-.9-2.4-2.6-.7 2.6-.8.9-2.4Z" />
    </svg>
  );
}

function RefreshIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path d="M4.5 12a7.5 7.5 0 0 1 13-5.1L19.5 9" />
      <path d="M19.5 4.5V9H15" />
      <path d="M19.5 12a7.5 7.5 0 0 1-13 5.1L4.5 15" />
      <path d="M4.5 19.5V15H9" />
    </svg>
  );
}

function FieldMessage({
  id,
  error,
  children,
}: {
  id?: string;
  error?: string;
  children?: ReactNode;
}) {
  if (!error && !children) return null;
  return (
    <div id={id} className={error ? ERROR_CLASS : HELP_CLASS}>
      {error ? <p>{error}</p> : children}
    </div>
  );
}

export default function NewsAssistantForm({
  userId,
  categories,
}: {
  userId: string;
  categories: readonly CategoryOption[];
}) {
  const { t, locale } = useI18n();
  const [baseline] = useState<NewsAssistantFormValues>(() => defaultNewsAssistantValues(locale));
  const [values, setValues] = useState<NewsAssistantFormValues>(() => ({
    ...baseline,
    targetLanguages: [...baseline.targetLanguages],
  }));
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formAlert, setFormAlert] = useState<FormAlert | null>(null);
  const outputRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  const allowLeaveRef = useRef(false);
  const historyGuardRef = useRef(false);

  const [loading, setLoading] = useState(false);
  const [generatedPrompt, setGeneratedPrompt] = useState<string | null>(null);
  const [editedPrompt, setEditedPrompt] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<CopyFeedback>(null);
  const promptEdited = generatedPrompt !== null && editedPrompt !== generatedPrompt;

  const [templates, setTemplates] = useState<NewsAssistantTemplate[]>([]);
  const [templateName, setTemplateName] = useState('');
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [templateNotice, setTemplateNotice] = useState<string | null>(null);

  const isDirty = useMemo(
    () => generatedPrompt !== null || JSON.stringify(values) !== JSON.stringify(baseline),
    [values, baseline, generatedPrompt],
  );

  const targetLanguageOptions = useMemo(
    () => LOCALES.filter((code) => code !== values.language),
    [values.language],
  );

  const categoriesAvailable = categories.length > 0;

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      try {
        const raw = window.localStorage.getItem(templatesStorageKey(userId));
        setTemplates(parseStoredTemplates(raw));
      } catch {
        setTemplates([]);
      }
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [userId]);

  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (allowLeaveRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  useEffect(() => {
    if (!isDirty) return;
    const handleDocumentClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest('a[href]');
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target && anchor.target !== '_self') return;
      if (anchor.hasAttribute('download')) return;
      const href = anchor.getAttribute('href');
      if (!href || href.startsWith('#')) return;
      let url: URL;
      try {
        url = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      if (
        url.hash &&
        url.pathname === window.location.pathname &&
        url.search === window.location.search
      ) {
        return;
      }
      if (!window.confirm(t('newsAssistant.form.leaveConfirm'))) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    document.addEventListener('click', handleDocumentClick, true);
    return () => document.removeEventListener('click', handleDocumentClick, true);
  }, [isDirty, t]);

  useEffect(() => {
    if (!isDirty) {
      historyGuardRef.current = false;
      return;
    }
    if (!historyGuardRef.current) {
      historyGuardRef.current = true;
      window.history.pushState(window.history.state, '', window.location.href);
    }
    const guardState = window.history.state;
    const handlePopState = (event: PopStateEvent) => {
      if (allowLeaveRef.current) return;
      if (window.confirm(t('newsAssistant.form.leaveConfirm'))) {
        allowLeaveRef.current = true;
        window.history.back();
        window.setTimeout(() => {
          allowLeaveRef.current = false;
        }, 1000);
      } else {
        window.history.pushState(guardState, '', window.location.href);
        event.stopImmediatePropagation();
      }
    };
    window.addEventListener('popstate', handlePopState, true);
    return () => window.removeEventListener('popstate', handlePopState, true);
  }, [isDirty, t]);

  useEffect(() => {
    if (!copyFeedback) return;
    const timer = window.setTimeout(() => setCopyFeedback(null), 4000);
    return () => window.clearTimeout(timer);
  }, [copyFeedback]);

  useEffect(() => {
    if (isEditing) {
      editorRef.current?.focus();
    }
  }, [isEditing]);

  function updateField<K extends keyof NewsAssistantFormValues>(
    field: K,
    value: NewsAssistantFormValues[K],
  ) {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => {
      if (!(field in current)) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setCopyFeedback(null);
  }

  function updateLanguage(language: Locale) {
    setValues((current) => ({
      ...current,
      language,
      targetLanguages: current.targetLanguages.filter((entry) => entry !== language),
    }));
    setFieldErrors((current) => {
      const next = { ...current };
      delete next.language;
      delete next.targetLanguages;
      return next;
    });
  }

  function toggleTargetLanguage(language: Locale) {
    setValues((current) => ({
      ...current,
      targetLanguages: current.targetLanguages.includes(language)
        ? current.targetLanguages.filter((entry) => entry !== language)
        : [...current.targetLanguages, language],
    }));
    setFieldErrors((current) => {
      if (!('targetLanguages' in current)) return current;
      const next = { ...current };
      delete next.targetLanguages;
      return next;
    });
  }

  function focusFirstError(errors: FieldErrors) {
    const first = (Object.keys(errors) as (keyof NewsAssistantFormValues)[])[0];
    if (!first) return;
    const element = document.getElementById(FIELD_IDS[first]);
    if (element instanceof HTMLElement) {
      element.focus();
    }
  }

  function validate(): NewsAssistantFormValues | null {
    const parsed = newsAssistantInputSchema.safeParse(values);
    if (parsed.success) {
      setFieldErrors({});
      setFormAlert(null);
      return parsed.data;
    }
    const mapped = mapZodIssues(parsed.error.issues, t);
    setFieldErrors(mapped.fieldErrors);
    setFormAlert({ title: t('newsAssistant.errors.validation'), details: mapped.summary });
    focusFirstError(mapped.fieldErrors);
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    const valid = validate();
    if (!valid) return;
    if (promptEdited && !window.confirm(t('newsAssistant.form.regenerateConfirm'))) {
      return;
    }

    setLoading(true);
    setCopyFeedback(null);
    setFormAlert(null);
    try {
      const response = await fetch('/api/admin/news/assistant', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(valid),
      });
      const payload: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        if (response.status === 401) {
          setFormAlert({ title: t('newsAssistant.errors.unauthorized') });
        } else if (response.status === 403) {
          setFormAlert({ title: t('newsAssistant.errors.forbidden') });
        } else if (response.status === 429) {
          setFormAlert({ title: t('newsAssistant.errors.rateLimited') });
        } else if (response.status === 400) {
          const mapped = mapServerIssues(payload, t);
          setFieldErrors(mapped.fieldErrors);
          setFormAlert({ title: t('newsAssistant.errors.validation'), details: mapped.summary });
          focusFirstError(mapped.fieldErrors);
        } else {
          setFormAlert({ title: t('newsAssistant.errors.server') });
        }
        return;
      }

      const prompt =
        typeof payload === 'object' &&
        payload !== null &&
        typeof (payload as { prompt?: unknown }).prompt === 'string'
          ? (payload as { prompt: string }).prompt
          : '';
      if (prompt.trim().length === 0) {
        setFormAlert({ title: t('newsAssistant.errors.responseInvalid') });
        return;
      }

      setGeneratedPrompt(prompt);
      setEditedPrompt(prompt);
      setIsEditing(false);
      setCopyFeedback(null);
      const scrollToOutput = () => {
        if (typeof window !== 'undefined' && window.innerWidth < 1024) {
          outputRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
        }
      };
      if (typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(scrollToOutput);
      }
    } catch {
      setFormAlert({ title: t('newsAssistant.errors.network') });
    } finally {
      setLoading(false);
    }
  }

  function handleReset() {
    if (isDirty && !window.confirm(t('newsAssistant.form.resetConfirm'))) {
      return;
    }
    setValues({ ...baseline, targetLanguages: [...baseline.targetLanguages] });
    setFieldErrors({});
    setFormAlert(null);
    setGeneratedPrompt(null);
    setEditedPrompt('');
    setIsEditing(false);
    setCopyFeedback(null);
    setTemplateError(null);
    setTemplateNotice(null);
  }

  async function handleCopy() {
    if (!editedPrompt) return;
    setCopyFeedback(null);
    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === 'function'
      ) {
        await navigator.clipboard.writeText(editedPrompt);
        setCopyFeedback('copied');
        return;
      }
    } catch {
      // Fall through to the local textarea fallback.
    }
    setCopyFeedback(fallbackCopyToClipboard(editedPrompt) ? 'copied' : 'error');
  }

  function persistTemplates(next: NewsAssistantTemplate[]): boolean {
    try {
      window.localStorage.setItem(templatesStorageKey(userId), JSON.stringify(next));
      return true;
    } catch {
      return false;
    }
  }

  function handleSaveTemplate() {
    const name = templateName.trim();
    setTemplateNotice(null);
    if (!name) {
      setTemplateError(t('newsAssistant.templates.nameRequired'));
      return;
    }
    if (name.length > NEWS_ASSISTANT_LIMITS.templateName) {
      setTemplateError(t('newsAssistant.validation.templateNameMax'));
      return;
    }
    if (templates.length >= NEWS_ASSISTANT_TEMPLATES_MAX) {
      setTemplateError(t('newsAssistant.templates.limitReached', { max: NEWS_ASSISTANT_TEMPLATES_MAX }));
      return;
    }
    const template: NewsAssistantTemplate = {
      id: createTemplateId(),
      name,
      createdAt: new Date().toISOString(),
      values: normalizeTemplateValues(values, locale),
    };
    const next = addStoredTemplate(templates, template);
    if (!persistTemplates(next)) {
      setTemplateError(t('newsAssistant.templates.storageError'));
      return;
    }
    setTemplates(next);
    setTemplateName('');
    setTemplateError(null);
    setTemplateNotice(t('newsAssistant.templates.saved'));
  }

  function handleLoadTemplate(template: NewsAssistantTemplate) {
    if (isDirty && !window.confirm(t('newsAssistant.templates.loadConfirm'))) {
      return;
    }
    const restored = normalizeTemplateValues(template.values, locale);
    const categoryExists = categories.some((entry) => entry.name === restored.category);
    setValues({
      ...restored,
      category: categoryExists ? restored.category : '',
      targetLanguages: restored.targetLanguages.filter((code) => code !== restored.language),
    });
    setFieldErrors({});
    setFormAlert(null);
    setGeneratedPrompt(null);
    setEditedPrompt('');
    setIsEditing(false);
    setCopyFeedback(null);
    setTemplateError(null);
    setTemplateNotice(t('newsAssistant.templates.loaded', { name: template.name }));
  }

  function handleDeleteTemplate(template: NewsAssistantTemplate) {
    if (!window.confirm(t('newsAssistant.templates.deleteConfirm', { name: template.name }))) {
      return;
    }
    const next = removeStoredTemplate(templates, template.id);
    if (!persistTemplates(next)) {
      setTemplateError(t('newsAssistant.templates.storageError'));
      return;
    }
    setTemplates(next);
    setTemplateError(null);
  }

  const hasPrompt = generatedPrompt !== null;

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/admin/news"
          className="inline-flex items-center gap-2 rounded-lg text-sm font-medium text-zinc-300 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
        >
          <ArrowLeftIcon className="h-4 w-4" />
          {t('newsAssistant.backToNews')}
        </Link>
        <Link
          href="/admin/news/create"
          className="inline-flex items-center gap-2 rounded-lg text-sm font-medium text-zinc-300 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
        >
          {t('newsAssistant.editorLink')}
          <ArrowRightIcon className="h-4 w-4" />
        </Link>
      </div>

      <header className="max-w-3xl">
        <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-white">
          <SparklesIcon className="h-6 w-6 text-rose-300" />
          {t('newsAssistant.title')}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-300">{t('newsAssistant.subtitle')}</p>
      </header>

      <section
        aria-labelledby="assistant-intro-heading"
        className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5 sm:p-6"
      >
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <div>
            <h2
              id="assistant-intro-heading"
              className="flex items-center gap-2 text-base font-semibold text-white"
            >
              <NewsIcon className="h-5 w-5 text-rose-300" />
              {t('newsAssistant.introTitle')}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-300">
              {t('newsAssistant.introText')}
            </p>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/50 p-4">
            <h3 className="text-sm font-semibold text-white">{t('newsAssistant.workflowTitle')}</h3>
            <ol className="mt-2.5 space-y-2 text-sm text-zinc-300">
              {[
                'newsAssistant.workflowStep1',
                'newsAssistant.workflowStep2',
                'newsAssistant.workflowStep3',
                'newsAssistant.workflowStep4',
              ].map((key, index) => (
                <li key={key} className="flex gap-2.5">
                  <span
                    aria-hidden="true"
                    className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rose-500/15 text-xs font-semibold text-rose-200"
                  >
                    {index + 1}
                  </span>
                  <span>{t(key)}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)] xl:items-start">
        <div className="min-w-0 space-y-6">
          <form
            noValidate
            aria-busy={loading}
            onSubmit={handleSubmit}
            className="min-w-0 space-y-6 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold text-white">{t('newsAssistant.form.heading')}</h2>
              <p className="text-xs text-zinc-400">{t('newsAssistant.form.requiredHint')}</p>
            </div>

            {formAlert ? (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/30 bg-rose-500/[0.08] px-4 py-3 text-sm text-rose-100"
              >
                <div className="flex items-start gap-2">
                  <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
                  <div>
                    <p className="font-semibold">{formAlert.title}</p>
                    {formAlert.details && formAlert.details.length > 0 ? (
                      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-rose-100/90">
                        {formAlert.details.map((detail, index) => (
                          <li key={`${detail}-${index}`}>{detail}</li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}

            {!categoriesAvailable ? (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.08] px-4 py-3 text-sm text-amber-100">
                <div className="flex items-start gap-2">
                  <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                  <div>
                    <p>{t('newsAssistant.form.noCategories')}</p>
                    <Link
                      href="/admin/news/categories"
                      className="mt-1 inline-flex rounded text-sm font-semibold text-amber-200 underline underline-offset-2 hover:text-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                    >
                      {t('newsAssistant.form.manageCategories')}
                    </Link>
                  </div>
                </div>
              </div>
            ) : null}

            <div className="space-y-5">
              <div>
                <label htmlFor={FIELD_IDS.topic} className={LABEL_CLASS}>
                  {t('newsAssistant.form.topicLabel')}{' '}
                  <span aria-hidden="true" className="text-rose-300">
                    *
                  </span>
                </label>
                <input
                  id={FIELD_IDS.topic}
                  name="topic"
                  type="text"
                  required
                  maxLength={NEWS_ASSISTANT_LIMITS.topic}
                  value={values.topic}
                  onChange={(event) => updateField('topic', event.target.value)}
                  placeholder={t('newsAssistant.form.topicPlaceholder')}
                  aria-invalid={fieldErrors.topic ? true : undefined}
                  aria-describedby={fieldErrors.topic ? `${FIELD_IDS.topic}-message` : undefined}
                  className={fieldClass(Boolean(fieldErrors.topic))}
                />
                <FieldMessage id={`${FIELD_IDS.topic}-message`} error={fieldErrors.topic} />
              </div>

              <div>
                <label htmlFor={FIELD_IDS.instructions} className={LABEL_CLASS}>
                  {t('newsAssistant.form.instructionsLabel')}{' '}
                  <span aria-hidden="true" className="text-rose-300">
                    *
                  </span>
                </label>
                <textarea
                  id={FIELD_IDS.instructions}
                  name="instructions"
                  required
                  rows={5}
                  maxLength={NEWS_ASSISTANT_LIMITS.instructions}
                  value={values.instructions}
                  onChange={(event) => updateField('instructions', event.target.value)}
                  placeholder={t('newsAssistant.form.instructionsPlaceholder')}
                  aria-invalid={fieldErrors.instructions ? true : undefined}
                  aria-describedby={
                    fieldErrors.instructions
                      ? `${FIELD_IDS.instructions}-message`
                      : `${FIELD_IDS.instructions}-help`
                  }
                  className={`${fieldClass(Boolean(fieldErrors.instructions))} resize-y leading-6`}
                />
                {fieldErrors.instructions ? (
                  <FieldMessage
                    id={`${FIELD_IDS.instructions}-message`}
                    error={fieldErrors.instructions}
                  />
                ) : (
                  <FieldMessage id={`${FIELD_IDS.instructions}-help`}>
                    {t('newsAssistant.form.instructionsHelp')}
                  </FieldMessage>
                )}
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor={FIELD_IDS.language} className={LABEL_CLASS}>
                    {t('newsAssistant.form.languageLabel')}{' '}
                    <span aria-hidden="true" className="text-rose-300">
                      *
                    </span>
                  </label>
                  <select
                    id={FIELD_IDS.language}
                    name="language"
                    required
                    value={values.language}
                    onChange={(event) => updateLanguage(event.target.value as Locale)}
                    aria-invalid={fieldErrors.language ? true : undefined}
                    aria-describedby={
                      fieldErrors.language
                        ? `${FIELD_IDS.language}-message`
                        : `${FIELD_IDS.language}-help`
                    }
                    className={fieldClass(Boolean(fieldErrors.language))}
                  >
                    {LOCALES.map((code) => (
                      <option key={code} value={code}>
                        {LOCALE_META[code].nativeName}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.language ? (
                    <FieldMessage id={`${FIELD_IDS.language}-message`} error={fieldErrors.language} />
                  ) : (
                    <FieldMessage id={`${FIELD_IDS.language}-help`}>
                      {t('newsAssistant.form.languageHelp')}
                    </FieldMessage>
                  )}
                </div>

                <div>
                  <label htmlFor={FIELD_IDS.category} className={LABEL_CLASS}>
                    {t('newsAssistant.form.categoryLabel')}{' '}
                    <span aria-hidden="true" className="text-rose-300">
                      *
                    </span>
                  </label>
                  <select
                    id={FIELD_IDS.category}
                    name="category"
                    required
                    value={values.category}
                    onChange={(event) => updateField('category', event.target.value)}
                    disabled={!categoriesAvailable}
                    aria-invalid={fieldErrors.category ? true : undefined}
                    aria-describedby={
                      fieldErrors.category
                        ? `${FIELD_IDS.category}-message`
                        : `${FIELD_IDS.category}-help`
                    }
                    className={fieldClass(Boolean(fieldErrors.category))}
                  >
                    <option value="">{t('newsAssistant.form.categoryPlaceholder')}</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.name}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.category ? (
                    <FieldMessage id={`${FIELD_IDS.category}-message`} error={fieldErrors.category} />
                  ) : (
                    <FieldMessage id={`${FIELD_IDS.category}-help`}>
                      {t('newsAssistant.form.categoryHelp')}
                    </FieldMessage>
                  )}
                </div>
              </div>
            </div>

            <details className="group rounded-xl border border-zinc-800 bg-zinc-950/40">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400">
                <span>
                  <span className="block text-sm font-semibold text-zinc-100">
                    {t('newsAssistant.form.advancedSummary')}
                  </span>
                  <span className="mt-0.5 block text-xs text-zinc-400">
                    {t('newsAssistant.form.advancedHint')}
                  </span>
                </span>
                <ChevronDownIcon className="h-4 w-4 shrink-0 text-zinc-400 transition-transform group-open:rotate-180" />
              </summary>

              <div className="space-y-5 border-t border-zinc-800 px-4 py-5">
                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label htmlFor={FIELD_IDS.length} className={LABEL_CLASS}>
                      {t('newsAssistant.form.lengthLabel')}
                    </label>
                    <select
                      id={FIELD_IDS.length}
                      name="length"
                      value={values.length}
                      onChange={(event) =>
                        updateField('length', event.target.value as NewsAssistantLength)
                      }
                      aria-invalid={fieldErrors.length ? true : undefined}
                      aria-describedby={
                        fieldErrors.length ? `${FIELD_IDS.length}-message` : undefined
                      }
                      className={fieldClass(Boolean(fieldErrors.length))}
                    >
                      {LENGTH_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {t(option.labelKey)}
                        </option>
                      ))}
                    </select>
                    <FieldMessage id={`${FIELD_IDS.length}-message`} error={fieldErrors.length} />
                  </div>

                  <div>
                    <label htmlFor={FIELD_IDS.tone} className={LABEL_CLASS}>
                      {t('newsAssistant.form.toneLabel')}
                    </label>
                    <select
                      id={FIELD_IDS.tone}
                      name="tone"
                      value={values.tone}
                      onChange={(event) =>
                        updateField('tone', event.target.value as NewsAssistantTone)
                      }
                      aria-invalid={fieldErrors.tone ? true : undefined}
                      aria-describedby={fieldErrors.tone ? `${FIELD_IDS.tone}-message` : undefined}
                      className={fieldClass(Boolean(fieldErrors.tone))}
                    >
                      {TONE_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {t(option.labelKey)}
                        </option>
                      ))}
                    </select>
                    <FieldMessage id={`${FIELD_IDS.tone}-message`} error={fieldErrors.tone} />
                  </div>

                  <div>
                    <label htmlFor={FIELD_IDS.audience} className={LABEL_CLASS}>
                      {t('newsAssistant.form.audienceLabel')}
                    </label>
                    <select
                      id={FIELD_IDS.audience}
                      name="audience"
                      value={values.audience}
                      onChange={(event) =>
                        updateField('audience', event.target.value as NewsAssistantAudience)
                      }
                      aria-invalid={fieldErrors.audience ? true : undefined}
                      aria-describedby={
                        fieldErrors.audience ? `${FIELD_IDS.audience}-message` : undefined
                      }
                      className={fieldClass(Boolean(fieldErrors.audience))}
                    >
                      {AUDIENCE_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {t(option.labelKey)}
                        </option>
                      ))}
                    </select>
                    <FieldMessage id={`${FIELD_IDS.audience}-message`} error={fieldErrors.audience} />
                  </div>
                </div>

                <div>
                  <label htmlFor={FIELD_IDS.timing} className={LABEL_CLASS}>
                    {t('newsAssistant.form.timingLabel')}
                  </label>
                  <input
                    id={FIELD_IDS.timing}
                    name="timing"
                    type="text"
                    maxLength={NEWS_ASSISTANT_LIMITS.timing}
                    value={values.timing}
                    onChange={(event) => updateField('timing', event.target.value)}
                    placeholder={t('newsAssistant.form.timingPlaceholder')}
                    aria-invalid={fieldErrors.timing ? true : undefined}
                    aria-describedby={fieldErrors.timing ? `${FIELD_IDS.timing}-message` : undefined}
                    className={fieldClass(Boolean(fieldErrors.timing))}
                  />
                  <FieldMessage id={`${FIELD_IDS.timing}-message`} error={fieldErrors.timing} />
                </div>

                <div>
                  <label htmlFor={FIELD_IDS.facts} className={LABEL_CLASS}>
                    {t('newsAssistant.form.factsLabel')}
                  </label>
                  <textarea
                    id={FIELD_IDS.facts}
                    name="facts"
                    rows={4}
                    maxLength={NEWS_ASSISTANT_LIMITS.facts}
                    value={values.facts}
                    onChange={(event) => updateField('facts', event.target.value)}
                    placeholder={t('newsAssistant.form.factsPlaceholder')}
                    aria-invalid={fieldErrors.facts ? true : undefined}
                    aria-describedby={fieldErrors.facts ? `${FIELD_IDS.facts}-message` : undefined}
                    className={`${fieldClass(Boolean(fieldErrors.facts))} resize-y leading-6`}
                  />
                  <FieldMessage id={`${FIELD_IDS.facts}-message`} error={fieldErrors.facts} />
                </div>

                <div>
                  <label htmlFor={FIELD_IDS.sources} className={LABEL_CLASS}>
                    {t('newsAssistant.form.sourcesLabel')}
                  </label>
                  <textarea
                    id={FIELD_IDS.sources}
                    name="sources"
                    rows={3}
                    maxLength={NEWS_ASSISTANT_LIMITS.sources}
                    value={values.sources}
                    onChange={(event) => updateField('sources', event.target.value)}
                    placeholder={t('newsAssistant.form.sourcesPlaceholder')}
                    aria-invalid={fieldErrors.sources ? true : undefined}
                    aria-describedby={
                      fieldErrors.sources
                        ? `${FIELD_IDS.sources}-message`
                        : `${FIELD_IDS.sources}-help`
                    }
                    className={`${fieldClass(Boolean(fieldErrors.sources))} resize-y font-mono text-xs leading-5`}
                  />
                  {fieldErrors.sources ? (
                    <FieldMessage id={`${FIELD_IDS.sources}-message`} error={fieldErrors.sources} />
                  ) : (
                    <FieldMessage id={`${FIELD_IDS.sources}-help`}>
                      {t('newsAssistant.form.sourcesHelp')}
                    </FieldMessage>
                  )}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor={FIELD_IDS.requiredTerms} className={LABEL_CLASS}>
                      {t('newsAssistant.form.requiredTermsLabel')}
                    </label>
                    <textarea
                      id={FIELD_IDS.requiredTerms}
                      name="requiredTerms"
                      rows={2}
                      maxLength={NEWS_ASSISTANT_LIMITS.terms}
                      value={values.requiredTerms}
                      onChange={(event) => updateField('requiredTerms', event.target.value)}
                      placeholder={t('newsAssistant.form.requiredTermsPlaceholder')}
                      aria-invalid={fieldErrors.requiredTerms ? true : undefined}
                      aria-describedby={
                        fieldErrors.requiredTerms
                          ? `${FIELD_IDS.requiredTerms}-message`
                          : undefined
                      }
                      className={`${fieldClass(Boolean(fieldErrors.requiredTerms))} resize-y`}
                    />
                    <FieldMessage
                      id={`${FIELD_IDS.requiredTerms}-message`}
                      error={fieldErrors.requiredTerms}
                    />
                  </div>

                  <div>
                    <label htmlFor={FIELD_IDS.avoidTerms} className={LABEL_CLASS}>
                      {t('newsAssistant.form.avoidTermsLabel')}
                    </label>
                    <textarea
                      id={FIELD_IDS.avoidTerms}
                      name="avoidTerms"
                      rows={2}
                      maxLength={NEWS_ASSISTANT_LIMITS.terms}
                      value={values.avoidTerms}
                      onChange={(event) => updateField('avoidTerms', event.target.value)}
                      placeholder={t('newsAssistant.form.avoidTermsPlaceholder')}
                      aria-invalid={fieldErrors.avoidTerms ? true : undefined}
                      aria-describedby={
                        fieldErrors.avoidTerms ? `${FIELD_IDS.avoidTerms}-message` : undefined
                      }
                      className={`${fieldClass(Boolean(fieldErrors.avoidTerms))} resize-y`}
                    />
                    <FieldMessage
                      id={`${FIELD_IDS.avoidTerms}-message`}
                      error={fieldErrors.avoidTerms}
                    />
                  </div>
                </div>

                <fieldset className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/30 p-4">
                  <legend className="px-1 text-sm font-semibold text-zinc-100">
                    {t('newsAssistant.form.seoLegend')}
                  </legend>
                  <label className="flex items-start gap-2.5 text-sm text-zinc-200">
                    <input
                      id={FIELD_IDS.seoEnabled}
                      name="seoEnabled"
                      type="checkbox"
                      checked={values.seoEnabled}
                      onChange={(event) => updateField('seoEnabled', event.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-zinc-500 bg-zinc-900 accent-rose-500"
                    />
                    <span>
                      {t('newsAssistant.form.seoEnabledLabel')}
                      <span className="mt-0.5 block text-xs text-zinc-400">
                        {t('newsAssistant.form.seoEnabledHelp')}
                      </span>
                    </span>
                  </label>
                  <div>
                    <label htmlFor={FIELD_IDS.seoInstructions} className={LABEL_CLASS}>
                      {t('newsAssistant.form.seoInstructionsLabel')}
                    </label>
                    <textarea
                      id={FIELD_IDS.seoInstructions}
                      name="seoInstructions"
                      rows={2}
                      maxLength={NEWS_ASSISTANT_LIMITS.seoInstructions}
                      value={values.seoInstructions}
                      onChange={(event) => updateField('seoInstructions', event.target.value)}
                      placeholder={t('newsAssistant.form.seoInstructionsPlaceholder')}
                      aria-invalid={fieldErrors.seoInstructions ? true : undefined}
                      aria-describedby={
                        fieldErrors.seoInstructions
                          ? `${FIELD_IDS.seoInstructions}-message`
                          : undefined
                      }
                      className={`${fieldClass(Boolean(fieldErrors.seoInstructions))} resize-y`}
                    />
                    <FieldMessage
                      id={`${FIELD_IDS.seoInstructions}-message`}
                      error={fieldErrors.seoInstructions}
                    />
                  </div>
                </fieldset>

                <label className="flex items-start gap-2.5 text-sm text-zinc-200">
                  <input
                    id={FIELD_IDS.socialTeaser}
                    name="socialTeaser"
                    type="checkbox"
                    checked={values.socialTeaser}
                    onChange={(event) => updateField('socialTeaser', event.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-zinc-500 bg-zinc-900 accent-rose-500"
                  />
                  <span>
                    {t('newsAssistant.form.socialTeaserLabel')}
                    <span className="mt-0.5 block text-xs text-zinc-400">
                      {t('newsAssistant.form.socialTeaserHelp')}
                    </span>
                  </span>
                </label>

                <fieldset
                  id={FIELD_IDS.targetLanguages}
                  tabIndex={-1}
                  aria-describedby={
                    fieldErrors.targetLanguages
                      ? `${FIELD_IDS.targetLanguages}-message ${FIELD_IDS.targetLanguages}-help`
                      : `${FIELD_IDS.targetLanguages}-help`
                  }
                  className="space-y-2"
                >
                  <legend className={LABEL_CLASS}>
                    {t('newsAssistant.form.targetLanguagesLabel')}
                  </legend>
                  <p id={`${FIELD_IDS.targetLanguages}-help`} className={HELP_CLASS}>
                    {t('newsAssistant.form.targetLanguagesHelp')}
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {targetLanguageOptions.map((code) => (
                      <label
                        key={code}
                        className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-zinc-800 bg-zinc-900/50 px-3 py-2 text-sm text-zinc-200 hover:bg-zinc-800/60"
                      >
                        <input
                          type="checkbox"
                          name="targetLanguages"
                          value={code}
                          checked={values.targetLanguages.includes(code)}
                          onChange={() => toggleTargetLanguage(code)}
                          className="h-4 w-4 rounded border-zinc-500 bg-zinc-900 accent-rose-500"
                        />
                        <span>{LOCALE_META[code].nativeName}</span>
                      </label>
                    ))}
                  </div>
                  <FieldMessage
                    id={`${FIELD_IDS.targetLanguages}-message`}
                    error={fieldErrors.targetLanguages}
                  />
                </fieldset>
              </div>
            </details>

            <div className="flex flex-wrap items-center gap-3 border-t border-zinc-800 pt-5">
              <button
                type="submit"
                disabled={loading || !categoriesAvailable}
                className={PRIMARY_BUTTON}
              >
                {loading ? (
                  <span
                    aria-hidden="true"
                    className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white"
                  />
                ) : (
                  <SparklesIcon className="h-4 w-4" />
                )}
                {loading ? t('newsAssistant.form.generating') : t('newsAssistant.form.generate')}
              </button>
              <button type="button" onClick={handleReset} disabled={loading} className={SECONDARY_BUTTON}>
                <RefreshIcon className="h-4 w-4" />
                {t('newsAssistant.form.reset')}
              </button>
            </div>
          </form>

          <section
            aria-label={t('newsAssistant.templates.summary')}
            className="min-w-0 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5 sm:p-6"
          >
            <details className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400">
                <span className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                  <BookIcon className="h-4 w-4 text-rose-300" />
                  {t('newsAssistant.templates.summary')}
                </span>
                <ChevronDownIcon className="h-4 w-4 shrink-0 text-zinc-400 transition-transform group-open:rotate-180" />
              </summary>

              <div className="mt-4 space-y-4">
                <p className={HELP_CLASS}>{t('newsAssistant.templates.hint')}</p>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <div className="min-w-0 flex-1">
                    <label htmlFor="assistant-template-name" className={LABEL_CLASS}>
                      {t('newsAssistant.templates.nameLabel')}
                    </label>
                    <input
                      id="assistant-template-name"
                      type="text"
                      maxLength={NEWS_ASSISTANT_LIMITS.templateName}
                      value={templateName}
                      onChange={(event) => {
                        setTemplateName(event.target.value);
                        setTemplateError(null);
                      }}
                      placeholder={t('newsAssistant.templates.namePlaceholder')}
                      className={fieldClass(false)}
                    />
                  </div>
                  <button type="button" onClick={handleSaveTemplate} className={SECONDARY_BUTTON}>
                    <CheckIcon className="h-4 w-4" />
                    {t('newsAssistant.templates.save')}
                  </button>
                </div>

                {templateError ? (
                  <p role="alert" className="text-sm text-rose-300">
                    {templateError}
                  </p>
                ) : null}
                {templateNotice ? (
                  <p role="status" className="text-sm text-emerald-300">
                    {templateNotice}
                  </p>
                ) : null}

                {templates.length === 0 ? (
                  <p className="text-sm text-zinc-400">{t('newsAssistant.templates.empty')}</p>
                ) : (
                  <ul aria-label={t('newsAssistant.templates.listLabel')} className="space-y-2">
                    {templates.map((template) => (
                      <li
                        key={template.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950/50 px-3 py-2"
                      >
                        <span className="min-w-0 break-words text-sm font-medium text-zinc-100">
                          {template.name}
                        </span>
                        <span className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleLoadTemplate(template)}
                            className={SMALL_BUTTON}
                            aria-label={`${t('newsAssistant.templates.load')}: ${template.name}`}
                          >
                            {t('newsAssistant.templates.load')}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTemplate(template)}
                            className={`${SMALL_BUTTON} text-rose-200 hover:border-rose-500/40 hover:bg-rose-500/10`}
                            aria-label={`${t('newsAssistant.templates.delete')}: ${template.name}`}
                          >
                            <TrashIcon className="h-3.5 w-3.5" />
                            {t('newsAssistant.templates.delete')}
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </details>
          </section>
        </div>

        <section
          ref={outputRef}
          aria-labelledby="assistant-prompt-heading"
          aria-busy={loading}
          className="min-w-0 space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5 sm:p-6 xl:sticky xl:top-24"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="assistant-prompt-heading"
              className="flex items-center gap-2 text-lg font-semibold text-white"
            >
              <BookIcon className="h-5 w-5 text-rose-300" />
              {t('newsAssistant.prompt.heading')}
            </h2>
            {hasPrompt ? (
              <span className="rounded-md border border-zinc-700 bg-zinc-950/60 px-2 py-1 font-mono text-xs text-zinc-300">
                {t('newsAssistant.prompt.chars', { count: editedPrompt.length })}
              </span>
            ) : null}
          </div>

          <p role="status" aria-live="polite" className="text-sm text-emerald-300">
            {hasPrompt ? t('newsAssistant.prompt.generatedStatus') : ''}
          </p>

          {loading && !hasPrompt ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-zinc-700 bg-zinc-950/40 px-4 py-12 text-center">
              <span
                aria-hidden="true"
                className="h-7 w-7 animate-spin rounded-full border-2 border-rose-300/30 border-t-rose-300"
              />
              <p className="text-sm text-zinc-300">{t('newsAssistant.prompt.loading')}</p>
            </div>
          ) : null}

          {!hasPrompt && !loading ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-zinc-700 bg-zinc-950/40 px-4 py-12 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-rose-500/10 text-rose-200">
                <SparklesIcon className="h-6 w-6" />
              </span>
              <p className="max-w-md text-sm leading-relaxed text-zinc-300">
                {t('newsAssistant.prompt.empty')}
              </p>
            </div>
          ) : null}

          {hasPrompt ? (
            <>
              {isEditing ? (
                <div>
                  <label htmlFor="assistant-prompt-editor" className={LABEL_CLASS}>
                    {t('newsAssistant.prompt.editLabel')}
                  </label>
                  <textarea
                    ref={editorRef}
                    id="assistant-prompt-editor"
                    rows={18}
                    spellCheck={false}
                    value={editedPrompt}
                    onChange={(event) => setEditedPrompt(event.target.value)}
                    aria-describedby="assistant-prompt-chars"
                    className="max-h-[36rem] min-h-[22rem] w-full resize-y rounded-xl border border-zinc-700 bg-zinc-950/80 p-4 font-mono text-xs leading-6 text-white focus:border-transparent focus:outline-none focus:ring-2 focus:ring-rose-400"
                  />
                </div>
              ) : (
                <div className="max-h-[36rem] overflow-auto rounded-xl border border-zinc-800 bg-zinc-950/80 focus-within:ring-2 focus-within:ring-rose-400/70">
                  <pre
                    tabIndex={0}
                    aria-label={t('newsAssistant.prompt.previewLabel')}
                    className="whitespace-pre-wrap break-words p-4 font-mono text-xs leading-6 text-zinc-200 focus:outline-none"
                  >
                    {editedPrompt}
                  </pre>
                </div>
              )}

              <p id="assistant-prompt-chars" className="sr-only">
                {t('newsAssistant.prompt.chars', { count: editedPrompt.length })}
              </p>
              {promptEdited ? (
                <p className="text-xs text-amber-200">{t('newsAssistant.prompt.editedNote')}</p>
              ) : null}

              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => void handleCopy()} className={PRIMARY_BUTTON}>
                  <CopyIcon className="h-4 w-4" />
                  {t('newsAssistant.prompt.copy')}
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditing((current) => !current)}
                  className={SECONDARY_BUTTON}
                >
                  <PencilIcon className="h-4 w-4" />
                  {isEditing ? t('newsAssistant.prompt.finishEdit') : t('newsAssistant.prompt.edit')}
                </button>
              </div>

              <div aria-live="polite" className="min-h-[1.25rem]">
                {copyFeedback === 'copied' ? (
                  <p role="status" className="text-sm font-medium text-emerald-300">
                    {t('newsAssistant.prompt.copied')}
                  </p>
                ) : null}
                {copyFeedback === 'error' ? (
                  <p role="alert" className="text-sm font-medium text-rose-300">
                    {t('newsAssistant.prompt.copyError')}
                  </p>
                ) : null}
              </div>
            </>
          ) : null}

          <div className="space-y-3 border-t border-zinc-800 pt-4">
            <p className="text-sm leading-relaxed text-zinc-300">
              {t('newsAssistant.prompt.workflowNote')}
            </p>
            <Link
              href="/admin/news/create"
              className={`${SECONDARY_BUTTON} w-full sm:w-auto`}
            >
              {t('newsAssistant.editorLink')}
              <ArrowRightIcon className="h-4 w-4" />
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
