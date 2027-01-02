import { Container, SectionHeading } from '@/components/ui/layout';
import { DownloadIcon, PackageIcon, RadioIcon } from '@/components/ui/icons';

export type StartStep = {
  key: string;
  title: string;
  body: string;
};

const ICONS = {
  download: DownloadIcon,
  install: PackageIcon,
  discover: RadioIcon,
} as const;

export default function GettingStarted({
  eyebrow,
  title,
  description,
  steps,
  note,
}: {
  eyebrow: string;
  title: string;
  description: string;
  steps: StartStep[];
  note?: string;
}) {
  return (
    <section className="py-16 sm:py-20" aria-labelledby="getting-started-heading">
      <Container>
        <SectionHeading
          id="getting-started-heading"
          eyebrow={eyebrow}
          title={title}
          description={description}
        />
        <ol className="grid gap-5 md:grid-cols-3">
          {steps.map((step, index) => {
            const Icon = ICONS[step.key as keyof typeof ICONS] ?? DownloadIcon;
            return (
              <li
                key={step.key}
                className="relative flex flex-col rounded-2xl border border-white/[0.07] bg-white/[0.02] p-6"
              >
                <div className="flex items-center justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-violet-400/20 bg-violet-500/10 text-violet-300">
                    <Icon className="h-5 w-5" />
                  </span>
                  <span
                    aria-hidden="true"
                    className="font-mono text-sm font-semibold text-zinc-300"
                  >
                    0{index + 1}
                  </span>
                </div>
                <h3 className="mt-4 text-lg font-semibold text-white">{step.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-zinc-300">{step.body}</p>
              </li>
            );
          })}
        </ol>
        {note ? (
          <p className="mt-6 rounded-xl border border-white/[0.07] bg-white/[0.02] px-4 py-3 text-sm leading-relaxed text-zinc-300">
            {note}
          </p>
        ) : null}
      </Container>
    </section>
  );
}
