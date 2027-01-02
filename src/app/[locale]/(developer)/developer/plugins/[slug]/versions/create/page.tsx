import Link from '@/i18n/navigation';
import { notFound, redirect } from 'next/navigation';
import { requireDeveloperSession } from '@/lib/server-auth';
import { db } from '@/lib/db';
import VersionForm from '@/components/dashboard/VersionForm';
import CatalogStatusBadge from '@/components/dashboard/CatalogStatusBadge';
import { ArrowLeftIcon } from '@/components/ui/icons';
import { createPluginVersionAction } from '@/app/[locale]/(developer)/developer/actions';

// Session-guarded page: renders on demand instead of being prerendered.
export const instant = false;

export default async function CreatePluginVersionPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const user = await requireDeveloperSession('developer.manage');

  const profile = await db.orm.public.DeveloperProfile.where({ userId: user.id }).first();
  if (!profile) {
    redirect('/developer/profile/create');
  }

  const plugin = await db.orm.public.Plugin.where({
    slug,
    developerId: profile.id,
  }).first();

  if (!plugin) {
    notFound();
  }

  const backHref = `/developer/plugins/${plugin.slug}`;

  return (
    <div className="space-y-6">
      <Link
        href={backHref}
        className="inline-flex items-center gap-2 text-sm font-medium text-zinc-400 transition-colors hover:text-white"
      >
        <ArrowLeftIcon className="h-4 w-4" />
        Zurück zum Plugin
      </Link>

      <div className="max-w-2xl">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight text-white">Neue Plugin-Version</h1>
          <CatalogStatusBadge status={plugin.status} />
        </div>
        <p className="mt-1 text-sm text-zinc-400">
          Version für <span className="font-medium text-zinc-200">{plugin.name}</span>. Nach dem
          Speichern kannst du das Plugin zur Moderation einreichen.
        </p>

        <VersionForm
          action={createPluginVersionAction}
          kindLabel="Plugin"
          entryId={plugin.id}
          slug={plugin.slug}
          cancelHref={backHref}
          error={query.error ?? null}
          repositoryUrl={plugin.repositoryUrl}
        />
      </div>
    </div>
  );
}
