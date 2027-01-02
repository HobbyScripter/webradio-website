import { Container, SectionHeading } from '@/components/ui/layout';
import { ArrowRightIcon, BookIcon, ExternalLinkIcon, GitHubIcon } from '@/components/ui/icons';
import { ButtonLink } from '@/components/ui/button';
import {
  PRODUCT_ARCHITECTURE_URL,
  PRODUCT_PLUGIN_SDK_URL,
  productDocsUrl,
} from '@/lib/site';
import type { Locale } from '@/i18n/config';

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
  docsLanguageHint,
  sdkLabel,
  sourceLabel,
  locale,
}: {
  eyebrow: string;
  title: string;
  description: string;
  items: TechItem[];
  docsLabel: string;
  docsLanguageHint?: string;
  sdkLabel: string;
  sourceLabel: string;
  locale: Locale;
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
              <dt className="font-mono text-[13px] font-semibold uppercase tracking-[0.12em] text-violet-200">
                {item.title}
              </dt>
              <dd className="mt-2 text-[15px] leading-relaxed text-zinc-300">{item.body}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-8 flex flex-wrap gap-3">
          <ButtonLink href={productDocsUrl(locale)} variant="secondary" size="sm">
            <BookIcon className="h-4 w-4" /> {docsLabel}{' '}
            {docsLanguageHint ? (
              <span className="font-normal text-zinc-300">{docsLanguageHint}</span>
            ) : null}{' '}
            <ExternalLinkIcon className="h-3 w-3" />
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
