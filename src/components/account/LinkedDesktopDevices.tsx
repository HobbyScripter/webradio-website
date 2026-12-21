'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AlertIcon, CheckIcon, ShieldIcon, TrashIcon } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { useI18n } from '@/i18n/provider';
import { MAX_ACTIVE_DEVICES } from '@/lib/desktop/limits';
import type { DesktopDeviceStatus, DesktopDeviceView } from '@/lib/desktop/types';

type DesktopLoadState = 'loading' | 'ready' | 'error';
type DesktopLoadErrorKind = 'generic' | 'unauthorized' | 'forbidden' | 'rateLimited' | 'server';
type ConfirmTarget =
  | { kind: 'device'; deviceId: string; deviceName: string }
  | { kind: 'all' }
  | null;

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

function classifyApiError(
  status: number,
  data: Record<string, unknown> | null,
): { loadKind: DesktopLoadErrorKind; messageKey: string | null } {
  const code = apiErrorCode(data);
  if (status === 401 || code === 'unauthorized') {
    return { loadKind: 'unauthorized', messageKey: 'errorUnauthorized' };
  }
  if (status === 403 || code === 'forbidden') {
    return { loadKind: 'forbidden', messageKey: 'errorForbidden' };
  }
  if (status === 404 || code === 'not_found') {
    return { loadKind: 'generic', messageKey: 'errorNotFound' };
  }
  if (status === 429 || code === 'rate_limited') {
    return { loadKind: 'rateLimited', messageKey: 'errorRateLimited' };
  }
  if (status >= 500 || code === 'internal_error') {
    return { loadKind: 'server', messageKey: 'errorServer' };
  }
  return { loadKind: 'generic', messageKey: null };
}

function mapApiErrorKey(
  status: number,
  data: Record<string, unknown> | null,
  fallbackKey: string,
): string {
  return classifyApiError(status, data).messageKey ?? fallbackKey;
}

function mapLoadErrorKind(
  status: number,
  data: Record<string, unknown> | null,
): DesktopLoadErrorKind {
  return classifyApiError(status, data).loadKind;
}

function parseMaxActiveDevices(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
    ? value
    : MAX_ACTIVE_DEVICES;
}

function desktopStatusBadgeClass(status: DesktopDeviceStatus): string {
  if (status === 'active') return 'bg-emerald-500/10 text-emerald-300';
  if (status === 'revoked') return 'bg-rose-500/10 text-rose-300';
  return 'bg-zinc-800 text-zinc-400';
}

/**
 * Linked desktop devices with their sessions, device limit and revoke actions.
 *
 * All data comes from the session-scoped `/api/account/desktop/devices`
 * endpoint; the component never receives tokens or hashes. The server remains
 * the authority for ownership checks and the 10-device limit.
 */
