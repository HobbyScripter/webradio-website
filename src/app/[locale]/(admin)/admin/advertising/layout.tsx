import { requireAdminSession } from '@/lib/server-auth';

// Server-side permission gate for every advertising admin page.
export const instant = false;

export default async function AdvertisingAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireAdminSession('advertising.view');
  return <>{children}</>;
}
