import Link from '@/i18n/navigation';
import { notFound } from 'next/navigation';
import { requireAdminSession } from '@/lib/server-auth';
import { formatDateTime } from '@/lib/format';
import { getAdminNewsBySlug } from '@/lib/news-service';
import { listNewsMedia } from '@/lib/news/media-service';
import { NEWS_STATUS_LABELS } from '@/lib/news/status';
import NewsForm from '@/components/dashboard/NewsForm';
import DangerActionForm from '@/components/dashboard/DangerActionForm';
import {
  deleteNewsAction,
  transitionNewsAction,
  updateNewsAction,
} from '@/app/[locale]/(admin)/admin/actions';
import { ArrowLeftIcon, CheckIcon, EyeIcon } from '@/components/ui/icons';

// Session-guarded page: renders on demand instead of being prerendered.
export const instant = false;

const NOTICES: Record<string, string> = {
  created: 'Artikel gespeichert.',
  updated: 'Änderungen gespeichert.',
  published: 'Artikel veröffentlicht.',
  unpublished: 'Artikel archiviert und öffentlich nicht mehr erreichbar.',
};

const ACTION_NOTICES: Record<string, string> = {
  publish: 'Artikel ist jetzt veröffentlicht.',
  schedule: 'Veröffentlichung ist geplant.',
  cancel_schedule: 'Planung abgebrochen. Der Artikel ist wieder ein Entwurf.',
  archive: 'Artikel archiviert.',
  restore: 'Artikel ist wieder veröffentlicht.',
};

const STATUS_TONE: Record<string, string> = {
  DRAFT: 'text-amber-300',
  SCHEDULED: 'text-sky-300',
  PUBLISHED: 'text-emerald-300',
  ARCHIVED: 'text-zinc-400',
};

