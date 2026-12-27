'use client';

import { useEffect, useState } from 'react';
import { useI18n } from '@/i18n/provider';

type ReauthState = 'loading' | 'missing' | 'verified';

export default function AdminReauthPanel() {
  const { t } = useI18n();
  const [state, setState] = useState<ReauthState>('loading');
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const response = await fetch('/api/account/reauth', {
          cache: 'no-store',
          credentials: 'same-origin',
        });
        const data = (await response.json().catch(() => ({}))) as {
          verified?: boolean;
          expiresAt?: string | null;
        };
        if (cancelled) return;
        if (response.ok && data.verified === true) {
          setState('verified');
          setExpiresAt(typeof data.expiresAt === 'string' ? data.expiresAt : null);
        } else {
          setState('missing');
          setExpiresAt(null);
        }
      } catch {
        if (cancelled) return;
        setState('missing');
        setExpiresAt(null);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting || password.length === 0) {
      return;
    }
    setSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch('/api/account/reauth', {
        method: 'POST',
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        verified?: boolean;
        expiresAt?: string | null;
        error?: string;
      };
      if (response.ok && data.verified === true) {
        setState('verified');
        setExpiresAt(typeof data.expiresAt === 'string' ? data.expiresAt : null);
        setPassword('');
        setMessage(t('admin.reauth.success'));
        return;
      }
      if (response.status === 401) {
        setError(t('admin.reauth.errorInvalid'));
      } else if (response.status === 429) {
        setError(t('admin.reauth.errorRateLimited'));
      } else {
        setError(t('admin.reauth.errorGeneric'));
      }
    } catch {
      setError(t('admin.reauth.errorGeneric'));
    } finally {
      setSubmitting(false);
    }
  };

  const statusText =
    state === 'verified'
      ? t('admin.reauth.statusVerified', {
          time: expiresAt ? new Date(expiresAt).toLocaleString() : '—',
        })
      : state === 'missing'
        ? t('admin.reauth.statusMissing')
        : '…';

  return (
    <section
      aria-label={t('admin.reauth.title')}
      className="mb-6 rounded-xl border border-amber-500/20 bg-amber-500/[0.04] p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-amber-100">{t('admin.reauth.title')}</h2>
          <p className="mt-1 text-xs leading-relaxed text-zinc-400">
            {t('admin.reauth.description')}
          </p>
        </div>
        <span
          className={`rounded-full border px-2.5 py-1 text-xs font-medium ${
            state === 'verified'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
              : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
          }`}
        >
          {statusText}
        </span>
      </div>
      <form onSubmit={handleSubmit} className="mt-3 flex flex-wrap items-end gap-3">
        <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-xs text-zinc-300">
          {t('admin.reauth.passwordLabel')}
          <input
            type="password"
            name="reauth-password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.currentTarget.value)}
            className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white outline-none focus:border-amber-400/60"
          />
        </label>
        <button
          type="submit"
          disabled={submitting || password.length === 0}
          className="rounded-lg border border-amber-400/30 bg-amber-500/15 px-4 py-2 text-sm font-medium text-amber-100 transition-colors hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? t('admin.reauth.submitting') : t('admin.reauth.submit')}
        </button>
      </form>
      {error ? (
        <p role="alert" className="mt-2 text-xs text-rose-300">
          {error}
        </p>
      ) : null}
      {message ? (
        <p role="status" className="mt-2 text-xs text-emerald-300">
          {message}
        </p>
      ) : null}
    </section>
  );
}
