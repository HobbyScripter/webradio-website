import Link from '@/i18n/navigation';
import { notFound } from 'next/navigation';
import { requireAdminSession } from '@/lib/server-auth';
import { getEffectivePermissions } from '@/lib/permission-service';
import { hasPermissionKey, type PermissionKey } from '@/lib/permissions';
import { formatDateTime } from '@/lib/format';
import { getAdminNewsBySlug, listNewsAuthorOptions } from '@/lib/news-service';
import { listNewsMedia } from '@/lib/news/media-service';
import { listNewsCategories } from '@/lib/news/categories';
import { NEWS_STATUS_LABELS } from '@/lib/news/status';
import NewsForm from '@/components/dashboard/NewsForm';
import NewsSchedulePanel from '@/components/dashboard/NewsSchedulePanel';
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
  created: 'Artikel als Entwurf gespeichert.',
  updated: 'Änderungen gespeichert.',
  published: 'Artikel veröffentlicht.',
  unpublished: 'Artikel archiviert und öffentlich nicht mehr erreichbar.',
};

const ACTION_NOTICES: Record<string, string> = {
  submit: 'Artikel zur Prüfung eingereicht.',
  withdraw: 'Artikel zurückgezogen und wieder im Entwurf.',
  approve: 'Artikel freigegeben. Er kann jetzt veröffentlicht oder geplant werden.',
  request_changes: 'Änderungen angefordert. Der Artikel ist wieder im Entwurf.',
  publish: 'Artikel ist jetzt veröffentlicht.',
  schedule: 'Veröffentlichung ist geplant.',
  cancel_schedule: 'Planung abgebrochen. Der Artikel ist wieder freigegeben.',
  archive: 'Artikel archiviert.',
  restore: 'Artikel ist wieder veröffentlicht.',
};

