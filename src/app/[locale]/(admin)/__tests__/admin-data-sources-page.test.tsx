/**
 * @jest-environment node
 *
 * The data-sources page must compute `canManage` from the server-side
 * effective permissions, not from a client claim.
 */
jest.mock('next/server', () => ({
  connection: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/lib/server-auth', () => ({
  requireAdminSession: jest.fn(),
}));

jest.mock('@/lib/permission-service', () => ({
  getEffectivePermissions: jest.fn(),
}));

jest.mock('@/lib/radio-stations/datasource-service', () => ({
  DataSourceService: { getSources: jest.fn().mockResolvedValue([]) },
}));

jest.mock('@/i18n/server', () => ({
  getLocaleFromParams: jest.fn().mockResolvedValue('de'),
  createServerI18n: () => ({ t: (key: string) => key }),
}));

jest.mock('@/components/radio-stations/AdminDataSources', () => ({
  __esModule: true,
  default: ({ canManage }: { canManage: boolean }) => (
    <div data-testid="can-manage">{String(canManage)}</div>
  ),
}));

import { renderToStaticMarkup } from 'react-dom/server';
import { requireAdminSession } from '@/lib/server-auth';
import { getEffectivePermissions } from '@/lib/permission-service';
import AdminDataSourcesPage from '@/app/[locale]/(admin)/admin/data-sources/page';

const mockRequireAdmin = jest.mocked(requireAdminSession);
const mockEffective = jest.mocked(getEffectivePermissions);

beforeEach(() => {
  jest.clearAllMocks();
  mockRequireAdmin.mockResolvedValue({ id: 'admin-1', role: 'ADMIN' } as never);
});

describe('AdminDataSourcesPage', () => {
  it('passes canManage=true when the effective permissions include system.settings.manage', async () => {
    mockEffective.mockResolvedValue(['system.settings.manage'] as never);

    const html = renderToStaticMarkup(
      await AdminDataSourcesPage({ params: Promise.resolve({ locale: 'de' }) }),
    );

    expect(mockRequireAdmin).toHaveBeenCalledWith('analytics.view');
    expect(html).toContain('true');
  });

  it('passes canManage=false when the effective permissions do not include system.settings.manage', async () => {
    mockEffective.mockResolvedValue(['analytics.view'] as never);

    const html = renderToStaticMarkup(
      await AdminDataSourcesPage({ params: Promise.resolve({ locale: 'de' }) }),
    );

    expect(html).toContain('false');
  });
});
