'use client';

import Link from '@/i18n/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArchiveIcon, CheckIcon, SettingsIcon } from '@/components/ui/icons';
import { useI18n } from '@/i18n/provider';
import type { NotificationView } from '@/lib/notifications/service';
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_PRIORITY_LABEL_KEYS,
  NOTIFICATION_CATEGORY_LABEL_KEYS,
  type NotificationCategory,
  type NotificationPriority,
  type NotificationStatusFilter,
} from '@/lib/notifications/catalog';

type Props = {
  initialItems: NotificationView[];
  initialNextCursor: string | null;
  initialUnreadCount: number;
  initialTotal: number;
  /** Request-time instant from the server, so day grouping is deterministic. */
  referenceTime: string;
};

const STATUS_TABS: NotificationStatusFilter[] = ['active', 'unread', 'read', 'archived'];

const PRIORITY_STYLES: Record<NotificationPriority, string> = {
  INFO: 'border-sky-500/25 bg-sky-500/10 text-sky-300',
  SUCCESS: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300',
  WARNING: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  CRITICAL: 'border-rose-500/35 bg-rose-500/10 text-rose-300',
};

const CARD_ACCENT: Record<NotificationPriority, string> = {
  INFO: 'border-l-sky-500/60',
  SUCCESS: 'border-l-emerald-500/60',
  WARNING: 'border-l-amber-500/70',
  CRITICAL: 'border-l-rose-500/80',
};

function berlinDay(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

function formatTime(iso: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: 'Europe/Berlin',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function notifyBell(count: number) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('notifications:changed', { detail: count }));
  }
}