export default function LinkedDesktopDevices({
  refreshKey = 0,
  id = 'linked-desktop-devices',
  className = '',
}: {
  /** Increment to reload the list after another account action revoked devices. */
  refreshKey?: number;
  id?: string;
  className?: string;
}) {
  const { t, format } = useI18n();
  const headingId = useId();
  const [desktopDevices, setDesktopDevices] = useState<DesktopDeviceView[]>([]);
  const [maxActiveDevices, setMaxActiveDevices] = useState(MAX_ACTIVE_DEVICES);
  const [desktopState, setDesktopState] = useState<DesktopLoadState>('loading');
  const [desktopLoadError, setDesktopLoadError] = useState<DesktopLoadErrorKind>('generic');
  const [loadNonce, setLoadNonce] = useState(0);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<ConfirmTarget>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const desktopRequestRef = useRef(0);
  const pendingActionRef = useRef<string | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const previousDesktopStateRef = useRef<DesktopLoadState>('loading');
  const restoreFocusRef = useRef(false);
  const loadKey = `${refreshKey}:${loadNonce}`;
  const isLoading = desktopState === 'loading' || loadedKey !== loadKey;
  // Keep the already rendered list in place during a background reload so
  // focused controls are not removed from the DOM while data refreshes.
  const isRefreshing =
    desktopState === 'ready' && loadedKey !== null && loadedKey !== loadKey;
  const showLoadingIndicator = isLoading && !isRefreshing;

  // Fetch on mount, after a parent-triggered refresh and after a manual retry.
  // State changes happen only after the async response, never in the effect body.
  useEffect(() => {
    const requestId = ++desktopRequestRef.current;
    let active = true;
    void (async () => {
      try {
        const response = await fetch('/api/account/desktop/devices', { cache: 'no-store' });
        if (!active || requestId !== desktopRequestRef.current) return;
        const data = await readJsonSafely(response);
        if (!active || requestId !== desktopRequestRef.current) return;
        if (!response.ok) {
          setDesktopDevices([]);
          setDesktopLoadError(mapLoadErrorKind(response.status, data));
          setDesktopState('error');
          setLoadedKey(loadKey);
          return;
        }
        if (!data || !Array.isArray(data.devices)) {
          setDesktopDevices([]);
          setDesktopLoadError('generic');
          setDesktopState('error');
          setLoadedKey(loadKey);
          return;
        }
        const activeElement = document.activeElement;
        restoreFocusRef.current =
          activeElement !== null && sectionRef.current?.contains(activeElement) === true;
        setDesktopDevices(data.devices as DesktopDeviceView[]);
        setMaxActiveDevices(parseMaxActiveDevices(data.maxActiveDevices));
        setDesktopLoadError('generic');
        setDesktopState('ready');
        setLoadedKey(loadKey);
      } catch {
        if (!active || requestId !== desktopRequestRef.current) return;
        setDesktopDevices([]);
        setDesktopLoadError('generic');
        setDesktopState('error');
        setLoadedKey(loadKey);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadKey]);

  // Revoke actions disable their trigger buttons and can remove the focused
  // row after a reload. Move focus to the permanent section heading while an
  // action is pending, so keyboard and screen reader users keep their place.
  useEffect(() => {
    if (pendingAction === null) return;
    headingRef.current?.focus();
  }, [pendingAction]);

  // A failed background reload removes the device list. If that removal left
  // focus on the document body, restore it to the permanent section heading.
  useEffect(() => {
    const previous = previousDesktopStateRef.current;
    previousDesktopStateRef.current = desktopState;
    if (previous === 'ready' && desktopState === 'error') {
      const active = document.activeElement;
      if (!active || active === document.body) {
        headingRef.current?.focus();
      }
    }
  }, [desktopState]);

  // A successful background refresh can replace a focused row. If focus was
  // inside the section before the update and fell back to the document body,
  // restore it to the permanent section heading.
  useEffect(() => {
    if (desktopState !== 'ready' || !restoreFocusRef.current) return;
    restoreFocusRef.current = false;
    const active = document.activeElement;
    if (!active || active === document.body) {
      headingRef.current?.focus();
    }
  }, [desktopState, desktopDevices]);

  const focusHeading = () => {
    headingRef.current?.focus();
  };

  const performRevokeDevice = async (deviceId: string) => {
    if (pendingActionRef.current !== null) return;
    const action = deviceAction(deviceId);
    pendingActionRef.current = action;
    setPendingAction(action);
    setConfirmTarget(null);
    setError(null);
    setSuccess(null);
    try {
      const response = await fetch(
        `/api/account/desktop/devices/${encodeURIComponent(deviceId)}`,
        { method: 'DELETE' },
      );
      const data = await readJsonSafely(response);
      if (!response.ok) {
        setError(t(`desktop.devices.${mapApiErrorKey(response.status, data, 'errorRevoke')}`));
        return;
      }
      if (data?.success !== true) {
        setError(t('desktop.devices.errorRevoke'));
        return;
      }
      setSuccess(
        t(
          data.alreadyRevoked === true
            ? 'desktop.devices.alreadyRevoked'
            : 'desktop.devices.successRevoke',
        ),
      );
      setLoadNonce((value) => value + 1);
    } catch {
      setError(t('desktop.devices.errorRevoke'));
    } finally {
      focusHeading();
      pendingActionRef.current = null;
      setPendingAction(null);
    }
  };

  const performRevokeAll = async () => {
    if (pendingActionRef.current !== null) return;
    pendingActionRef.current = ALL_ACTION;
    setPendingAction(ALL_ACTION);
    setConfirmTarget(null);
    setError(null);
    setSuccess(null);
    try {
      const response = await fetch('/api/account/desktop/devices', { method: 'DELETE' });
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
      const sessionsRevoked = typeof data.sessionsRevoked === 'number' ? data.sessionsRevoked : null;
      const nothingChanged = devicesRevoked === 0 && sessionsRevoked === 0;
      setSuccess(
        t(nothingChanged ? 'desktop.devices.alreadyRevoked' : 'desktop.devices.successRevokeAll'),
      );
      setLoadNonce((value) => value + 1);
    } catch {
      setError(t('desktop.devices.errorRevokeAll'));
    } finally {
      focusHeading();
      pendingActionRef.current = null;
      setPendingAction(null);
    }
  };

  const openRevokeDialog = (device: DesktopDeviceView) => {
    if (pendingActionRef.current !== null) return;
    setError(null);
    setSuccess(null);
    setConfirmTarget({ kind: 'device', deviceId: device.id, deviceName: device.name });
  };

  const openRevokeAllDialog = () => {
    if (pendingActionRef.current !== null) return;
    setError(null);
    setSuccess(null);
    setConfirmTarget({ kind: 'all' });
  };

  const closeConfirmDialog = useCallback(() => {
    setConfirmTarget(null);
  }, []);

  const handleConfirm = () => {
    const target = confirmTarget;
    if (!target) return;
    if (target.kind === 'all') {
      void performRevokeAll();
    } else {
      void performRevokeDevice(target.deviceId);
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

  const desktopStatusLabel = (status: DesktopDeviceStatus) => {
    if (status === 'active') return t('desktop.devices.statusActive');
    if (status === 'revoked') return t('desktop.devices.statusRevoked');
    return t('desktop.devices.statusExpired');
  };

  const activeDeviceCount = desktopDevices.filter((device) => device.status === 'active').length;
  const hasRevocableDesktopDevices = activeDeviceCount > 0;
  const limitReached = activeDeviceCount >= maxActiveDevices;
  const limitPercent = Math.min(
    100,
    Math.round((activeDeviceCount / Math.max(1, maxActiveDevices)) * 100),
  );
  const desktopLoadErrorLabel = t(`desktop.devices.${DESKTOP_LOAD_ERROR_KEYS[desktopLoadError]}`);

  return (
    <section
      id={id}
      ref={sectionRef}
      aria-labelledby={headingId}
      className={`rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 sm:p-6 ${className}`}
    >
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <h2
          id={headingId}
          ref={headingRef}
          tabIndex={-1}
          className="flex scroll-mt-24 items-center gap-2 rounded-md text-lg font-semibold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-900"
        >
          <ShieldIcon className="h-5 w-5 flex-shrink-0" />
          {t('desktop.devices.title')}
        </h2>
        {desktopState === 'ready' && activeDeviceCount > 0 && (
          <Button
            variant="secondary"
            size="sm"
            onClick={openRevokeAllDialog}
            disabled={!hasRevocableDesktopDevices || pendingAction !== null}
            aria-busy={pendingAction === ALL_ACTION}
            className="self-start sm:self-auto"
          >
            {pendingAction === ALL_ACTION
              ? t('desktop.devices.allRevoking')
              : t('desktop.devices.allRevoke')}
          </Button>
        )}
      </div>
      <p className="mb-4 text-sm text-zinc-500">{t('desktop.devices.description')}</p>

      {success && (
        <div
          role="status"
          className="mb-4 flex items-center gap-3 rounded-xl border border-emerald-400/20 bg-emerald-500/[0.06] p-4 text-sm text-emerald-200"
        >
          <CheckIcon className="h-5 w-5 flex-shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-4 flex items-center gap-3 rounded-xl border border-rose-400/20 bg-rose-500/[0.06] p-4 text-sm text-rose-200"
        >
          <AlertIcon className="h-5 w-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {showLoadingIndicator && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 text-sm text-zinc-400"
        >
          <span
            className="h-4 w-4 animate-spin rounded-full border-2 border-zinc-600 border-t-violet-400"
            aria-hidden="true"
          />
          <span>{t('desktop.devices.loading')}</span>
        </div>
      )}

      {isRefreshing && (
        <div
          role="status"
          aria-live="polite"
          className="mb-4 flex items-center gap-2 text-sm text-zinc-400"
        >
          <span
            className="h-4 w-4 animate-spin rounded-full border-2 border-zinc-600 border-t-violet-400"
            aria-hidden="true"
          />
          <span>{t('desktop.devices.refreshing')}</span>
        </div>
      )}

      {!isLoading && desktopState === 'error' && (
        <div
          role="alert"
          className="rounded-xl border border-rose-400/20 bg-rose-500/[0.06] p-4 text-sm text-rose-200"
        >
          <div className="flex items-start gap-3">
            <AlertIcon className="mt-0.5 h-5 w-5 flex-shrink-0" />
            <div className="space-y-3">
              <p>{desktopLoadErrorLabel}</p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  focusHeading();
                  setLoadNonce((value) => value + 1);
                }}
              >
                {t('desktop.devices.retry')}
              </Button>
            </div>
          </div>
        </div>
      )}

      {desktopState === 'ready' && (
        <div
          aria-busy={isRefreshing || undefined}
          className={isRefreshing ? 'opacity-70 transition-opacity' : undefined}
        >
          <div className="mb-4 rounded-xl border border-zinc-800 bg-zinc-950/40 p-4">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm text-zinc-300">
              <p>{`${t('desktop.devices.limitActiveLabel')}: ${activeDeviceCount}`}</p>
              <p>{`${t('desktop.devices.limitMaxLabel')}: ${maxActiveDevices}`}</p>
            </div>
            <div
              className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800"
              aria-hidden="true"
            >
              <div
                className={`h-full rounded-full transition-all ${
                  limitReached ? 'bg-amber-400' : 'bg-violet-500'
                }`}
                style={{ width: `${limitPercent}%` }}
              />
            </div>
            {limitReached && (
              <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-amber-300">
                <AlertIcon className="mt-0.5 h-4 w-4 flex-shrink-0" />
                <span>{t('desktop.devices.limitReached', { max: maxActiveDevices })}</span>
              </p>
            )}
          </div>

          {activeDeviceCount === 0 && (
            <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-950/30 p-5">
              <p className="text-sm text-zinc-300">{t('desktop.devices.empty')}</p>
              <p className="mt-3 text-xs font-medium text-zinc-400">
                {t('desktop.devices.emptyHint')}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-zinc-500">
                {t('desktop.devices.emptyHintSteps')}
              </p>
            </div>
          )}

          {activeDeviceCount === 0 && desktopDevices.length > 0 && (
            <h3 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wider text-zinc-500">
              {t('desktop.devices.historyTitle')}
            </h3>
          )}

          {desktopDevices.length > 0 && (
            <ul className="divide-y divide-zinc-800 text-sm">
              {desktopDevices.map((device) => {
                const deviceSessions = Array.isArray(device.sessions) ? device.sessions : [];
                const pendingThisDevice = pendingAction === deviceAction(device.id);
                return (
                  <li key={device.id} className="py-4">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="break-words font-medium text-white">{device.name}</span>
                          <span
                            className={`rounded-md px-2 py-0.5 text-xs ${desktopStatusBadgeClass(
                              device.status,
                            )}`}
                          >
                            {desktopStatusLabel(device.status)}
                          </span>
                        </div>
                        <div className="mt-1 text-xs text-zinc-500">
                          {platformLabel(device.platform)}
                          {device.appVersion ? ` · v${device.appVersion}` : ''}
                        </div>
                        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-zinc-500">
                          <span>
                            {t('desktop.devices.linkedSince')}: {formatDate(device.createdAt)}
                          </span>
                          <span>
                            {t('desktop.devices.lastSeen')}:{' '}
                            {formatDate(device.lastSeenAt ?? device.lastRefreshedAt)}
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
                                <li key={session.id} className="break-words">
                                  <span
                                    className={`rounded px-1.5 py-0.5 ${desktopStatusBadgeClass(
                                      session.status,
                                    )}`}
                                  >
                                    {desktopStatusLabel(session.status)}
                                  </span>{' '}
                                  · {t('desktop.devices.sessionCreated')}:{' '}
                                  {formatDate(session.createdAt)} · {t('desktop.devices.sessionLastUsed')}:{' '}
                                  {formatDate(session.lastUsedAt)}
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
                          onClick={() => openRevokeDialog(device)}
                          disabled={pendingAction !== null}
                          aria-busy={pendingThisDevice}
                          className="self-start text-zinc-400 hover:bg-rose-500/5 hover:text-rose-400 sm:self-auto"
                        >
                          <TrashIcon className="h-4 w-4" />
                          {pendingThisDevice
                            ? t('desktop.devices.revoking')
                            : t('desktop.devices.revoke')}
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmTarget !== null}
        title={
          confirmTarget?.kind === 'all'
            ? t('desktop.devices.allRevokeConfirmTitle')
            : t('desktop.devices.revokeConfirmTitle')
        }
        description={
          confirmTarget?.kind === 'all'
            ? t('desktop.devices.allRevokeConfirm')
            : confirmTarget?.kind === 'device'
              ? t('desktop.devices.revokeConfirmDevice', { device: confirmTarget.deviceName })
              : ''
        }
        confirmLabel={
          confirmTarget?.kind === 'all'
            ? t('desktop.devices.allRevokeConfirmAction')
            : t('desktop.devices.revokeConfirmAction')
        }
        cancelLabel={t('common.cancel')}
        onConfirm={handleConfirm}
        onCancel={closeConfirmDialog}
      />
    </section>
  );
}
