import type { Metadata } from 'next';
import { connection } from 'next/server';
import { redirect } from 'next/navigation';
import { getServerAuthSession } from '@/lib/server-auth';
import { listNotifications } from '@/lib/notifications/service';
import NotificationsCenter from '@/components/notifications/NotificationsCenter';
import { getLocaleFromParams, createServerI18n } from '@/i18n/server';

type PageProps = { params: Promise<{ locale: string }> };

export const instant = false;

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await getLocaleFromParams(params);
  const { t } = createServerI18n(locale);
  return {
    title: t('notifications.title'),
    robots: { index: false, follow: false },
  };
}

export default async function AccountNotificationsPage({ params }: PageProps) {
  await connection();
  const locale = await getLocaleFromParams(params);
  const session = await getServerAuthSession();
  if (!session?.user) {
    redirect(`/${locale}/auth/login?callbackUrl=/${locale}/account/notifications`);
  }

  const result = await listNotifications({ userId: session.user.id, locale });
  return (
    <NotificationsCenter
      initialItems={result.items}
      initialNextCursor={result.nextCursor}
      initialUnreadCount={result.unreadCount}
      initialTotal={result.total}
      referenceTime={Temporal.Now.instant().toString()}
    />
  );
}
