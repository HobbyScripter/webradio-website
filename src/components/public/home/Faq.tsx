import { Container, SectionHeading } from '@/components/ui/layout';

export type FaqEntry = {
  key: string;
  question: string;
  answer: string;
};

/**
 * Accessible FAQ accordion based on native `<details>`/`<summary>`.
 *
 * It is keyboard-operable and screen-reader friendly without any client
 * JavaScript. The chevron only rotates when the item is open and animation is
 * disabled under `prefers-reduced-motion` (see `globals.css`).
 */
export default function Faq({
  eyebrow,
  title,
  description,
  items,
}: {
  eyebrow: string;
  title: string;
  description: string;
  items: FaqEntry[];
}) {
  return (
    <section className="py-16 sm:py-20" aria-labelledby="faq-heading">
      <Container>
        <SectionHeading id="faq-heading" eyebrow={eyebrow} title={title} description={description} />
        <div className="mx-auto max-w-3xl space-y-3">
          {items.map((entry) => (
            <details
              key={entry.key}
              className="group rounded-xl border border-white/[0.08] bg-white/[0.02] open:border-white/[0.14]"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-xl px-5 py-4 text-left text-base font-semibold text-zinc-100 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 marker:content-none [&::-webkit-details-marker]:hidden">
                <span>{entry.question}</span>
                <span
                  aria-hidden="true"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/10 bg-white/[0.04] text-zinc-400 transition-transform group-open:rotate-45 motion-reduce:transition-none"
                >
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </span>
              </summary>
              <div className="border-t border-white/[0.07] px-5 py-4 text-[15px] leading-relaxed text-zinc-300">
                <p>{entry.answer}</p>
              </div>
            </details>
          ))}
        </div>
      </Container>
    </section>
  );
}
