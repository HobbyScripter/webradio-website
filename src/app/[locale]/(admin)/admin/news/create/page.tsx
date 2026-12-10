import Link from '@/i18n/navigation';
import { requireAdminSession } from '@/lib/server-auth';
import NewsForm from '@/components/dashboard/NewsForm';
import { createNewsAction } from '@/app/[locale]/(admin)/admin/actions';
import { listNewsMedia } from '@/lib/news/media-service';
import { ArrowLeftIcon } from '@/components/ui/icons';

// Session-guarded page: renders on demand instead of being prerendered.
export const instant = false;

export default async function CreateNewsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  await requireAdminSession();

  const media = await listNewsMedia();

  return (
    <div className="space-y-6">
      <Link
        href="/admin/news"
        className="inline-flex items-center gap-2 text-sm font-medium text-zinc-400 transition-colors hover:text-white"
      >
        <ArrowLeftIcon className="h-4 w-4" />
        Zurück zur News-Verwaltung
      </Link>

      <div className="max-w-3xl">
        <h1 className="text-2xl font-bold tracking-tight text-white">Neuer News-Artikel</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Der Artikel wird als Entwurf gespeichert und erst nach dem Veröffentlichen sichtbar.
        </p>

        <NewsForm
          action={createNewsAction}
          mode="create"
          mediaLibrary={media.map((item) => ({
            id: item.id,
            url: item.url,
            fileName: item.fileName,
            width: item.width,
            height: item.height,
            altText: item.altText,
            caption: item.caption,
          }))}
          cancelHref="/admin/news"
          error={error ?? null}
        />
      </div>
    </div>
  );
}
