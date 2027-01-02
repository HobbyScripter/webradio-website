import { DownloadIcon, ExternalLinkIcon, GitHubIcon, PackageIcon, ShieldIcon } from '@/components/ui/icons';
import type { GitHubAsset } from '@/lib/github';
import { formatFileSize } from '@/lib/format';
import {
  PACKAGE_UNDER_REVIEW_LABEL,
  assessDownloadPackage,
} from '@/lib/release-asset-quality';
import ChecksumCopy, { type ChecksumCopyLabels } from '@/components/public/ChecksumCopy';
import { trackedDownloadHref } from '@/lib/download-links';

export type ReleaseAssetsLabels = {
  noFiles: string;
  openRelease: string;
  websiteDownload: string;
  directGithub: string;
  download: string;
  downloadAria: string;
  sizeUnknown: string;
  digestLabel: string;
  digestMissing: string;
  underReview: string;
  underReviewTitle: string;
  versionLabel: string;
  checksum: Partial<ChecksumCopyLabels>;
};

export const DEFAULT_RELEASE_ASSETS_LABELS: ReleaseAssetsLabels = {
  noFiles:
    'Für dieses Release sind keine Installationsdateien hinterlegt. Es werden deshalb keine Download-Schaltflächen erzeugt.',
  openRelease: 'Release auf GitHub öffnen',
  websiteDownload: 'Download über WebRadio',
  directGithub: 'Direkt auf GitHub',
  download: 'Download',
  downloadAria: '{platform}: {name} herunterladen',
  sizeUnknown: 'Größe unbekannt',
  digestLabel: 'SHA-256-Prüfsumme',
  digestMissing: 'Keine verifizierte SHA-256-Prüfsumme verfügbar',
  underReview: PACKAGE_UNDER_REVIEW_LABEL,
  underReviewTitle:
    'Die Datei ist auffällig klein und wird deshalb noch nicht zum Download angeboten.',
  versionLabel: 'Version {version}',
  checksum: {
    copy: 'Kopieren',
    copied: 'Kopiert',
    ariaLabel: 'Prüfsumme kopieren',
    copiedAnnounce: 'Prüfsumme kopiert',
    verifyPrefix: 'Prüfen:',
    or: 'oder',
  },
};

/**
 * Download buttons are rendered exclusively from `GitHubAsset` entries that
 * passed URL and artifact validation in `src/lib/github.ts`. An empty list
 * never falls back to a guessed filename or constructed URL.
 *
 * Each asset shows file name, version, platform, format, size and the full
 * SHA-256 digest from the GitHub API (never computed or invented here). The
 * website download link is the recommended path; the direct GitHub link stays
 * available next to it.
 */
export default function ReleaseAssets({
  assets,
  releaseUrl,
  version,
  entryPoint = 'releases',
  labels,
}: {
  assets: GitHubAsset[];
  releaseUrl: string;
  version?: string;
  entryPoint?: string;
  labels?: Partial<ReleaseAssetsLabels>;
}) {
  const text: ReleaseAssetsLabels = {
    ...DEFAULT_RELEASE_ASSETS_LABELS,
    ...labels,
    checksum: { ...DEFAULT_RELEASE_ASSETS_LABELS.checksum, ...(labels?.checksum ?? {}) },
  };

  if (assets.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-white/12 bg-white/[0.015] p-4 text-sm leading-relaxed text-zinc-400">
        <p className="flex items-start gap-2">
          <PackageIcon className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" />
          <span>
            {text.noFiles}{' '}
            <a
              href={releaseUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-zinc-300 underline underline-offset-4 hover:text-white"
            >
              {text.openRelease}
            </a>
          </span>
        </p>
      </div>
    );
  }

  return (
    <ul className="grid gap-2.5 sm:grid-cols-2">
      {assets.map((asset) => {
        const downloadAllowed = assessDownloadPackage(asset.name, asset.size) === 'ok';
        const websiteHref = asset.id ? trackedDownloadHref(asset.id, entryPoint) : asset.downloadUrl;

        return (
          <li
            key={asset.name}
            className="flex min-w-0 flex-col gap-3 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-300">
                  {asset.platformLabel}
                </span>
                <span className="text-[11px] text-zinc-500">{asset.format}</span>
                {version ? (
                  <span className="rounded-md bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                    {text.versionLabel.replace('{version}', version)}
                  </span>
                ) : null}
              </div>
              <p className="mt-2 break-all font-mono text-[11px] text-zinc-400" title={asset.name}>
                {asset.name}
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">
                {formatFileSize(asset.size) ?? text.sizeUnknown}
              </p>
            </div>

            {asset.digest ? (
              <ChecksumCopy
                checksum={asset.digest}
                label={text.digestLabel}
                labels={text.checksum}
              />
            ) : (
              <p
                data-testid="digest-missing"
                className="flex items-start gap-1.5 rounded-lg border border-amber-400/20 bg-amber-500/[0.05] px-2.5 py-2 text-[11px] leading-4 text-amber-200"
              >
                <ShieldIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {text.digestMissing}
              </p>
            )}

            <div className="flex flex-col gap-2">
              {downloadAllowed ? (
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={websiteHref}
                    aria-label={text.downloadAria
                      .replace('{platform}', asset.platformLabel)
                      .replace('{name}', asset.name)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-violet-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#07070a]"
                  >
                    <DownloadIcon className="h-3.5 w-3.5" /> {text.download}
                  </a>
                  <a
                    href={asset.downloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-zinc-400 underline underline-offset-4 hover:text-zinc-200"
                    aria-label={`${asset.name}: ${text.directGithub}`}
                  >
                    <GitHubIcon className="h-3.5 w-3.5" /> {text.directGithub}
                    <ExternalLinkIcon className="h-3 w-3" />
                  </a>
                </div>
              ) : (
                <span
                  className="inline-flex items-center gap-1.5 self-start rounded-lg border border-amber-400/25 bg-amber-500/[0.06] px-3 py-1.5 text-xs font-semibold text-amber-200"
                  title={text.underReviewTitle}
                >
                  <ShieldIcon className="h-3.5 w-3.5" /> {text.underReview}
                </span>
              )}
              <p className="text-[10px] leading-4 text-zinc-600">{text.websiteDownload}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