export default async function EditNewsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ [key: string]: string | undefined }>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  await requireAdminSession();

  const article = await getAdminNewsBySlug(slug);
  if (!article) {
    notFound();
  }

  const media = await listNewsMedia();

  const successKey = Object.keys(NOTICES).find((key) => query[key]);
  const success = successKey
    ? NOTICES[successKey]
    : query.action
      ? ACTION_NOTICES[query.action] ?? null
      : null;

  return (
    <div className="space-y-6">
      <Link
        href="/admin/news"
        className="inline-flex items-center gap-2 text-sm font-medium text-zinc-400 transition-colors hover:text-white"
      >
        <ArrowLeftIcon className="h-4 w-4" />
        Zurück zur News-Verwaltung
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Artikel bearbeiten</h1>
          <p className="mt-1 text-sm text-zinc-400">
            {article.slug} ·{' '}
            <span className={STATUS_TONE[article.status] ?? 'text-zinc-300'}>
              {NEWS_STATUS_LABELS[article.status]}
            </span>
            {article.publishedAt
              ? ` · veröffentlicht am ${formatDateTime(article.publishedAt) ?? '—'}`
              : ''}
          </p>
          {article.visibilityHint ? (
            <p className="mt-1 text-xs text-zinc-500">{article.visibilityHint}</p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/admin/news/${article.slug}/preview`}
            target="_blank"
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 px-3 py-2 text-sm font-medium text-zinc-200 transition-colors hover:bg-zinc-800"
          >
            <EyeIcon className="h-4 w-4" /> Vorschau
          </Link>

          {article.status === 'DRAFT' || article.status === 'SCHEDULED' ? (
            <form action={transitionNewsAction}>
              <input type="hidden" name="id" value={article.id} />
              <input type="hidden" name="slug" value={article.slug} />
              <input type="hidden" name="action" value="publish" />
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"
              >
                <CheckIcon className="h-4 w-4" />
                {article.status === 'SCHEDULED' ? 'Jetzt veröffentlichen' : 'Veröffentlichen'}
              </button>
            </form>
          ) : null}

          {article.status === 'PUBLISHED' ? (
            <DangerActionForm
              action={transitionNewsAction}
              fields={{ id: article.id, slug: article.slug, action: 'archive' }}
              title="Artikel archivieren?"
              description="Der Artikel bleibt gespeichert, ist aber sofort nicht mehr öffentlich sichtbar. Du kannst ihn jederzeit wieder veröffentlichen."
              confirmLabel="Archivieren"
              triggerLabel="Archivieren"
              tone="amber"
              hideIcon
            />
          ) : null}

          {article.status === 'ARCHIVED' ? (
            <form action={transitionNewsAction}>
              <input type="hidden" name="id" value={article.id} />
              <input type="hidden" name="slug" value={article.slug} />
              <input type="hidden" name="action" value="restore" />
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"
              >
                <CheckIcon className="h-4 w-4" /> Wieder veröffentlichen
              </button>
            </form>
          ) : null}

          <DangerActionForm
            action={deleteNewsAction}
            fields={{ id: article.id, slug: article.slug }}
            title="Artikel endgültig löschen?"
            description={`„${article.title}“ wird dauerhaft entfernt. Diese Aktion kann nicht rückgängig gemacht werden.`}
            confirmLabel="Endgültig löschen"
          />
        </div>
      </div>

      {success ? (
        <p role="status" className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] px-4 py-3 text-sm text-emerald-200">
          {success}
        </p>
      ) : null}
      {query.error ? (
        <p role="alert" className="rounded-xl border border-rose-500/20 bg-rose-500/[0.06] px-4 py-3 text-sm text-rose-200">
          {query.error}
        </p>
      ) : null}

      <div className="max-w-3xl space-y-6">
        <NewsForm
          action={updateNewsAction}
          mode="edit"
          mediaLibrary={media.map((item) => ({
            id: item.id,
            url: item.url,
            fileName: item.fileName,
            width: item.width,
            height: item.height,
            altText: item.altText,
            caption: item.caption,
          }))}
          initial={{
            id: article.id,
            slug: article.slug,
            title: article.title,
            summary: article.summary,
            content: article.content,
            contentFormat: article.contentFormat,
            coverMediaId: article.cover?.id ?? null,
            coverUrl: article.cover?.url ?? null,
            coverImageAlt: article.coverImageAlt,
            coverImageCaption: article.coverImageCaption,
            coverAlignment: article.coverAlignment,
            scheduledPublishLocal: article.scheduledPublishLocal,
            unpublishLocal: article.unpublishLocal,
          }}
          cancelHref="/admin/news"
          error={null}
        />

        <section
          aria-labelledby="news-window-heading"
          className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/30 p-5"
        >
          <div>
            <h2 id="news-window-heading" className="text-lg font-semibold text-white">
              Veröffentlichung
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              Zeiten in deutscher Ortszeit (Europe/Berlin). Status und Zeitfenster werden
              getrennt von den Inhalten gespeichert.
            </p>
          </div>

          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-zinc-500">Status</dt>
              <dd className={STATUS_TONE[article.status] ?? 'text-zinc-200'}>
                {NEWS_STATUS_LABELS[article.status]}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">Veröffentlicht am</dt>
              <dd className="text-zinc-300">{formatDateTime(article.publishedAt) ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">Geplant für</dt>
              <dd className="text-zinc-300">{formatDateTime(article.scheduledPublishAt) ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">Ende</dt>
              <dd className="text-zinc-300">{formatDateTime(article.unpublishAt) ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">Archiviert am</dt>
              <dd className="text-zinc-300">{formatDateTime(article.archivedAt) ?? '—'}</dd>
            </div>
          </dl>

          {article.status !== 'ARCHIVED' ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <form action={transitionNewsAction} className="space-y-2">
                <input type="hidden" name="id" value={article.id} />
                <input type="hidden" name="slug" value={article.slug} />
                <input type="hidden" name="action" value="schedule" />
                <label htmlFor="schedule-at" className="block text-xs font-medium text-zinc-300">
                  {article.status === 'SCHEDULED' ? 'Neuer Termin' : 'Veröffentlichung planen'}
                </label>
                <input
                  id="schedule-at"
                  name="scheduledPublishAt"
                  type="datetime-local"
                  required
                  defaultValue={article.scheduledPublishLocal}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900/50 px-3 py-2 text-sm text-white focus:border-transparent focus:ring-2 focus:ring-rose-400 focus:outline-none"
                />
                <input
                  name="unpublishAt"
                  type="datetime-local"
                  defaultValue={article.unpublishLocal}
                  aria-label="Optionales Veröffentlichungsende"
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900/50 px-3 py-2 text-sm text-white focus:border-transparent focus:ring-2 focus:ring-rose-400 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-lg border border-zinc-700 px-3 py-2 text-sm font-medium text-zinc-200 transition-colors hover:bg-zinc-800"
                >
                  {article.status === 'SCHEDULED' ? 'Termin verschieben' : 'Termin speichern'}
                </button>
              </form>

              <form action={transitionNewsAction} className="space-y-2">
                <input type="hidden" name="id" value={article.id} />
                <input type="hidden" name="slug" value={article.slug} />
                <input type="hidden" name="action" value="publish" />
                <label htmlFor="unpublish-at" className="block text-xs font-medium text-zinc-300">
                  Veröffentlichungsende ändern (optional)
                </label>
                <input
                  id="unpublish-at"
                  name="unpublishAt"
                  type="datetime-local"
                  defaultValue={article.unpublishLocal}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900/50 px-3 py-2 text-sm text-white focus:border-transparent focus:ring-2 focus:ring-rose-400 focus:outline-none"
                />
                <p className="text-xs text-zinc-500">
                  Leer lassen, damit der Artikel ohne Enddatum sichtbar bleibt.
                </p>
                <button
                  type="submit"
                  className="rounded-lg border border-zinc-700 px-3 py-2 text-sm font-medium text-zinc-200 transition-colors hover:bg-zinc-800"
                >
                  Ende speichern
                </button>
              </form>
            </div>
          ) : null}

          {article.status === 'SCHEDULED' ? (
            <form action={transitionNewsAction}>
              <input type="hidden" name="id" value={article.id} />
              <input type="hidden" name="slug" value={article.slug} />
              <input type="hidden" name="action" value="cancel_schedule" />
              <button
                type="submit"
                className="rounded-lg border border-amber-500/30 px-3 py-2 text-sm font-medium text-amber-200 transition-colors hover:bg-amber-500/10"
              >
                Planung abbrechen
              </button>
            </form>
          ) : null}
        </section>

        <p className="text-xs text-zinc-500">
          Änderungen an einem veröffentlichten Artikel sind sofort öffentlich sichtbar.
        </p>
      </div>
    </div>
  );
}
