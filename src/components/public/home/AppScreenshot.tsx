import Image from 'next/image';
import { RadioIcon } from '@/components/ui/icons';

/**
 * Product screenshot frame for the WebRadio desktop application.
 *
 * When `src` is set, the real screenshot is rendered with `next/image`
 * (intrinsic size, no cropping). Without `src`, an honest placeholder is shown
 * instead of an invented UI.
 */
export type AppScreenshotProps = {
  /** Path to a real screenshot, e.g. `/screenshots/01-main-de.png`. */
  src?: string;
  /** Translated alt text. Required when `src` is set. */
  alt: string;
  /** Intrinsic pixel size of a real screenshot (prevents layout shift). */
  width?: number;
  height?: number;
  /** Placeholder title shown when no `src` exists. */
  placeholderTitle: string;
  /** Placeholder body shown when no `src` exists. */
  placeholderBody: string;
  /** Small label in the window title bar (placeholder only). */
  windowLabel?: string;
  /** Optional caption below the frame. */
  caption?: string;
  /** Load immediately (hero) or lazily (preview sections). */
  priority?: boolean;
  className?: string;
};

export default function AppScreenshot({
  src,
  alt,
  width = 1100,
  height = 700,
  placeholderTitle,
  placeholderBody,
  windowLabel = 'WebRadio',
  caption,
  priority = false,
  className = '',
}: AppScreenshotProps) {
  return (
    <figure className={className}>
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0b0b10] shadow-2xl shadow-black/60">
        {src ? (
          <Image
            src={src}
            alt={alt}
            width={width}
            height={height}
            priority={priority}
            sizes="(min-width: 1024px) 640px, 100vw"
            className="h-auto w-full"
          />
        ) : (
          <>
            <div
              className="flex items-center gap-2 border-b border-white/[0.07] bg-white/[0.025] px-4 py-2.5"
              aria-hidden="true"
            >
              <span className="flex gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
              </span>
              <span className="ml-2 font-mono text-[10px] uppercase tracking-[0.18em] text-zinc-500">
                {windowLabel}
              </span>
            </div>
            <div
              role="img"
              aria-label={alt}
              className="relative flex aspect-video w-full flex-col items-center justify-center gap-3 bg-[radial-gradient(ellipse_70%_60%_at_50%_35%,rgba(124,58,237,0.18),transparent_70%)] px-6 text-center"
            >
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-violet-300">
                <RadioIcon className="h-7 w-7" />
              </span>
              <p className="text-sm font-semibold text-zinc-200">{placeholderTitle}</p>
              <p className="max-w-xs text-xs leading-relaxed text-zinc-500">{placeholderBody}</p>
            </div>
          </>
        )}
      </div>
      {caption ? (
        <figcaption className="mt-3 text-center text-xs text-zinc-500">{caption}</figcaption>
      ) : null}
    </figure>
  );
}
