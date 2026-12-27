import Image from 'next/image';
import Link from '@/i18n/navigation';
import { requireAdminSession } from '@/lib/server-auth';
import { listNewsMedia } from '@/lib/news/media-service';
import { readStorageQuota } from '@/lib/news/quota';
import { formatDateTime, formatFileSize } from '@/lib/format';
import DangerActionForm from '@/components/dashboard/DangerActionForm';
import {
  deleteNewsMediaAction,
  updateNewsMediaAction,
} from '@/app/[locale]/(admin)/admin/actions';
import { ArrowLeftIcon, ImageIcon, PlusIcon } from '@/components/ui/icons';

/**
 * News media library.
 *
 * Shows every uploaded image with the articles that use it. An image that is
 * still used cannot be deleted (the action answers with a 409 message), so a
 * stored, scheduled or published article can never lose its picture.
 */
export const instant = false;

export default async function NewsMediaPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; updated?: string; deleted?: string }>;
}) {
  await requireAdminSession('news.media.manage');
  const query = await searchParams;
  const [media, quota] = await Promise.all([listNewsMedia(), readStorageQuota()]);
  const unused = media.filter((item) => item.usage.length === 0).length;
  const percent = Math.min(Math.round(quota.usedRatio * 100), 100);

  return (
    <div className="space-y-6">
      <Link
        href="/admin/news"
        className="inline-flex items-center gap-2 text-sm font-medium text-zinc-400 transition-colors hover:text-white"
      >
        <ArrowLeftIcon className="h-4 w-4" /> Zurück zur News-Verwaltung
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-white">
            <ImageIcon className="h-6 w-6" /> News-Bilder
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            {media.length} Bild(er) · {unused} ohne Verwendung. Bilder werden beim Upload neu
            kodiert und ohne Metadaten gespeichert.
          </p>
          <p
            className={`mt-1 text-sm ${
              quota.state === 'full'
                ? 'text-rose-300'
                : quota.state === 'warning'
                  ? 'text-amber-300'
                  : 'text-zinc-400'
            }`}
          >
            Speicher: {formatFileSize(quota.usedBytes) ?? '0 B'} von{' '}
            {formatFileSize(quota.limitBytes) ?? '—'} ({percent}%).
            {quota.state === 'full'
              ? ' Neue Uploads werden abgelehnt. Vorhandene Bilder und Artikel bleiben unverändert.'
              : quota.state === 'warning'
                ? ' Der Speicher ist fast voll.'
                : ''}
          </p>
        </div>
        <Link
          href="/admin/news/create"
          className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 px-3 py-2 text-sm font-medium text-zinc-200 transition-colors hover:bg-zinc-800"
        >
          <PlusIcon className="h-4 w-4" /> Neuer Artikel mit Bild
        </Link>
      </div>

      {query.updated ? (
        <p role="status" className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] px-4 py-3 text-sm text-emerald-200">
          Bildinformationen gespeichert.
        </p>
      ) : null}
      {query.deleted ? (
        <p role="status" className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] px-4 py-3 text-sm text-emerald-200">
          Bild gelöscht.
        </p>
      ) : null}
      {query.error ? (
        <p role="alert" className="rounded-xl border border-rose-500/20 bg-rose-500/[0.06] px-4 py-3 text-sm text-rose-200">
          {query.error}
        </p>
      ) : null}

      {media.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-8 text-center">
          <ImageIcon className="mx-auto h-8 w-8 text-zinc-600" />
          <h2 className="mt-3 text-lg font-bold text-white">Noch keine Bilder</h2>
          <p className="mt-2 text-sm text-zinc-400">
            Lade ein Titelbild in einem Artikel hoch. Es steht danach hier zur Wiederverwendung bereit.
          </p>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {media.map((item) => (
            <li
              key={item.id}
              className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/60"
            >
              <div className="relative aspect-[16/10] w-full bg-black/40">
                <Image
                  src={item.url}
                  alt={item.altText ?? item.fileName}
                  fill
                  sizes="(min-width: 1280px) 24rem, (min-width: 640px) 45vw, 100vw"
                  unoptimized
                  className="object-cover"
                />
              </div>

              <div className="space-y-3 p-4">
                <div>
                  <p className="truncate text-sm font-semibold text-white" title={item.fileName}>
                    {item.fileName}
                  </p>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    {item.width} × {item.height} · {formatFileSize(item.byteSize) ?? '—'} ·{' '}
                    {formatDateTime(item.createdAt) ?? '—'}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-medium text-zinc-400">Verwendet von</p>
                  {item.usage.length === 0 ? (
                    <p className="mt-1 text-xs text-amber-300">Nicht verwendet</p>
                  ) : (
                    <ul className="mt-1 space-y-1 text-xs text-zinc-400">
                      {item.usage.map((article) => (
                        <li key={article.id} className="truncate">
                          <Link
                            href={article.kind === 'category' ? `/admin/news/categories?edit=${article.id}` : `/admin/news/${article.slug}/edit`}
                            className="text-violet-300 hover:text-violet-200"
                          >
                            {article.title}
                          </Link>{' '}
                          <span className="text-zinc-600">({article.status})</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <form action={updateNewsMediaAction} className="space-y-2">
                  <input type="hidden" name="mediaId" value={item.id} />
                  <label className="block text-xs font-medium text-zinc-400" htmlFor={`alt-${item.id}`}>
                    Alternativtext
                  </label>
                  <input
                    id={`alt-${item.id}`}
                    name="altText"
                    defaultValue={item.altText ?? ''}
                    maxLength={300}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-1.5 text-sm text-white focus:border-transparent focus:ring-2 focus:ring-rose-400 focus:outline-none"
                  />
                  <input
                    name="caption"
                    defaultValue={item.caption ?? ''}
                    maxLength={300}
                    aria-label="Bildunterschrift"
                    placeholder="Bildunterschrift"
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-1.5 text-sm text-white focus:border-transparent focus:ring-2 focus:ring-rose-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800"
                  >
                    Speichern
                  </button>
                </form>

                {item.usage.length === 0 ? (
                  <DangerActionForm
                    action={deleteNewsMediaAction}
                    fields={{ mediaId: item.id }}
                    title="Bild löschen?"
                    description={`„${item.fileName}“ wird dauerhaft entfernt.`}
                    confirmLabel="Löschen"
                    triggerLabel="Bild löschen"
                  />
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
