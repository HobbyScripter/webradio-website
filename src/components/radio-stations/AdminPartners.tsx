'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useI18n } from '@/i18n/provider';

export type PartnerStation = {
  id: string;
  name: string;
  country: string;
  status: string;
  partnerStatus: string;
  isVerifiedPartner: boolean;
};

const BUTTON =
  'rounded-md border border-zinc-700 px-2.5 py-1 text-xs font-semibold text-zinc-200 transition hover:border-zinc-500 disabled:opacity-50';

export default function AdminPartners({
  initialStations,
}: {
  initialStations: PartnerStation[];
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const setStatus = async (station: PartnerStation, status: string) => {
    setError(null);
    setBusy(station.id);
    try {
      const response = await fetch('/api/admin/radio-stations/partners', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stationId: station.id, status }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setError(typeof data?.message === 'string' ? data.message : t('radioStation.account.error'));
        return;
      }
      router.refresh();
    } catch {
      setError(t('radioStation.account.error'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <p className="text-sm text-zinc-400">{t('radioStation.admin.partnersTitle')}</p>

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
        <ul className="space-y-3">
          {initialStations.map((station) => (
            <li
              key={station.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/50 px-5 py-4"
            >
              <div>
                <h2 className="text-base font-semibold text-white">{station.name}</h2>
                <p className="text-xs text-zinc-500">
                  {station.country} · {station.partnerStatus}
                  {station.isVerifiedPartner ? ` · ${t('radioStation.verifiedPartner')}` : ''}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {station.partnerStatus !== 'PARTNER' && (
                  <button
                    type="button"
                    disabled={busy === station.id}
                    onClick={() => void setStatus(station, 'PARTNER')}
                    className={BUTTON}
                  >
                    {t('radioStation.verifiedPartner')}
                  </button>
                )}
                {station.partnerStatus === 'PARTNER' && (
                  <button
                    type="button"
                    disabled={busy === station.id}
                    onClick={() => void setStatus(station, 'FORMER_PARTNER')}
                    className={BUTTON}
                  >
                    {t('radioStation.admin.reject')}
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
