import type { Metadata } from 'next';
import Link from '@/i18n/navigation';
import { notFound } from 'next/navigation';
import { RadioStationService } from '@/lib/radio-stations/service';
import { createServerI18n } from '@/i18n/server';
import { parseLocale, DEFAULT_LOCALE } from '@/i18n/config';
import { pageMetadata } from '@/lib/seo';

// Detail pages must be able to answer with a real 404 status, so this route
// opts out of instant-navigation streaming and blocks on the slug lookup. It
// deliberately does not call `connection()`: that would flush the shell before
// the lookup runs, turning a missing station into a 200 soft 404.
export const instant = false;

type PageProps = {
  params: Promise<{ locale: string; slug: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale: rawLocale, slug } = await params;
  const locale = parseLocale(rawLocale) ?? DEFAULT_LOCALE;
  const { t } = createServerI18n(locale);

  try {
    const station = await RadioStationService.getStationBySlug(slug);
    if (!station) {
      return { title: t('radioStation.title'), robots: { index: false, follow: false } };
    }
    return pageMetadata({
      locale,
      path: `/radio-stations/${station.slug}`,
      title: station.name,
      description: station.description ?? t('radioStation.subtitle'),
    });
  } catch {
    return { title: t('radioStation.title'), robots: { index: false, follow: false } };
  }
}

export default async function RadioStationDetailPage({ params }: PageProps) {
  const { locale: rawLocale, slug } = await params;
  const locale = parseLocale(rawLocale) ?? DEFAULT_LOCALE;
  const { t } = createServerI18n(locale);

  const station = await RadioStationService.getStationBySlug(slug);
  if (!station) {
    notFound();
  }

  const facts: Array<{ label: string; value: string }> = [
    { label: t('radioStation.country'), value: station.country },
    ...(station.language ? [{ label: t('radioStation.language'), value: station.language }] : []),
    ...(station.genre ? [{ label: t('radioStation.genre'), value: station.genre }] : []),
  ];

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <Link
        href="/radio-stations"
        className="text-sm font-medium text-violet-400 hover:text-violet-300"
      >
        ← {t('radioStation.backToDirectory')}
      </Link>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-bold tracking-tight text-white">{station.name}</h1>
        {station.isVerifiedPartner && (
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-400">
            {t('radioStation.verifiedPartner')}
          </span>
        )}
        {station.submittedAsSelf && (
          <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-xs font-semibold text-sky-300">
            {t('radioStation.operatorSubmitted')}
          </span>
        )}
      </div>

      {station.description && (
        <p className="mt-4 text-sm leading-6 text-zinc-300">{station.description}</p>
      )}

      <dl className="mt-8 grid gap-4 rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 sm:grid-cols-3">
        {facts.map((fact) => (
          <div key={fact.label}>
            <dt className="text-xs font-medium uppercase tracking-wide text-zinc-500">
              {fact.label}
            </dt>
            <dd className="mt-1 text-sm text-zinc-200">{fact.value}</dd>
          </div>
        ))}
      </dl>

      {station.streamUrl && (
        <section className="mt-8 rounded-xl border border-zinc-800 bg-zinc-900/50 p-5">
          <h2 className="text-sm font-semibold text-white">{t('radioStation.stream')}</h2>
          <audio
            controls
            preload="none"
            src={station.streamUrl}
            className="mt-3 w-full"
            aria-label={`${t('radioStation.stream')}: ${station.name}`}
          />
        </section>
      )}

      <section className="mt-8 rounded-xl border border-zinc-800 bg-zinc-900/50 p-5">
        <h2 className="text-sm font-semibold text-white">{t('radioStation.website')}</h2>
        <div className="mt-3 flex flex-col gap-2 text-sm">
          {station.websiteUrl && (
            <a
              href={station.websiteUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="text-violet-400 hover:text-violet-300"
            >
              {t('radioStation.website')} ↗
            </a>
          )}
          {station.publicEmail && (
            <a href={`mailto:${station.publicEmail}`} className="text-violet-400 hover:text-violet-300">
              {t('radioStation.email')}
            </a>
          )}
          {station.socialMedia && (
            <a
              href={station.socialMedia}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="text-violet-400 hover:text-violet-300"
            >
              {t('radioStation.social')} ↗
            </a>
          )}
          {!station.websiteUrl && !station.publicEmail && !station.socialMedia && (
            <span className="text-zinc-500">—</span>
          )}
        </div>
      </section>
    </div>
  );
}
