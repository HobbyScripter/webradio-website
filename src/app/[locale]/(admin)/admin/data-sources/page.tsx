import type { Metadata } from 'next';
import { connection } from 'next/server';
import AdminDataSources from '@/components/radio-stations/AdminDataSources';
import { DataSourceService } from '@/lib/radio-stations/datasource-service';
import { requireAdminSession } from '@/lib/server-auth';
import { getEffectivePermissions } from '@/lib/permission-service';
import { hasPermissionKey } from '@/lib/permissions';
import { createServerI18n, getLocaleFromParams } from '@/i18n/server';

type PageProps = { params: Promise<{ locale: string }> };

export const instant = false;

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await getLocaleFromParams(params);
  const { t } = createServerI18n(locale);
  return { title: t('radioStation.admin.sourcesTitle'), robots: { index: false, follow: false } };
}

export default async function AdminDataSourcesPage({ params }: PageProps) {
  await connection();
  const admin = await requireAdminSession('analytics.view');
  const effective = await getEffectivePermissions(admin);
  // The API requires system.settings.manage for POST/PATCH. Only show the form
  // when the actor holds it; the server check stays authoritative.
  const canManage = hasPermissionKey(effective, 'system.settings.manage');
  const locale = await getLocaleFromParams(params);
  const { t } = createServerI18n(locale);

  const sources = await DataSourceService.getSources();

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-white">{t('radioStation.admin.sourcesTitle')}</h1>
        <p className="mt-1 text-sm text-zinc-400">{t('radioStation.admin.sourcesIntro')}</p>
      </header>
      <AdminDataSources initialSources={sources} canManage={canManage} />
    </div>
  );
}
