import { requireSystemAdminSession } from '@/lib/server-auth';
import { db } from '@/lib/db';
import { countAllActiveWebSessions } from '@/lib/account-sessions';
import { ServerIcon, DatabaseIcon, CheckIcon, AlertIcon } from '@/components/ui/icons';

export const instant = false;

/**
 * Infrastructure status page (read-only).
 *
 * Probes PostgreSQL live with `SELECT 1 AS ok` and shows aggregate entity
 * counts plus non-secret runtime details. Errors never expose hostnames,
 * credentials, or driver stack traces.
 */
type InfrastructureCounts = {
  users: number;
  sessions: number;
  auditLogs: number;
  rateLimitBuckets: number;
  plugins: number;
  themes: number;
  news: number;
};

async function probeInfrastructure(): Promise<{
  dbReachable: boolean;
  dbLatencyMs: number | null;
  counts: InfrastructureCounts | null;
}> {
  try {
    const start = performance.now();
    const ping = db.raw.sql`SELECT 1 AS ok`.returnsRow({ ok: 'pg/int4@1' }).build();
    await db.query(ping);
    const dbLatencyMs = Math.round(performance.now() - start);

    const [users, activeSessions, auditLogs, rateLimitBuckets, plugins, themes, news] =
      await Promise.all([
        db.orm.public.User.all(),
        countAllActiveWebSessions(),
        db.orm.public.AuditLog.all(),
        db.orm.public.RateLimitBucket.all(),
        db.orm.public.Plugin.all(),
        db.orm.public.Theme.all(),
        db.orm.public.News.all(),
      ]);

    return {
      dbReachable: true,
      dbLatencyMs,
      counts: {
        users: users.length,
        sessions: activeSessions,
        auditLogs: auditLogs.length,
        rateLimitBuckets: rateLimitBuckets.length,
        plugins: plugins.length,
        themes: themes.length,
        news: news.length,
      },
    };
  } catch {
    return { dbReachable: false, dbLatencyMs: null, counts: null };
  }
}

export default async function SystemAdminInfrastructurePage() {
  await requireSystemAdminSession('system.settings.manage');

  const { dbReachable, dbLatencyMs, counts } = await probeInfrastructure();

  const isVercel = Boolean(process.env['VERCEL']);
  const dbProvider = process.env['DATABASE_PROVIDER'] === 'self-hosted' ? 'self-hosted' : 'prisma';

  return (
    <div className="space-y-8">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-white">
          <ServerIcon className="h-6 w-6 text-red-400" />
          Infrastruktur
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Live-Status der Datenbank und Laufzeitumgebung (ohne Verbindungsdaten oder Secrets).
        </p>
      </div>

      <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
        <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-zinc-300">
          <DatabaseIcon className="h-4 w-4 text-red-400" />
          Datenbank-Probe
        </h2>
        {dbReachable ? (
          <div className="flex flex-wrap items-center gap-3 text-sm text-emerald-300">
            <CheckIcon className="h-4 w-4 shrink-0" />
            <span>PostgreSQL ist verbunden und erreichbar.</span>
            {dbLatencyMs !== null ? (
              <span className="rounded bg-zinc-800 px-2 py-0.5 text-xs text-zinc-300">
                Latenz: {dbLatencyMs} ms
              </span>
            ) : null}
          </div>
        ) : (
          <div role="alert" className="flex items-center gap-2 text-sm text-rose-300">
            <AlertIcon className="h-4 w-4 shrink-0" />
            <span>
              Datenbankabfrage fehlgeschlagen. Fehlerdetails werden aus Sicherheitsgründen nicht
              angezeigt.
            </span>
          </div>
        )}
      </section>

      {counts ? (
        <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
          <h2 className="mb-4 text-sm font-semibold text-zinc-300">Tabellenbestand</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
              <div className="text-xs text-zinc-500">Benutzerkonten</div>
              <div className="mt-1 text-xl font-bold text-white">{counts.users}</div>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
              <div className="text-xs text-zinc-500">Aktive Sitzungen</div>
              <div className="mt-1 text-xl font-bold text-white">{counts.sessions}</div>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
              <div className="text-xs text-zinc-500">Audit-Einträge</div>
              <div className="mt-1 text-xl font-bold text-white">{counts.auditLogs}</div>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
              <div className="text-xs text-zinc-500">Rate-Limit-Buckets</div>
              <div className="mt-1 text-xl font-bold text-white">{counts.rateLimitBuckets}</div>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
              <div className="text-xs text-zinc-500">Plugins</div>
              <div className="mt-1 text-xl font-bold text-white">{counts.plugins}</div>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
              <div className="text-xs text-zinc-500">Themes</div>
              <div className="mt-1 text-xl font-bold text-white">{counts.themes}</div>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
              <div className="text-xs text-zinc-500">News-Artikel</div>
              <div className="mt-1 text-xl font-bold text-white">{counts.news}</div>
            </div>
          </div>
        </section>
      ) : null}

      <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
        <h2 className="mb-4 text-sm font-semibold text-zinc-300">Laufzeitumgebung</h2>
        <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
            <dt className="text-xs text-zinc-500">Node.js</dt>
            <dd className="mt-1 font-mono text-zinc-200">{process.version}</dd>
          </div>
          <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
            <dt className="text-xs text-zinc-500">Plattform / Architektur</dt>
            <dd className="mt-1 font-mono text-zinc-200">
              {process.platform} / {process.arch}
            </dd>
          </div>
          <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
            <dt className="text-xs text-zinc-500">Betriebsmodus</dt>
            <dd className="mt-1 font-mono text-zinc-200">
              {isVercel ? 'Vercel' : 'Self-Hosted'} ({dbProvider})
            </dd>
          </div>
        </dl>
        <p className="mt-4 text-xs text-zinc-500">
          Externe Dienste (Mail, Storage, GitHub-Webhook-Zustellung) werden hier nicht aktiv
          kontaktiert; ein Konfigurationsstatus steht unter „Konfiguration“ bereit.
        </p>
      </section>
    </div>
  );
}
