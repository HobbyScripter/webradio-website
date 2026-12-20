import { Container, SectionHeading } from '@/components/ui/layout';
import AppScreenshot from './AppScreenshot';

export type PreviewImage = {
  src?: string;
  alt: string;
  caption: string;
  width?: number;
  height?: number;
};

export default function ProductPreview({
  eyebrow,
  title,
  description,
  placeholderTitle,
  placeholderBody,
  windowLabel,
  main,
  secondary,
  highlights,
}: {
  eyebrow: string;
  title: string;
  description: string;
  placeholderTitle: string;
  placeholderBody: string;
  windowLabel: string;
  main: PreviewImage;
  secondary: PreviewImage[];
  highlights: { title: string; body: string }[];
}) {
  return (
    <section className="border-y border-white/[0.07] bg-white/[0.015] py-16 sm:py-20" aria-labelledby="preview-heading">
      <Container>
        <SectionHeading id="preview-heading" eyebrow={eyebrow} title={title} description={description} />
        <div className="grid items-center gap-10 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="space-y-4">
            <AppScreenshot
              src={main.src}
              alt={main.alt}
              width={main.width}
              height={main.height}
              caption={main.caption}
              placeholderTitle={placeholderTitle}
              placeholderBody={placeholderBody}
              windowLabel={windowLabel}
              priority={false}
            />
            {secondary.length > 0 ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {secondary.map((image, index) => (
                  <AppScreenshot
                    key={image.src ?? `preview-${index}`}
                    src={image.src}
                    alt={image.alt}
                    width={image.width ?? 800}
                    height={image.height ?? 600}
                    caption={image.caption}
                    placeholderTitle={placeholderTitle}
                    placeholderBody={placeholderBody}
                    windowLabel={windowLabel}
                  />
                ))}
              </div>
            ) : null}
          </div>
          <ul className="space-y-4">
            {highlights.map((item) => (
              <li key={item.title} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
                <h3 className="text-sm font-semibold text-zinc-100">{item.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-zinc-400">{item.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </Container>
    </section>
  );
}
