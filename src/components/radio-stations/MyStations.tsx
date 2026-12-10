'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from '@/i18n/navigation';
import { useI18n } from '@/i18n/provider';

type Message = { id: string; sender: string; message: string; createdAt: string | null };
type Submission = {
  id: string;
  status: string;
  rejectionReason: string | null;
  messages: Message[];
};
export type MyStation = {
  id: string;
  name: string;
  slug: string;
  country: string;
  status: string;
  submittedAsSelf: boolean;
  suspendedUntil: string | null;
  rejectionReason: string | null;
  submission: Submission | null;
};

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

export default function MyStations({ initialStations }: { initialStations: MyStation[] }) {
  const { t, format } = useI18n();
  const router = useRouter();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const withdraw = async (station: MyStation) => {
    if (!window.confirm(t('radioStation.account.withdrawConfirm'))) {
      return;
    }
    setNotice(null);
    setError(null);
    setBusy(station.id);
    try {
      const response = await fetch('/api/radio-stations/my', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stationId: station.id, action: 'WITHDRAW' }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setError(typeof data?.message === 'string' ? data.message : t('radioStation.account.error'));
        return;
      }
      setNotice(t('radioStation.account.withdrawSuccess'));
      router.refresh();
    } catch {
      setError(t('radioStation.account.error'));
    } finally {
      setBusy(null);
    }
  };

  const formatDate = (value: string | null) => {
    if (!value) {
      return '';
    }
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : (format.dateTime(date) ?? '');
  };

  return (
    <div className="space-y-5">
      <p className="text-sm text-zinc-400">{t('radioStation.account.intro')}</p>

      {notice && (
        <p role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </p>
      )}

      {initialStations.length === 0 ? (
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-10 text-center text-sm text-zinc-400">
          <p>{t('radioStation.account.empty')}</p>
          <Link
            href="/radio-stations/submit"
            className="mt-3 inline-block font-semibold text-violet-400 hover:text-violet-300"
          >
            {t('radioStation.submit.action')}
          </Link>
        </div>
      ) : (
        <ul className="space-y-4">
          {initialStations.map((station) => (
            <li key={station.id} className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-white">{station.name}</h2>
                  <p className="text-xs text-zinc-500">
                    {station.country}
                    {station.submittedAsSelf ? ` · ${t('radioStation.operatorSubmitted')}` : ''}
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

              {station.rejectionReason && (
                <p className="mt-3 rounded-lg border border-red-500/20 bg-red-500/5 px-3 py-2 text-sm text-red-300">
                  {station.rejectionReason}
                </p>
              )}

              {station.suspendedUntil && (
                <p className="mt-3 text-xs text-orange-300">
                  {t('radioStation.emails.untilLabel', { date: formatDate(station.suspendedUntil) })}
                </p>
              )}

              {station.submission && station.submission.messages.length > 0 && (
                <div className="mt-4 space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                    {t('radioStation.admin.question')}
                  </h3>
                  {station.submission.messages.map((message) => (
                    <p
                      key={message.id}
                      className="rounded-lg border border-sky-500/20 bg-sky-500/5 px-3 py-2 text-sm text-sky-100"
                    >
                      {message.message}
                      {message.createdAt && (
                        <span className="mt-1 block text-[11px] text-sky-300/70">
                          {formatDate(message.createdAt)}
                        </span>
                      )}
                    </p>
                  ))}
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-3 text-sm">
                {station.status === 'PUBLISHED' && (
                  <Link
                    href={`/radio-stations/${station.slug}`}
                    className="font-semibold text-violet-400 hover:text-violet-300"
                  >
                    {t('radioStation.details')}
                  </Link>
                )}
                {station.status !== 'WITHDRAWN' && (
                  <button
                    type="button"
                    disabled={busy === station.id}
                    onClick={() => void withdraw(station)}
                    className="font-semibold text-red-400 hover:text-red-300 disabled:opacity-50"
                  >
                    {t('radioStation.account.withdraw')}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
