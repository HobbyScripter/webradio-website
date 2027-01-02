'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useI18n } from '@/i18n/provider';
import type { DataSourceDto } from '@/lib/radio-stations/datasource-service';

type FormState = {
  name: string;
  websiteUrl: string;
  country: string;
  sourceType: string;
  termsOfUse: string;
  contactEmail: string;
  canImport: boolean;
};

const EMPTY: FormState = {
  name: '',
  websiteUrl: '',
  country: '',
  sourceType: '',
  termsOfUse: '',
  contactEmail: '',
  canImport: false,
};

const INPUT =
  'w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500';

export default function AdminDataSources({
  initialSources,
  canManage,
}: {
  initialSources: DataSourceDto[];
  canManage: boolean;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const response = await fetch('/api/admin/data-sources', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editingId ? { ...form, id: editingId } : form),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setError(typeof data?.message === 'string' ? data.message : t('radioStation.account.error'));
        return;
      }
      setForm(EMPTY);
      setEditingId(null);
      router.refresh();
    } catch {
      setError(t('radioStation.account.error'));
    } finally {
      setSaving(false);
    }
  };

  const edit = (source: DataSourceDto) => {
    setEditingId(source.id);
    setForm({
      name: source.name,
      websiteUrl: source.websiteUrl,
      country: source.country ?? '',
      sourceType: source.sourceType,
      termsOfUse: source.termsOfUse ?? '',
      contactEmail: source.contactEmail ?? '',
      canImport: source.canImport,
    });
  };

  return (
    <div className="space-y-6">
      {error && (
        <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </p>
      )}

      {!canManage && (
        <p className="rounded-lg border border-zinc-700 bg-zinc-900/60 px-4 py-3 text-sm text-zinc-300">
          {t('radioStation.admin.sourcesReadOnly')}
        </p>
      )}

      {canManage && (
      <form onSubmit={submit} className="space-y-4 rounded-xl border border-zinc-800 bg-zinc-900/50 p-5">
        <h2 className="text-sm font-semibold text-white">
          {editingId ? t('radioStation.admin.sourceEdit') : t('radioStation.admin.sourceCreate')}
        </h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="source-name" className="mb-1 block text-xs font-medium text-zinc-400">
              {t('radioStation.admin.sourceName')} *
            </label>
            <input
              id="source-name"
              type="text"
              required
              minLength={2}
              value={form.name}
              onChange={(event) => update('name', event.target.value)}
              className={INPUT}
            />
          </div>
          <div>
            <label htmlFor="source-website" className="mb-1 block text-xs font-medium text-zinc-400">
              {t('radioStation.admin.sourceWebsite')} *
            </label>
            <input
              id="source-website"
              type="url"
              required
              value={form.websiteUrl}
              onChange={(event) => update('websiteUrl', event.target.value)}
              className={INPUT}
            />
          </div>
          <div>
            <label htmlFor="source-country" className="mb-1 block text-xs font-medium text-zinc-400">
              {t('radioStation.country')}
            </label>
            <input
              id="source-country"
              type="text"
              maxLength={2}
              value={form.country}
              onChange={(event) => update('country', event.target.value)}
              className={INPUT}
            />
          </div>
          <div>
            <label htmlFor="source-type" className="mb-1 block text-xs font-medium text-zinc-400">
              {t('radioStation.admin.sourceType')} *
            </label>
            <input
              id="source-type"
              type="text"
              required
              minLength={2}
              value={form.sourceType}
              onChange={(event) => update('sourceType', event.target.value)}
              className={INPUT}
            />
          </div>
          <div>
            <label htmlFor="source-email" className="mb-1 block text-xs font-medium text-zinc-400">
              {t('radioStation.submit.contactEmail')}
            </label>
            <input
              id="source-email"
              type="email"
              value={form.contactEmail}
              onChange={(event) => update('contactEmail', event.target.value)}
              className={INPUT}
            />
          </div>
          <div>
            <label htmlFor="source-terms" className="mb-1 block text-xs font-medium text-zinc-400">
              {t('radioStation.admin.sourceTerms')}
            </label>
            <input
              id="source-terms"
              type="text"
              value={form.termsOfUse}
              onChange={(event) => update('termsOfUse', event.target.value)}
              className={INPUT}
            />
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm text-zinc-300">
          <input
            type="checkbox"
            checked={form.canImport}
            onChange={(event) => update('canImport', event.target.checked)}
            className="h-4 w-4"
          />
          <span>{t('radioStation.admin.sourceImport')}</span>
        </label>

        <div className="flex gap-2">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-violet-500 disabled:opacity-50"
          >
            {t('common.save')}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setForm(EMPTY);
              }}
              className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300"
            >
              {t('common.cancel')}
            </button>
          )}
        </div>
      </form>
      )}

      {initialSources.length === 0 ? (
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-10 text-center text-sm text-zinc-400">
          {t('radioStation.admin.sourceEmpty')}
        </div>
      ) : (
        <ul className="space-y-3">
          {initialSources.map((source) => (
            <li
              key={source.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/50 px-5 py-4"
            >
              <div>
                <h2 className="text-base font-semibold text-white">{source.name}</h2>
                <p className="text-xs text-zinc-500">
                  {source.sourceType}
                  {source.country ? ` · ${source.country}` : ''}
                  {source.canImport ? ` · ${t('radioStation.admin.sourceImport')}` : ''}
                  {source.lastImportStatus ? ` · ${source.lastImportStatus}` : ''}
                </p>
                <a
                  href={source.websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="mt-1 inline-block text-xs text-violet-400 hover:text-violet-300"
                >
                  {source.websiteUrl}
                </a>
              </div>
              {canManage && (
                <button
                  type="button"
                  onClick={() => edit(source)}
                  className="rounded-md border border-zinc-700 px-2.5 py-1 text-xs font-semibold text-zinc-200 transition hover:border-zinc-500"
                >
                  {t('radioStation.admin.sourceEdit')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
