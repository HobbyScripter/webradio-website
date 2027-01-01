'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { CheckIcon, ChevronDownIcon, DownloadIcon, LinkIcon } from '@/components/ui/icons';
import { formatFileSize } from '@/lib/format';
import { trackedDownloadHref } from '@/lib/download-links';
import type { Locale } from '@/i18n/config';

export type HeroAsset = {
  id?: number;
  name: string;
  platform: string;
  platformLabel: string;
  size: number;
  downloadUrl: string;
};

type DetectedSystem = 'windows' | 'linux' | 'mobile' | null;

function detectSystem(): DetectedSystem {
  if (typeof navigator === 'undefined') {
    return null;
  }

  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const source = `${nav.userAgentData?.platform ?? nav.platform ?? ''} ${navigator.userAgent}`.toLowerCase();
  const maxTouchPoints =
    typeof navigator.maxTouchPoints === 'number' ? navigator.maxTouchPoints : 0;

  // Mobile browsers often contain "linux" or "x11" tokens too. They get the
  // desktop download link to copy and send to a computer. iPadOS in desktop
  // mode reports a Mac user agent, so touch support marks it as mobile as well.
  // ChromeOS, Linux on ARM and 32-bit Linux cannot run the published packages
  // and fall back to the download overview instead of guessing a package.
  if (
    source.includes('android') ||
    source.includes('iphone') ||
    source.includes('ipad') ||
    source.includes('ipod') ||
    (source.includes('mac') && maxTouchPoints > 1)
  ) {
    return 'mobile';
  }
  if (source.includes('cros') || source.includes('chrome os')) {
    return null;
  }
  if (source.includes('win')) {
    return 'windows';
  }
  if (
    source.includes('aarch64') ||
    source.includes('arm64') ||
    source.includes('armv') ||
    source.includes('armhf') ||
    source.includes('i386') ||
    source.includes('i686')
  ) {
    return null;
  }
  if (source.includes('linux') || source.includes('x11')) {
    return 'linux';
  }
  return null;
}

let cachedDetection: { key: string; value: DetectedSystem } | null = null;

function getSnapshot(): DetectedSystem {
  const nav =
    typeof navigator === 'undefined'
      ? null
      : (navigator as Navigator & { userAgentData?: { platform?: string } });
  const key = nav ? `${nav.userAgentData?.platform ?? nav.platform ?? ''}|${nav.userAgent}` : '';
  if (!cachedDetection || cachedDetection.key !== key) {
    cachedDetection = { key, value: detectSystem() };
  }
  return cachedDetection.value;
}

function getServerSnapshot(): DetectedSystem {
  return null;
}

/**
 * After hydration React re-reads `getSnapshot`; a macrotask callback makes
 * sure the client OS replaces the server fallback without a hydration
 * mismatch. The snapshot itself is cached by navigator identity.
 */
function subscribe(onStoreChange: () => void): () => void {
  const timer = setTimeout(onStoreChange, 0);
  return () => clearTimeout(timer);
}

/**
 * Exported for the CTA tests; pure selection of the package for an OS.
 * Mobile visitors get the Windows installer as the desktop download link.
 */
export function pickHeroAsset(assets: HeroAsset[], system: DetectedSystem): HeroAsset | null {
  if (system === 'windows' || system === 'mobile') {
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

function fallbackCopyText(text: string): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.appendChild(field);
  field.select();
  try {
    return typeof document.execCommand === 'function' && document.execCommand('copy');
  } catch {
    return false;
  } finally {
    document.body.removeChild(field);
  }
}

/**
 * Primary hero download.
 *
 * The server renders a link to `#downloads` (always valid, also without
 * JavaScript). After mount the detected desktop OS selects the matching
 * package and the button shows its version and real file size. On a phone the
 * hero offers a "Copy link" button for the Windows desktop download instead;
 * a copied link can be sent to a computer. An unknown OS or missing asset
 * keeps the `#downloads` fallback. The download overview is always available
 * as a small secondary link.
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
    forOs: string; // "Für {os} herunterladen (v{version}, {size})"
    generic: string; // "Downloads öffnen"
    otherPlatforms: string; // "Andere Plattformen"
    copyLink: string; // "Link kopieren"
    copyLinkContext: string; // "Download-Link für {os}" (screen-reader context)
    copyLinkCopied: string; // "Link kopiert"
    copyLinkError: string; // "Kopieren nicht möglich"
  };
}) {
  const system = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');

  useEffect(() => {
    if (copyState === 'idle') return;
    const timer = setTimeout(() => setCopyState('idle'), 3000);
    return () => clearTimeout(timer);
  }, [copyState]);

  const selected = pickHeroAsset(assets, system);
  const size = selected ? formatFileSize(selected.size, locale) : null;
  const isMobile = system === 'mobile';

  const canDownload = Boolean(selected && version);
  const href = canDownload
    ? selected!.id
      ? trackedDownloadHref(selected!.id, 'home')
      : selected!.downloadUrl
    : '#downloads';

  const osLabel = selected?.platform === 'windows' ? 'Windows' : 'Linux';
  const primaryLabel = canDownload
    ? labels.forOs
        .replace('{os}', osLabel)
        .replace('{version}', version ?? '')
        .replace('{size}', size ?? '—')
    : labels.generic;

  const primaryClass =
    'inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-violet-950/40 transition-colors hover:bg-violet-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#07070a] sm:text-base';

  async function handleCopy() {
    if (!selected) return;
    const target = selected.id ? trackedDownloadHref(selected.id, 'home') : selected.downloadUrl;
    const absolute = /^https?:\/\//i.test(target)
      ? target
      : new URL(target, window.location.origin).toString();
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(absolute);
        ok = true;
      } else {
        ok = fallbackCopyText(absolute);
      }
    } catch {
      ok = fallbackCopyText(absolute);
    }
    setCopyState(ok ? 'copied' : 'error');
  }

  return (
    <div className="flex flex-col items-start gap-3">
      {isMobile && selected ? (
        <button type="button" onClick={handleCopy} className={primaryClass}>
          {copyState === 'copied' ? (
            <CheckIcon className="h-4 w-4" />
          ) : (
            <LinkIcon className="h-4 w-4" />
          )}
          {labels.copyLink}
          <span className="sr-only"> – {labels.copyLinkContext.replace('{os}', osLabel)}</span>
        </button>
      ) : (
        <a href={href} className={primaryClass}>
          <DownloadIcon className="h-4 w-4" />
          {primaryLabel}
        </a>
      )}

      <p
        role="status"
        aria-live="polite"
        className={
          copyState === 'idle'
            ? 'sr-only'
            : copyState === 'copied'
              ? 'text-sm font-medium text-emerald-300'
              : 'text-sm font-medium text-amber-200'
        }
      >
        {copyState === 'copied'
          ? labels.copyLinkCopied
          : copyState === 'error'
            ? labels.copyLinkError
            : ''}
      </p>

      <a
        href="#downloads"
        className="inline-flex items-center gap-1 text-sm font-medium text-zinc-300 underline decoration-white/25 underline-offset-4 transition-colors hover:text-white hover:decoration-white/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#07070a]"
      >
        {labels.otherPlatforms}
        <ChevronDownIcon className="h-3.5 w-3.5" aria-hidden="true" />
      </a>
    </div>
  );
}
