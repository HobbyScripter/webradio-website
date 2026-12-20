import { requireAdminSession } from '@/lib/server-auth';
import {
  getNotificationAdminStats,
  NOTIFICATION_TEMPLATE_LIST,
} from '@/lib/notifications/service';
import {
  NOTIFICATION_CATEGORY_LABEL_KEYS,
  NOTIFICATION_PRIORITY_LABEL_KEYS,
} from '@/lib/notifications/catalog';
import { createServerI18n } from '@/i18n/server';
import { DEFAULT_LOCALE } from '@/i18n/config';
import { sendSystemNotificationAction } from '@/app/[locale]/(admin)/admin/actions';
import { BellIcon } from '@/components/ui/icons';

export const instant = false;

export const metadata = {
  title: 'Benachrichtigungen',
};

export default async function AdminNotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; recipients?: string; created?: string; error?: string }>;
}) {
  await requireAdminSession('system.notifications.manage');
  const query = await searchParams;
  const [stats] = await Promise.all([getNotificationAdminStats()]);
  const { t } = createServerI18n(DEFAULT_LOCALE);
  const sent = query.sent === '1';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-white">
          <BellIcon className="h-6 w-6" />
          Benachrichtigungen
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-zinc-400">
          Zentrale Systemmitteilungen versenden und den Zustellstatus überwachen. Benutzer-Postfächer
          bleiben privat; hier werden nur anonyme Summen angezeigt.
        </p>
      </div>

      {sent ? (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200"
        >
          Mitteilung verarbeitet: {query.recipients ?? '0'} Empfänger, {query.created ?? '0'} neu
          zugestellt. Bereits vorhandene Einträge wurden über den Deduplizierungsschlüssel nicht
          erneut angelegt.
        </div>
      ) : null}
      {query.error ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
        >
          {query.error}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Einträge gesamt', value: stats.total },
          { label: 'Ungelesen', value: stats.unread },
          { label: 'Archiviert', value: stats.archived },
          { label: 'Pflichtmitteilungen', value: stats.mandatory },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4"
          >
            <div className="text-2xl font-bold text-white">{card.value}</div>
            <div className="mt-1 text-xs text-zinc-500">{card.label}</div>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5">
        <h2 className="text-lg font-semibold text-white">Systemmitteilung senden</h2>
        <p className="mt-1 text-sm text-zinc-400">
          Die Mitteilung wird über den zentralen Dienst zugestellt. Empfänger ohne aktivierten
          In-App-Kanal oder mit deaktivierter Kategorie erhalten sie nicht. Pflicht- und
          Sicherheitsmeldungen bleiben davon getrennt.
        </p>
        <form action={sendSystemNotificationAction} className="mt-5 space-y-4">
          <div>
            <label htmlFor="notification-message" className="block text-sm font-medium text-zinc-200">
              Nachricht
            </label>
            <textarea
              id="notification-message"
              name="message"
              required
              minLength={3}
              maxLength={2000}
              rows={4}
              className="mt-1 w-full rounded-xl border border-white/10 bg-[#07070a] px-3 py-2 text-sm text-white placeholder:text-zinc-600 focus:border-violet-400/60 focus:outline-none focus:ring-2 focus:ring-violet-500/20"
              placeholder="Kurze, klare Mitteilung ohne Passwörter, Tokens oder persönliche Daten."
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="notification-audience" className="block text-sm font-medium text-zinc-200">
                Empfänger
              </label>
              <select
                id="notification-audience"
                name="audience"
                defaultValue="ALL"
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#07070a] px-3 py-2 text-sm text-white focus:border-violet-400/60 focus:outline-none"
              >
                <option value="ALL">Alle aktiven Benutzer</option>
                <option value="ROLE:USER">Rolle: Benutzer</option>
                <option value="ROLE:DEVELOPER">Rolle: Entwickler</option>
                <option value="ROLE:ADMIN">Rolle: Administratoren</option>
                <option value="ROLE:SYSTEM_ADMIN">Rolle: Systemadministratoren</option>
              </select>
            </div>
            <div>
              <label htmlFor="notification-priority" className="block text-sm font-medium text-zinc-200">
                Priorität
              </label>
              <select
                id="notification-priority"
                name="priority"
                defaultValue="INFO"
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#07070a] px-3 py-2 text-sm text-white focus:border-violet-400/60 focus:outline-none"
              >
                <option value="INFO">Info</option>
                <option value="SUCCESS">Erfolg</option>
                <option value="WARNING">Warnung</option>
                <option value="CRITICAL">Kritisch</option>
              </select>
            </div>
            <div>
              <label htmlFor="notification-link" className="block text-sm font-medium text-zinc-200">
                Interner Link (optional)
              </label>
              <input
                id="notification-link"
                name="linkPath"
                type="text"
                maxLength={500}
                placeholder="/news oder /account"
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#07070a] px-3 py-2 text-sm text-white placeholder:text-zinc-600 focus:border-violet-400/60 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="notification-dedupe" className="block text-sm font-medium text-zinc-200">
                Deduplizierungsschlüssel (optional)
              </label>
              <input
                id="notification-dedupe"
                name="dedupeKey"
                type="text"
                maxLength={250}
                placeholder="z. B. wartung-2026-12"
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#07070a] px-3 py-2 text-sm text-white placeholder:text-zinc-600 focus:border-violet-400/60 focus:outline-none"
              />
            </div>
          </div>
          <button
            type="submit"
            className="rounded-xl bg-violet-500 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-violet-400"
          >
            Mitteilung senden
          </button>
        </form>
      </div>

      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5">
        <h2 className="text-lg font-semibold text-white">Zustellstatus nach Kanal</h2>
        <div className="mt-3 space-y-2 text-sm">
          {Object.keys(stats.deliveries).length === 0 ? (
            <p className="text-zinc-500">Noch keine Zustellungen vorhanden.</p>
          ) : (
            Object.entries(stats.deliveries).map(([channel, statuses]) => (
              <div key={channel} className="flex flex-wrap items-center gap-2">
                <span className="w-24 font-medium text-zinc-200">{channel}</span>
                {Object.entries(statuses).map(([status, count]) => (
                  <span
                    key={status}
                    className="rounded-md bg-zinc-800 px-2 py-0.5 font-mono text-xs text-zinc-300"
                  >
                    {status}: {count}
                  </span>
                ))}
              </div>
            ))
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5">
        <h2 className="text-lg font-semibold text-white">Vorlagenkatalog</h2>
        <p className="mt-1 text-sm text-zinc-400">
          Alle Module verwenden diese zentralen Vorlagen. Texte werden in der Sprache des Lesers
          gerendert.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="border-b border-zinc-800 text-xs uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="py-2 pr-3">Vorlage</th>
                <th className="py-2 pr-3">Kategorie</th>
                <th className="py-2 pr-3">Priorität</th>
                <th className="py-2">Pflicht</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {NOTIFICATION_TEMPLATE_LIST.map((template) => (
                <tr key={template.key}>
                  <td className="py-2 pr-3 font-mono text-xs text-zinc-300">{template.key}</td>
                  <td className="py-2 pr-3 text-zinc-400">
                    {t(NOTIFICATION_CATEGORY_LABEL_KEYS[template.category])}
                  </td>
                  <td className="py-2 pr-3 text-zinc-400">
                    {t(NOTIFICATION_PRIORITY_LABEL_KEYS[template.priority])}
                  </td>
                  <td className="py-2 text-zinc-400">{template.mandatory ? 'Ja' : 'Nein'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
