import type { Metadata } from 'next';
import { Suspense } from 'react';
import { io } from 'next/cache';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Container, PageHeader, SectionHeading } from '@/components/ui/layout';
import { AlertIcon, ArrowRightIcon, ExternalLinkIcon, GitHubIcon, PackageIcon, ShieldIcon } from '@/components/ui/icons';
import { EmptyState, ErrorState } from '@/components/ui/states';
import DownloadButton, { type DownloadOption } from '@/components/public/DownloadButton';
import ReleaseAssets, { type ReleaseAssetsLabels } from '@/components/public/ReleaseAssets';
import ReleaseNotes, { type ReleaseNotesLabels } from '@/components/public/ReleaseNotes';
import { getGitHubSnapshot, type GitHubRelease, type GitHubSnapshot } from '@/lib/github';
import { formatDate, formatDateTime } from '@/lib/format';
import { pageMetadata } from '@/lib/seo';
import {
  PRODUCT_LATEST_RELEASE_URL,
  PRODUCT_RELEASES_URL,
  docsLanguageHintEnabled,
  productDocsUrl,
} from '@/lib/site';
import { DEFAULT_LOCALE, type Locale } from '@/i18n/config';
import { createServerI18n, getLocaleFromParams, type ServerI18n } from '@/i18n/server';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await getLocaleFromParams(params);
  const { t } = createServerI18n(locale);
  return pageMetadata({
    locale,
    path: '/releases',
    title: t('nav.releases'),
    description: t('releases.metaDescription'),
  });
}

type Translator = ServerI18n['t'];

function assetLabels(t: Translator): ReleaseAssetsLabels {
  return {
    noFiles: t('releases.assets.noFiles'),
    openRelease: t('releases.assets.openRelease'),
    websiteDownload: t('releases.assets.websiteDownload'),
    directGithub: t('releases.assets.directGithub'),
    download: t('releases.assets.download'),
    downloadAria: t('releases.assets.downloadAria'),
    sizeUnknown: t('releases.assets.sizeUnknown'),
    digestLabel: t('releases.assets.digestLabel'),
    digestMissing: t('releases.assets.digestMissing'),
    underReview: t('releases.assets.underReview'),
    underReviewTitle: t('releases.assets.underReviewTitle'),
    versionLabel: t('releases.assets.versionLabel'),
    checksum: {
      copy: t('releases.assets.checksum.copy'),
      copied: t('releases.assets.checksum.copied'),
      ariaLabel: t('releases.assets.checksum.ariaLabel'),
      copiedAnnounce: t('releases.assets.checksum.copiedAnnounce'),
      verifyPrefix: t('releases.assets.checksum.verifyPrefix'),
      or: t('releases.assets.checksum.or'),
    },
  };
}

function notesLabels(t: Translator): ReleaseNotesLabels {
  return {
    empty: t('releases.notes.empty'),
    noText: t('releases.notes.noText'),
    whatsNew: t('releases.notes.whatsNew'),
    techDetails: t('releases.notes.techDetails'),
    codeSnippet: t('releases.notes.codeSnippet'),
    truncated: t('releases.notes.truncated'),
    ariaLabel: t('releases.notes.ariaLabel'),
  };
}

function downloadLabels(t: Translator) {
  return {
    downloadFor: t('releases.download.downloadFor'),
    otherPlatforms: t('releases.download.otherPlatforms'),
    viewDownloads: t('releases.download.viewDownloads'),
  };
}

function ChannelBadge({ channel, t }: { channel: GitHubRelease['channel']; t: Translator }) {
  if (channel === 'stable') {
    return <Badge tone="success">{t('releases.channel.stable')}</Badge>;
  }
  if (channel === 'alpha') {
    return <Badge tone="warning">{t('releases.channel.alpha')}</Badge>;
  }
  return <Badge tone="beta">{t('releases.channel.beta')}</Badge>;
}

