'use client';

import { useSyncExternalStore } from 'react';
import Link from '@/i18n/navigation';
import { DownloadIcon } from '@/components/ui/icons';
import { formatFileSize } from '@/lib/format';
import type { Locale } from '@/i18n/config';

export type HeroAsset = {
  id?: number;
  name: string;
  platform: string;
  platformLabel: string;
  size: number;
  downloadUrl: string;
};

type DetectedSystem = 'windows' | 'linux' | null;

function detectSystem(): DetectedSystem {
  if (typeof navigator === 'undefined') {
    return null;
  }
  const source = `${navigator.userAgent} ${navigator.platform ?? ''}`.toLowerCase();
  // Only Windows and Linux have supported builds. Everything else deliberately
  // falls back to the release page instead of guessing a package.
  if (source.includes('win')) {
    return 'windows';
  }
  if (source.includes('linux') || source.includes('x11')) {
    return 'linux';
  }
  return null;
}

function subscribe(): () => void {
  return () => {};
}

let detection: { done: boolean; value: DetectedSystem } = { done: false, value: null };

function getSnapshot(): DetectedSystem {
  if (!detection.done) {
    detection = { done: true, value: detectSystem() };
  }
  return detection.value;
}

function getServerSnapshot(): DetectedSystem {
  return null;
}

function pick(assets: HeroAsset[], system: DetectedSystem): HeroAsset | null {
  if (system === 'windows') {
    return assets.find((asset) => asset.platform === 'windows') ?? null;
  }
  if (system === 'linux') {
    return (
      assets.find((asset) => asset.platform === 'linux') ??
      assets.find((asset) => asset.platform === 'arch') ??
      assets.find((asset) => asset.platform === 'debian') ??
      null
    );
  }
  return null;
}

/**
 * Primary hero download.
 *
 * Without JavaScript (and during SSR) it links to the release page, which is
 * always valid. After mount it selects the package for the detected operating
 * system (Windows or Linux) and shows its real file size. If no matching
 * package exists, the visitor still reaches the release page.
 */
export default function HeroDownloadCta({
  assets,
  version,
  locale,
  labels,
}: {
  assets: HeroAsset[];
  version: string | null;
  locale: Locale;
  labels: {
    forOs: string; // "Für {os} herunterladen (v{version})"
    generic: string; // "Downloads öffnen"
    allPlatforms: string;
    fileSize: string; // "{size}"
  };
}) {
  const system = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const selected = pick(assets, system);
  const size = selected ? formatFileSize(selected.size, locale) : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        {selected && version ? (
          <a
            href={selected.id ? `/api/downloads/${selected.id}` : selected.downloadUrl}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-violet-950/40 transition-colors hover:bg-violet-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#07070a] sm:text-base"
          >
            <DownloadIcon className="h-4 w-4" />
            {labels.forOs
              .replace('{os}', selected.platform === 'windows' ? 'Windows' : 'Linux')
              .replace('{version}', version)}
          </a>
        ) : (
          <Link
            href="/releases"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-violet-950/40 transition-colors hover:bg-violet-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#07070a] sm:text-base"
          >
            <DownloadIcon className="h-4 w-4" />
            {labels.generic}
          </Link>
        )}

        <a
          href="#downloads"
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-5 py-3 text-sm font-semibold text-zinc-100 transition-colors hover:border-white/20 hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#07070a]"
        >
          {labels.allPlatforms}
        </a>
      </div>

      {selected && size ? (
        <p className="text-xs text-zinc-400">
          {selected.name} · <span className="text-zinc-300">{labels.fileSize.replace('{size}', size)}</span>
        </p>
      ) : null}
    </div>
  );
}
