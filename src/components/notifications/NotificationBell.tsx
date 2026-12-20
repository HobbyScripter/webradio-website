'use client';

import Link from '@/i18n/navigation';
import { useEffect, useState } from 'react';
import { BellIcon } from '@/components/ui/icons';
import { useI18n } from '@/i18n/provider';

type Props = {
  initialUnreadCount: number;
  /** `mobile` renders a compact icon button next to the mobile menu trigger. */
  variant?: 'desktop' | 'mobile';
};

/**
 * Bell with unread badge for the main navigation. The server supplies the
 * initial count; the component refreshes it on focus, every 60 seconds and
 * whenever an inbox action dispatches the `notifications:changed` event.
 */
export default function NotificationBell({ initialUnreadCount, variant = 'desktop' }: Props) {
  const { t, locale } = useI18n();
  const [count, setCount] = useState(Math.max(0, initialUnreadCount));

  useEffect(() => {
    let active = true;

    async function refresh() {
      try {
        const response = await fetch(`/api/account/notifications/unread-count?locale=${locale}`, {
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (!response.ok) return;
        const data = (await response.json()) as { unreadCount?: unknown };
        if (active && typeof data.unreadCount === 'number') {
          setCount(Math.max(0, data.unreadCount));
        }
      } catch {
        // Keep the last known count; the next refresh retries.
      }
    }

    function onChanged(event: Event) {
      const detail = (event as CustomEvent<unknown>).detail;
      if (typeof detail === 'number') {
        setCount(Math.max(0, detail));
      } else {
        void refresh();
      }
    }

    function onFocus() {
      void refresh();
    }

    window.addEventListener('notifications:changed', onChanged);
    window.addEventListener('focus', onFocus);
    const timer = window.setInterval(() => void refresh(), 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('notifications:changed', onChanged);
      window.removeEventListener('focus', onFocus);
    };
  }, [locale]);

  const label = t('notifications.bellLabel', { count });
  return (
    <Link
      href="/account/notifications"
      aria-label={label}
      title={label}
      className={
        variant === 'mobile'
          ? 'relative inline-flex h-10 w-10 items-center justify-center rounded-lg text-zinc-300 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400'
          : 'relative inline-flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400'
      }
    >
      <BellIcon className="h-5 w-5" />
      {count > 0 ? (
        <span
          data-testid="notification-badge"
          className="absolute -right-0.5 -top-0.5 flex min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-[18px] text-white"
        >
          {count > 99 ? '99+' : count}
        </span>
      ) : null}
    </Link>
  );
}
