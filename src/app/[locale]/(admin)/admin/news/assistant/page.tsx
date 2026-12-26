import type { Metadata } from 'next';
import { requirePermissionSession } from '@/lib/server-auth';
import { listActiveNewsCategories } from '@/lib/news/categories';
import NewsAssistantForm from '@/components/news-assistant/NewsAssistantForm';
import { DEFAULT_LOCALE, parseLocale } from '@/i18n/config';
import { createServerI18n } from '@/i18n/server';

// Session- and permission-guarded page: renders on demand instead of being prerendered.
export const instant = false;

type PageProps = {
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = parseLocale((await params).locale) ?? DEFAULT_LOCALE;
  const { t } = createServerI18n(locale);
  return {
    title: t('newsAssistant.title'),
  };
}

export default async function NewsAssistantPage({ params }: PageProps) {
  await params;
  // The admin layout enforces the ADMIN role; this page additionally requires
  // the granular news.create permission from PostgreSQL. Hiding the link is
  // never the access control.
  const user = await requirePermissionSession('news.create');
  const categories = await listActiveNewsCategories();

  return (
    <NewsAssistantForm
      userId={user.id}
      categories={categories.map((category) => ({
        id: category.id,
        name: category.name,
      }))}
    />
  );
}
