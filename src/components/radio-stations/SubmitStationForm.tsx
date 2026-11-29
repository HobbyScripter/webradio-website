'use client';

import { useState } from 'react';
import { useI18n } from '@/i18n/provider';

type FormState = {
  name: string;
  description: string;
  country: string;
  language: string;
  genre: string;
  streamUrl: string;
  streamFormat: string;
  websiteUrl: string;
  publicEmail: string;
  contactEmail: string;
  socialMedia: string;
  submittedAsSelf: boolean;
};

const EMPTY: FormState = {
  name: '',
  description: '',
  country: 'DE',
  language: 'de',
  genre: '',
  streamUrl: '',
  streamFormat: '',
  websiteUrl: '',
  publicEmail: '',
  contactEmail: '',
  socialMedia: '',
  submittedAsSelf: false,
};

const INPUT =
  'w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500';

export default function SubmitStationForm() {
  const { t, locale } = useI18n();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccess(false);

    try {
      const response = await fetch('/api/radio-stations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // The page locale decides the language of the confirmation mail; the
        // browser cookie may belong to a different locale than this URL.
        body: JSON.stringify({ ...form, locale }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setError(
          typeof data?.message === 'string' && data.message
            ? data.message
            : t('radioStation.submit.error'),
        );
        return;
      }

      setSuccess(true);
      setForm(EMPTY);
    } catch {
      setError(t('radioStation.submit.error'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-8 space-y-5 rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 sm:p-6"
      noValidate={false}
    >
      {success && (
        <p
          role="status"
          className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300"
        >
          {t('radioStation.submit.success')}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300"
        >
          {error}
        </p>
      )}

      <div>
        <label htmlFor="station-name" className="mb-1 block text-sm font-medium text-zinc-300">
          {t('radioStation.submit.name')} *
        </label>
        <input
          id="station-name"
          type="text"
          required
          minLength={2}
          maxLength={100}
          value={form.name}
          onChange={(event) => update('name', event.target.value)}
          className={INPUT}
        />
      </div>

      <div>
        <label htmlFor="station-description" className="mb-1 block text-sm font-medium text-zinc-300">
          {t('radioStation.submit.description')}
        </label>
        <textarea
          id="station-description"
          rows={3}
          maxLength={500}
          value={form.description}
          onChange={(event) => update('description', event.target.value)}
          className={INPUT}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="station-country" className="mb-1 block text-sm font-medium text-zinc-300">
            {t('radioStation.country')} *
          </label>
          <select
            id="station-country"
            value={form.country}
            onChange={(event) => update('country', event.target.value)}
            className={INPUT}
          >
            {['DE', 'NL', 'BE', 'AT', 'CH', 'GB', 'FR', 'ES', 'IT', 'PL'].map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="station-language" className="mb-1 block text-sm font-medium text-zinc-300">
            {t('radioStation.language')}
          </label>
          <select
            id="station-language"
            value={form.language}
            onChange={(event) => update('language', event.target.value)}
            className={INPUT}
          >
            {['de', 'nl', 'en', 'fr', 'es', 'it', 'pl'].map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="station-genre" className="mb-1 block text-sm font-medium text-zinc-300">
            {t('radioStation.genre')}
          </label>
          <input
            id="station-genre"
            type="text"
            maxLength={50}
            value={form.genre}
            onChange={(event) => update('genre', event.target.value)}
            className={INPUT}
          />
        </div>
      </div>

      <div>
        <label htmlFor="station-stream" className="mb-1 block text-sm font-medium text-zinc-300">
          {t('radioStation.stream')}
        </label>
        <input
          id="station-stream"
          type="url"
          placeholder="https://example.com/stream.mp3"
          value={form.streamUrl}
          onChange={(event) => update('streamUrl', event.target.value)}
          className={INPUT}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="station-stream-format" className="mb-1 block text-sm font-medium text-zinc-300">
            Stream-Format
          </label>
          <input
            id="station-stream-format"
            type="text"
            maxLength={50}
            placeholder="audio/mpeg"
            value={form.streamFormat}
            onChange={(event) => update('streamFormat', event.target.value)}
            className={INPUT}
          />
        </div>
        <div>
          <label htmlFor="station-website" className="mb-1 block text-sm font-medium text-zinc-300">
            {t('radioStation.website')}
          </label>
          <input
            id="station-website"
            type="url"
            value={form.websiteUrl}
            onChange={(event) => update('websiteUrl', event.target.value)}
            className={INPUT}
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="station-public-email" className="mb-1 block text-sm font-medium text-zinc-300">
            {t('radioStation.email')}
          </label>
          <input
            id="station-public-email"
            type="email"
            value={form.publicEmail}
            onChange={(event) => update('publicEmail', event.target.value)}
            className={INPUT}
          />
        </div>
        <div>
          <label htmlFor="station-social" className="mb-1 block text-sm font-medium text-zinc-300">
            {t('radioStation.social')}
          </label>
          <input
            id="station-social"
            type="url"
            value={form.socialMedia}
            onChange={(event) => update('socialMedia', event.target.value)}
            className={INPUT}
          />
        </div>
      </div>

      <div>
        <label htmlFor="station-contact-email" className="mb-1 block text-sm font-medium text-zinc-300">
          {t('radioStation.submit.contactEmail')}
        </label>
        <input
          id="station-contact-email"
          type="email"
          value={form.contactEmail}
          onChange={(event) => update('contactEmail', event.target.value)}
          className={INPUT}
          aria-describedby="station-contact-email-hint"
        />
        <p id="station-contact-email-hint" className="mt-1 text-xs text-zinc-500">
          {t('radioStation.submit.contactEmailHint')}
        </p>
      </div>

      <div>
        <label className="flex items-start gap-2 text-sm text-zinc-300">
          <input
            type="checkbox"
            checked={form.submittedAsSelf}
            onChange={(event) => update('submittedAsSelf', event.target.checked)}
            className="mt-0.5 h-4 w-4"
          />
          <span>{t('radioStation.submit.operator')}</span>
        </label>
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="w-full rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-500 disabled:opacity-50"
      >
        {submitting ? t('common.loading') : t('radioStation.submit.action')}
      </button>
    </form>
  );
}
