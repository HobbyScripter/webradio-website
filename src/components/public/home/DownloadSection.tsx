import Link from '@/i18n/navigation';
import { io } from 'next/cache';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Container, SectionHeading } from '@/components/ui/layout';
import { DownloadIcon, ExternalLinkIcon, PackageIcon, ShieldIcon } from '@/components/ui/icons';
import { getGitHubSnapshot, type GitHubAsset, type GitHubRelease } from '@/lib/github';
import { formatDate, formatFileSize } from '@/lib/format';
import { assessDownloadPackage } from '@/lib/release-asset-quality';
import { linuxDownloadCopy } from '@/lib/download-display';
import { PRODUCT_RELEASES_URL } from '@/lib/site';
import { trackedDownloadHref } from '@/lib/download-links';
import type { Locale } from '@/i18n/config';

type Translate = (key: string, values?: Record<string, string | number>) => string;

type PlatformGroup = {
  key: 'windows' | 'linux' | 'arch';
  headingKey: string;
  formatKey: string;
  requirementKey: string;
  hintKey: string;
  platforms: GitHubAsset['platform'][];
};

const PLATFORMS: PlatformGroup[] = [
  {
    key: 'windows',
    headingKey: 'home.downloads.platformWindows',
    formatKey: 'home.downloads.winFormat',
    requirementKey: 'home.downloads.winReq',
    hintKey: 'home.downloads.winHint',
    platforms: ['windows'],
  },
  {
    key: 'linux',
    headingKey: 'home.downloads.platformLinux',
    formatKey: 'home.downloads.appImageFormat',
    requirementKey: 'home.downloads.linuxReq',
    hintKey: 'home.downloads.linuxHint',
    platforms: ['linux', 'debian'],
  },
  {
    key: 'arch',
    headingKey: 'home.downloads.platformArch',
    formatKey: 'home.downloads.archFormat',
    requirementKey: 'home.downloads.archReq',
    hintKey: 'home.downloads.archHint',
    platforms: ['arch'],
  },
];

/** Localized package label instead of the German fallback from GitHub. */
function formatLabelForAsset(asset: GitHubAsset, t: Translate): string {
  switch (asset.platform) {
    case 'windows':
      return t('home.downloads.winFormat');
    case 'linux':
      return t('home.downloads.appImageFormat');
    case 'debian':
      return t('home.downloads.debFormat');
    case 'arch':
      return t('home.downloads.archFormat');
    default:
      return asset.format;
  }
}

function AssetRow({
  asset,
  t,
  locale,
}: {
  asset: GitHubAsset;
  t: Translate;
  locale: Locale;
}) {
  const ok = assessDownloadPackage(asset.name, asset.size) === 'ok';
  const size = formatFileSize(asset.size, locale);
  const formatLabel = formatLabelForAsset(asset, t);

  return (
    <li className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm font-semibold text-zinc-200">{formatLabel}</span>
        <span className="text-xs text-zinc-300">{asset.platformLabel}</span>
      </div>
      <p className="mt-1.5 break-all font-mono text-xs leading-relaxed text-zinc-300">{asset.name}</p>
      <p className="mt-1 text-xs text-zinc-300">
        {t('home.downloads.fileSize')}: {size ?? '—'}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {ok ? (
          <a
            href={asset.id ? trackedDownloadHref(asset.id, 'home') : asset.downloadUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t('home.downloads.downloadAria', {
              platform: `${asset.platformLabel} – ${formatLabel}`,
              version: asset.name,
            })}
            className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-violet-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#07070a]"
          >
            <DownloadIcon className="h-3.5 w-3.5" /> {t('home.downloads.download')}
          </a>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/25 bg-amber-500/[0.06] px-3.5 py-2 text-sm font-semibold text-amber-200">
            <ShieldIcon className="h-3.5 w-3.5" /> {t('home.release.underReview')}
          </span>
        )}
      </div>

      {asset.digest ? (
        <details className="mt-3 text-xs text-zinc-300">
          <summary className="cursor-pointer rounded text-zinc-300 transition-colors hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400">
            {t('home.downloads.checksum')}
          </summary>
          <code className="mt-1 block break-all font-mono text-xs leading-5 text-zinc-200">
            {asset.digest.replace(/^sha256:/i, '')}
          </code>
        </details>
      ) : (
        <p className="mt-3 text-xs text-zinc-300">{t('home.downloads.noChecksum')}</p>
      )}
    </li>
  );
}

function channelLabel(release: GitHubRelease, t: Translate): string {
  if (release.channel === 'stable') return t('home.release.stable');
  if (release.channel === 'alpha') return 'Alpha';
  return t('home.releases.beta');
}

/**
 * Homepage download area. Every link comes from validated GitHub assets; when
 * GitHub is unavailable, no replacement version or guessed URL is shown.
 */
