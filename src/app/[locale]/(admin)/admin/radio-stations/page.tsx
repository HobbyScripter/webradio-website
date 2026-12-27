import type { Metadata } from 'next';
import { connection } from 'next/server';
import AdminStations from '@/components/radio-stations/AdminStations';
import { RadioStationService } from '@/lib/radio-stations/service';
import { requireAdminSession } from '@/lib/server-auth';
import { createServerI18n, getLocaleFromParams } from '@/i18n/server';

type PageProps = { params: Promise<{ locale: string }> };

export const instant = false;

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await getLocaleFromParams(params);
  const { t } = createServerI18n(locale);
  return { title: t('radioStation.admin.title'), robots: { index: false, follow: false } };
}

export default async function AdminRadioStationsPage({ params }: PageProps) {
  await connection();
  await requireAdminSession('radio_stations.view');
  const locale = await getLocaleFromParams(params);
  const { t } = createServerI18n(locale);

  const stations = await RadioStationService.getAdminStations();

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-white">{t('radioStation.admin.title')}</h1>
      </header>
      <AdminStations initialStations={stations} />
    </div>
  );
}
