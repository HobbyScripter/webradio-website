import type { Metadata } from 'next';
import { connection } from 'next/server';
import { redirect } from 'next/navigation';
import { getServerAuthSession } from '@/lib/server-auth';
import { getNotificationPreferences } from '@/lib/notifications/service';
import NotificationPreferencesForm from '@/components/notifications/NotificationPreferencesForm';
import { getLocaleFromParams, createServerI18n } from '@/i18n/server';

type PageProps = { params: Promise<{ locale: string }> };

export const instant = false;

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await getLocaleFromParams(params);
  const { t } = createServerI18n(locale);
  return {
    title: t('notifications.settingsTitle'),
    robots: { index: false, follow: false },
  };
}

export default async function AccountNotificationSettingsPage({ params }: PageProps) {
  await connection();
  const locale = await getLocaleFromParams(params);
  const session = await getServerAuthSession();
  if (!session?.user) {
    redirect(`/${locale}/auth/login?callbackUrl=/${locale}/account/notifications/settings`);
  }

  const preferences = await getNotificationPreferences(session.user.id, locale);
  return <NotificationPreferencesForm initialPreferences={preferences} />;
}
