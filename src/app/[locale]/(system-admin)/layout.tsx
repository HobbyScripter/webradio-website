import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getServerAuthSession } from '@/lib/server-auth';
import Header from '@/components/public/Header';
import Footer from '@/components/public/Footer';
import DashboardNav, { type DashboardNavItem } from '@/components/dashboard/DashboardNav';
import DashboardBreadcrumbs from '@/components/dashboard/DashboardBreadcrumbs';
import AccessDenied from '@/components/dashboard/AccessDenied';
import LanguageSelector from '@/components/i18n/LanguageSelector';
import { DEFAULT_LOCALE, parseLocale } from '@/i18n/config';
import { createServerI18n } from '@/i18n/server';
import {
  ShieldIcon,
  BookIcon,
  HomeIcon,
  UserIcon,
  LockIcon,
  ServerIcon,
  SettingsIcon,
  AlertIcon,
} from '@/components/ui/icons';

type LayoutProps = {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({ params }: LayoutProps): Promise<Metadata> {
  const locale = parseLocale((await params).locale) ?? DEFAULT_LOCALE;
  const { t } = createServerI18n(locale);

  return {
    title: t('meta.systemAdminTitle'),
    robots: { index: false, follow: false },
  };
}

// The layout checks the session and role on every request, so these routes have
// no static shell and are allowed to block on that lookup.
export const instant = false;

export default async function SystemAdminLayout({ children, params }: LayoutProps) {
  const locale = parseLocale((await params).locale) ?? DEFAULT_LOCALE;
  const { t } = createServerI18n(locale);

  const session = await getServerAuthSession();

  if (!session?.user) {
    redirect(`/${locale}/auth/login?callbackUrl=/${locale}/system-admin`);
  }

  if (session.user.role !== 'SYSTEM_ADMIN') {
    return (
      <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
        <Header locale={locale} />
        <main id="main-content" className="flex-1">
          <AccessDenied
            area={t('account.navSystemAdmin')}
            requiredRole={t('roles.SYSTEM_ADMIN')}
          />
        </main>
        <Footer locale={locale} />
      </div>
    );
  }

  // Systemadmin-only navigation with dedicated system functions
  const systemAdminNavItems: DashboardNavItem[] = [
    {
      label: t('systemAdmin.navOverview'),
      href: '/system-admin',
      icon: <HomeIcon className="h-5 w-5" />,
      exact: true,
    },
    {
      label: t('systemAdmin.navRoles'),
      href: '/system-admin/roles',
      icon: <ShieldIcon className="h-5 w-5" />,
    },
    {
      label: t('systemAdmin.navPermissions'),
      href: '/system-admin/permissions',
      icon: <LockIcon className="h-5 w-5" />,
    },
    {
      label: t('systemAdmin.navSecurity'),
      href: '/system-admin/security',
      icon: <AlertIcon className="h-5 w-5" />,
    },
    {
      label: t('systemAdmin.navAudit'),
      href: '/system-admin/audit',
      icon: <BookIcon className="h-5 w-5" />,
    },
    {
      label: t('systemAdmin.navConfiguration'),
      href: '/system-admin/configuration',
      icon: <SettingsIcon className="h-5 w-5" />,
    },
    {
      label: t('systemAdmin.navInfrastructure'),
      href: '/system-admin/infrastructure',
      icon: <ServerIcon className="h-5 w-5" />,
    },
    {
      label: t('systemAdmin.navAdmin'),
      href: '/admin',
      icon: <UserIcon className="h-5 w-5" />,
    },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <Header locale={locale} />

      <div className="border-b border-red-950/60 bg-red-950/30">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <span className="rounded-md border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-xs font-semibold text-red-400">
              {t('account.navSystemAdmin')}
            </span>
            <span className="text-xs text-red-300">{t('systemAdmin.protectedArea')}</span>
          </div>
          <div className="flex items-center gap-2">
            <AlertIcon className="h-4 w-4 text-red-300" aria-hidden="true" />
            <span className="text-xs text-red-400">{t('systemAdmin.criticalOperations')}</span>
          </div>
        </div>
      </div>

      <main id="main-content" className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <DashboardBreadcrumbs rootLabel={t('account.navSystemAdmin')} rootHref="/system-admin" />
        <div className="flex flex-col gap-8 lg:flex-row">
          <DashboardNav
            items={systemAdminNavItems}
            ariaLabel={t('account.navSystemAdmin')}
            heading={t('account.navSystemAdmin')}
            mobileLabel={t('admin.navMenuLabel')}
            tone="red"
            footer={<LanguageSelector variant="footer" />}
          />
          <div className="min-w-0 flex-1">{children}</div>
        </div>
      </main>
      <Footer locale={locale} />
    </div>
  );
}
