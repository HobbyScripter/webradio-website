import { render, screen } from '@testing-library/react';

jest.mock('@/lib/server-auth', () => ({
  getServerAuthSession: jest.fn(),
}));

jest.mock('@/lib/legal-document-service', () => ({
  listOutstandingLegalConsents: jest.fn(),
}));

jest.mock('@/i18n/server', () => ({
  getI18n: jest.fn(),
}));

jest.mock('@/i18n/navigation', () => ({
  __esModule: true,
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

jest.mock('@/app/[locale]/(public)/legal-consent-action', () => ({
  acceptLegalVersionAction: jest.fn(),
}));

import { getServerAuthSession } from '@/lib/server-auth';
import { listOutstandingLegalConsents } from '@/lib/legal-document-service';
import { getI18n } from '@/i18n/server';
import LegalConsentNotice from '@/components/public/LegalConsentNotice';

const mockSession = jest.mocked(getServerAuthSession);
const mockOutstanding = jest.mocked(listOutstandingLegalConsents);
const mockI18n = jest.mocked(getI18n);

beforeEach(() => {
  jest.clearAllMocks();
  mockSession.mockResolvedValue({
    user: { id: 'user-1', role: 'USER' },
  } as never);
  mockI18n.mockResolvedValue({
    t: (key: string) => key,
  } as never);
});

describe('LegalConsentNotice', () => {
  it('renders an inline error state and logs only safe diagnostics when consent loading fails', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    const failure = Object.assign(new Error('password=secret host=db.internal'), {
      code: 'DRIVER.CONNECTION',
    });
    mockOutstanding.mockRejectedValueOnce(failure);

    render(await LegalConsentNotice());

    expect(screen.getByRole('alert')).toHaveTextContent('legal.consentNoticeError');
    expect(consoleError).toHaveBeenCalledWith(
      '[legal-consent-notice] load failure',
      expect.objectContaining({ name: 'Error', code: 'DRIVER.CONNECTION' }),
    );
    const logged = consoleError.mock.calls.flat().map(String).join(' ');
    expect(logged).not.toContain('password=secret');
    expect(logged).not.toContain('db.internal');
    consoleError.mockRestore();
  });

  it('renders nothing when no consent is outstanding', async () => {
    mockOutstanding.mockResolvedValueOnce([]);

    const element = await LegalConsentNotice();

    expect(element).toBeNull();
  });

  it('renders nothing without a session and does not query consents', async () => {
    mockSession.mockResolvedValueOnce(null as never);

    const element = await LegalConsentNotice();

    expect(element).toBeNull();
    expect(mockOutstanding).not.toHaveBeenCalled();
  });
});
