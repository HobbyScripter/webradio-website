import Link from '@/i18n/navigation';
import { requireAdminSession } from '@/lib/server-auth';
import NewsForm from '@/components/dashboard/NewsForm';
import { createNewsAction } from '@/app/[locale]/(admin)/admin/actions';
import { listNewsMedia } from '@/lib/news/media-service';
import { listActiveNewsCategories } from '@/lib/news/categories';
import { listNewsAuthorOptions } from '@/lib/news-service';
import { ArrowLeftIcon } from '@/components/ui/icons';

// Session-guarded page: renders on demand instead of being prerendered.
export const instant = false;

export default async function CreateNewsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  await requireAdminSession('news.create');

  const [media, categories, authors] = await Promise.all([
    listNewsMedia(),
    listActiveNewsCategories(),
    listNewsAuthorOptions(),
  ]);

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
          Der Artikel startet immer als Entwurf. Sichtbar wird er erst nach Prüfung, Freigabe und
          Veröffentlichung.
        </p>

        <NewsForm
          action={createNewsAction}
          mode="create"
          categories={categories.map((category) => ({
            id: category.id,
            name: category.name,
            isActive: category.isActive,
          }))}
          authors={authors}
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