const STATUS_TONE: Record<string, string> = {
  DRAFT: 'text-amber-300',
  IN_REVIEW: 'text-purple-300',
  APPROVED: 'text-teal-300',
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
  const user = await requireAdminSession('news.view');

  const article = await getAdminNewsBySlug(slug);
  if (!article) {
    notFound();
  }

  const [media, categories, authors, effective] = await Promise.all([
    listNewsMedia(),
    listNewsCategories(),
    listNewsAuthorOptions(),
    getEffectivePermissions(user),
  ]);
  const can = (permission: PermissionKey) => hasPermissionKey(effective, permission);
  const canPublish = can('news.publish');
  const canDelete =
    can('news.edit_any') ||
    (can('news.edit_own') && article.authorId === user.id && article.status === 'DRAFT');

  const successKey = Object.keys(NOTICES).find((key) => query[key]);
  const success = successKey
    ? NOTICES[successKey]
    : query.action
      ? ACTION_NOTICES[query.action] ?? null
      : null;

  const actionHidden = (action: string) => (
    <>
      <input type="hidden" name="id" value={article.id} />
      <input type="hidden" name="slug" value={article.slug} />
      <input type="hidden" name="action" value={action} />
    </>
  );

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

          {article.status === 'DRAFT' && can('news.submit') ? (
            <form action={transitionNewsAction}>
              {actionHidden('submit')}
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-lg bg-purple-600 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-purple-500"
              >
                <CheckIcon className="h-4 w-4" /> Zur Prüfung einreichen
              </button>
            </form>
          ) : null}

          {article.status === 'IN_REVIEW' && can('news.review') ? (
            <form action={transitionNewsAction}>
              {actionHidden('approve')}
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-teal-500"
              >
                <CheckIcon className="h-4 w-4" /> Freigeben
              </button>
            </form>
          ) : null}

          {article.status === 'IN_REVIEW' && can('news.submit') ? (
            <form action={transitionNewsAction}>
              {actionHidden('withdraw')}
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 px-3 py-2 text-sm font-medium text-zinc-200 transition-colors hover:bg-zinc-800"
              >
                Zurückziehen
              </button>
            </form>
          ) : null}

          {(article.status === 'APPROVED' || article.status === 'SCHEDULED') && canPublish ? (
            <form action={transitionNewsAction}>
              {actionHidden('publish')}
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"
              >
                <CheckIcon className="h-4 w-4" /> Jetzt veröffentlichen
              </button>
            </form>
          ) : null}

          {article.status === 'PUBLISHED' && can('news.archive') ? (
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

          {article.status === 'ARCHIVED' && canPublish ? (
            <form action={transitionNewsAction}>
              {actionHidden('restore')}
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"
              >
                <CheckIcon className="h-4 w-4" /> Wieder veröffentlichen
              </button>
            </form>
          ) : null}

          {canDelete ? (
            <DangerActionForm
              action={deleteNewsAction}
              fields={{ id: article.id, slug: article.slug }}
              title="Artikel endgültig löschen?"
              description={`„${article.title}“ wird dauerhaft entfernt. Diese Aktion kann nicht rückgängig gemacht werden.`}
              confirmLabel="Endgültig löschen"
            />
          ) : null}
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

      {article.rejectionReason ? (
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-4 py-3 text-sm text-amber-100">
          <p className="font-semibold">Änderungen angefordert</p>
          <p className="mt-1 whitespace-pre-line text-amber-100/85">{article.rejectionReason}</p>
          {article.reviewedAt || article.reviewerName ? (
            <p className="mt-1 text-xs text-amber-100/60">
              {article.reviewerName ? `von ${article.reviewerName}` : ''}
              {article.reviewedAt ? ` · ${formatDateTime(article.reviewedAt) ?? '—'}` : ''}
            </p>
          ) : null}
        </div>
      ) : null}

      {(article.status === 'IN_REVIEW' || article.status === 'APPROVED') && can('news.review') ? (
        <section
          aria-labelledby="news-review-heading"
          className="max-w-3xl space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/30 p-5"
        >
          <h2 id="news-review-heading" className="text-lg font-semibold text-white">
            Prüfung
          </h2>
          <p className="text-xs text-zinc-500">
            Eine Ablehnung setzt den Artikel mit Begründung zurück in den Entwurf. Die Begründung
            ist für die Redaktion sichtbar und wird im Audit-Log protokolliert.
          </p>
          <form action={transitionNewsAction} className="space-y-2">
            {actionHidden('request_changes')}
            <label htmlFor="rejectionReason" className="block text-xs font-medium text-zinc-300">
              Grund für Änderungen
            </label>
            <textarea
              id="rejectionReason"
              name="reason"
              required
              minLength={3}
              maxLength={500}
              rows={2}
              className="w-full rounded-lg border border-zinc-800 bg-zinc-900/50 px-3 py-2 text-sm text-white focus:border-transparent focus:ring-2 focus:ring-rose-400 focus:outline-none"
              placeholder="Was muss geändert werden?"
            />
            <button
              type="submit"
              className="rounded-lg border border-amber-500/30 px-3 py-2 text-sm font-medium text-amber-200 transition-colors hover:bg-amber-500/10"
            >
              Änderungen anfordern
            </button>
          </form>
        </section>
      ) : null}

      <div className="max-w-3xl space-y-6">
        <NewsForm
          action={updateNewsAction}
          mode="edit"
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
            categoryId: article.categoryId,
            authorId: article.authorId,
            isFeatured: article.isFeatured,
            seoTitle: article.seoTitle,
            seoDescription: article.seoDescription,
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
              Veröffentlichung & Prüfung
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
              <dt className="text-xs text-zinc-500">Autorin / Autor</dt>
              <dd className="text-zinc-300">{article.author?.name ?? 'Nicht zugeordnet'}</dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">Kategorie</dt>
              <dd className="text-zinc-300">
                {article.category
                  ? `${article.category.name}${article.category.isActive ? '' : ' (deaktiviert)'}`
                  : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">Hervorgehoben</dt>
              <dd className="text-zinc-300">{article.isFeatured ? 'Ja' : 'Nein'}</dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">Zur Prüfung eingereicht</dt>
              <dd className="text-zinc-300">{formatDateTime(article.reviewRequestedAt) ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">Geprüft von / am</dt>
              <dd className="text-zinc-300">
                {article.reviewerName ? `${article.reviewerName} · ` : ''}
                {formatDateTime(article.reviewedAt) ?? '—'}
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

          <NewsSchedulePanel
            article={{
              id: article.id,
              slug: article.slug,
              status: article.status,
              scheduledPublishLocal: article.scheduledPublishLocal,
              unpublishLocal: article.unpublishLocal,
            }}
            action={transitionNewsAction}
            canPublish={canPublish}
          />
        </section>

        <p className="text-xs text-zinc-500">
          Änderungen an einem veröffentlichten Artikel sind sofort öffentlich sichtbar. Wird ein
          freigegebener Artikel inhaltlich bearbeitet, fällt er automatisch zurück in den Entwurf
          und muss erneut geprüft werden.
        </p>
      </div>
    </div>
  );
}
