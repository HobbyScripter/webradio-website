import Link from '@/i18n/navigation';
import { Suspense } from 'react';
import { io } from 'next/cache';
import { Container, SectionHeading } from '@/components/ui/layout';
import { ButtonLink } from '@/components/ui/button';
import {
  ArrowRightIcon,
  DownloadIcon,
  GlobeIcon,
  ShieldIcon,
} from '@/components/ui/icons';
import { CatalogueSkeleton } from '@/components/ui/states';
import { getGitHubSnapshot, type GitHubSnapshot } from '@/lib/github';
import { formatDate } from '@/lib/format';
import { isPlausibleDownloadPackage } from '@/lib/release-asset-quality';
import { PartnerService } from '@/lib/partner/service';
import { RELATIONSHIP_TYPE } from '@/lib/advertising/labels';
import { docsLanguageHintEnabled, SITE_TAGLINE } from '@/lib/site';
import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import { createServerI18n, getLocaleFromParams } from '@/i18n/server';
import type { Locale } from '@/i18n/config';
import AppScreenshot from '@/components/public/home/AppScreenshot';
import HeroDownloadCta, { type HeroAsset } from '@/components/public/home/HeroDownloadCta';
import TrustBar, { type TrustItem } from '@/components/public/home/TrustBar';
import FeatureBenefits, { type Benefit } from '@/components/public/home/FeatureBenefits';
import ProductPreview from '@/components/public/home/ProductPreview';
import CatalogShowcase from '@/components/public/home/CatalogShowcase';
import UnderTheHood, { type TechItem } from '@/components/public/home/UnderTheHood';
import GettingStarted, { type StartStep } from '@/components/public/home/GettingStarted';
import DownloadSection from '@/components/public/home/DownloadSection';
import Faq, { type FaqEntry } from '@/components/public/home/Faq';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await getLocaleFromParams(params);
  const { t } = createServerI18n(locale);
  return pageMetadata({
    locale,
    path: '/',
    title: t('meta.siteTitle'),
    description: t('meta.siteDescription'),
    absoluteTitle: true,
  });
}

type Translate = ReturnType<typeof createServerI18n>['t'];

async function loadSnapshot(): Promise<GitHubSnapshot | null> {
  try {
    return await getGitHubSnapshot();
  } catch {
    // The hero stays usable without GitHub. No version is invented.
    return null;
  }
}

function heroAssets(snapshot: GitHubSnapshot | null): HeroAsset[] {
  const stable = snapshot?.latestStable;
  if (!stable) return [];
  return stable.assets
    .filter((asset) => isPlausibleDownloadPackage(asset.name, asset.size))
    .map((asset) => ({
      id: asset.id,
      name: asset.name,
      platform: asset.platform,
      platformLabel: asset.platformLabel,
      size: asset.size,
      downloadUrl: asset.downloadUrl,
    }));
}

