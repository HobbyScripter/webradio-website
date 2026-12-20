import type { NewsStatusValue } from '@/lib/news/status';

/**
 * Publication controls for the news editor.
 *
 * Scheduling is only available once an article is APPROVED (or already
 * SCHEDULED), matching the workflow transitions in the service layer. Draft
 * and in-review articles cannot be scheduled; published articles can only have
 * their end date adjusted or be archived via the workflow actions.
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
  canPublish?: boolean;
};

export default function NewsSchedulePanel({
  article,
  action,
  canPublish = true,
}: NewsSchedulePanelProps) {
  if (!canPublish || article.status === 'ARCHIVED' || article.status === 'IN_REVIEW' || article.status === 'DRAFT') {
    return article.status === 'IN_REVIEW' || article.status === 'DRAFT' ? (
      <p className="text-xs text-zinc-500">
        Die Veröffentlichung kann erst nach der Freigabe geplant oder gestartet werden.
      </p>
    ) : null;
  }

  const canPlan = article.status === 'APPROVED' || article.status === 'SCHEDULED';

  return (
    <div className="space-y-4">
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
            <p className="text-xs text-zinc-500">Deutsche Ortszeit (Europe/Berlin).</p>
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
              Sofort veröffentlichen mit optionalem Ende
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
              className="rounded-lg border border-emerald-500/40 px-3 py-2 text-sm font-medium text-emerald-200 transition-colors hover:bg-emerald-500/10"
            >
              Jetzt veröffentlichen
            </button>
          </form>
        </div>
      ) : (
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
    </div>
  );
}
