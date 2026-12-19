import { Container, SectionHeading } from '@/components/ui/layout';
import { ArrowRightIcon, BookIcon, ExternalLinkIcon, GitHubIcon } from '@/components/ui/icons';
import { ButtonLink } from '@/components/ui/button';
import {
  PRODUCT_ARCHITECTURE_URL,
  PRODUCT_DOCS_URL,
  PRODUCT_PLUGIN_SDK_URL,
} from '@/lib/site';

export type TechItem = {
  key: string;
  title: string;
  body: string;
};

export default function UnderTheHood({
  eyebrow,
  title,
  description,
  items,
  docsLabel,
  sdkLabel,
  sourceLabel,
}: {
  eyebrow: string;
  title: string;
  description: string;
  items: TechItem[];
  docsLabel: string;
  sdkLabel: string;
  sourceLabel: string;
}) {
  return (
    <section className="border-y border-white/[0.07] bg-white/[0.015] py-16 sm:py-20" aria-labelledby="under-the-hood-heading">
      <Container>
        <SectionHeading
          id="under-the-hood-heading"
          eyebrow={eyebrow}
          title={title}
          description={description}
        />
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <div
              key={item.key}
              className="rounded-2xl border border-white/[0.07] bg-[#0b0b10] p-5"
            >
              <dt className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-violet-300">
                {item.title}
              </dt>
              <dd className="mt-2 text-sm leading-relaxed text-zinc-400">{item.body}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-8 flex flex-wrap gap-3">
          <ButtonLink href={PRODUCT_DOCS_URL} variant="secondary" size="sm">
            <BookIcon className="h-4 w-4" /> {docsLabel} <ExternalLinkIcon className="h-3 w-3" />
          </ButtonLink>
          <ButtonLink href={PRODUCT_PLUGIN_SDK_URL} variant="ghost" size="sm">
            {sdkLabel} <ArrowRightIcon className="h-3.5 w-3.5" />
          </ButtonLink>
          <ButtonLink href={PRODUCT_ARCHITECTURE_URL} variant="ghost" size="sm">
            <GitHubIcon className="h-4 w-4" /> {sourceLabel} <ExternalLinkIcon className="h-3 w-3" />
          </ButtonLink>
        </div>
      </Container>
    </section>
  );
}
