import Link from '@/i18n/navigation';
import { requireAdminSession } from '@/lib/server-auth';
import { getEffectivePermissions } from '@/lib/permission-service';
import { hasPermissionKey } from '@/lib/permissions';
import {
  listNewsCategories,
  type NewsCategoryRecord,
} from '@/lib/news/categories';
import { listNewsMedia, type NewsMediaItem } from '@/lib/news/media-service';
import {
  DEFAULT_NEWS_CATEGORY_COLOR,
  NEWS_CATEGORY_ICON_LABELS,
  NEWS_CATEGORY_ICONS,
} from '@/lib/news/category-meta';
import {
  createNewsCategoryAction,
  updateNewsCategoryAction,
} from '@/app/[locale]/(admin)/admin/actions';
import { ArrowLeftIcon, PlusIcon } from '@/components/ui/icons';
import { CategoryIcon } from '@/components/news/CategoryIcon';

export const instant = false;

const inputClass =
  'w-full rounded-lg border border-zinc-800 bg-zinc-900/50 px-3 py-2 text-sm text-white placeholder:text-zinc-600 focus:border-transparent focus:ring-2 focus:ring-rose-400 focus:outline-none';
const labelClass = 'mb-1 block text-xs font-medium text-zinc-300';

function CategoryFormFields({
  category,
  prefix,
  media,
  nextSortOrder,
}: {
  category?: NewsCategoryRecord;
  prefix: string;
  media: NewsMediaItem[];
  nextSortOrder?: number;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div>
        <label htmlFor={`${prefix}-name`} className={labelClass}>
          Name (Deutsch)
        </label>
        <input
          id={`${prefix}-name`}
          name="name"
          required
          maxLength={100}
          defaultValue={category?.name ?? ''}
          className={inputClass}
          placeholder="z. B. Technik"
        />
      </div>
      <div>
        <label htmlFor={`${prefix}-slug`} className={labelClass}>
          Slug
        </label>
        <input
          id={`${prefix}-slug`}
          name="slug"
          required
          pattern="[a-z0-9\-]+"
          title="Nur Kleinbuchstaben, Zahlen und Bindestriche"
          maxLength={64}
          defaultValue={category?.slug ?? ''}
          className={inputClass}
          placeholder="z. B. technik"
        />
      </div>
      <div>
        <label htmlFor={`${prefix}-icon`} className={labelClass}>
          Icon
        </label>
        <select
          id={`${prefix}-icon`}
          name="icon"
          defaultValue={category?.icon ?? ''}
          className={inputClass}
        >
          <option value="">Standard (Nachricht)</option>
          {NEWS_CATEGORY_ICONS.map((icon) => (
            <option key={icon} value={icon}>
              {NEWS_CATEGORY_ICON_LABELS[icon]} ({icon})
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor={`${prefix}-color`} className={labelClass}>
          Farbe
        </label>
        <div className="flex items-center gap-2">
          <input
            id={`${prefix}-color`}
            name="color"
            type="color"
            defaultValue={category?.color ?? DEFAULT_NEWS_CATEGORY_COLOR}
            className="h-10 w-14 cursor-pointer rounded-lg border border-zinc-800 bg-zinc-900/50 p-1"
          />
          <span className="text-xs text-zinc-500">Hex-Wert, z. B. #8b5cf6</span>
        </div>
      </div>

      <div className="sm:col-span-2 lg:col-span-4">
        <label htmlFor={`${prefix}-description`} className={labelClass}>
          Beschreibung (Deutsch, optional)
        </label>
        <textarea
          id={`${prefix}-description`}
          name="description"
          rows={2}
          maxLength={500}
          defaultValue={category?.description ?? ''}
          className={inputClass}
          placeholder="Kurze Beschreibung für Kategorieübersicht und Kategorieseite"
        />
      </div>

      <div className="sm:col-span-2 lg:col-span-4">
        <label htmlFor={`${prefix}-image`} className={labelClass}>
          Kategoriebild (optional)
        </label>
        <select
          id={`${prefix}-image`}
          name="imageId"
          defaultValue={category?.imageId ?? ''}
          className={inputClass}
        >
          <option value="">Kein Kategoriebild</option>
          {media.map((item) => (
            <option key={item.id} value={item.id}>
              {item.fileName}
              {item.altText ? ` — ${item.altText}` : ''}
            </option>
          ))}
        </select>
        <p className="mt-1 text-xs text-zinc-500">
          Bilder aus der{' '}
          <Link href="/admin/news/media" className="text-violet-300 hover:text-violet-200">
            News-Mediathek
          </Link>
          . Verwendete Bilder können nicht gelöscht werden.
        </p>
      </div>

      <div>
        <label htmlFor={`${prefix}-seo-title`} className={labelClass}>
          SEO-Titel (optional)
        </label>
        <input
          id={`${prefix}-seo-title`}
          name="seoTitle"
          maxLength={120}
          defaultValue={category?.seoTitle ?? ''}
          className={inputClass}
          placeholder="Fallback: Kategoriename"
        />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={`${prefix}-seo-description`} className={labelClass}>
          SEO-Beschreibung (optional)
        </label>
        <input
          id={`${prefix}-seo-description`}
          name="seoDescription"
          maxLength={300}
          defaultValue={category?.seoDescription ?? ''}
          className={inputClass}
          placeholder="Fallback: Kategoriebeschreibung"
        />
      </div>
      <div>
        <label htmlFor={`${prefix}-sort`} className={labelClass}>
          Sortierung
        </label>
        <input
          id={`${prefix}-sort`}
          name="sortOrder"
          type="number"
          min={0}
          max={9999}
          defaultValue={category?.sortOrder ?? nextSortOrder ?? 0}
          className={inputClass}
        />
      </div>

      <div className="flex flex-wrap items-center gap-4 sm:col-span-2 lg:col-span-4">
        <label className="flex items-center gap-2 text-sm text-zinc-200">
          <input
            type="checkbox"
            name="isActive"
            defaultChecked={category ? category.isActive : true}
            className="h-4 w-4 accent-rose-500"
          />
          Aktiv
        </label>
        {category ? (
          <p className="text-xs text-zinc-500">
            Übersetzungen für Name, Beschreibung und SEO pflegst du unter{' '}
            <Link href="/admin/translations" className="text-violet-300 hover:text-violet-200">
              Übersetzungen
            </Link>
            .
          </p>
        ) : null}
      </div>
    </div>
  );
}

export default async function NewsCategoriesPage({
  searchParams,
}: {
  searchParams: Promise<{ created?: string; updated?: string; error?: string }>;
}) {
  const query = await searchParams;
  const user = await requireAdminSession('news.view');
  const [categories, effective, media] = await Promise.all([
    listNewsCategories(),
    getEffectivePermissions(user),
    listNewsMedia(),
  ]);
  const canManage = hasPermissionKey(effective, 'news.categories.manage');
  const nextSortOrder =
    categories.reduce((max, category) => Math.max(max, category.sortOrder), 0) + 10;

  return (
    <div className="space-y-6">
      <Link
        href="/admin/news"
        className="inline-flex items-center gap-2 text-sm font-medium text-zinc-400 transition-colors hover:text-white"
      >
        <ArrowLeftIcon className="h-4 w-4" />
        Zurück zur News-Verwaltung
      </Link>

      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">News-Kategorien</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Kategorien erscheinen als Filter und Kategorieübersicht auf der öffentlichen
          News-Seite. Deaktivierte Kategorien bleiben an Artikeln erhalten, werden aber
          nicht mehr angeboten. Name, Beschreibung und SEO-Texte werden über die
          Übersetzungen mehrsprachig gepflegt.
        </p>
        <Link
          href="/admin/translations"
          className="mt-2 inline-flex text-sm font-medium text-violet-300 hover:text-violet-200"
        >
          Übersetzungen verwalten
        </Link>
      </div>

      {query.error ? (
        <p role="alert" className="rounded-xl border border-rose-500/20 bg-rose-500/[0.06] px-4 py-3 text-sm text-rose-200">
          {query.error}
        </p>
      ) : null}
      {query.created ? (
        <p role="status" className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] px-4 py-3 text-sm text-emerald-200">
          Kategorie angelegt.
        </p>
      ) : null}
      {query.updated ? (
        <p role="status" className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] px-4 py-3 text-sm text-emerald-200">
          Kategorie gespeichert.
        </p>
      ) : null}

      {!canManage ? (
        <p className="rounded-xl border border-amber-500/20 bg-amber-500/[0.06] px-4 py-3 text-sm text-amber-200">
          Zum Anlegen oder Bearbeiten von Kategorien ist die Berechtigung
          „news.categories.manage“ erforderlich.
        </p>
      ) : null}

      {canManage ? (
        <section
          aria-labelledby="news-category-create-heading"
          className="rounded-2xl border border-zinc-800 bg-zinc-900/30 p-5"
        >
          <h2 id="news-category-create-heading" className="text-lg font-semibold text-white">
            Neue Kategorie
          </h2>
          <form action={createNewsCategoryAction} className="mt-4 space-y-4">
            <CategoryFormFields prefix="new-category" media={media} nextSortOrder={nextSortOrder} />
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-rose-500"
            >
              <PlusIcon className="h-4 w-4" /> Anlegen
            </button>
          </form>
        </section>
      ) : null}

      {categories.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-8 text-center text-sm text-zinc-400">
          Noch keine Kategorien angelegt.
        </p>
      ) : (
        <div className="space-y-3">
          {categories.map((category) => (
            <section
              key={category.id}
              className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4"
            >
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-zinc-950/50"
                    style={{ color: category.color ?? DEFAULT_NEWS_CATEGORY_COLOR }}
                  >
                    <CategoryIcon name={category.icon} className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-semibold text-white">{category.name}</h2>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                          category.isActive
                            ? 'bg-emerald-500/10 text-emerald-300'
                            : 'bg-zinc-800 text-zinc-400'
                        }`}
                      >
                        {category.isActive ? 'Aktiv' : 'Deaktiviert'}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-zinc-500">
                      /news/category/{category.slug} · Sortierung {category.sortOrder}
                    </p>
                    {category.description ? (
                      <p className="mt-1 max-w-2xl text-xs text-zinc-400">{category.description}</p>
                    ) : null}
                  </div>
                </div>
                {category.isActive ? (
                  <Link
                    href={`/news/category/${category.slug}`}
                    className="text-xs font-medium text-violet-300 hover:text-violet-200"
                  >
                    Öffentliche Kategorieseite ansehen
                  </Link>
                ) : null}
              </div>

              {canManage ? (
                <form action={updateNewsCategoryAction} className="space-y-4">
                  <input type="hidden" name="categoryId" value={category.id} />
                  <CategoryFormFields
                    category={category}
                    prefix={`category-${category.id}`}
                    media={media}
                  />
                  <button
                    type="submit"
                    className="rounded-lg border border-zinc-700 px-3 py-2 text-sm font-medium text-zinc-200 transition-colors hover:bg-zinc-800"
                  >
                    Speichern
                  </button>
                </form>
              ) : null}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
