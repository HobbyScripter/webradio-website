/**
 * @jest-environment jsdom
 */
jest.mock('@/i18n/provider', () => ({
  useI18n: () => ({
    locale: 'de',
    format: {},
    t: (key: string, values?: Record<string, string | number>) =>
      (
        {
          'admin.reauth.title': 'Erneute Bestätigung',
          'admin.reauth.description': 'Passwort bestätigen.',
          'admin.reauth.passwordLabel': 'Passwort',
          'admin.reauth.submit': 'Bestätigen',
          'admin.reauth.submitting': 'Wird bestätigt …',
          'admin.reauth.statusMissing': 'Keine aktuelle Bestätigung',
          'admin.reauth.statusVerified': 'Bestätigt bis {time}',
          'admin.reauth.success': 'Bestätigung erfolgreich. Du kannst die Aktion jetzt ausführen.',
          'admin.reauth.errorInvalid': 'Das Passwort ist nicht korrekt.',
          'admin.reauth.errorRateLimited': 'Zu viele Versuche.',
          'admin.reauth.errorGeneric': 'Die Bestätigung ist fehlgeschlagen.',
        } as Record<string, string>
      )[key]?.replace('{time}', String(values?.time ?? '')) ?? key,
  }),
}));

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AdminReauthPanel from '../AdminReauthPanel';

const fetchMock = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = fetchMock as unknown as typeof fetch;
});

function jsonResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

describe('AdminReauthPanel', () => {
  it('loads status, posts the password with same-origin credentials and confirms success', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ verified: false, expiresAt: null }));
    render(<AdminReauthPanel />);
    expect(await screen.findByText('Keine aktuelle Bestätigung')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/account/reauth', {
      cache: 'no-store',
      credentials: 'same-origin',
    });

    fetchMock.mockResolvedValueOnce(
      jsonResponse({ verified: true, expiresAt: '2026-12-27T12:00:00.000Z', authLevel: 'password' }),
    );
    fireEvent.change(screen.getByLabelText('Passwort'), { target: { value: 'secret' } });
    fireEvent.click(screen.getByRole('button', { name: 'Bestätigen' }));

    expect(await screen.findByText(/Bestätigung erfolgreich/)).toBeInTheDocument();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(fetchMock).toHaveBeenLastCalledWith('/api/account/reauth', {
      method: 'POST',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'secret' }),
    });
    expect(screen.getByText(/Bestätigt bis/)).toBeInTheDocument();
  });

  it('shows the invalid-password error and keeps the panel unverified', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ verified: false, expiresAt: null }));
    render(<AdminReauthPanel />);
    await screen.findByText('Keine aktuelle Bestätigung');

    fetchMock.mockResolvedValueOnce(jsonResponse({ error: 'INVALID_PASSWORD' }, 401));
    fireEvent.change(screen.getByLabelText('Passwort'), { target: { value: 'wrong' } });
    fireEvent.click(screen.getByRole('button', { name: 'Bestätigen' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Das Passwort ist nicht korrekt.');
    expect(screen.getByText('Keine aktuelle Bestätigung')).toBeInTheDocument();
  });
});
