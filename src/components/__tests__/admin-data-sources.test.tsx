import { render, screen } from '@testing-library/react';
import AdminDataSources from '@/components/radio-stations/AdminDataSources';
import type { DataSourceDto } from '@/lib/radio-stations/datasource-service';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: jest.fn() }),
}));

const source: DataSourceDto = {
  id: 'source-1',
  name: 'Senderliste',
  websiteUrl: 'https://example.test/sources',
  country: 'DE',
  sourceType: 'public',
  termsOfUse: 'Nutzungsbedingungen',
  contactEmail: null,
  canImport: false,
  lastImportAt: null,
  lastImportStatus: null,
  errorLog: null,
};

describe('AdminDataSources', () => {
  it('hides the form and edit buttons without system.settings.manage', () => {
    const { container } = render(
      <AdminDataSources initialSources={[source]} canManage={false} />,
    );

    expect(container.querySelector('form')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Quelle bearbeiten' })).not.toBeInTheDocument();
    expect(screen.getByText(/Nur-Lese-Ansicht/)).toBeInTheDocument();
    expect(screen.getByText('Senderliste')).toBeInTheDocument();
  });

  it('shows the form and edit buttons when the server grants system.settings.manage', () => {
    const { container } = render(
      <AdminDataSources initialSources={[source]} canManage />,
    );

    expect(container.querySelector('form')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Quelle bearbeiten' })).toBeInTheDocument();
    expect(screen.queryByText(/Nur-Lese-Ansicht/)).not.toBeInTheDocument();
  });
});
