import type { Metadata } from 'next';
import { Suspense } from 'react';
import { io } from 'next/cache';
import { ButtonLink } from '@/components/ui/button';
import { Container, PageHeader } from '@/components/ui/layout';
import DownloadButton, { type DownloadOption } from '@/components/public/DownloadButton';
import { ReleasesContent } from '@/components/public/ReleasesContent';
import { getGitHubSnapshot, type GitHubSnapshot } from '@/lib/github';
import { pageMetadata } from '@/lib/seo';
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

function downloadLabels(t: Translator) {
  return {
    downloadFor: t('releases.download.downloadFor'),
    otherPlatforms: t('releases.download.otherPlatforms'),
    viewDownloads: t('releases.download.viewDownloads'),
  };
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
