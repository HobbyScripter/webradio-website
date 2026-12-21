import packageJson from '../../../../../../package.json';
import { requireDeveloperOrSystemAdminSession } from '@/lib/server-auth';
import { InfoIcon } from '@/components/ui/icons';

export const instant = false;

/**
 * Safe runtime and dependency versions for developers.
 * Never exposes environment variables, secrets, connection strings, or paths.
 */
export default async function DeveloperSystemInfoPage() {
  await requireDeveloperOrSystemAdminSession();

  const deps = packageJson.dependencies;
  const infoRows = [
    { label: 'Anwendungsversion', value: packageJson.version },
    { label: 'Node.js Laufzeit', value: process.version },
    { label: 'Next.js', value: deps.next },
    { label: 'React', value: deps.react },
    { label: 'Prisma ORM', value: deps['@prisma/orm-postgres'] },
    { label: 'NextAuth', value: deps['next-auth'] },
    { label: 'Zod', value: deps.zod },
    { label: 'Plattform / Architektur', value: `${process.platform} / ${process.arch}` },
    { label: 'Betriebsmodus', value: process.env['NODE_ENV'] ?? 'unknown' },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-white">
          <InfoIcon className="h-6 w-6 text-violet-400" />
          System-Info
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Laufzeit- und Framework-Versionen der WebRadio-Plattform (ohne Secrets oder
          Umgebungswerte).
        </p>
      </div>

      <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
        <h2 className="mb-4 text-sm font-semibold text-zinc-300">Versionen & Umgebung</h2>
        <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {infoRows.map((row) => (
            <div key={row.label} className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
              <dt className="text-xs text-zinc-500">{row.label}</dt>
              <dd className="mt-1 font-mono text-zinc-200">{row.value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
