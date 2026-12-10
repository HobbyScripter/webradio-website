import type { Metadata } from 'next';
import { connection } from 'next/server';
import { redirect } from 'next/navigation';
import MyStations, { type MyStation } from '@/components/radio-stations/MyStations';
import { RadioStationService } from '@/lib/radio-stations/service';
import { toUserStation } from '@/lib/radio-stations/policy';
import { getServerAuthSession } from '@/lib/server-auth';
import { createServerI18n, getLocaleFromParams } from '@/i18n/server';

type PageProps = { params: Promise<{ locale: string }> };

export const instant = false;

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await getLocaleFromParams(params);
  const { t } = createServerI18n(locale);
  return { title: t('radioStation.account.title'), robots: { index: false, follow: false } };
}

export default async function AccountRadioStationsPage({ params }: PageProps) {
  await connection();
  const locale = await getLocaleFromParams(params);
  const { t } = createServerI18n(locale);

  const session = await getServerAuthSession();
  if (!session?.user) {
    redirect(`/${locale}/auth/login?callbackUrl=/${locale}/account/radio-stations`);
  }

  const overview = await RadioStationService.getUserOverview(session.user.id);
  const stations: MyStation[] = overview.map((entry) =>
    toUserStation(entry.station, entry.submission),
  );

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-white">{t('radioStation.account.title')}</h1>
      </header>
      <MyStations initialStations={stations} />
    </div>
  );
}