function ReleaseItem({
  release,
  featured = false,
  t,
}: {
  release: GitHubRelease;
  featured?: boolean;
  t: Translator;
}) {
  const date = formatDate(release.publishedAt);
  const fileCount =
    release.assets.length === 1
      ? t('releases.release.filesOne', { count: 1 })
      : t('releases.release.filesMany', { count: release.assets.length });
  const labels = assetLabels(t);

  return (
    <article className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-mono text-lg font-semibold text-white">{release.tagName}</h3>
            <ChannelBadge channel={release.channel} t={t} />
            {featured ? <Badge tone="accent">{t('releases.release.latestBadge')}</Badge> : null}
          </div>
          <p className="mt-1 text-sm font-medium text-zinc-300">{release.name}</p>
          {date ? (
            <p className="mt-1 text-xs text-zinc-500">
              {t('releases.release.publishedOn', { date })}
              {' · '}
              {release.assets.length > 0 ? fileCount : t('releases.release.noFiles')}
            </p>
          ) : null}
        </div>

        <ButtonLink href={release.htmlUrl} variant="secondary" size="sm" className="shrink-0">
          <GitHubIcon className="h-4 w-4" /> {t('releases.release.onGithub')}
          <ExternalLinkIcon className="h-3 w-3" />
        </ButtonLink>
      </div>

      {featured ? (
        <div className="mt-5 space-y-5">
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-zinc-500">
              {t('releases.release.notesHeading')}
            </h4>
            <ReleaseNotes notes={release.notes} labels={notesLabels(t)} />
          </div>
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-zinc-500">
              {t('releases.release.downloadsHeading')}
            </h4>
            <ReleaseAssets
              assets={release.assets}
              releaseUrl={release.htmlUrl}
              version={release.tagName}
              entryPoint="releases"
              labels={labels}
            />
          </div>
        </div>
      ) : (
        <details className="group mt-4 border-t border-white/[0.06] pt-4">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg text-xs font-semibold text-zinc-400 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400">
            <span>{t('releases.release.showDetails')}</span>
            <ArrowRightIcon className="h-4 w-4 transition-transform group-open:rotate-90" />
          </summary>
          <div className="mt-4 space-y-5">
            <ReleaseNotes notes={release.notes} maxChars={5_000} labels={notesLabels(t)} />
            <ReleaseAssets
              assets={release.assets}
              releaseUrl={release.htmlUrl}
              version={release.tagName}
              entryPoint="releases"
              labels={labels}
            />
          </div>
        </details>
      )}
    </article>
  );
}

/**
 * One channel. The newest two entries stay open; the rest is collapsed so the
 * page does not turn into an endless list. Releases without a downloadable file
 * are grouped separately instead of being mixed into the installable ones.
 */
function ReleaseGroup({
  id,
  eyebrow,
  title,
  description,
  releases,
  emptyText,
  t,
}: {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
  releases: GitHubRelease[];
  emptyText: string;
  t: Translator;
}) {
  const downloadable = releases.filter((release) => release.assets.length > 0);
  const withoutDownloads = releases.filter((release) => release.assets.length === 0);
  const visible = downloadable.slice(0, 2);
  const older = downloadable.slice(2);

  return (
    <section aria-labelledby={id} className="scroll-mt-24">
      <SectionHeading id={id} eyebrow={eyebrow} title={title} description={description} />

      {downloadable.length === 0 && withoutDownloads.length === 0 ? (
        <p className="rounded-xl border border-dashed border-white/10 p-6 text-sm text-zinc-500">
          {emptyText}
        </p>
      ) : (
        <div className="space-y-4">
          {visible.map((release, index) => (
            <ReleaseItem key={release.id} release={release} featured={index === 0} t={t} />
          ))}

          {older.length > 0 ? (
            <details className="rounded-2xl border border-white/[0.07] bg-white/[0.015] p-5">
              <summary className="cursor-pointer text-sm font-semibold text-zinc-300 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400">
                {t('releases.release.moreVersions', { count: older.length })}
              </summary>
              <div className="mt-4 space-y-3">
                {older.map((release) => (
                  <ReleaseItem key={release.id} release={release} t={t} />
                ))}
              </div>
            </details>
          ) : null}

          {withoutDownloads.length > 0 ? (
            <details className="rounded-2xl border border-white/[0.07] bg-white/[0.015] p-5">
              <summary className="cursor-pointer text-sm font-semibold text-zinc-300 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400">
                {t('releases.release.withoutFiles', { count: withoutDownloads.length })}
              </summary>
              <p className="mt-3 text-xs leading-relaxed text-zinc-500">
                {t('releases.release.withoutFilesHint')}
              </p>
              <div className="mt-4 space-y-3">
                {withoutDownloads.map((release) => (
                  <ReleaseItem key={release.id} release={release} t={t} />
                ))}
              </div>
            </details>
          ) : null}
        </div>
      )}
    </section>
  );
}