async function HeroContent({ t, locale }: { t: Translate; locale: Locale }) {
  await io();
  const snapshot = await loadSnapshot();
  const version = snapshot?.latestStable?.tagName.replace(/^v/i, '') ?? null;

  return (
    <section className="relative overflow-hidden border-b border-white/[0.07]">
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_-10%,rgba(124,58,237,0.22),transparent_70%)]"
        aria-hidden="true"
      />
      <div className="bg-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />

      <Container className="relative py-14 sm:py-20 lg:py-24">
        <div className="grid items-center gap-12 lg:grid-cols-[0.95fr_1.05fr]">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-violet-400/20 bg-violet-500/[0.08] px-3 py-1.5 font-mono text-xs font-semibold uppercase tracking-[0.16em] text-violet-200">
              <span className="h-1.5 w-1.5 rounded-full bg-violet-400" aria-hidden="true" />
              {SITE_TAGLINE}
            </p>

            <h1 className="mt-6 text-4xl font-bold leading-[1.08] tracking-tight text-white sm:text-5xl lg:text-6xl">
              {t('home.hero.titleLead')}{' '}
              <span className="bg-gradient-to-r from-violet-300 via-indigo-300 to-sky-300 bg-clip-text text-transparent">
                {t('home.hero.titleAccent')}
              </span>
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-zinc-300 sm:text-lg">
              {t('home.hero.subtitle')}
            </p>

            <div className="mt-8">
              <HeroDownloadCta
                assets={heroAssets(snapshot)}
                version={version}
                locale={locale}
                labels={{
                  forOs: t('home.hero.downloadFor'),
                  generic: t('home.hero.downloadGeneric'),
                  otherPlatforms: t('home.hero.otherPlatforms'),
                  copyLink: t('home.hero.copyLink'),
                  copyLinkContext: t('home.hero.copyLinkContext'),
                  copyLinkCopied: t('home.hero.copyLinkCopied'),
                  copyLinkError: t('home.hero.copyLinkError'),
                }}
              />
            </div>

            <p className="mt-5 text-sm leading-relaxed text-zinc-300">
              {t('home.hero.platformNote')}
            </p>
          </div>

          <AppScreenshot
            src={locale === 'de' ? '/screenshots/01-main-de.png' : '/screenshots/06-main-en.png'}
            alt={t('home.hero.screenshotAlt')}
            width={1100}
            height={700}
            placeholderTitle={t('home.hero.screenshotPlaceholderTitle')}
            placeholderBody={t('home.hero.screenshotPlaceholderBody')}
            windowLabel={t('home.hero.windowLabel')}
            caption={t('home.hero.screenshotCaption')}
            priority
          />
        </div>
      </Container>
    </section>
  );
}

function HeroFallback() {
  return (
    <section className="border-b border-white/[0.07]">
      <Container className="py-14 sm:py-20 lg:py-24">
        <div className="grid items-center gap-12 lg:grid-cols-[0.95fr_1.05fr]">
          <div className="space-y-4">
            <div className="h-9 w-40 animate-pulse rounded-lg bg-white/[0.06]" />
            <div className="h-12 w-full max-w-md animate-pulse rounded-lg bg-white/[0.06]" />
            <div className="h-20 w-full max-w-lg animate-pulse rounded-lg bg-white/[0.04]" />
          </div>
          <div className="aspect-video w-full animate-pulse rounded-2xl border border-white/[0.06] bg-white/[0.03]" />
        </div>
      </Container>
    </section>
  );
}

async function TrustContent({ t, locale }: { t: Translate; locale: Locale }) {
  await io();
  const snapshot = await loadSnapshot();
  const stable = snapshot?.latestStable ?? null;
  const date = stable ? formatDate(stable.publishedAt, locale) : null;

  const items: TrustItem[] = [
    {
      icon: 'openSource',
      title: t('home.trust.openSource'),
      detail: t('home.trust.openSourceDetail'),
    },
    {
      icon: 'license',
      title: t('home.trust.license'),
      detail: t('home.trust.licenseDetail'),
    },
    {
      icon: 'noTrackers',
      title: t('home.trust.noTrackers'),
      detail: t('home.trust.noTrackersDetail'),
    },
    {
      icon: 'version',
      title: stable
        ? t('home.trust.latest', { version: stable.tagName })
        : t('home.trust.versionUnavailable'),
      detail: date
        ? t('home.trust.published', { date })
        : t('home.trust.publishedUnknown'),
    },
  ];

  return <TrustBar items={items} />;
}

function TrustFallback() {
  return (
    <section className="border-b border-white/[0.07] bg-white/[0.015]" aria-hidden="true">
      <Container>
        <div className="grid gap-4 py-6 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="h-10 animate-pulse rounded-lg bg-white/[0.04]" />
          ))}
        </div>
      </Container>
    </section>
  );
}

type PublicPartner = Awaited<ReturnType<typeof PartnerService.getPublicPartners>>[number];

