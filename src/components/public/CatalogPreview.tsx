import { PaletteIcon, PlugIcon } from '@/components/ui/icons';
import { safeHttpUrl } from '@/lib/site';

function KindBadge({ kind }: { kind: 'plugin' | 'theme' }) {
  return (
    <span className="absolute left-3 top-3 rounded-md border border-white/10 bg-[#07070a]/85 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-zinc-100">
      {kind === 'plugin' ? 'Plugin' : 'Theme'}
    </span>
  );
}

/**
 * Shared preview for catalogue cards.
 *
 * Uses the entry's own screenshot when available. Entries without a real
 * preview get a clearly decorative placeholder instead of a generic app
 * screenshot: theme colours for themes and a plugin icon for plugins.
 */
export default function CatalogPreview({
  imageUrl,
  name,
  kind,
  showKindBadge = false,
}: {
  imageUrl?: string | null;
  name: string;
  kind: 'plugin' | 'theme';
  showKindBadge?: boolean;
}) {
  const ownPreview = safeHttpUrl(imageUrl);

  if (ownPreview) {
    return (
      <div className="relative aspect-video w-full overflow-hidden border-b border-white/[0.07] bg-[#0b0b10]">
        {/* Preview thumbnails are arbitrary remote or uploaded URLs. A plain
            lazy <img> avoids the Next Image remote-domain allowlist. */}
        <img
          src={ownPreview}
          alt={name}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02] motion-reduce:transition-none"
        />
        {showKindBadge ? <KindBadge kind={kind} /> : null}
      </div>
    );
  }

  return (
    <div
      className="relative aspect-video w-full overflow-hidden border-b border-white/[0.07] bg-[#0b0b10]"
      aria-hidden="true"
      data-placeholder={kind}
    >
      {kind === 'theme' ? (
        <>
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_18%_22%,rgba(168,85,247,0.52),transparent_44%),radial-gradient(circle_at_82%_26%,rgba(236,72,153,0.42),transparent_44%),radial-gradient(circle_at_50%_100%,rgba(56,189,248,0.34),transparent_52%)]" />
          <div className="bg-grid absolute inset-0 opacity-50" />
          <div className="relative flex h-full items-center justify-center gap-4 px-6">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/20 bg-white/10 text-white shadow-lg shadow-black/30">
              <PaletteIcon className="h-7 w-7" />
            </span>
            <span className="flex items-center gap-2">
              <span className="h-4 w-4 rounded-full border border-white/30 bg-violet-400 shadow-sm" />
              <span className="h-4 w-4 rounded-full border border-white/30 bg-fuchsia-400 shadow-sm" />
              <span className="h-4 w-4 rounded-full border border-white/30 bg-sky-400 shadow-sm" />
            </span>
          </div>
        </>
      ) : (
        <>
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(124,58,237,0.3),transparent_62%)]" />
          <div className="bg-grid absolute inset-0 opacity-45" />
          <div className="relative flex h-full items-center justify-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-2xl border border-violet-400/35 bg-violet-500/10 text-violet-200 shadow-lg shadow-black/30">
              <PlugIcon className="h-8 w-8" />
            </span>
          </div>
        </>
      )}
      {showKindBadge ? <KindBadge kind={kind} /> : null}
    </div>
  );
}
