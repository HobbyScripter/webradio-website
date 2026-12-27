import { requireAdminSession } from '@/lib/server-auth';

// Server-side permission gate for the admin partners page.
export const instant = false;

export default async function PartnersAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireAdminSession('partners.view');
  return <>{children}</>;
}
