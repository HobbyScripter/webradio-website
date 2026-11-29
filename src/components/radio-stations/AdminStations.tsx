'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useI18n } from '@/i18n/provider';
import type { AdminStation } from '@/lib/radio-stations/service';

const BADGE: Record<string, string> = {
  PUBLISHED: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400',
  APPROVED: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400',
  SUBMITTED: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  PENDING_REVIEW: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  NEEDS_INFORMATION: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
  CHANGES_REQUESTED: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
  REJECTED: 'border-red-500/30 bg-red-500/10 text-red-300',
  SUSPENDED: 'border-orange-500/30 bg-orange-500/10 text-orange-300',
  WITHDRAWN: 'border-zinc-600 bg-zinc-800 text-zinc-300',
  ARCHIVED: 'border-zinc-600 bg-zinc-800 text-zinc-300',
};

const ACTION_BUTTON =
  'rounded-md border border-zinc-700 px-2.5 py-1 text-xs font-semibold text-zinc-200 transition hover:border-zinc-500 disabled:opacity-50';

export default function AdminStations({
  initialStations,
}: {
  initialStations: AdminStation[];
}) {
  const { t, format } = useI18n();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [history, setHistory] = useState<Record<string, AdminStation>>({});

  const formatDate = (value: string | null) => {
    if (!value) {
      return '';
    }
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : (format.dateTime(date) ?? '');
  };

  const moderate = async (
    station: AdminStation,
    action: string,
    extra: Record<string, unknown> = {},
  ) => {
    setError(null);
    setBusy(station.id);
    try {
      const response = await fetch('/api/admin/radio-stations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stationId: station.id, action, ...extra }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setError(typeof data?.message === 'string' ? data.message : t('radioStation.account.error'));
        return;
      }
      setHistory({});
      router.refresh();
    } catch {
      setError(t('radioStation.account.error'));
    } finally {
      setBusy(null);
    }
  };

  const approve = (station: AdminStation) => void moderate(station, 'APPROVE');

  const reject = (station: AdminStation) => {
    const reason = window.prompt(t('radioStation.admin.reason'));
    if (!reason?.trim()) {
      return;
    }
    const internalNote = window.prompt(t('radioStation.admin.internalNote')) ?? undefined;
    void moderate(station, 'REJECT', { reason, internalNote });
  };

  const suspend = (station: AdminStation) => {
    const reason = window.prompt(t('radioStation.admin.reason'));
    if (!reason?.trim()) {
      return;
    }
    const until = window.prompt(t('radioStation.emails.untilLabel', { date: 'YYYY-MM-DD' }));
    const internalNote = window.prompt(t('radioStation.admin.internalNote')) ?? undefined;
    void moderate(station, 'SUSPEND', {
      reason,
      internalNote,
      ...(until?.trim() ? { suspendedUntil: until.trim() } : {}),
    });
  };

  const requestInformation = (station: AdminStation) => {
    const message = window.prompt(t('radioStation.admin.question'));
    if (!message?.trim()) {
      return;
    }
    void moderate(station, 'REQUEST_INFORMATION', { message });
  };

  const toggleHistory = async (station: AdminStation) => {
    if (openId === station.id) {
      setOpenId(null);
      return;
    }
    setOpenId(station.id);
    if (history[station.id]) {
      return;
    }
    try {
      const response = await fetch(`/api/admin/radio-stations/${station.id}`, {
        cache: 'no-store',
      });
      const data = await response.json().catch(() => ({}));
      if (data?.station) {
        setHistory((current) => ({ ...current, [station.id]: data.station }));
      }
    } catch {
      setError(t('radioStation.account.error'));
    }
  };

  return (
    <div className="space-y-5">
      <p className="text-sm text-zinc-400">{t('radioStation.admin.intro')}</p>

      {error && (
        <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </p>
      )}

      {initialStations.length === 0 ? (
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-10 text-center text-sm text-zinc-400">
          {t('radioStation.admin.empty')}
        </div>
      ) : (
        <ul className="space-y-4">
          {initialStations.map((station) => {
            const isExpanded = openId === station.id;
            const detail = history[station.id];
            return (
              <li key={station.id} className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-white">{station.name}</h2>
                    <p className="mt-1 text-xs text-zinc-500">
                      {station.country}
                      {station.submittedAsSelf ? ` · ${t('radioStation.operatorSubmitted')}` : ''}
                      {' · '}
                      {t('radioStation.admin.submissionCount', {
                        count: station.submissions.length,
                      })}
                    </p>
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                      BADGE[station.status] ?? 'border-zinc-600 bg-zinc-800 text-zinc-300'
                    }`}
                  >
                    {t(`radioStation.status.${station.status}`)}
                  </span>
                </div>

                {station.submissions[0]?.contactEmail && (
                  <p className="mt-2 text-xs text-zinc-500">
                    {t('radioStation.submit.contactEmail')}: {station.submissions[0].contactEmail}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap gap-2">
                  {['SUBMITTED', 'PENDING_REVIEW', 'NEEDS_INFORMATION', 'CHANGES_REQUESTED'].includes(
                    station.status,
                  ) && (
                    <>
                      <button
                        type="button"
                        disabled={busy === station.id}
                        onClick={() => approve(station)}
                        className={ACTION_BUTTON}
                      >
                        {t('radioStation.admin.approve')}
                      </button>
                      <button
                        type="button"
                        disabled={busy === station.id}
                        onClick={() => requestInformation(station)}
                        className={ACTION_BUTTON}
                      >
                        {t('radioStation.admin.question')}
                      </button>
                      <button
                        type="button"
                        disabled={busy === station.id}
                        onClick={() => reject(station)}
                        className={ACTION_BUTTON}
                      >
                        {t('radioStation.admin.reject')}
                      </button>
                    </>
                  )}

                  {station.status === 'PUBLISHED' && (
                    <>
                      <button
                        type="button"
                        disabled={busy === station.id}
                        onClick={() => suspend(station)}
                        className={ACTION_BUTTON}
                      >
                        {t('radioStation.admin.suspend')}
                      </button>
                      <button
                        type="button"
                        disabled={busy === station.id}
                        onClick={() => void moderate(station, 'ARCHIVE')}
                        className={ACTION_BUTTON}
                      >
                        {t('radioStation.account.withdraw')}
                      </button>
                    </>
                  )}

                  {station.status === 'SUSPENDED' && (
                    <button
                      type="button"
                      disabled={busy === station.id}
                      onClick={() => void moderate(station, 'LIFT_SUSPENSION')}
                      className={ACTION_BUTTON}
                    >
                      {t('radioStation.admin.lift')}
                    </button>
                  )}

                  {['REJECTED', 'WITHDRAWN', 'ARCHIVED'].includes(station.status) && (
                    <button
                      type="button"
                      disabled={busy === station.id}
                      onClick={() => void moderate(station, 'RESTORE')}
                      className={ACTION_BUTTON}
                    >
                      {t('radioStation.admin.approve')}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void toggleHistory(station)}
                    className={ACTION_BUTTON}
                  >
                    {t('radioStation.admin.history')}
                  </button>
                </div>

                {station.suspendedUntil && (
                  <p className="mt-2 text-xs text-orange-300">
                    {t('radioStation.emails.untilLabel', { date: formatDate(station.suspendedUntil) })}
                  </p>
                )}

                {isExpanded && (
                  <div className="mt-4 space-y-3 border-t border-zinc-800 pt-4">
                    {!detail ? (
                      <p className="text-sm text-zinc-500">{t('common.loading')}</p>
                    ) : detail.moderation.length === 0 ? (
                      <p className="text-sm text-zinc-500">{t('radioStation.admin.noHistory')}</p>
                    ) : (
                      <ul className="space-y-2">
                        {detail.moderation.map((entry) => (
                          <li
                            key={entry.id}
                            className="rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-xs text-zinc-300"
                          >
                            <span className="font-semibold text-zinc-100">{entry.action}</span>
                            {' · '}
                            {formatDate(entry.createdAt)}
                            <p className="mt-1">{entry.reason}</p>
                            {entry.internalNote && (
                              <p className="mt-1 text-amber-300/90">
                                {t('radioStation.admin.internalNote')}: {entry.internalNote}
                              </p>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}

                    {detail && detail.suspensions.length > 0 && (
                      <ul className="space-y-2">
                        {detail.suspensions.map((entry) => (
                          <li
                            key={entry.id}
                            className="rounded-lg border border-orange-500/20 bg-orange-500/5 px-3 py-2 text-xs text-orange-200"
                          >
                            {entry.reason}
                            {entry.suspendedUntil && (
                              <span className="ml-2 text-orange-300/80">
                                {t('radioStation.emails.untilLabel', {
                                  date: formatDate(entry.suspendedUntil),
                                })}
                              </span>
                            )}
                            {entry.liftedAt && (
                              <span className="ml-2 text-emerald-300/80">
                                {t('radioStation.admin.lift')}: {formatDate(entry.liftedAt)}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