function LatestSummary({ snapshot, t }: { snapshot: GitHubSnapshot; t: Translator }) {
  const cards = [
    {
      label: t('releases.latest.stableTitle'),
      release: snapshot.latestStable,
      tone: 'success' as const,
      kind: 'stable' as const,
      empty: t('releases.latest.noStable'),
    },
    {
      label: t('releases.latest.betaTitle'),
      release: snapshot.latestBeta,
      tone: 'beta' as const,
      kind: 'beta' as const,
      empty: t('releases.latest.noBeta'),
    },
  ];

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {cards.map((card) => {
        const published = card.release ? formatDate(card.release.publishedAt) : null;
        const platforms = card.release
          ? card.release.assets
              .map((asset) => asset.platformLabel)
              .filter((label, index, all) => all.indexOf(label) === index)
              .join(' · ')
          : '';
        return (
          <div key={card.label} className="rounded-2xl border border-white/[0.08] bg-[#0b0b10] p-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
              {card.label}
            </p>
            {card.release ? (
              <>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <p className="font-mono text-xl font-semibold text-white">{card.release.tagName}</p>
                  <Badge tone={card.tone}>{t(`releases.channel.${card.kind}`)}</Badge>
                </div>
                <p className="mt-1 text-xs text-zinc-500">
                  {published
                    ? t('releases.latest.publishedOn', { date: published })
                    : t('releases.latest.publishedUnknown')}
                </p>
                <p className="mt-3 text-xs leading-relaxed text-zinc-400">
                  {card.release.assets.length > 0 ? platforms : t('releases.latest.noFiles')}
                </p>
              </>
            ) : (
              <p className="mt-2 text-sm text-zinc-400">{card.empty}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}

function InstallSection({ t }: { t: Translator }) {
  return (
    <section id="installation" aria-labelledby="installation-heading" className="scroll-mt-24">
      <h2 id="installation-heading" className="text-xl font-bold tracking-tight text-white sm:text-2xl">
        {t('releases.install.heading')}
      </h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5">
          <h3 className="text-sm font-semibold text-zinc-100">{t('releases.install.windowsTitle')}</h3>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-zinc-400">
            <li>{t('releases.install.win1')}</li>
            <li>{t('releases.install.win2')}</li>
            <li>{t('releases.install.win3')}</li>
          </ol>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5">
          <h3 className="text-sm font-semibold text-zinc-100">{t('releases.install.linuxTitle')}</h3>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-zinc-400">
            <li>{t('releases.install.lin1')}</li>
            <li>
              <code className="break-all font-mono text-zinc-300">{t('releases.install.lin2')}</code>
            </li>
            <li>
              <code className="break-all font-mono text-zinc-300">{t('releases.install.lin3')}</code>
            </li>
          </ol>
          <p className="mt-3 text-xs leading-relaxed text-zinc-500">{t('releases.install.fuseNote')}</p>
        </div>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-zinc-300">{t('releases.install.extra')}</p>
    </section>
  );
}

async function PrimaryDownload({ t }: { t: Translator }) {
  await io();

  let snapshot: GitHubSnapshot;
  try {
    snapshot = await getGitHubSnapshot();
  } catch {
    return (
      <ButtonLink href="/releases#stable-heading" variant="secondary">
        {t('releases.header.viewDownloads')}
      </ButtonLink>
    );
  }

  const stable = snapshot.latestStable;
  if (!stable || stable.assets.length === 0) {
    return (
      <ButtonLink href="/releases#stable-heading" variant="secondary">
        {t('releases.header.viewDownloads')}
      </ButtonLink>
    );
  }

  const assets: DownloadOption[] = stable.assets.map((asset) => ({
    id: asset.id,
    name: asset.name,
    platform: asset.platform,
    platformLabel: asset.platformLabel,
    downloadUrl: asset.downloadUrl,
    size: asset.size,
  }));

  return (
    <DownloadButton
      assets={assets}
      version={stable.tagName.replace(/^v/i, '')}
      otherPlatformsHref="#stable-heading"
      entryPoint="releases"
      labels={downloadLabels(t)}
    />
  );
}

export async function ReleasesContent({
  locale = DEFAULT_LOCALE,
}: {
  locale?: Locale;
} = {}) {
  await io();
  const { t } = createServerI18n(locale);
  const docsHint = docsLanguageHintEnabled() ? t('docs.languageHint') : null;

  let snapshot: GitHubSnapshot;
  try {
    snapshot = await getGitHubSnapshot();
  } catch {
    return (
      <ErrorState
        title={t('releases.errors.githubTitle')}
        description={t('releases.errors.githubDescription')}
        retryHref="/releases"
        retryLabel={t('releases.errors.retry')}
      />
    );
  }

  if (snapshot.releases.length === 0) {
    return (
      <EmptyState
        icon={<PackageIcon className="h-5 w-5" />}
        title={t('releases.errors.emptyTitle')}
        description={t('releases.errors.emptyDescription')}
        action={
          <ButtonLink href={PRODUCT_RELEASES_URL} variant="secondary" size="sm">
            <GitHubIcon className="h-4 w-4" /> {t('releases.errors.openGithub')}
          </ButtonLink>
        }
      />
    );
  }

  const stable = snapshot.releases.filter((release) => release.channel === 'stable');
  const beta = snapshot.releases.filter((release) => release.channel === 'beta');
  const alpha = snapshot.releases.filter((release) => release.channel === 'alpha');
  const updatedAt = formatDateTime(snapshot.fetchedAt);

  return (
    <div className="space-y-12">
      <LatestSummary snapshot={snapshot} t={t} />

      {snapshot.stale ? (
        <div
          role="status"
          className="flex gap-3 rounded-2xl border border-amber-400/20 bg-amber-500/[0.06] p-4 text-xs leading-relaxed text-amber-100"
        >
          <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            {t('releases.source.stale', {
              dated: updatedAt ? t('releases.source.staleDated', { date: updatedAt }) : '',
            })}
          </p>
        </div>
      ) : null}

      <ReleaseGroup
        id="stable-heading"
        eyebrow={t('releases.release.stableEyebrow')}
        title={t('releases.release.stableTitle')}
        description={t('releases.release.stableDescription')}
        releases={stable}
        emptyText={t('releases.release.stableEmpty')}
        t={t}
      />

      <ReleaseGroup
        id="beta-heading"
        eyebrow={t('releases.release.betaEyebrow')}
        title={t('releases.release.betaTitle')}
        description={t('releases.release.betaDescription')}
        releases={beta}
        emptyText={t('releases.release.betaEmpty')}
        t={t}
      />

      {alpha.length > 0 ? (
        <details className="rounded-2xl border border-white/[0.07] bg-white/[0.015] p-5">
          <summary className="cursor-pointer text-sm font-semibold text-zinc-300 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400">
            {t('releases.release.alphaShow', { count: alpha.length })}
          </summary>
          <p className="mt-3 text-xs leading-relaxed text-zinc-500">
            {t('releases.release.alphaHint')}
          </p>
          <div className="mt-4 space-y-3">
            {alpha.map((release) => (
              <ReleaseItem key={release.id} release={release} t={t} />
            ))}
          </div>
        </details>
      ) : null}

      <InstallSection t={t} />

      <div className="space-y-4 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-5 text-xs leading-relaxed text-zinc-500">
        <p className="flex items-start gap-2">
          <ShieldIcon className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" />
          <span>
            {t('releases.source.prefix')}{' '}
            <a
              href={PRODUCT_RELEASES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-zinc-300 underline underline-offset-4 hover:text-white"
            >
              github.com/{snapshot.repository.fullName}/releases
            </a>
            . {t('releases.source.suffix')}
          </span>
        </p>
        <p>
          {t('releases.source.verify')}
          {updatedAt ? ` ${t('releases.source.dataAsOf', { updatedAt })}` : ''}
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          <ButtonLink href={PRODUCT_RELEASES_URL} variant="secondary" size="sm">
            <GitHubIcon className="h-4 w-4" /> {t('releases.source.allReleases')}
          </ButtonLink>
          <ButtonLink href={PRODUCT_LATEST_RELEASE_URL} variant="ghost" size="sm">
            {t('releases.source.latest')} <ExternalLinkIcon className="h-3.5 w-3.5" />
          </ButtonLink>
          <ButtonLink href={productDocsUrl(locale)} variant="ghost" size="sm">
            {t('nav.docs')}{' '}
            {docsHint ? (
              <span className="font-normal text-zinc-200">{docsHint}</span>
            ) : null}{' '}
            <ExternalLinkIcon className="h-3.5 w-3.5" />
          </ButtonLink>
        </div>
      </div>
    </div>
  );
}

export default async function ReleasesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);
  const { t } = createServerI18n(locale);

  return (
    <>
      <PageHeader
        eyebrow={t('releases.header.eyebrow')}
        title={t('releases.header.title')}
        description={t('releases.header.description')}
        actions={
          <Suspense
            fallback={
              <ButtonLink href="#stable-heading" variant="secondary">
                {t('releases.header.viewDownloads')}
              </ButtonLink>
            }
          >
            <PrimaryDownload t={t} />
          </Suspense>
        }
      />

      <Container className="py-10">
        <Suspense
          fallback={
            <div className="space-y-4" aria-hidden="true">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="h-32 animate-pulse rounded-2xl border border-white/[0.06] bg-white/[0.03]" />
                <div className="h-32 animate-pulse rounded-2xl border border-white/[0.06] bg-white/[0.03]" />
              </div>
              <div className="h-64 animate-pulse rounded-2xl border border-white/[0.06] bg-white/[0.03]" />
            </div>
          }
        >
          <ReleasesContent locale={locale} />
        </Suspense>
      </Container>
    </>
  );
}
