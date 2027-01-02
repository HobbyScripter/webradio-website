'use client';

import { useState } from 'react';
import { CheckIcon } from '@/components/ui/icons';
import { normalizeChecksum } from '@/lib/catalog-display';

export type ChecksumCopyLabels = {
  copy: string;
  copied: string;
  ariaLabel: string;
  copiedAnnounce: string;
  verifyPrefix: string;
  or: string;
};

const DEFAULT_LABELS: ChecksumCopyLabels = {
  copy: 'Kopieren',
  copied: 'Kopiert',
  ariaLabel: 'Prüfsumme kopieren',
  copiedAnnounce: 'Prüfsumme kopiert',
  verifyPrefix: 'Prüfen:',
  or: 'oder',
};

/**
 * Checksum display with a copy button.
 *
 * The full hash is always visible and wraps on small screens (`break-all`)
 * instead of forcing horizontal overflow. The copy button copies the bare
 * lowercase hex value without the algorithm prefix.
 */
export default function ChecksumCopy({
  checksum,
  label = 'SHA-256',
  labels,
}: {
  checksum: string;
  label?: string;
  labels?: Partial<ChecksumCopyLabels>;
}) {
  const [copied, setCopied] = useState(false);
  const text = { ...DEFAULT_LABELS, ...labels };
  const value = normalizeChecksum(checksum) ?? checksum.trim();

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard access can be denied; the value stays selectable by hand.
      setCopied(false);
    }
  }

  return (
    <div className="mt-2 min-w-0 rounded-lg border border-white/[0.08] bg-black/30 p-2.5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
          {label}
        </p>
        <button
          type="button"
          onClick={copy}
          className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold text-zinc-400 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
          aria-label={text.ariaLabel}
        >
          {copied ? <CheckIcon className="h-3 w-3" /> : null}
          {copied ? text.copied : text.copy}
        </button>
      </div>
      <code
        data-testid="checksum-value"
        className="mt-1 block break-all font-mono text-[10px] leading-4 text-zinc-300 select-all"
      >
        {value}
      </code>
      <p className="mt-1.5 break-words text-[10px] leading-4 text-zinc-500">
        {text.verifyPrefix} <code className="font-mono">sha256sum datei</code> (Linux) {text.or}{' '}
        <code className="font-mono">certutil -hashfile datei SHA256</code> (Windows).
      </p>
      <span aria-live="polite" className="sr-only">
        {copied ? text.copiedAnnounce : ''}
      </span>
    </div>
  );
}
