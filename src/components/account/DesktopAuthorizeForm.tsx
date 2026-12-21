'use client';

import { useState } from 'react';
import { useI18n } from '@/i18n/provider';

type ReadyProps = {
  mode: 'ready';
  requestId: string;
  state: string;
  appName: string;
  deviceName: string;
  platform: string | null;
  appVersion: string | null;
  callbackHost: string;
};

type ErrorProps = {
  mode: 'error';
  reason: 'invalid' | 'rate_limited' | 'expired';
};

type Props = ReadyProps | ErrorProps;

function safeLoopbackRedirect(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  try {
    const url = new URL(value);
    if (
      url.protocol !== 'http:' ||
      url.hostname !== '127.0.0.1' ||
      url.pathname !== '/callback' ||
      !url.port
    ) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

function platformLabel(platform: string | null, t: (key: string) => string): string {
  if (platform === 'win32') return t('desktop.devices.platformWin32');
  if (platform === 'linux') return t('desktop.devices.platformLinux');
  if (platform === 'darwin') return t('desktop.devices.platformDarwin');
  return t('desktop.devices.platformUnknown');
}

export default function DesktopAuthorizeForm(props: Props) {
  const { t } = useI18n();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'approve' | 'deny' | null>(null);

  if (props.mode === 'error') {
    const title =
      props.reason === 'rate_limited'
        ? t('desktop.authorize.rateLimitedTitle')
        : t('desktop.authorize.invalidTitle');
    const body =
      props.reason === 'rate_limited'
        ? t('desktop.authorize.rateLimitedBody')
        : props.reason === 'expired'
          ? t('desktop.authorize.expiredBody')
          : t('desktop.authorize.invalidBody');
    return (
      <div className="w-full max-w-lg rounded-2xl border border-white/[0.08] bg-[#0b0b10]/90 p-8 shadow-2xl shadow-black/50 backdrop-blur-xl">
        <h1 className="text-2xl font-semibold text-white">{title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-zinc-400">{body}</p>
        <p className="mt-6 text-xs text-zinc-500">{t('desktop.authorize.errorGeneric')}</p>
      </div>
    );
  }

  const request = props;

  const mapError = (code: unknown, status?: number): string => {
    if (status === 429 || code === 'RATE_LIMITED' || code === 'rate_limited') {
      return t('desktop.authorize.errorRateLimited');
    }
    if (code === 'reauth_required' || code === 'mfa_required') {
      return t('desktop.authorize.errorReauthRequired');
    }
    if (code === 'INVALID_PASSWORD') {
      return t('desktop.authorize.errorInvalidPassword');
    }
    if (code === 'device_limit_reached') {
      return t('desktop.authorize.errorDeviceLimit');
    }
    if (code === 'invalid_state' || code === 'request_expired' || code === 'request_already_processed') {
      return t('desktop.authorize.errorState');
    }
    return t('desktop.authorize.errorGeneric');
  };

  const redirectToApp = (redirectUrl: unknown) => {
    const safe = safeLoopbackRedirect(redirectUrl);
    if (!safe) {
      setError(t('desktop.authorize.errorGeneric'));
      return;
    }
    window.location.assign(safe);
  };

  const handleApprove = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy('approve');
    setError(null);

    try {
      const reauthResponse = await fetch('/api/account/reauth', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const reauthData = (await reauthResponse.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!reauthResponse.ok) {
        if (reauthResponse.status === 401) {
          setError(t('desktop.authorize.errorInvalidPassword'));
        } else if (reauthResponse.status === 429) {
          setError(t('desktop.authorize.errorRateLimited'));
        } else {
          setError(mapError(reauthData.error, reauthResponse.status));
        }
        return;
      }

      const response = await fetch('/api/account/desktop/authorize', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestId: request.requestId,
          state: request.state,
          decision: 'approve',
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        redirectUrl?: string;
        error?: string;
      };
      if (!response.ok) {
        setError(mapError(data.error, response.status));
        return;
      }
      redirectToApp(data.redirectUrl);
    } catch {
      setError(t('desktop.authorize.errorNetwork'));
    } finally {
      setBusy(null);
    }
  };

  const handleDeny = async () => {
    if (busy) return;
    setBusy('deny');
    setError(null);
    try {
      const response = await fetch('/api/account/desktop/authorize', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestId: request.requestId,
          state: request.state,
          decision: 'deny',
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        redirectUrl?: string;
        error?: string;
      };
      if (!response.ok) {
        setError(mapError(data.error, response.status));
        return;
      }
      redirectToApp(data.redirectUrl);
    } catch {
      setError(t('desktop.authorize.errorNetwork'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="w-full max-w-lg rounded-2xl border border-white/[0.08] bg-[#0b0b10]/90 p-8 shadow-2xl shadow-black/50 backdrop-blur-xl">
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-violet-400">
          {t('desktop.authorize.eyebrow')}
        </p>
        <h1 className="mt-2 text-2xl font-semibold text-white">
          {t('desktop.authorize.title')}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-400">
          {t('desktop.authorize.subtitle')}
        </p>
      </div>

      <dl className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 text-sm">
        <div className="flex items-start justify-between gap-4">
          <dt className="text-zinc-500">{t('desktop.authorize.appLabel')}</dt>
          <dd className="text-right font-medium text-white">{request.appName}</dd>
        </div>
        <div className="flex items-start justify-between gap-4">
          <dt className="text-zinc-500">{t('desktop.authorize.deviceLabel')}</dt>
          <dd className="text-right font-medium text-white">{request.deviceName}</dd>
        </div>
        <div className="flex items-start justify-between gap-4">
          <dt className="text-zinc-500">{t('desktop.authorize.platformLabel')}</dt>
          <dd className="text-right text-zinc-200">
            {platformLabel(request.platform, t)}
          </dd>
        </div>
        {request.appVersion && (
          <div className="flex items-start justify-between gap-4">
            <dt className="text-zinc-500">{t('desktop.authorize.appVersionLabel')}</dt>
            <dd className="text-right text-zinc-200">{request.appVersion}</dd>
          </div>
        )}
        <div className="flex items-start justify-between gap-4">
          <dt className="text-zinc-500">{t('desktop.authorize.durationLabel')}</dt>
          <dd className="text-right text-zinc-200">
            {t('desktop.authorize.durationValue')}
          </dd>
        </div>
        <div className="flex items-start justify-between gap-4">
          <dt className="text-zinc-500">{t('desktop.authorize.callbackLabel')}</dt>
          <dd className="text-right font-mono text-xs text-zinc-300">
            {request.callbackHost}
          </dd>
        </div>
      </dl>

      <div className="mt-4 rounded-xl border border-violet-500/20 bg-violet-500/[0.06] p-4 text-sm">
        <p className="font-medium text-violet-200">{t('desktop.authorize.scopeTitle')}</p>
        <p className="mt-1 text-zinc-300">
          <code className="rounded bg-black/40 px-1.5 py-0.5 text-xs">account:read</code>{' '}
          {t('desktop.authorize.scopeReadDescription')}
        </p>
      </div>

      <p className="mt-4 text-xs leading-relaxed text-zinc-500">
        {t('desktop.authorize.securityNote')}
      </p>

      <form onSubmit={handleApprove} className="mt-6 space-y-4">
        <div>
          <label
            htmlFor="desktop-authorize-password"
            className="mb-2 block text-sm font-medium text-zinc-300"
          >
            {t('desktop.authorize.passwordLabel')}
          </label>
          <input
            id="desktop-authorize-password"
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              setError(null);
            }}
            required
            disabled={busy !== null}
            className="w-full rounded-xl border border-white/10 bg-[#07070a] px-4 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:border-violet-400/60 focus:outline-none focus:ring-2 focus:ring-violet-500/20"
            placeholder={t('desktop.authorize.passwordPlaceholder')}
          />
          <p className="mt-2 text-xs text-zinc-500">
            {t('desktop.authorize.reauthHint')}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-400/20 bg-rose-500/[0.06] p-3 text-sm text-rose-200"
          >
            {error}
          </div>
        )}

        <div className="flex flex-col gap-3 pt-2 sm:flex-row">
          <button
            type="submit"
            disabled={busy !== null || password.length === 0}
            className="inline-flex flex-1 items-center justify-center rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy === 'approve'
              ? t('desktop.authorize.approving')
              : t('desktop.authorize.approve')}
          </button>
          <button
            type="button"
            onClick={handleDeny}
            disabled={busy !== null}
            className="inline-flex items-center justify-center rounded-xl border border-zinc-700 px-4 py-2.5 text-sm font-medium text-zinc-300 transition hover:bg-zinc-900 disabled:opacity-50"
          >
            {busy === 'deny'
              ? t('desktop.authorize.denying')
              : t('desktop.authorize.deny')}
          </button>
        </div>
      </form>
    </div>
  );
}
