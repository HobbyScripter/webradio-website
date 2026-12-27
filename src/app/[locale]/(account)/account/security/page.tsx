'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { getSession, signOut } from 'next-auth/react';
import { Container, SectionHeading } from '@/components/ui/layout';
import { Button, ButtonLink } from '@/components/ui/button';
import { ShieldIcon, CheckIcon, AlertIcon, ArrowLeftIcon, TrashIcon, CalendarIcon } from '@/components/ui/icons';
import { accountErrorMessage } from '@/lib/account-messages';
import { PASSWORD_MIN_LENGTH, validatePassword } from '@/lib/password-policy';
import { useI18n } from '@/i18n/provider';

type PasswordFormData = {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
};

type DesktopDeviceStatus = 'active' | 'revoked' | 'expired';

type DesktopSession = {
  id: string;
  createdAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  revokedReason: string | null;
  status: DesktopDeviceStatus;
};

type DesktopDevice = {
  id: string;
  name: string;
  platform: string | null;
  appVersion: string | null;
  createdAt: string | null;
  lastSeenAt: string | null;
  lastRefreshedAt: string | null;
  revokedAt: string | null;
  status: DesktopDeviceStatus;
  sessions?: DesktopSession[];
};

type DesktopLoadState = 'loading' | 'ready' | 'error';
type DesktopLoadErrorKind = 'generic' | 'unauthorized' | 'forbidden' | 'rateLimited' | 'server';

const ALL_ACTION = '__all__';

function deviceAction(deviceId: string): string {
  return `device:${deviceId}`;
}

const DESKTOP_LOAD_ERROR_KEYS: Record<DesktopLoadErrorKind, string> = {
  generic: 'loadError',
  unauthorized: 'errorUnauthorized',
  forbidden: 'errorForbidden',
  rateLimited: 'errorRateLimited',
  server: 'errorServer',
};

