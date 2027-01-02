'use client';

import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { Container, SectionHeading } from '@/components/ui/layout';
import AppScreenshot from './AppScreenshot';

export type PreviewImage = {
  id: string;
  label: string;
  src?: string;
  alt: string;
  caption: string;
  width?: number;
  height?: number;
};

/**
 * Product gallery with tabs.
 *
 * One large screenshot is visible at a time; visitors switch between the main
 * window, themes and plugins. The highlight list stretches to the same height
 * as the gallery so the right column never leaves a large empty area.
 */
export default function ProductPreview({
  eyebrow,
  title,
  description,
  placeholderTitle,
  placeholderBody,
  windowLabel,
  images,
  highlights,
}: {
  eyebrow: string;
  title: string;
  description: string;
  placeholderTitle: string;
  placeholderBody: string;
  windowLabel: string;
  images: PreviewImage[];
  highlights: { title: string; body: string }[];
}) {
  const baseId = useId().replace(/:/g, '');
  const [activeId, setActiveId] = useState(images[0]?.id ?? '');
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const foundIndex = images.findIndex((image) => image.id === activeId);
  const activeIndex = foundIndex >= 0 ? foundIndex : 0;
  const active = images[activeIndex];

  if (!active) {
    return null;
  }

  const selectTab = (index: number, focus = false) => {
    const next = images[index];
    if (!next) return;
    setActiveId(next.id);
    if (focus) {
      tabRefs.current[index]?.focus();
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = images.length - 1;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      selectTab(index === last ? 0 : index + 1, true);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      selectTab(index === 0 ? last : index - 1, true);
    } else if (event.key === 'Home') {
      event.preventDefault();
      selectTab(0, true);
    } else if (event.key === 'End') {
      event.preventDefault();
      selectTab(last, true);
    }
  };

  return (
    <section className="border-y border-white/[0.07] bg-white/[0.015] py-16 sm:py-20" aria-labelledby="preview-heading">
      <Container>
        <SectionHeading id="preview-heading" eyebrow={eyebrow} title={title} description={description} />
        <div className="rounded-3xl border border-white/[0.07] bg-white/[0.02] p-3 sm:p-5">
          <div
            role="tablist"
            aria-label={title}
            className="flex flex-wrap gap-2"
          >
            {images.map((image, index) => {
              const selected = index === activeIndex;
              return (
                <button
                  key={image.id}
                  ref={(node) => {
                    tabRefs.current[index] = node;
                  }}
                  id={`${baseId}-tab-${image.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`${baseId}-panel`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => selectTab(index)}
                  onKeyDown={(event) => handleKeyDown(event, index)}
                  className={`inline-flex items-center justify-center rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#07070a] ${
                    selected
                      ? 'border-violet-400/50 bg-violet-600 text-white shadow-lg shadow-violet-950/30'
                      : 'border-white/10 bg-white/[0.03] text-zinc-200 hover:border-white/20 hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  {image.label}
                </button>
              );
            })}
          </div>

          <div
            id={`${baseId}-panel`}
            role="tabpanel"
            aria-labelledby={`${baseId}-tab-${active.id}`}
            tabIndex={0}
            className="mt-4 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#07070a]"
          >
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] lg:items-stretch">
              <AppScreenshot
                key={active.id}
                src={active.src}
                alt={active.alt}
                width={active.width ?? 800}
                height={active.height ?? 600}
                caption={active.caption}
                placeholderTitle={placeholderTitle}
                placeholderBody={placeholderBody}
                windowLabel={windowLabel}
              />
              <ul className="grid h-full gap-3 sm:grid-cols-2 lg:grid-cols-1">
                {highlights.map((item) => (
                  <li
                    key={item.title}
                    className="flex flex-1 flex-col justify-center rounded-2xl border border-white/[0.07] bg-[#0b0b10] p-4"
                  >
                    <h3 className="text-base font-semibold text-zinc-100">{item.title}</h3>
                    <p className="mt-1 text-[15px] leading-relaxed text-zinc-300">{item.body}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}