export default async function DownloadSection({
  t,
  locale,
}: {
  t: Translate;
  locale: Locale;
}) {
  await io();

  let snapshot;
  try {
    snapshot = await getGitHubSnapshot();
  } catch {
    snapshot = null;
  }

  const stable = snapshot?.latestStable ?? null;
  const preReleases = [snapshot?.latestBeta, snapshot?.latestAlpha].filter(
    (release): release is GitHubRelease => Boolean(release),
  );

  return (
    <section id="downloads" className="scroll-mt-24 py-16 sm:py-20" aria-labelledby="downloads-heading">
      <Container>
        <SectionHeading
          id="downloads-heading"
          eyebrow={t('home.downloads.eyebrow')}
          title={t('home.downloads.title')}
          description={t('home.downloads.description')}
          action={
            <ButtonLink href="/releases" variant="secondary" size="sm">
              {t('home.downloads.allReleases')}
            </ButtonLink>
          }
        />

        {!stable ? (
          <div className="rounded-2xl border border-amber-400/20 bg-amber-500/[0.06] p-6">
            <p className="text-sm font-semibold text-amber-100">{t('home.release.unavailable')}</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <ButtonLink href="/releases" variant="secondary" size="sm">
                {t('home.downloads.allReleases')}
              </ButtonLink>
              <ButtonLink href={PRODUCT_RELEASES_URL} variant="ghost" size="sm">
                GitHub <ExternalLinkIcon className="h-3 w-3" />
              </ButtonLink>
            </div>
          </div>
        ) : (
          <>
            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5 sm:p-6">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="success">{t('home.release.stable')}</Badge>
                <h3 className="font-mono text-lg font-semibold text-white">{stable.tagName}</h3>
                {formatDate(stable.publishedAt, locale) ? (
                  <span className="text-sm text-zinc-300">
                    {t('home.release.publishedOn', {
                      date: formatDate(stable.publishedAt, locale) ?? '',
                    })}
                  </span>
                ) : null}
              </div>
              <p className="mt-2 flex items-start gap-1.5 text-sm text-zinc-200">
                <ShieldIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                <span>{t('home.downloads.signatureValue')}</span>
              </p>
            </div>

            <div className="mt-6 grid gap-5 lg:grid-cols-3">
              {PLATFORMS.map((group) => {
                const assets = stable.assets.filter((asset) =>
                  group.platforms.includes(asset.platform),
                );
                // Debian packages are only mentioned when this release really
                // ships a .deb asset.
                const hasDeb = group.key === 'linux' && assets.some((asset) => asset.platform === 'debian');
                const linuxCopy = group.key === 'linux'
                  ? linuxDownloadCopy(hasDeb, {
                      appImageFormat: t('home.downloads.appImageFormat'),
                      debFormat: t('home.downloads.debFormat'),
                      appImageHint: t('home.downloads.linuxHint'),
                      debHint: t('home.downloads.debHint'),
                    })
                  : null;
                const formatText = linuxCopy ? linuxCopy.format : t(group.formatKey);
                const hintText = linuxCopy ? linuxCopy.hint : t(group.hintKey);
                return (
                  <article
                    key={group.key}
                    className="flex flex-col rounded-2xl border border-white/[0.07] bg-[#0b0b10] p-5"
                  >
                    <h3 className="text-lg font-semibold text-white">{t(group.headingKey)}</h3>
                    <dl className="mt-3 space-y-2.5 text-sm leading-relaxed">
                      <div>
                        <dt className="font-semibold text-zinc-200">{t('home.downloads.formatLabel')}</dt>
                        <dd className="text-zinc-300">{formatText}</dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-zinc-200">{t('home.downloads.requirementsLabel')}</dt>
                        <dd className="text-zinc-300">{t(group.requirementKey)}</dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-zinc-200">{t('home.downloads.hintLabel')}</dt>
                        <dd className="text-zinc-300">{hintText}</dd>
                      </div>
                    </dl>

                    <div className="mt-4 flex-1">
                      {assets.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-white/10 px-3 py-4 text-sm text-zinc-300">
                          {t('home.downloads.notInRelease')}
                        </p>
                      ) : (
                        <ul className="space-y-3">
                          {assets.map((asset) => (
                            <AssetRow key={asset.name} asset={asset} t={t} locale={locale} />
                          ))}
                        </ul>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            {preReleases.length > 0 ? (
              <div className="mt-6 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-5">
                <h3 className="text-base font-semibold text-white">{t('home.downloads.betaSection')}</h3>
                <p className="mt-1 text-sm text-zinc-300">{t('home.downloads.betaDescription')}</p>
                <ul className="mt-3 space-y-2">
                  {preReleases.map((release) => (
                    <li key={release.id} className="flex flex-wrap items-center gap-2 text-sm">
                      <Badge tone={release.channel === 'alpha' ? 'warning' : 'beta'}>
                        {channelLabel(release, t)}
                      </Badge>
                      <a
                        href={release.htmlUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-zinc-200 underline-offset-4 hover:text-white hover:underline"
                      >
                        {release.tagName}
                      </a>
                      {formatDate(release.publishedAt, locale) ? (
                        <span className="text-sm text-zinc-300">
                          {t('home.release.publishedOn', {
                            date: formatDate(release.publishedAt, locale) ?? '',
                          })}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        )}

        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
            <h3 className="flex items-center gap-2 text-[15px] font-semibold text-zinc-100">
              <ShieldIcon className="h-4 w-4 text-violet-300" />
              {t('home.downloads.security.smartScreenTitle')}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-zinc-300">
              {t('home.downloads.security.smartScreenBody')}
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
            <h3 className="flex items-center gap-2 text-[15px] font-semibold text-zinc-100">
              <PackageIcon className="h-4 w-4 text-violet-300" />
              {t('home.downloads.security.checksumTitle')}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-zinc-300">
              {t('home.downloads.security.checksumBody')}
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
            <h3 className="flex items-center gap-2 text-[15px] font-semibold text-zinc-100">
              <DownloadIcon className="h-4 w-4 text-violet-300" />
              {t('home.downloads.security.sourceTitle')}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-zinc-300">
              {t('home.downloads.security.sourceBody')}
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-sm text-zinc-300">
          <p>
            {snapshot?.stale ? t('home.releases.stale') : t('home.releases.fresh')}
          </p>
          <Link
            href="/releases"
            className="inline-flex items-center gap-1.5 font-semibold text-zinc-300 transition-colors hover:text-white"
          >
            {t('home.releases.all')}
          </Link>
        </div>
      </Container>
    </section>
  );
}