async function PartnerSpotlight({ t }: { t: Translate }) {
  await io();

  let partners: PublicPartner[];
  try {
    partners = await PartnerService.getPublicPartners();
  } catch {
    return null;
  }

  const visible = partners.filter((partner) => partner.relationships.length > 0).slice(0, 6);
  if (visible.length === 0) {
    return null;
  }

  return (
    <section className="border-t border-white/[0.07] py-14 sm:py-16">
      <Container>
        <SectionHeading
          eyebrow={t('home.partners.eyebrow')}
          title={t('home.partners.title')}
          description={t('home.partners.description')}
          action={
            <ButtonLink href="/partners" variant="secondary" size="sm">
              {t('home.partners.all')} <ArrowRightIcon className="h-3.5 w-3.5" />
            </ButtonLink>
          }
        />
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((partner) => {
            const labels = Array.from(
              new Set(
                partner.relationships.map(
                  (relationship) =>
                    RELATIONSHIP_TYPE[relationship.type] ?? relationship.type,
                ),
              ),
            );
            return (
              <li
                key={partner.id}
                className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] px-4 py-3.5"
              >
                {partner.logoUrl ? (
                  <img
                    src={partner.logoUrl}
                    alt=""
                    aria-hidden="true"
                    loading="lazy"
                    className="h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-white/[0.04] object-contain"
                  />
                ) : (
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-violet-300">
                    <GlobeIcon className="h-4 w-4" />
                  </span>
                )}
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-semibold text-zinc-100">
                    {partner.companyName}
                  </p>
                  <p className="truncate text-sm text-zinc-300">{labels.join(' · ')}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </Container>
    </section>
  );
}

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);
  const { t } = createServerI18n(locale);

  const benefits: Benefit[] = [
    { icon: 'stations', title: t('home.benefits.stations.title'), body: t('home.benefits.stations.body') },
    { icon: 'personal', title: t('home.benefits.personal.title'), body: t('home.benefits.personal.body') },
    { icon: 'style', title: t('home.benefits.style.title'), body: t('home.benefits.style.body') },
  ];

  const techItems: TechItem[] = [
    { key: 'ffmpeg', title: 'FFmpeg', body: t('home.underHood.ffmpeg.body') },
    { key: 'pcm', title: 'PCM', body: t('home.underHood.pcm.body') },
    { key: 'audioworklet', title: 'AudioWorklet', body: t('home.underHood.audioworklet.body') },
    { key: 'capabilities', title: 'Capabilities', body: t('home.underHood.capabilities.body') },
    { key: 'pluginSystem', title: t('home.underHood.pluginSystem.title'), body: t('home.underHood.pluginSystem.body') },
    { key: 'architecture', title: t('home.underHood.architecture.title'), body: t('home.underHood.architecture.body') },
  ];

  const steps: StartStep[] = [
    { key: 'download', title: t('home.start.download.title'), body: t('home.start.download.body') },
    { key: 'install', title: t('home.start.install.title'), body: t('home.start.install.body') },
    { key: 'discover', title: t('home.start.discover.title'), body: t('home.start.discover.body') },
  ];

  const faqItems: FaqEntry[] = [1, 2, 3, 4, 5, 6, 7].map((index) => ({
    key: `q${index}`,
    question: t(`home.faq.q${index}`),
    answer: t(`home.faq.a${index}`),
  }));

  return (
    <>
      <Suspense fallback={<HeroFallback />}>
        <HeroContent t={t} locale={locale} />
      </Suspense>

      <Suspense fallback={<TrustFallback />}>
        <TrustContent t={t} locale={locale} />
      </Suspense>

      <FeatureBenefits
        eyebrow={t('home.benefits.eyebrow')}
        title={t('home.benefits.title')}
        description={t('home.benefits.description')}
        items={benefits}
      />

      <ProductPreview
        eyebrow={t('home.preview.eyebrow')}
        title={t('home.preview.title')}
        description={t('home.preview.description')}
        placeholderTitle={t('home.preview.placeholderTitle')}
        placeholderBody={t('home.preview.placeholderBody')}
        windowLabel={t('home.preview.windowLabel')}
        images={[
          {
            id: 'main',
            label: t('home.preview.tabMain'),
            src: locale === 'de' ? '/screenshots/01-main-de.png' : '/screenshots/06-main-en.png',
            alt: t('home.hero.screenshotAlt'),
            caption: t('home.hero.screenshotCaption'),
            width: 1100,
            height: 700,
          },
          {
            id: 'themes',
            label: t('home.preview.tabThemes'),
            src: locale === 'de' ? '/screenshots/02-themes-de.png' : '/screenshots/07-themes-en.png',
            alt: t('home.preview.themesAlt'),
            caption: t('home.preview.themesCaption'),
            width: 800,
            height: 600,
          },
          {
            id: 'plugins',
            label: t('home.preview.tabPlugins'),
            src: '/screenshots/08-plugins-en.png',
            alt: t('home.preview.pluginsAlt'),
            caption: t('home.preview.pluginsCaption'),
            width: 800,
            height: 600,
          },
        ]}
        highlights={[
          { title: t('home.preview.window.title'), body: t('home.preview.window.body') },
          { title: t('home.preview.stations.title'), body: t('home.preview.stations.body') },
          { title: t('home.preview.player.title'), body: t('home.preview.player.body') },
          { title: t('home.preview.themes.title'), body: t('home.preview.themes.body') },
        ]}
      />

      <GettingStarted
        eyebrow={t('home.start.eyebrow')}
        title={t('home.start.title')}
        description={t('home.start.description')}
        steps={steps}
        note={t('home.start.note')}
      />

      <Suspense
        fallback={
          <div className="py-16 sm:py-20" aria-hidden="true">
            <Container>
              <div className="h-64 animate-pulse rounded-2xl border border-white/[0.06] bg-white/[0.03]" />
            </Container>
          </div>
        }
      >
        <DownloadSection t={t} locale={locale} />
      </Suspense>

      <section className="py-16 sm:py-20" aria-labelledby="catalog-heading">
        <Container>
          <SectionHeading
            id="catalog-heading"
            eyebrow={t('home.catalog.eyebrow')}
            title={t('home.catalog.title')}
            description={t('home.catalog.description')}
            action={
              <div className="flex gap-2">
                <ButtonLink href="/plugins" variant="secondary" size="sm">
                  {t('nav.plugins')}
                </ButtonLink>
                <ButtonLink href="/themes" variant="secondary" size="sm">
                  {t('nav.themes')}
                </ButtonLink>
              </div>
            }
          />
          <Suspense fallback={<CatalogueSkeleton cards={3} />}>
            <CatalogShowcase t={t} locale={locale} />
          </Suspense>
        </Container>
      </section>

      <Faq
        eyebrow={t('home.faq.eyebrow')}
        title={t('home.faq.title')}
        description={t('home.faq.description')}
        items={faqItems}
      />

      <UnderTheHood
        eyebrow={t('home.underHood.eyebrow')}
        title={t('home.underHood.title')}
        description={t('home.underHood.description')}
        items={techItems}
        docsLabel={t('home.underHood.docsLabel')}
        docsLanguageHint={docsLanguageHintEnabled() ? t('docs.languageHint') : undefined}
        sdkLabel={t('home.underHood.sdkLabel')}
        sourceLabel={t('home.underHood.sourceLabel')}
        locale={locale}
      />

      <Suspense fallback={null}>
        <PartnerSpotlight t={t} />
      </Suspense>

      <section className="border-t border-white/[0.07] bg-white/[0.015] py-12">
        <Container className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
              {t('home.closing.title')}
            </h2>
            <p className="mt-2 max-w-xl text-base leading-relaxed text-zinc-300">
              {t('home.closing.body')}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="#downloads" size="md">
              <DownloadIcon className="h-4 w-4" /> {t('home.hero.allPlatforms')}
            </ButtonLink>
            <Link
              href="/docs"
              className="inline-flex items-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-5 py-2.5 text-sm font-semibold text-zinc-100 transition-colors hover:border-white/20 hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#07070a]"
            >
              <ShieldIcon className="h-4 w-4" /> {t('nav.docs')}
            </Link>
          </div>
        </Container>
      </section>
    </>
  );
}