export default function NotificationsCenter({
  initialItems,
  initialNextCursor,
  initialUnreadCount,
  initialTotal,
  referenceTime,
}: Props) {
  const { t, locale } = useI18n();
  const [items, setItems] = useState<NotificationView[]>(initialItems);
  const [nextCursor, setNextCursor] = useState<string | null>(initialNextCursor);
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);
  const [total, setTotal] = useState(initialTotal);
  const [status, setStatus] = useState<NotificationStatusFilter>('active');
  const [category, setCategory] = useState<NotificationCategory | ''>('');
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const firstRender = useRef(true);

  const load = useCallback(
    async (nextStatus: NotificationStatusFilter, nextCategory: NotificationCategory | '') => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          locale,
          status: nextStatus,
          limit: '20',
        });
        if (nextCategory) params.set('category', nextCategory);
        const response = await fetch(`/api/account/notifications?${params.toString()}`, {
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (!response.ok) {
          throw new Error('load failed');
        }
        const data = (await response.json()) as {
          notifications: NotificationView[];
          nextCursor: string | null;
          unreadCount: number;
          total: number;
        };
        setItems(data.notifications);
        setNextCursor(data.nextCursor);
        setUnreadCount(data.unreadCount);
        setTotal(data.total);
        notifyBell(data.unreadCount);
      } catch {
        setError(t('notifications.loadError'));
      } finally {
        setLoading(false);
      }
    },
    [locale, t],
  );

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    void load(status, category);
  }, [status, category, load]);

  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        locale,
        status,
        limit: '20',
        cursor: nextCursor,
      });
      if (category) params.set('category', category);
      const response = await fetch(`/api/account/notifications?${params.toString()}`, {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!response.ok) throw new Error('load failed');
      const data = (await response.json()) as {
        notifications: NotificationView[];
        nextCursor: string | null;
        unreadCount: number;
        total: number;
      };
      setItems((current) => [...current, ...data.notifications]);
      setNextCursor(data.nextCursor);
      setUnreadCount(data.unreadCount);
      setTotal(data.total);
      notifyBell(data.unreadCount);
    } catch {
      setError(t('notifications.loadError'));
    } finally {
      setLoadingMore(false);
    }
  }

  async function markRead(id: string, navigate = false) {
    const target = items.find((item) => item.id === id);
    if (!target || target.read) return;
    if (busyId) return;
    if (!navigate) setBusyId(id);
    try {
      const response = await fetch(
        `/api/account/notifications/${encodeURIComponent(id)}/read?locale=${locale}`,
        { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' } },
      );
      if (!response.ok) throw new Error('failed');
      const data = (await response.json()) as { notification: NotificationView };
      const nextUnread = Math.max(0, unreadCount - 1);
      setUnreadCount(nextUnread);
      notifyBell(nextUnread);
      if (status === 'unread') {
        setItems((current) => current.filter((item) => item.id !== id));
        setTotal((value) => Math.max(0, value - 1));
      } else {
        setItems((current) =>
          current.map((item) => (item.id === id ? data.notification : item)),
        );
      }
    } catch {
      setError(t('notifications.loadError'));
    } finally {
      if (!navigate) setBusyId(null);
    }
  }

  async function archive(id: string) {
    if (busyId) return;
    const target = items.find((item) => item.id === id);
    if (!target) return;
    setBusyId(id);
    setError(null);
    try {
      const response = await fetch(
        `/api/account/notifications/${encodeURIComponent(id)}/archive?locale=${locale}`,
        { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' } },
      );
      if (!response.ok) throw new Error('failed');
      const wasUnread = !target.read;
      const nextUnread = wasUnread ? Math.max(0, unreadCount - 1) : unreadCount;
      setUnreadCount(nextUnread);
      notifyBell(nextUnread);
      setItems((current) => current.filter((item) => item.id !== id));
      setTotal((value) => Math.max(0, value - 1));
    } catch {
      setError(t('notifications.loadError'));
    } finally {
      setBusyId(null);
    }
  }

  async function markAllRead() {
    if (unreadCount === 0 || loading) return;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/account/notifications/read-all', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
      });
      if (!response.ok) throw new Error('failed');
      setUnreadCount(0);
      notifyBell(0);
      setItems((current) =>
        current.map((item) => ({
          ...item,
          read: true,
          readAt: item.readAt ?? new Date().toISOString(),
        })),
      );
      if (status === 'unread') {
        setItems([]);
        setTotal(0);
        setNextCursor(null);
      }
    } catch {
      setError(t('notifications.loadError'));
    } finally {
      setLoading(false);
    }
  }

  const nowMs = new Date(referenceTime).getTime();
  const today = berlinDay(referenceTime);
  const yesterday = berlinDay(new Date(nowMs - 24 * 60 * 60 * 1000).toISOString());
  const groups: { key: 'today' | 'yesterday' | 'earlier'; items: NotificationView[] }[] = [
    { key: 'today', items: [] },
    { key: 'yesterday', items: [] },
    { key: 'earlier', items: [] },
  ];
  for (const item of items) {
    const day = berlinDay(item.createdAt);
    if (day === today) groups[0].items.push(item);
    else if (day === yesterday) groups[1].items.push(item);
    else groups[2].items.push(item);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-white">
            {t('notifications.title')}
            {unreadCount > 0 ? (
              <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-xs font-semibold text-rose-300">
                {t('notifications.unreadCount', { count: unreadCount })}
              </span>
            ) : null}
          </h1>
          <p className="mt-1 text-sm text-zinc-400">{t('notifications.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void markAllRead()}
            disabled={unreadCount === 0 || loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 px-3 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <CheckIcon className="h-4 w-4" />
            {t('notifications.markAllRead')}
          </button>
          <Link
            href="/account/notifications/settings"
            aria-label={t('notifications.settingsAria')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/30 bg-violet-500/10 px-3 py-2 text-xs font-medium text-violet-200 transition-colors hover:bg-violet-500/20"
          >
            <SettingsIcon className="h-4 w-4" />
            {t('notifications.settings')}
          </Link>
        </div>
      </div>

      <div
        className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4"
        aria-label={t('notifications.filterLabel')}
      >
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label={t('notifications.filterStatus')}>
          {STATUS_TABS.map((tab) => {
            const active = status === tab;
            const labelKey =
              tab === 'active'
                ? 'notifications.all'
                : tab === 'unread'
                  ? 'notifications.unread'
                  : tab === 'read'
                    ? 'notifications.read'
                    : 'notifications.archived';
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatus(tab)}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-violet-500/20 text-violet-200'
                    : 'text-zinc-400 hover:bg-white/[0.04] hover:text-white'
                }`}
              >
                {t(labelKey)}
              </button>
            );
          })}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label htmlFor="notification-category" className="text-xs font-medium text-zinc-400">
            {t('notifications.filterCategory')}
          </label>
          <select
            id="notification-category"
            value={category}
            onChange={(event) => setCategory(event.target.value as NotificationCategory | '')}
            className="w-full rounded-lg border border-white/10 bg-[#07070a] px-3 py-2 text-sm text-white focus:border-violet-400/60 focus:outline-none focus:ring-2 focus:ring-violet-500/20 sm:max-w-xs"
          >
            <option value="">{t('notifications.allCategories')}</option>
            {NOTIFICATION_CATEGORIES.map((entry) => (
              <option key={entry} value={entry}>
                {t(NOTIFICATION_CATEGORY_LABEL_KEYS[entry])}
              </option>
            ))}
          </select>
          <span className="text-xs text-zinc-500">{total}</span>
        </div>
      </div>

      {error ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void load(status, category)}
            className="rounded-lg border border-rose-400/30 px-3 py-1.5 text-xs font-medium hover:bg-rose-500/10"
          >
            {t('notifications.retry')}
          </button>
        </div>
      ) : null}

      {loading ? (
        <p className="rounded-xl border border-zinc-800 bg-zinc-900/30 px-4 py-8 text-center text-sm text-zinc-400">
          {t('notifications.loading')}
        </p>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-800 px-4 py-12 text-center">
          <p className="text-base font-semibold text-zinc-200">{t('notifications.emptyTitle')}</p>
          <p className="mt-1 text-sm text-zinc-500">{t('notifications.emptyBody')}</p>
        </div>
      ) : (
        <div className="space-y-6">
          {groups.map((group) =>
            group.items.length === 0 ? null : (
              <section key={group.key} className="space-y-2.5">
                <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-500">
                  {group.key === 'today'
                    ? t('notifications.groupToday')
                    : group.key === 'yesterday'
                      ? t('notifications.groupYesterday')
                      : t('notifications.groupEarlier')}
                </h2>
                <ul className="space-y-2.5">
                  {group.items.map((item) => {
                    const categoryLabel = t(NOTIFICATION_CATEGORY_LABEL_KEYS[item.category]);
                    const priorityLabel = t(NOTIFICATION_PRIORITY_LABEL_KEYS[item.priority]);
                    return (
                      <li
                        key={item.id}
                        className={`rounded-xl border border-l-4 border-zinc-800 bg-zinc-900/50 p-4 transition-colors ${CARD_ACCENT[item.priority]} ${
                          item.read ? 'opacity-80' : ''
                        }`}
                      >
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0 flex-1 space-y-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {!item.read ? (
                                <span
                                  className="h-2 w-2 shrink-0 rounded-full bg-violet-400"
                                  aria-label={t('notifications.unread')}
                                />
                              ) : null}
                              <span
                                className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${PRIORITY_STYLES[item.priority]}`}
                              >
                                {priorityLabel}
                              </span>
                              <span className="rounded-md bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-300">
                                {categoryLabel}
                              </span>
                              {item.mandatory ? (
                                <span className="rounded-md border border-rose-500/25 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-300">
                                  {t('notifications.mandatory')}
                                </span>
                              ) : null}
                              <time
                                dateTime={item.createdAt}
                                suppressHydrationWarning
                                className="text-xs text-zinc-500"
                              >
                                {formatTime(item.createdAt, locale)}
                              </time>
                            </div>
                            <h3
                              className={`text-sm font-semibold ${
                                item.read ? 'text-zinc-300' : 'text-white'
                              }`}
                            >
                              {item.title}
                            </h3>
                            {item.body ? (
                              <p className="whitespace-pre-line text-sm leading-relaxed text-zinc-400">
                                {item.body}
                              </p>
                            ) : null}
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              {item.linkPath ? (
                                <Link
                                  href={item.linkPath}
                                  onClick={() => {
                                    if (!item.read) void markRead(item.id, true);
                                  }}
                                  className="rounded-lg bg-violet-500/15 px-2.5 py-1 text-xs font-medium text-violet-200 hover:bg-violet-500/25"
                                >
                                  {t('notifications.openLink')}
                                </Link>
                              ) : null}
                              {!item.read ? (
                                <button
                                  type="button"
                                  onClick={() => void markRead(item.id)}
                                  disabled={busyId === item.id}
                                  className="rounded-lg border border-zinc-700 px-2.5 py-1 text-xs font-medium text-zinc-300 hover:bg-zinc-800 disabled:opacity-40"
                                >
                                  {t('notifications.markRead')}
                                </button>
                              ) : null}
                              {!item.archived ? (
                                <button
                                  type="button"
                                  onClick={() => void archive(item.id)}
                                  disabled={busyId === item.id}
                                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 disabled:opacity-40"
                                >
                                  <ArchiveIcon className="h-3.5 w-3.5" />
                                  {t('notifications.archive')}
                                </button>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ),
          )}
          {nextCursor ? (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={loadingMore}
                className="rounded-lg border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-50"
              >
                {loadingMore ? t('notifications.loading') : t('notifications.loadMore')}
              </button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