async function readJsonSafely(response: Response): Promise<Record<string, unknown> | null> {
  try {
    const data: unknown = await response.json();
    return data && typeof data === 'object' && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function apiErrorCode(data: Record<string, unknown> | null): string {
  return typeof data?.error === 'string' ? data.error.toLowerCase() : '';
}

function mapApiErrorKey(status: number, data: Record<string, unknown> | null, fallbackKey: string): string {
  const code = apiErrorCode(data);
  if (status === 401 || code === 'unauthorized') return 'errorUnauthorized';
  if (status === 403 || code === 'forbidden') return 'errorForbidden';
  if (status === 404 || code === 'not_found') return 'errorNotFound';
  if (status === 429 || code === 'rate_limited') return 'errorRateLimited';
  if (status >= 500 || code === 'internal_error') return 'errorServer';
  return fallbackKey;
}

function mapLoadErrorKind(status: number, data: Record<string, unknown> | null): DesktopLoadErrorKind {
  const code = apiErrorCode(data);
  if (status === 401 || code === 'unauthorized') return 'unauthorized';
  if (status === 403 || code === 'forbidden') return 'forbidden';
  if (status === 429 || code === 'rate_limited') return 'rateLimited';
  if (status >= 500 || code === 'internal_error') return 'server';
  return 'generic';
}

function desktopStatusBadgeClass(status: DesktopDeviceStatus): string {
  if (status === 'active') return 'bg-emerald-500/10 text-emerald-300';
  if (status === 'revoked') return 'bg-rose-500/10 text-rose-300';
  return 'bg-zinc-800 text-zinc-400';
}

export default function AccountSecurityPage() {
  const router = useRouter();
  const { t, format } = useI18n();
  const [passwordForm, setPasswordForm] = useState<PasswordFormData>({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [sessions, setSessions] = useState<Array<{ id: string; ipAddress: string | null; userAgent: string | null; createdAt: string; isCurrent: boolean }>>([]);
  const [desktopDevices, setDesktopDevices] = useState<DesktopDevice[]>([]);
  const [desktopState, setDesktopState] = useState<DesktopLoadState>('loading');
  const [desktopLoadError, setDesktopLoadError] = useState<DesktopLoadErrorKind>('generic');
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const desktopRequestRef = useRef(0);
  const pendingActionRef = useRef<string | null>(null);

  const loadDesktopDevices = useCallback(async (): Promise<boolean> => {
    const requestId = ++desktopRequestRef.current;
    setDesktopState('loading');
    setDesktopLoadError('generic');
    try {
      const response = await fetch('/api/account/desktop/devices', { cache: 'no-store' });
      if (requestId !== desktopRequestRef.current) return false;
      const data = await readJsonSafely(response);
      if (requestId !== desktopRequestRef.current) return false;
      if (!response.ok) {
        setDesktopDevices([]);
        setDesktopLoadError(mapLoadErrorKind(response.status, data));
        setDesktopState('error');
        return false;
      }
      if (!data || !Array.isArray(data.devices)) {
        setDesktopDevices([]);
        setDesktopLoadError('generic');
        setDesktopState('error');
        return false;
      }
      setDesktopDevices(data.devices as DesktopDevice[]);
      setDesktopLoadError('generic');
      setDesktopState('ready');
      return true;
    } catch {
      if (requestId !== desktopRequestRef.current) return false;
      setDesktopDevices([]);
      setDesktopLoadError('generic');
      setDesktopState('error');
      return false;
    }
  }, []);

  // Load session data
  useEffect(() => {
    let active = true;
    const loadData = async () => {
      try {
        const session = await getSession();
        if (!active) return;
        if (session?.user) {
          // Desktop devices load independently so the section can show its own
          // loading/error state while the rest of the page is already usable.
          void loadDesktopDevices();
          const sessionsResponse = await fetch('/api/account/sessions');
          if (!active) return;
          if (sessionsResponse.ok) {
            const sessionsData = await sessionsResponse.json();
            if (!active) return;
            setSessions(sessionsData.sessions);
          }
        } else {
          router.push('/auth/login?callbackUrl=/account/security');
        }
      } catch {
        if (active) {
          router.push('/auth/login?callbackUrl=/account/security');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadData();
    return () => {
      active = false;
      desktopRequestRef.current += 1;
    };
  }, [router, loadDesktopDevices]);

  const handlePasswordChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setPasswordForm((prev) => ({ ...prev, [name]: value }));
    setError(null);
    setSuccess(null);
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setError('Die neuen Passwörter stimmen nicht überein.');
      return;
    }

    const problems = validatePassword(passwordForm.newPassword);
    if (problems.length > 0) {
      setError(problems[0] ?? 'Das Passwort erfüllt die Regeln nicht.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const response = await fetch('/api/account/password', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword: passwordForm.currentPassword,
          newPassword: passwordForm.newPassword,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          accountErrorMessage(result.error, 'Fehler beim Ändern des Passworts'),
        );
      }

      setSuccess('Passwort erfolgreich geändert!');
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      await loadDesktopDevices();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ein Fehler ist aufgetreten');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    if (!confirm('Möchtest du diese Sitzung wirklich beenden?')) {
      return;
    }

    try {
      const response = await fetch(`/api/account/sessions/${sessionId}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        throw new Error('Fehler beim Beenden der Sitzung');
      }

      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      setSuccess('Sitzung erfolgreich beendet.');

      // If we revoked our own session, we need to logout
      if (sessionId === sessions.find((s) => s.isCurrent)?.id) {
        await signOut({ callbackUrl: '/auth/login' });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ein Fehler ist aufgetreten');
    }
  };

  const handleRevokeAllSessions = async () => {
    if (!confirm('Möchtest du alle anderen Sitzungen wirklich beenden? Du bleibst in deiner aktuellen Sitzung angemeldet.')) {
      return;
    }

    try {
      const response = await fetch('/api/account/sessions', {
        method: 'DELETE',
      });

      if (!response.ok) {
        throw new Error('Fehler beim Beenden aller Sitzungen');
      }

      setSessions((prev) => [prev.find((s) => s.isCurrent)!]);
      setSuccess('Alle anderen Sitzungen erfolgreich beendet.');
      await loadDesktopDevices();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ein Fehler ist aufgetreten');
    }
  };

  const handleRevokeDesktopDevice = async (deviceId: string) => {
    if (pendingActionRef.current !== null) return;
    if (!window.confirm(t('desktop.devices.revokeConfirm'))) {
      return;
    }
    const action = deviceAction(deviceId);
    pendingActionRef.current = action;
    setPendingAction(action);
    setError(null);
    setSuccess(null);
    try {
      const response = await fetch(`/api/account/desktop/devices/${encodeURIComponent(deviceId)}`, {
        method: 'DELETE',
      });
      const data = await readJsonSafely(response);
      if (!response.ok) {
        setError(t(`desktop.devices.${mapApiErrorKey(response.status, data, 'errorRevoke')}`));
        return;
      }
      if (data?.success !== true) {
        setError(t('desktop.devices.errorRevoke'));
        return;
      }
      setSuccess(t(data.alreadyRevoked === true ? 'desktop.devices.alreadyRevoked' : 'desktop.devices.successRevoke'));
      await loadDesktopDevices();
    } catch {
      setError(t('desktop.devices.errorRevoke'));
    } finally {
      pendingActionRef.current = null;
      setPendingAction(null);
    }
  };

  const handleRevokeAllDesktopDevices = async () => {
    if (pendingActionRef.current !== null) return;
    if (!window.confirm(t('desktop.devices.allRevokeConfirm'))) {
      return;
    }
    pendingActionRef.current = ALL_ACTION;
    setPendingAction(ALL_ACTION);
    setError(null);
    setSuccess(null);
    try {
      const response = await fetch('/api/account/desktop/devices', {
        method: 'DELETE',
      });
      const data = await readJsonSafely(response);
      if (!response.ok) {
        setError(t(`desktop.devices.${mapApiErrorKey(response.status, data, 'errorRevokeAll')}`));
        return;
      }
      if (data?.success !== true) {
        setError(t('desktop.devices.errorRevokeAll'));
        return;
      }
      const devicesRevoked = typeof data.devicesRevoked === 'number' ? data.devicesRevoked : null;
      const sessionsRevoked = typeof data?.sessionsRevoked === 'number' ? data.sessionsRevoked : null;
      const nothingChanged = devicesRevoked === 0 && sessionsRevoked === 0;
      setSuccess(t(nothingChanged ? 'desktop.devices.alreadyRevoked' : 'desktop.devices.successRevokeAll'));
      await loadDesktopDevices();
    } catch {
      setError(t('desktop.devices.errorRevokeAll'));
    } finally {
      pendingActionRef.current = null;
      setPendingAction(null);
    }
  };

  const formatDate = (dateString: string | null) => {
    if (!dateString) {
      return t('desktop.devices.noActivity');
    }
    return format.dateTime(dateString) ?? t('desktop.devices.noActivity');
  };

  const platformLabel = (platform: string | null) => {
    if (platform === 'win32') return t('desktop.devices.platformWin32');
    if (platform === 'linux') return t('desktop.devices.platformLinux');
    if (platform === 'darwin') return t('desktop.devices.platformDarwin');
    return t('desktop.devices.platformUnknown');
  };

  const desktopStatusLabel = (status: DesktopDevice['status']) => {
    if (status === 'active') return t('desktop.devices.statusActive');
    if (status === 'revoked') return t('desktop.devices.statusRevoked');
    return t('desktop.devices.statusExpired');
  };

  if (loading) {
    return (
      <Container className="py-12">
        <div className="text-center text-zinc-500 text-sm">Sicherheitseinstellungen werden geladen...</div>
      </Container>
    );
  }

  const hasRevocableDesktopDevices = desktopDevices.some((device) => device.status === 'active');
  const desktopLoadErrorLabel = t(`desktop.devices.${DESKTOP_LOAD_ERROR_KEYS[desktopLoadError]}`);

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-4">
        <ButtonLink
          href="/account"
          variant="ghost"
          size="sm"
          className="inline-flex items-center gap-1"
        >
          <ArrowLeftIcon className="h-4 w-4" />
          Zurück
        </ButtonLink>
      </div>

      <SectionHeading
        eyebrow="Kontoeinstellungen"
        title="Sicherheit"
        description="Verwalte dein Passwort und aktive Sitzungen."
      />

      {/* Success Message */}
      {success && (
        <div role="status" className="rounded-xl border border-emerald-400/20 bg-emerald-500/[0.06] p-4 text-sm text-emerald-200 flex items-center gap-3">
          <CheckIcon className="h-5 w-5 flex-shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Error Message */}
      {error && (
        <div role="alert" className="rounded-xl border border-rose-400/20 bg-rose-500/[0.06] p-4 text-sm text-rose-200 flex items-center gap-3">
          <AlertIcon className="h-5 w-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Change Password Section */}
      <div className="rounded-xl bg-zinc-900/60 border border-zinc-800 p-6">
        <h2 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
          <ShieldIcon className="h-5 w-5" />
          Passwort ändern
        </h2>
        <form onSubmit={handlePasswordSubmit} className="space-y-4 max-w-md">
          <div>
            <label
              htmlFor="current-password"
              className="mb-2 block text-sm font-medium text-zinc-300"
            >
              Aktuelles Passwort
            </label>
            <input
              id="current-password"
              name="currentPassword"
              type="password"
              value={passwordForm.currentPassword}
              onChange={handlePasswordChange}
              placeholder="Aktuelles Passwort"
              required
              className="w-full rounded-xl border border-white/10 bg-[#07070a] px-4 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:border-violet-400/60 focus:outline-none focus:ring-2 focus:ring-violet-500/20"
            />
          </div>
          <div>
            <label
              htmlFor="new-password"
              className="mb-2 block text-sm font-medium text-zinc-300"
            >
              Neues Passwort
            </label>
            <input
              id="new-password"
              name="newPassword"
              type="password"
              value={passwordForm.newPassword}
              onChange={handlePasswordChange}
              placeholder={`Neues Passwort (min. ${PASSWORD_MIN_LENGTH} Zeichen)`}
              minLength={PASSWORD_MIN_LENGTH}
              required
              className="w-full rounded-xl border border-white/10 bg-[#07070a] px-4 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:border-violet-400/60 focus:outline-none focus:ring-2 focus:ring-violet-500/20"
            />
          </div>
          <div>
            <label
              htmlFor="confirm-password"
              className="mb-2 block text-sm font-medium text-zinc-300"
            >
              Passwort bestätigen
            </label>
            <input
              id="confirm-password"
              name="confirmPassword"
              type="password"
              value={passwordForm.confirmPassword}
              onChange={handlePasswordChange}
              placeholder="Neues Passwort wiederholen"
              required
              className="w-full rounded-xl border border-white/10 bg-[#07070a] px-4 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:border-violet-400/60 focus:outline-none focus:ring-2 focus:ring-violet-500/20"
            />
          </div>
          <div className="pt-2">
            <Button type="submit" disabled={isSubmitting} size="sm">
              {isSubmitting ? 'Ändern...' : 'Passwort ändern'}
            </Button>
          </div>
        </form>
      </div>

      {/* Active Sessions Section */}
      <div className="rounded-xl bg-zinc-900/60 border border-zinc-800 p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <CalendarIcon className="h-5 w-5" />
            Aktive Sitzungen
          </h2>
          {sessions.length > 1 && (
            <Button
              variant="secondary"
              size="sm"
              onClick={handleRevokeAllSessions}
            >
              Alle beenden
            </Button>
          )}
        </div>

        {sessions.length === 0 ? (
          <p className="text-sm text-zinc-500">Keine aktiven Sitzungen gefunden.</p>
        ) : (
          <ul className="divide-y divide-zinc-800 text-sm">
            {sessions.map((session) => (
              <li key={session.id} className="py-3">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <div className={`flex h-6 w-6 items-center justify-center rounded-md ${
                        session.isCurrent
                          ? 'bg-emerald-500/10 text-emerald-400'
                          : 'bg-zinc-800 text-zinc-400'
                      }`}>
                        {session.isCurrent ? <CheckIcon className="h-4 w-4" /> : <CalendarIcon className="h-4 w-4" />}
                      </div>
                      <div>
                        <div className="font-medium text-white">
                          {session.isCurrent ? 'Aktuelle Sitzung' : session.userAgent || 'Unbekanntes Gerät'}
                        </div>
                        <div className="text-xs text-zinc-500">
                          {session.ipAddress || 'IP nicht verfügbar'}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-zinc-500">
                      {formatDate(session.createdAt)}
                    </span>
                    {!session.isCurrent && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRevokeSession(session.id)}
                        className="text-zinc-400 hover:text-rose-400 hover:bg-rose-500/5"
                        aria-label="Sitzung beenden"
                      >
                        <TrashIcon className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-xs text-zinc-500">
          Du bist aktuell in {sessions.length} Sitzung(en) angemeldet. Beende Sitzungen, die du nicht erkennst.
        </p>
      </div>

      {/* Linked Desktop Devices Section */}
      <div className="rounded-xl bg-zinc-900/60 border border-zinc-800 p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <ShieldIcon className="h-5 w-5" />
            {t('desktop.devices.title')}
          </h2>
          {desktopState === 'ready' && desktopDevices.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              onClick={handleRevokeAllDesktopDevices}
              disabled={!hasRevocableDesktopDevices || pendingAction !== null}
              aria-busy={pendingAction === ALL_ACTION}
            >
              {pendingAction === ALL_ACTION
                ? t('desktop.devices.allRevoking')
                : t('desktop.devices.allRevoke')}
            </Button>
          )}
        </div>
        <p className="mb-4 text-sm text-zinc-500">{t('desktop.devices.description')}</p>

        {desktopState === 'loading' && (
          <div role="status" aria-live="polite" className="flex items-center gap-2 text-sm text-zinc-400">
            <span
              className="h-4 w-4 animate-spin rounded-full border-2 border-zinc-600 border-t-violet-400"
              aria-hidden="true"
            />
            <span>{t('desktop.devices.loading')}</span>
          </div>
        )}

        {desktopState === 'error' && (
          <div role="alert" className="rounded-xl border border-rose-400/20 bg-rose-500/[0.06] p-4 text-sm text-rose-200">
            <div className="flex items-start gap-3">
              <AlertIcon className="mt-0.5 h-5 w-5 flex-shrink-0" />
              <div className="space-y-3">
                <p>{desktopLoadErrorLabel}</p>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    void loadDesktopDevices();
                  }}
                >
                  {t('desktop.devices.retry')}
                </Button>
              </div>
            </div>
          </div>
        )}

        {desktopState === 'ready' && desktopDevices.length === 0 && (
          <p className="text-sm text-zinc-500">{t('desktop.devices.empty')}</p>
        )}

        {desktopState === 'ready' && desktopDevices.length > 0 && (
          <ul className="divide-y divide-zinc-800 text-sm">
            {desktopDevices.map((device) => {
              const deviceSessions = Array.isArray(device.sessions) ? device.sessions : [];
              const pendingThisDevice = pendingAction === deviceAction(device.id);
              return (
                <li key={device.id} className="py-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-white">{device.name}</span>
                        <span className={`rounded-md px-2 py-0.5 text-xs ${desktopStatusBadgeClass(device.status)}`}>
                          {desktopStatusLabel(device.status)}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-zinc-500">
                        {platformLabel(device.platform)}
                        {device.appVersion ? ` · v${device.appVersion}` : ''}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-zinc-500">
                        <span>{t('desktop.devices.linkedSince')}: {formatDate(device.createdAt)}</span>
                        <span>
                          {t('desktop.devices.lastSeen')}: {formatDate(device.lastSeenAt ?? device.lastRefreshedAt)}
                        </span>
                      </div>
                      <details className="mt-3 text-xs text-zinc-400">
                        <summary className="cursor-pointer select-none font-medium text-zinc-400 hover:text-zinc-200">
                          {t('desktop.devices.sessionsTitle')} ({deviceSessions.length})
                        </summary>
                        {deviceSessions.length === 0 ? (
                          <p className="mt-2 text-zinc-500">{t('desktop.devices.sessionsEmpty')}</p>
                        ) : (
                          <ul className="mt-2 space-y-1.5 border-l border-zinc-800 pl-3">
                            {deviceSessions.map((session) => (
                              <li key={session.id}>
                                <span className={`rounded px-1.5 py-0.5 ${desktopStatusBadgeClass(session.status)}`}>
                                  {desktopStatusLabel(session.status)}
                                </span>
                                {' · '}
                                {t('desktop.devices.sessionCreated')}: {formatDate(session.createdAt)}
                                {' · '}
                                {t('desktop.devices.sessionLastUsed')}: {formatDate(session.lastUsedAt)}
                              </li>
                            ))}
                          </ul>
                        )}
                      </details>
                    </div>
                    {device.status === 'active' && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRevokeDesktopDevice(device.id)}
                        disabled={pendingAction !== null}
                        aria-busy={pendingThisDevice}
                        className="text-zinc-400 hover:bg-rose-500/5 hover:text-rose-400"
                      >
                        <TrashIcon className="h-4 w-4" />
                        {pendingThisDevice ? t('desktop.devices.revoking') : t('desktop.devices.revoke')}
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Security Tips */}
      <div className="rounded-xl bg-zinc-900/40 border border-zinc-800 p-6">
        <h3 className="text-sm font-semibold text-zinc-200 uppercase tracking-wider mb-3">
          Sicherheitstipps
        </h3>
        <ul className="space-y-2 text-sm text-zinc-400">
          <li className="flex items-start gap-2">
            <ShieldIcon className="h-4 w-4 text-zinc-500 mt-0.5 flex-shrink-0" />
            <span>Verwende ein einzigartiges, sicheres Passwort für dein {process.env.SITE_NAME || 'WebRadio'}-Konto.</span>
          </li>
          <li className="flex items-start gap-2">
            <CheckIcon className="h-4 w-4 text-zinc-500 mt-0.5 flex-shrink-0" />
            <span>Ändere dein Passwort regelmäßig und nach verdächtigen Aktivitäten.</span>
          </li>
          <li className="flex items-start gap-2">
            <CalendarIcon className="h-4 w-4 text-zinc-500 mt-0.5 flex-shrink-0" />
            <span>Überprüfe regelmäßig deine aktiven Sitzungen und beende unbekannte Geräte.</span>
          </li>
          <li className="flex items-start gap-2">
            <ShieldIcon className="h-4 w-4 text-zinc-500 mt-0.5 flex-shrink-0" />
            <span>Verwende ein möglichst langes, einzigartiges Passwort für dein Konto.</span>
          </li>
        </ul>
      </div>
    </div>
  );
}
