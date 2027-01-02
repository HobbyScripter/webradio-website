/**
 * @jest-environment node
 *
 * Advertising, partners and custom-links are client-rendered admin pages. Their
 * section layouts must check the concrete server-side permission before the
 * page can render.
 */
jest.mock('@/lib/server-auth', () => ({
  requireAdminSession: jest.fn(),
}));

import { renderToStaticMarkup } from 'react-dom/server';
import { requireAdminSession } from '@/lib/server-auth';
import AdvertisingAdminLayout from '../admin/advertising/layout';
import PartnersAdminLayout from '../admin/partners/layout';
import CustomLinksAdminLayout from '../admin/settings/custom-links/layout';

const mockRequireAdmin = jest.mocked(requireAdminSession);

beforeEach(() => {
  jest.clearAllMocks();
  mockRequireAdmin.mockResolvedValue({ id: 'admin-1', role: 'ADMIN' } as never);
});

describe('admin section layouts enforce concrete permissions', () => {
  it('guards advertising pages with advertising.view', async () => {
    const html = renderToStaticMarkup(await AdvertisingAdminLayout({ children: <span>child</span> }));
    expect(html).toContain('child');
    expect(mockRequireAdmin).toHaveBeenCalledWith('advertising.view');
  });

  it('guards the partners page with partners.view', async () => {
    const html = renderToStaticMarkup(await PartnersAdminLayout({ children: <span>child</span> }));
    expect(html).toContain('child');
    expect(mockRequireAdmin).toHaveBeenCalledWith('partners.view');
  });

  it('guards custom links with system.custom_links.manage', async () => {
    const html = renderToStaticMarkup(await CustomLinksAdminLayout({ children: <span>child</span> }));
    expect(html).toContain('child');
    expect(mockRequireAdmin).toHaveBeenCalledWith('system.custom_links.manage');
  });

  it('does not render children when the permission check rejects', async () => {
    mockRequireAdmin.mockRejectedValueOnce(new Error('forbidden'));
    await expect(
      AdvertisingAdminLayout({ children: <span>secret</span> }),
    ).rejects.toThrow('forbidden');
  });
});
