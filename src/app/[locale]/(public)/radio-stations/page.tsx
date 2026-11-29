import type { Metadata } from 'next';
import { connection } from 'next/server';
import Link from '@/i18n/navigation';
import { RadioStationService } from '@/lib/radio-stations/service';
import { createServerI18n, getLocaleFromParams } from '@/i18n/server';
import { pageMetadata } from '@/lib/seo';

// Filtering happens against the database, so the route blocks instead of
// streaming an empty shell and filling it later.
export const instant = false;

type PageProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    q?: string;
    country?: string;
    language?: string;
    genre?: string;
  }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await getLocaleFromParams(params);
  const { t } = createServerI18n(locale);
  return pageMetadata({
    locale,
    path: '/radio-stations',
    title: t('radioStation.title'),
    description: t('radioStation.subtitle'),
  });
}

const COUNTRY_OPTIONS = ['DE', 'NL', 'BE', 'AT', 'CH', 'GB', 'FR', 'ES', 'IT', 'PL'] as const;
const LANGUAGE_OPTIONS = ['de', 'nl', 'en', 'fr', 'es', 'it', 'pl'] as const;

export default async function RadioStationsPage({ params, searchParams }: PageProps) {
  await connection();
  const [locale, query] = await Promise.all([getLocaleFromParams(params), searchParams]);
  const { t } = createServerI18n(locale);

  const country = query.country?.toUpperCase() || undefined;
  const language = query.language?.toLowerCase() || undefined;
  const genre = query.genre?.trim() || undefined;
  const search = query.q?.trim() || undefined;

  let stations: Awaited<ReturnType<typeof RadioStationService.getPublicStations>> = [];
  let failed = false;
  try {
    stations = await RadioStationService.getPublicStations({ country, language, genre, q: search });
  } catch {
    failed = true;
  }

  const action = `/${locale}/radio-stations`;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white">{t('radioStation.title')}</h1>
          <p className="mt-2 max-w-2xl text-sm text-zinc-400">{t('radioStation.subtitle')}</p>
        </div>
        <Link
          href="/radio-stations/submit"
          className="inline-flex items-center justify-center rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-violet-500"
        >
          {t('radioStation.submit.title')}
        </Link>
      </div>

      <form
        method="get"
        action={action}
        className="mt-8 grid gap-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 sm:grid-cols-2 lg:grid-cols-5"
      >
        <div className="lg:col-span-2">
          <label htmlFor="q" className="mb-1 block text-xs font-medium text-zinc-400">
            {t('common.search')}
          </label>
          <input
            id="q"
            name="q"
            type="search"
            defaultValue={search ?? ''}
            placeholder={t('radioStation.searchPlaceholder')}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500"
          />
        </div>

        <div>
          <label htmlFor="country" className="mb-1 block text-xs font-medium text-zinc-400">
            {t('radioStation.country')}
          </label>
          <select
            id="country"
            name="country"
            defaultValue={country ?? ''}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
          >
            <option value="">{t('radioStation.allCountries')}</option>
            {COUNTRY_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="language" className="mb-1 block text-xs font-medium text-zinc-400">
            {t('radioStation.language')}
          </label>
          <select
            id="language"
            name="language"
            defaultValue={language ?? ''}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
          >
            <option value="">{t('radioStation.allLanguages')}</option>
            {LANGUAGE_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="genre" className="mb-1 block text-xs font-medium text-zinc-400">
            {t('radioStation.genre')}
          </label>
          <input
            id="genre"
            name="genre"
            type="text"
            defaultValue={genre ?? ''}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
          />
        </div>

        <div className="flex items-end gap-2 lg:col-span-5">
          <button
            type="submit"
            className="rounded-lg bg-zinc-100 px-4 py-2 text-sm font-semibold text-zinc-900 transition hover:bg-white"
          >
            {t('common.search')}
          </button>
          <a
            href={`/${locale}/radio-stations`}
            className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 transition hover:border-zinc-500"
          >
            {t('common.close')}
          </a>
        </div>
      </form>

      {failed ? (
        <div className="mt-8 rounded-xl border border-red-900/50 bg-red-950/30 p-6 text-sm text-red-300">
          {t('radioStation.empty')}
        </div>
      ) : stations.length === 0 ? (
        <div className="mt-8 rounded-xl border border-zinc-800 bg-zinc-900/40 p-10 text-center text-sm text-zinc-400">
          {t('radioStation.empty')}
        </div>
      ) : (
        <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {stations.map((station) => (
            <li
              key={station.id}
              className="flex flex-col rounded-xl border border-zinc-800 bg-zinc-900/50 p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-lg font-semibold text-white">{station.name}</h2>
                {station.isVerifiedPartner && (
                  <span className="shrink-0 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-400">
                    {t('radioStation.verifiedPartner')}
                  </span>
                )}
              </div>

              {station.description && (
                <p className="mt-2 line-clamp-3 flex-1 text-sm text-zinc-400">
                  {station.description}
                </p>
              )}

              <div className="mt-4 flex flex-wrap gap-2 text-[11px]">
                <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-zinc-300">
                  {station.country}
                </span>
                {station.language && (
                  <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-zinc-300">
                    {station.language}
                  </span>
                )}
                {station.genre && (
                  <span className="rounded-full bg-violet-500/10 px-2 py-0.5 text-violet-300">
                    {station.genre}
                  </span>
                )}
                {station.submittedAsSelf && (
                  <span className="rounded-full bg-sky-500/10 px-2 py-0.5 text-sky-300">
                    {t('radioStation.operatorSubmitted')}
                  </span>
                )}
              </div>

              <Link
                href={`/radio-stations/${station.slug}`}
                className="mt-4 text-sm font-semibold text-violet-400 hover:text-violet-300"
              >
                {t('radioStation.details')} →
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
