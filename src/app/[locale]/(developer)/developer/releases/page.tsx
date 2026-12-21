import Link from '@/i18n/navigation';
import { requireDeveloperOrSystemAdminSession } from '@/lib/server-auth';
import { db } from '@/lib/db';
import { formatDate } from '@/lib/format';
import { TagIcon } from '@/components/ui/icons';

export const instant = false;

export default async function DeveloperReleasesPage() {
  await requireDeveloperOrSystemAdminSession();

  const releases = await db.orm.public.Release.orderBy((r) => r.releaseDate.desc())
    .limit(20)
    .all();

  return (
    <div className="space-y-8">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-white">
          <TagIcon className="h-6 w-6 text-violet-400" />
          Releases
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Gespeicherte WebRadio-Releases und Versionsinformationen (schreibgeschützt).
        </p>
      </div>

      <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
        <h2 className="mb-4 text-sm font-semibold text-zinc-300">
          Neueste Releases ({releases.length})
        </h2>
        {releases.length === 0 ? (
          <p className="text-sm text-zinc-400">
            Es sind derzeit keine Releases in der Datenbank hinterlegt.
          </p>
        ) : (
          <ul className="divide-y divide-zinc-800 text-sm">
            {releases.map((release) => (
              <li
                key={release.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-violet-300">
                      v{release.version}
                    </span>
                    <span className="font-medium text-zinc-100">{release.title}</span>
                    {release.isLatest ? (
                      <span className="rounded bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-violet-300">
                        Aktuell
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-zinc-500">
                    {release.description}
                  </p>
                </div>
                <span className="whitespace-nowrap text-xs text-zinc-500">
                  {formatDate(release.releaseDate) ?? '—'}
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4">
          <Link
            href="/releases"
            className="text-xs font-medium text-violet-400 hover:text-violet-300"
          >
            Öffentliche Release-Übersicht öffnen →
          </Link>
        </div>
      </section>
    </div>
  );
}
