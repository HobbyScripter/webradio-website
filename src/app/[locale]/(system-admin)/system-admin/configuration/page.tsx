import { requireSystemAdminSession } from '@/lib/server-auth';
import { SettingsIcon, CheckIcon, AlertIcon } from '@/components/ui/icons';

export const instant = false;

type ConfigFlagRow = {
  label: string;
  key: string;
  active: boolean;
  note: string;
};

/**
 * System configuration overview (read-only).
 *
 * Only non-secret boolean states and mode indicators are shown — never actual
 * environment variable values, credentials, tokens, or connection strings.
 */
export default async function SystemAdminConfigurationPage() {
  await requireSystemAdminSession('system.settings.manage');

  const nodeEnv = process.env['NODE_ENV'] ?? 'unknown';
  const dbProvider = process.env['DATABASE_PROVIDER'] === 'self-hosted' ? 'self-hosted' : 'prisma';
  const isVercel = Boolean(process.env['VERCEL']);

  const flags: ConfigFlagRow[] = [
    {
      label: 'Registrierung aktiviert',
      key: 'REGISTRATION_ENABLED',
      active: process.env['REGISTRATION_ENABLED'] !== 'false',
      note: 'Steuert, ob neue Benutzerkonten erstellt werden können.',
    },
    {
      label: 'Kontaktformular aktiviert',
      key: 'CONTACT_FORM_ENABLED',
      active: process.env['CONTACT_FORM_ENABLED'] === 'true',
      note: 'Nur zusammen mit aktivem E-Mail-Versand nutzbar.',
    },
    {
      label: 'E-Mail-Versand aktiviert',
      key: 'EMAIL_DELIVERY_ENABLED',
      active: process.env['EMAIL_DELIVERY_ENABLED'] === 'true',
      note: 'Schalter für transaktionale E-Mails (Standard: pausiert).',
    },
    {
      label: 'Proxy-Header vertrauen',
      key: 'TRUST_PROXY',
      active: process.env['TRUST_PROXY'] === '1' || isVercel,
      note: 'Auf Vercel automatisch aktiv.',
    },
    {
      label: 'Übersetzungs-Mock erlaubt',
      key: 'TRANSLATION_ALLOW_MOCK',
      active: process.env['TRANSLATION_ALLOW_MOCK'] === 'true',
      note: 'Nur für lokale Tests; in Produktion deaktiviert lassen.',
    },
  ];

  const integrations: ConfigFlagRow[] = [
    {
      label: 'Öffentliche Basis-URL',
      key: 'NEXT_PUBLIC_SITE_URL',
      active: Boolean(process.env['NEXT_PUBLIC_SITE_URL']),
      note: 'Für Kanonische URLs, Open Graph und Sitemap.',
    },
    {
      label: 'Cron-Authentifizierung',
      key: 'CRON_SECRET',
      active: Boolean(process.env['CRON_SECRET']),
      note: 'Schützt geplante Maintenance-/Sync-Endpunkte.',
    },
    {
      label: 'Resend E-Mail-API',
      key: 'RESEND_API_KEY',
      active: Boolean(process.env['RESEND_API_KEY']),
      note: 'Bevorzugter Provider für transaktionale E-Mails.',
    },
    {
      label: 'SMTP-Server',
      key: 'EMAIL_SERVER_HOST',
      active: Boolean(process.env['EMAIL_SERVER_HOST']),
      note: 'Alternative zu Resend (z. B. Self-Hosting).',
    },
    {
      label: 'Objektspeicher (Bucket)',
      key: 'STORAGE_BUCKET',
      active: Boolean(process.env['STORAGE_BUCKET']),
      note: 'Speicherziel für Medien-Uploads.',
    },
    {
      label: 'GitHub App',
      key: 'GITHUB_APP_ID',
      active: Boolean(process.env['GITHUB_APP_ID']),
      note: 'Integration für Releases und Analytics.',
    },
    {
      label: 'DeepL Übersetzungs-API',
      key: 'DEEPL_API_KEY',
      active: Boolean(process.env['DEEPL_API_KEY']),
      note: 'Optionale maschinelle Übersetzung.',
    },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-white">
          <SettingsIcon className="h-6 w-6 text-red-400" />
          Konfiguration
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Schreibgeschützte Übersicht der Laufzeit-Schalter und Integrationsbereitschaft. Es werden
          keine Geheimnisse, Schlüssel oder Verbindungswerte angezeigt.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-red-900/50 bg-red-950/20 p-5">
          <div className="text-xs font-medium uppercase text-zinc-400">Laufzeitumgebung</div>
          <div className="mt-1 text-lg font-bold text-white">{nodeEnv}</div>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
          <div className="text-xs font-medium uppercase text-zinc-400">Datenbankmodus</div>
          <div className="mt-1 text-lg font-bold text-white">{dbProvider}</div>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
          <div className="text-xs font-medium uppercase text-zinc-400">Hosting-Plattform</div>
          <div className="mt-1 text-lg font-bold text-white">
            {isVercel ? 'Vercel' : 'Self-Hosted / Lokal'}
          </div>
        </div>
      </div>

      <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
        <h2 className="mb-4 text-sm font-semibold text-zinc-300">Betriebsschalter</h2>
        <ul className="divide-y divide-zinc-800/80 text-sm">
          {flags.map((item) => (
            <li key={item.key} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <div className="font-medium text-zinc-200">{item.label}</div>
                <div className="text-xs text-zinc-500">
                  <code className="rounded bg-zinc-800 px-1 py-0.5 text-[11px]">{item.key}</code>{' '}
                  — {item.note}
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold ${
                  item.active
                    ? 'bg-emerald-500/10 text-emerald-300'
                    : 'bg-zinc-800 text-zinc-400'
                }`}
              >
                {item.active ? (
                  <CheckIcon className="h-3.5 w-3.5" />
                ) : (
                  <AlertIcon className="h-3.5 w-3.5" />
                )}
                {item.active ? 'Aktiv' : 'Deaktiviert'}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
        <h2 className="mb-4 text-sm font-semibold text-zinc-300">Integrationen (nur Status)</h2>
        <ul className="divide-y divide-zinc-800/80 text-sm">
          {integrations.map((item) => (
            <li key={item.key} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <div className="font-medium text-zinc-200">{item.label}</div>
                <div className="text-xs text-zinc-500">
                  <code className="rounded bg-zinc-800 px-1 py-0.5 text-[11px]">{item.key}</code>{' '}
                  — {item.note}
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold ${
                  item.active
                    ? 'bg-emerald-500/10 text-emerald-300'
                    : 'bg-amber-500/10 text-amber-300'
                }`}
              >
                {item.active ? (
                  <CheckIcon className="h-3.5 w-3.5" />
                ) : (
                  <AlertIcon className="h-3.5 w-3.5" />
                )}
                {item.active ? 'Konfiguriert' : 'Nicht konfiguriert'}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
        <h2 className="mb-2 text-sm font-semibold text-zinc-300">Hinweis zu Änderungen</h2>
        <p className="text-sm text-zinc-400">
          Dynamisch bearbeitbare Systemeinstellungen in der Datenbank sind noch nicht vorhanden.
          Umgebungsvariablen werden ausschließlich über die Hosting-Plattform (z. B. Vercel) oder
          die Server-Konfiguration geändert.
        </p>
      </section>
    </div>
  );
}
