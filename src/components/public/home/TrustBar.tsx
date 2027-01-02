import { CheckIcon, GitBranchIcon, ScaleIcon, ShieldIcon } from './trust-icons';
import { Container } from '@/components/ui/layout';

export type TrustItem = {
  icon: 'openSource' | 'license' | 'noTrackers' | 'version';
  title: string;
  detail: string;
};

const ICONS = {
  openSource: GitBranchIcon,
  license: ScaleIcon,
  noTrackers: ShieldIcon,
  version: CheckIcon,
} as const;

export default function TrustBar({ items }: { items: TrustItem[] }) {
  return (
    <section
      aria-label={items.map((item) => item.title).join(' · ')}
      className="border-b border-white/[0.07] bg-white/[0.015]"
    >
      <Container>
        <ul className="grid gap-4 py-6 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((item) => {
            const Icon = ICONS[item.icon];
            return (
              <li key={item.icon} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-violet-300">
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold text-zinc-100">{item.title}</p>
                  <p className="mt-1 text-sm leading-relaxed text-zinc-300">{item.detail}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </Container>
    </section>
  );
}
