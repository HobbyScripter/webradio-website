import { requireAdminSession } from '@/lib/server-auth';

// Server-side permission gate for the admin custom-links page.
export const instant = false;

export default async function CustomLinksAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireAdminSession('system.custom_links.manage');
  return <>{children}</>;
}
