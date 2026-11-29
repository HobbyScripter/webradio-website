import type { Metadata } from 'next';
import Link from '@/i18n/navigation';
import SubmitStationForm from '@/components/radio-stations/SubmitStationForm';
import { createServerI18n, getLocaleFromParams } from '@/i18n/server';
import { pageMetadata } from '@/lib/seo';

type PageProps = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await getLocaleFromParams(params);
  const { t } = createServerI18n(locale);
  return pageMetadata({
    locale,
    path: '/radio-stations/submit',
    title: t('radioStation.submit.title'),
    description: t('radioStation.submit.intro'),
  });
}

export default async function SubmitStationPage({ params }: PageProps) {
  const locale = await getLocaleFromParams(params);
  const { t } = createServerI18n(locale);

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6">
      <Link
        href="/radio-stations"
        className="text-sm font-medium text-violet-400 hover:text-violet-300"
      >
        ← {t('radioStation.backToDirectory')}
      </Link>
      <h1 className="mt-4 text-3xl font-bold tracking-tight text-white">
        {t('radioStation.submit.title')}
      </h1>
      <p className="mt-2 text-sm text-zinc-400">{t('radioStation.submit.intro')}</p>
      <SubmitStationForm />
    </div>
  );
}
