import type { Metadata } from 'next';
import { connection } from 'next/server';
import AdminPartners, {
  type PartnerStation,
} from '@/components/radio-stations/AdminPartners';
import { PartnerService, toPartnerAdminRow } from '@/lib/radio-stations/partner-service';
import { requireAdminSession } from '@/lib/server-auth';
import { createServerI18n, getLocaleFromParams } from '@/i18n/server';

type PageProps = { params: Promise<{ locale: string }> };

export const instant = false;

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await getLocaleFromParams(params);
  const { t } = createServerI18n(locale);
  return { title: t('radioStation.admin.partnersTitle'), robots: { index: false, follow: false } };
}

export default async function AdminStationPartnersPage({ params }: PageProps) {
  await connection();
  await requireAdminSession('radio_stations.view');
  const locale = await getLocaleFromParams(params);
  const { t } = createServerI18n(locale);

  const rows = await PartnerService.listForAdmin();
  const stations: PartnerStation[] = rows
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(toPartnerAdminRow);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-white">{t('radioStation.admin.partnersTitle')}</h1>
      </header>
      <AdminPartners initialStations={stations} />
    </div>
  );
}
