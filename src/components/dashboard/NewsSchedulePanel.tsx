import type { NewsStatusValue } from '@/lib/news/status';

/**
 * Publication controls for the news editor.
 *
 * The schedule form is only rendered for a status that the service layer
 * accepts it from (`DRAFT`, `SCHEDULED`). A published article cannot be moved
 * to a future date directly: the state machine rejects that transition, so the
 * panel explains the valid path instead of offering a button that always fails.
 * The end-date form stays available for a published article.
 */

const inputClass =
  'w-full rounded-lg border border-zinc-800 bg-zinc-900/50 px-3 py-2 text-sm text-white focus:border-transparent focus:ring-2 focus:ring-rose-400 focus:outline-none';

export type NewsSchedulePanelProps = {
  article: {
    id: string;
    slug: string;
    status: NewsStatusValue;
    scheduledPublishLocal: string;
    unpublishLocal: string;
  };
  action: (formData: FormData) => void | Promise<void>;
};

export default function NewsSchedulePanel({ article, action }: NewsSchedulePanelProps) {
  if (article.status === 'ARCHIVED') {
    return null;
  }

  const canPlan = article.status === 'DRAFT' || article.status === 'SCHEDULED';

  return (
    <>
      {canPlan ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <form action={action} className="space-y-2">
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
              className={inputClass}
            />
            <input
              name="unpublishAt"
              type="datetime-local"
              defaultValue={article.unpublishLocal}
              aria-label="Optionales Veröffentlichungsende"
              className={inputClass}
            />
            <button
              type="submit"
              className="rounded-lg border border-zinc-700 px-3 py-2 text-sm font-medium text-zinc-200 transition-colors hover:bg-zinc-800"
            >
              {article.status === 'SCHEDULED' ? 'Termin verschieben' : 'Termin speichern'}
            </button>
          </form>

          <form action={action} className="space-y-2">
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
              className={inputClass}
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
      ) : (
        <div className="space-y-4">
          <p
            role="note"
            className="rounded-lg border border-sky-500/20 bg-sky-500/[0.06] px-3 py-2 text-sm text-sky-200"
          >
            Dieser Artikel ist bereits veröffentlicht. Ein Zukunftstermin lässt sich nur
            für Entwürfe und geplante Artikel setzen. Das Veröffentlichungsende kann hier
            weiterhin geändert werden.
          </p>

          <form action={action} className="space-y-2">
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
              className={inputClass}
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
      )}

      {article.status === 'SCHEDULED' ? (
        <form action={action}>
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
    </>
  );
}
