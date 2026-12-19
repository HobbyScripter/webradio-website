'use client';

import Link from '@/i18n/navigation';
import { useMemo, useState } from 'react';
import { ArrowLeftIcon } from '@/components/ui/icons';
import { CategoryIcon } from '@/components/news/CategoryIcon';
import { DEFAULT_NEWS_CATEGORY_COLOR } from '@/lib/news/category-meta';
import { useI18n } from '@/i18n/provider';
import {
  NOTIFICATION_CHANNEL_LABEL_KEYS,
  NOTIFICATION_CATEGORY_LABEL_KEYS,
  type NotificationCategory,
  type NotificationChannel,
} from '@/lib/notifications/catalog';
import type {
  NotificationPreferenceCell,
  NotificationPreferencesView,
} from '@/lib/notifications/service';

type Props = {
  initialPreferences: NotificationPreferencesView;
};

function cellKey(category: NotificationCategory, channel: NotificationChannel) {
  return `${category}:${channel}`;
}

export default function NotificationPreferencesForm({ initialPreferences }: Props) {
  const { t, locale } = useI18n();
  const [view, setView] = useState<NotificationPreferencesView>(initialPreferences);
  const [categoryDraft, setCategoryDraft] = useState<Record<string, boolean>>(() => {
    const result: Record<string, boolean> = {};
    for (const category of initialPreferences.newsCategories ?? []) {
      result[category.categoryId] = category.enabled;
    }
    return result;
  });
  const [draft, setDraft] = useState<Record<string, boolean>>(() => {
    const result: Record<string, boolean> = {};
    for (const cell of initialPreferences.preferences) {
      result[cellKey(cell.category, cell.channel)] = cell.enabled;
    }
    return result;
  });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<'saved' | 'error' | null>(null);

  const cells = useMemo(() => {
    const map = new Map<string, NotificationPreferenceCell>();
    for (const cell of view.preferences) {
      map.set(cellKey(cell.category, cell.channel), cell);
    }
    return map;
  }, [view]);

  async function save() {
    if (saving) return;
    setSaving(true);
    setMessage(null);
    const preferences = view.preferences
      .filter((cell) => !cell.locked)
      .map((cell) => ({
        category: cell.category,
        channel: cell.channel,
        enabled: draft[cellKey(cell.category, cell.channel)] === true,
      }));
    try {
      const response = await fetch('/api/account/notifications/preferences', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          preferences,
          newsCategories: (view.newsCategories ?? []).map((category) => ({
            categoryId: category.categoryId,
            enabled: categoryDraft[category.categoryId] !== false,
          })),
          locale,
        }),
      });
      if (!response.ok) throw new Error('failed');
      const data = (await response.json()) as { preferences: NotificationPreferencesView };
      setView(data.preferences);
      const next: Record<string, boolean> = {};
      for (const cell of data.preferences.preferences) {
        next[cellKey(cell.category, cell.channel)] = cell.enabled;
      }
      setDraft(next);
      const nextCategories: Record<string, boolean> = {};
      for (const category of data.preferences.newsCategories ?? []) {
        nextCategories[category.categoryId] = category.enabled;
      }
      setCategoryDraft(nextCategories);
      setMessage('saved');
    } catch {
      setMessage('error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/account/notifications"
          className="mb-4 inline-flex items-center gap-1.5 text-sm text-zinc-400 hover:text-white"
        >
          <ArrowLeftIcon className="h-4 w-4" />
          {t('notifications.title')}
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          {t('notifications.settingsTitle')}
        </h1>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-zinc-400">
          {t('notifications.settingsDescription')}
        </p>
      </div>

      <div className="space-y-2 rounded-xl border border-violet-500/25 bg-violet-500/10 p-4 text-sm text-violet-100">
        <p className="font-medium">{t('notifications.mandatoryHint')}</p>
        <p className="text-xs text-violet-200/80">{t('notifications.categoriesLockedHint')}</p>
      </div>

      <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/40">
        <div className="hidden border-b border-zinc-800 bg-zinc-900/70 px-4 py-3 md:grid md:grid-cols-[minmax(0,1.6fr)_repeat(5,minmax(0,1fr))] md:gap-3">
          <span className="text-xs font-semibold uppercase tracking-[0.12em] text-zinc-500">
            {t('notifications.categoriesHeading')}
          </span>
          {view.channels.map((channel) => (
            <span
              key={channel.channel}
              className="text-center text-xs font-semibold text-zinc-300"
            >
              {t(NOTIFICATION_CHANNEL_LABEL_KEYS[channel.channel])}
              {!channel.available ? (
                <span className="mt-0.5 block text-[10px] font-normal text-zinc-500">
                  {t('notifications.channelUnavailable')}
                </span>
              ) : null}
            </span>
          ))}
        </div>

        <div className="divide-y divide-zinc-800">
          {view.categories.map((category) => (
            <div
              key={category.category}
              className="grid gap-3 px-4 py-4 md:grid-cols-[minmax(0,1.6fr)_repeat(5,minmax(0,1fr))] md:items-center"
            >
              <div>
                <p className="text-sm font-medium text-white">
                  {t(NOTIFICATION_CATEGORY_LABEL_KEYS[category.category])}
                </p>
                {category.mandatoryInApp ? (
                  <p className="mt-0.5 text-xs text-amber-300/90">
                    {t('notifications.mandatoryLocked')}
                  </p>
                ) : null}
              </div>
              {view.channels.map((channel) => {
                const key = cellKey(category.category, channel.channel);
                const cell = cells.get(key);
                if (!cell) return null;
                const checked = cell.locked ? true : draft[key] === true;
                const disabled = saving || cell.locked || !cell.available;
                return (
                  <label
                    key={channel.channel}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs md:justify-center md:border-transparent md:bg-transparent md:px-0 md:py-0 ${
                      disabled ? 'border-zinc-800/80 text-zinc-500' : 'border-zinc-800 text-zinc-300'
                    }`}
                  >
                    <span className="md:sr-only">
                      {t(NOTIFICATION_CHANNEL_LABEL_KEYS[channel.channel])}
                    </span>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled}
                      aria-label={`${t(NOTIFICATION_CATEGORY_LABEL_KEYS[category.category])} – ${t(NOTIFICATION_CHANNEL_LABEL_KEYS[channel.channel])}`}
                      onChange={(event) => {
                        const value = event.target.checked;
                        setDraft((current) => ({ ...current, [key]: value }));
                        setMessage(null);
                      }}
                      className="h-4 w-4 rounded border-white/20 bg-[#07070a] text-violet-500 accent-violet-500 disabled:opacity-40"
                    />
                    {cell.locked ? (
                      <span className="text-[10px] text-violet-300/80 md:hidden">
                        {t('notifications.mandatoryLocked')}
                      </span>
                    ) : null}
                    {!cell.available ? (
                      <span className="text-[10px] text-zinc-500 md:hidden">
                        {t('notifications.channelUnavailable')}
                      </span>
                    ) : null}
                  </label>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4">
        <h2 className="text-sm font-semibold text-white">
          {t('notifications.newsCategoriesHeading')}
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-zinc-400">
          {t('notifications.newsCategoriesHint')}
        </p>
        {(view.newsCategories ?? []).length === 0 ? (
          <p className="mt-3 text-xs text-zinc-500">{t('notifications.newsCategoriesEmpty')}</p>
        ) : (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {(view.newsCategories ?? []).map((category) => {
              const checked = categoryDraft[category.categoryId] !== false;
              return (
                <li key={category.categoryId}>
                  <label className="flex items-center gap-2.5 rounded-xl border border-zinc-800 bg-zinc-950/30 px-3 py-2 text-sm text-zinc-200">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={saving}
                      aria-label={`${t('notifications.newsCategoryToggleLabel')}: ${category.name}`}
                      onChange={(event) => {
                        const value = event.target.checked;
                        setCategoryDraft((current) => ({
                          ...current,
                          [category.categoryId]: value,
                        }));
                        setMessage(null);
                      }}
                      className="h-4 w-4 rounded border-white/20 bg-[#07070a] text-violet-500 accent-violet-500 disabled:opacity-40"
                    />
                    <span style={{ color: category.color ?? DEFAULT_NEWS_CATEGORY_COLOR }}>
                      <CategoryIcon name={category.icon} className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1 truncate">{category.name}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <p className="text-xs leading-relaxed text-zinc-500">{t('notifications.channelsHint')}</p>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="rounded-xl bg-violet-500 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? t('notifications.saving') : t('notifications.save')}
        </button>
        {message === 'saved' ? (
          <span role="status" className="text-sm text-emerald-300">
            {t('notifications.saved')}
          </span>
        ) : null}
        {message === 'error' ? (
          <span role="alert" className="text-sm text-rose-300">
            {t('notifications.saveError')}
          </span>
        ) : null}
      </div>
    </div>
  );
}
