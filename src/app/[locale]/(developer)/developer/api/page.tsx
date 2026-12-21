import Link from '@/i18n/navigation';
import { requireDeveloperOrSystemAdminSession } from '@/lib/server-auth';
import { CpuIcon, BookIcon } from '@/components/ui/icons';

export const instant = false;

type EndpointInfo = {
  method: string;
  path: string;
  auth: string;
  description: string;
};

const DEVELOPER_ENDPOINTS: readonly EndpointInfo[] = [
  {
    method: 'GET',
    path: '/api/developer/status',
    auth: 'DEVELOPER / SYSTEM_ADMIN · developer.view',
    description: 'Gibt den aktuellen Entwickler-Sitzungsstatus zurück.',
  },
  {
    method: 'GET / POST / PUT / DELETE',
    path: '/api/developer/profile',
    auth: 'DEVELOPER / SYSTEM_ADMIN · developer.view / developer.manage',
    description: 'Liest, erstellt, aktualisiert oder löscht das eigene Entwicklerprofil.',
  },
  {
    method: 'GET',
    path: '/api/developer/plugins',
    auth: 'DEVELOPER / SYSTEM_ADMIN · developer.view',
    description: 'Listet die eigenen Plugins des angemeldeten Entwicklers.',
  },
  {
    method: 'GET / PUT / DELETE',
    path: '/api/developer/plugins/[id]',
    auth: 'DEVELOPER / SYSTEM_ADMIN · Eigentümerprüfung',
    description: 'Detailzugriff und Verwaltung eines eigenen Plugins.',
  },
  {
    method: 'GET',
    path: '/api/developer/themes',
    auth: 'DEVELOPER / SYSTEM_ADMIN · developer.view',
    description: 'Listet die eigenen Themes des angemeldeten Entwicklers.',
  },
  {
    method: 'GET / PUT / DELETE',
    path: '/api/developer/themes/[id]',
    auth: 'DEVELOPER / SYSTEM_ADMIN · Eigentümerprüfung',
    description: 'Detailzugriff und Verwaltung eines eigenen Themes.',
  },
  {
    method: 'GET',
    path: '/api/developer/github/releases?url=…',
    auth: 'DEVELOPER / SYSTEM_ADMIN · developer.view',
    description: 'Liest Releases eines GitHub-Repositories (schreibgeschützt, mit Rate-Limit).',
  },
  {
    method: 'GET',
    path: '/api/health',
    auth: 'Öffentlich',
    description: 'Liveness-Check der Anwendung ohne vertrauliche Daten.',
  },
  {
    method: 'GET',
    path: '/api/ready',
    auth: 'Öffentlich',
    description: 'Readiness-Check inklusive Datenbank-Probe (`SELECT 1`).',
  },
];

export default async function DeveloperApiPage() {
  await requireDeveloperOrSystemAdminSession();

  return (
    <div className="space-y-8">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-white">
          <CpuIcon className="h-6 w-6 text-violet-400" />
          API
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Übersicht der tatsächlich verfügbaren Entwickler- und Systemendpunkte.
        </p>
      </div>

      <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
        <h2 className="mb-4 text-sm font-semibold text-zinc-300">Verfügbare Endpunkte</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead>
              <tr className="border-b border-zinc-800 text-xs uppercase tracking-wide text-zinc-500">
                <th className="py-2 pr-3 font-medium">Methode</th>
                <th className="py-2 pr-3 font-medium">Pfad</th>
                <th className="py-2 pr-3 font-medium">Berechtigung</th>
                <th className="py-2 font-medium">Beschreibung</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {DEVELOPER_ENDPOINTS.map((endpoint) => (
                <tr key={endpoint.path}>
                  <td className="py-2.5 pr-3 font-mono text-xs text-violet-300">
                    {endpoint.method}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-xs text-zinc-200">{endpoint.path}</td>
                  <td className="py-2.5 pr-3 text-xs text-zinc-400">{endpoint.auth}</td>
                  <td className="py-2.5 text-xs text-zinc-400">{endpoint.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
        <h2 className="mb-2 text-sm font-semibold text-zinc-300">Dokumentation & Hinweise</h2>
        <p className="text-sm text-zinc-400">
          Die Endpunkte nutzen die aktive Browser-Sitzung inklusive Same-Origin-Schutz für
          schreibende Anfragen. API-Keys für externe Clients sind derzeit nicht vorgesehen.
        </p>
        <div className="mt-4">
          <Link
            href="/docs#website-katalog"
            className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-violet-500"
          >
            <BookIcon className="h-4 w-4" />
            Zur Katalog-Dokumentation
          </Link>
        </div>
      </section>
    </div>
  );
}
