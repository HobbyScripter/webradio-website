import { Container, SectionHeading } from '@/components/ui/layout';
import { GlobeIcon, HeartIcon, PaletteIcon } from './benefit-icons';

export type Benefit = {
  icon: 'stations' | 'personal' | 'style';
  title: string;
  body: string;
};

const ICONS = {
  stations: GlobeIcon,
  personal: HeartIcon,
  style: PaletteIcon,
} as const;

export default function FeatureBenefits({
  eyebrow,
  title,
  description,
  items,
}: {
  eyebrow: string;
  title: string;
  description: string;
  items: Benefit[];
}) {
  return (
    <section className="py-16 sm:py-20" aria-labelledby="benefits-heading">
      <Container>
        <SectionHeading id="benefits-heading" eyebrow={eyebrow} title={title} description={description} />
        <div className="grid gap-5 md:grid-cols-3">
          {items.map((item) => {
            const Icon = ICONS[item.icon];
            return (
              <article
                key={item.icon}
                className="flex flex-col rounded-2xl border border-white/[0.07] bg-white/[0.02] p-6"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-violet-400/20 bg-violet-500/10 text-violet-300">
                  <Icon className="h-5 w-5" />
                </span>
                <h3 className="mt-4 text-lg font-semibold text-white">{item.title}</h3>
                <p className="mt-2 flex-1 text-[15px] leading-relaxed text-zinc-300">{item.body}</p>
              </article>
            );
          })}
        </div>
      </Container>
    </section>
  );
}
