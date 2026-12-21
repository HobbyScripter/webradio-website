/**
 * Security page – linked desktop device management states (M-2).
 *
 * The real page is rendered with the real i18n provider and formatters. Only
 * fetch, NextAuth and the Next router are mocked.
 */
import { act } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { getSession } from 'next-auth/react';
import { createFormatters } from '@/i18n/format';
import { getMergedMessages } from '@/i18n/messages';
import type { Locale } from '@/i18n/config';
import { I18nProvider } from '@/i18n/provider';
import AccountSecurityPage from '../page';

jest.mock('next/navigation', () => {
  const router = { push: jest.fn(), refresh: jest.fn() };
  return {
    useRouter: () => router,
    usePathname: () => '/account/security',
  };
});

jest.mock('next-auth/react', () => ({
  getSession: jest.fn(),
  signOut: jest.fn(),
}));

const mockGetSession = jest.mocked(getSession);
const fetchMock = jest.fn();

type ApiResponse = {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
};

function apiResponse(status: number, body: unknown): Response {
  const response: ApiResponse = {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
  return response as unknown as Response;
}

function unparsableResponse(status: number): Response {
  const response: ApiResponse = {
    ok: false,
    status,
    json: async () => {
      throw new Error('invalid json');
    },
  };
  return response as unknown as Response;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const CREATED = '2026-12-01T10:00:00.000Z';
const LAST_SEEN = '2026-12-02T12:34:00.000Z';
const SESSION_LAST_USED = '2026-12-02T12:30:00.000Z';

function deviceFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: 'device-1',
    name: 'Büro-PC',
    platform: 'win32',
    appVersion: '1.0.8',
    createdAt: CREATED,
    lastSeenAt: LAST_SEEN,
    lastRefreshedAt: null,
    revokedAt: null,
    status: 'active' as const,
    sessions: [
      {
        id: 'session-active',
        createdAt: CREATED,
        lastUsedAt: SESSION_LAST_USED,
        revokedAt: null,
        revokedReason: null,
        status: 'active' as const,
      },
      {
        id: 'session-revoked',
        createdAt: '2026-11-01T10:00:00.000Z',
        lastUsedAt: null,
        revokedAt: '2026-11-02T10:00:00.000Z',
        revokedReason: 'user_revoked',
        status: 'revoked' as const,
      },
    ],
    ...overrides,
  };
}

const requests: Array<{ url: string; method: string }> = [];
const confirmMock = jest.fn(() => true);
let sessionList: Array<{
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  isCurrent: boolean;
}> = [
  {
    id: 'web-1',
    ipAddress: '127.0.0.1',
    userAgent: 'Test Browser',
    createdAt: CREATED,
    isCurrent: true,
  },
];
let getDevicesHandler: () => Promise<Response> | Response = () =>
  apiResponse(200, { devices: [] });
let deleteDeviceHandler: (url: string) => Promise<Response> | Response = () =>
  apiResponse(200, { success: true, alreadyRevoked: false, sessionsRevoked: 1 });
let deleteAllHandler: () => Promise<Response> | Response = () =>
  apiResponse(200, { success: true, sessionsRevoked: 1, devicesRevoked: 1 });
let passwordHandler: () => Promise<Response> | Response = () =>
  apiResponse(200, { success: true, message: 'Passwort geändert.' });

beforeEach(() => {
  jest.clearAllMocks();
  requests.length = 0;
  sessionList = [
    {
      id: 'web-1',
      ipAddress: '127.0.0.1',
      userAgent: 'Test Browser',
      createdAt: CREATED,
      isCurrent: true,
    },
  ];
  getDevicesHandler = () => apiResponse(200, { devices: [] });
  deleteDeviceHandler = () =>
    apiResponse(200, { success: true, alreadyRevoked: false, sessionsRevoked: 1 });
  deleteAllHandler = () =>
    apiResponse(200, { success: true, sessionsRevoked: 1, devicesRevoked: 1 });
  passwordHandler = () => apiResponse(200, { success: true, message: 'Passwort geändert.' });
  confirmMock.mockReturnValue(true);
  Object.defineProperty(window, 'confirm', { value: confirmMock, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'confirm', {
    value: confirmMock,
    configurable: true,
    writable: true,
  });
  mockGetSession.mockResolvedValue({ user: { id: 'user-1' } } as never);

  fetchMock.mockImplementation(async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    requests.push({ url, method });
    if (url === '/api/account/sessions' && method === 'GET') {
      return apiResponse(200, { sessions: sessionList });
    }
    if (url === '/api/account/sessions' && method === 'DELETE') {
      sessionList = sessionList.filter((session) => session.isCurrent);
      return apiResponse(200, { success: true });
    }
    if (url === '/api/account/desktop/devices' && method === 'GET') {
      return getDevicesHandler();
    }
    if (url === '/api/account/desktop/devices' && method === 'DELETE') {
      return deleteAllHandler();
    }
    if (url.startsWith('/api/account/desktop/devices/') && method === 'DELETE') {
      return deleteDeviceHandler(url);
    }
    if (url.startsWith('/api/account/sessions/') && method === 'DELETE') {
      return apiResponse(200, { success: true });
    }
    if (url === '/api/account/password' && method === 'PUT') {
      return passwordHandler();
    }
    throw new Error(`Unexpected fetch: ${method} ${url}`);
  });
  (globalThis as unknown as { fetch: typeof fetch }).fetch = fetchMock as unknown as typeof fetch;
});

function renderPage(locale: Locale = 'de') {
  return render(
    <I18nProvider locale={locale} messages={getMergedMessages(locale)}>
      <AccountSecurityPage />
    </I18nProvider>,
  );
}

async function waitForPage() {
  await screen.findByRole('heading', { name: 'Passwort ändern' });
}

function confirmRevokeDialog(kind: 'device' | 'all' = 'device') {
  const dialog = screen.getByRole('dialog');
  fireEvent.click(
    within(dialog).getByRole('button', {
      name: kind === 'all' ? 'Alle Geräte trennen' : 'Gerät trennen',
    }),
  );
}

describe('Desktop-Geräteverwaltung auf der Sicherheitsseite', () => {
  it('zeigt einen eigenen Ladezustand statt einer leeren Liste', async () => {
    const pendingDevices = deferred<Response>();
    getDevicesHandler = () => pendingDevices.promise;

    renderPage();
    await waitForPage();

    expect(await screen.findByText('Desktop-Geräte werden geladen …')).toBeInTheDocument();
    expect(screen.queryByText('Du hast noch keine Desktop-Geräte mit deinem WebRadio-Konto verknüpft.')).not.toBeInTheDocument();
    expect(screen.queryByText('Büro-PC')).not.toBeInTheDocument();

    await act(async () => {
      pendingDevices.resolve(apiResponse(200, { devices: [deviceFixture()] }));
    });

    expect(await screen.findByText('Büro-PC')).toBeInTheDocument();
    expect(screen.queryByText('Desktop-Geräte werden geladen …')).not.toBeInTheDocument();
  });

  it('zeigt bei einem Ladefehler eine Fehlermeldung mit Retry und keine leere Liste', async () => {
    let calls = 0;
    getDevicesHandler = () => {
      calls += 1;
      return calls === 1
        ? apiResponse(500, { error: 'INTERNAL_ERROR' })
        : apiResponse(200, { devices: [deviceFixture()] });
    };

    renderPage();
    await waitForPage();

    expect(
      await screen.findByText(
        'Der Server konnte die Anfrage nicht verarbeiten. Bitte versuche es später erneut.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('Du hast noch keine Desktop-Geräte mit deinem WebRadio-Konto verknüpft.')).not.toBeInTheDocument();
    expect(screen.queryByText('Büro-PC')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }));

    expect(await screen.findByText('Büro-PC')).toBeInTheDocument();
    expect(
      screen.queryByText(
        'Der Server konnte die Anfrage nicht verarbeiten. Bitte versuche es später erneut.',
      ),
    ).not.toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it.each([
    [
      401,
      { error: 'UNAUTHORIZED' },
      'Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.',
    ],
    [403, { error: 'FORBIDDEN' }, 'Diese Aktion ist nicht erlaubt.'],
    [
      429,
      { error: 'RATE_LIMITED' },
      'Zu viele Versuche. Bitte warte einen Moment und versuche es erneut.',
    ],
    [
      500,
      { error: 'INTERNAL_ERROR' },
      'Der Server konnte die Anfrage nicht verarbeiten. Bitte versuche es später erneut.',
    ],
    [
      400,
      { error: 'BAD_REQUEST' },
      'Die Desktop-Geräte konnten nicht geladen werden. Bitte versuche es erneut.',
    ],
  ])('ordnet Ladefehler %i einer verständlichen Meldung zu', async (status, body, message) => {
    getDevicesHandler = () => apiResponse(status, body);

    renderPage();
    await waitForPage();

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByText('Du hast noch keine Desktop-Geräte mit deinem WebRadio-Konto verknüpft.')).not.toBeInTheDocument();
  });

  it('behandelt eine unlesbare Antwort als Ladefehler', async () => {
    getDevicesHandler = () => unparsableResponse(200);

    renderPage();
    await waitForPage();

    expect(
      await screen.findByText(
        'Die Desktop-Geräte konnten nicht geladen werden. Bitte versuche es erneut.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('Du hast noch keine Desktop-Geräte mit deinem WebRadio-Konto verknüpft.')).not.toBeInTheDocument();
  });

  it('deaktiviert während des Einzelwiderrufs die Buttons und verhindert Doppelklicks', async () => {
    let devices = [deviceFixture()];
    const deleteRequest = deferred<Response>();
    let deleteCalls = 0;
    getDevicesHandler = () => apiResponse(200, { devices });
    deleteDeviceHandler = () => {
      deleteCalls += 1;
      return deleteRequest.promise;
    };

    renderPage();
    await waitForPage();
    expect(await screen.findByText('Büro-PC')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Trennen' }));
    const dialog = screen.getByRole('dialog', { name: 'Desktop-Gerät trennen?' });
    expect(
      within(dialog).getByText(
        'Möchtest du „Büro-PC“ wirklich trennen? Die App wird sofort abgemeldet.',
      ),
    ).toBeInTheDocument();
    expect(deleteCalls).toBe(0);
    expect(confirmMock).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Gerät trennen' }));

    await waitFor(() => expect(deleteCalls).toBe(1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const pendingButton = await screen.findByRole('button', { name: 'Wird getrennt …' });
    expect(pendingButton).toBeDisabled();
    expect(pendingButton).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Alle trennen' })).toBeDisabled();
    expect(screen.getByRole('heading', { name: 'Verknüpfte Desktop-Geräte' })).toHaveFocus();

    fireEvent.click(pendingButton);
    fireEvent.click(pendingButton);
    expect(deleteCalls).toBe(1);

    devices = [];
    await act(async () => {
      deleteRequest.resolve(
        apiResponse(200, { success: true, alreadyRevoked: false, sessionsRevoked: 1 }),
      );
    });

    expect(await screen.findByText('Desktop-Gerät wurde getrennt.')).toBeInTheDocument();
    expect(await screen.findByText('Du hast noch keine Desktop-Geräte mit deinem WebRadio-Konto verknüpft.')).toBeInTheDocument();
    expect(screen.queryByText('Büro-PC')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Wird getrennt …' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Verknüpfte Desktop-Geräte' })).toHaveFocus();
    expect(requests.filter((request) => request.method === 'DELETE')).toHaveLength(1);
  });

  it('meldet Fehler beim Einzelwiderruf, aktiviert den Button wieder und leert alte Meldungen', async () => {
    let mode: 'fail' | 'already' = 'fail';
    let devices = [deviceFixture()];
    getDevicesHandler = () => apiResponse(200, { devices });
    deleteDeviceHandler = () =>
      mode === 'fail'
        ? apiResponse(404, { error: 'not_found', message: 'Gerät nicht gefunden.' })
        : apiResponse(200, { success: true, alreadyRevoked: true, sessionsRevoked: 0 });

    renderPage();
    await waitForPage();
    expect(await screen.findByText('Büro-PC')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Trennen' }));
    confirmRevokeDialog();

    expect(await screen.findByText('Das Desktop-Gerät wurde nicht gefunden.')).toBeInTheDocument();
    const retryButton = screen.getByRole('button', { name: 'Trennen' });
    expect(retryButton).toBeEnabled();
    expect(screen.getByText('Büro-PC')).toBeInTheDocument();
    expect(screen.queryByText('Desktop-Gerät wurde getrennt.')).not.toBeInTheDocument();

    mode = 'already';
    devices = [];
    fireEvent.click(retryButton);
    confirmRevokeDialog();

    expect(await screen.findByText('Die Verknüpfung war bereits getrennt.')).toBeInTheDocument();
    expect(screen.queryByText('Das Desktop-Gerät wurde nicht gefunden.')).not.toBeInTheDocument();
    expect(await screen.findByText('Du hast noch keine Desktop-Geräte mit deinem WebRadio-Konto verknüpft.')).toBeInTheDocument();
  });

  it.each([
    [401, 'UNAUTHORIZED', 'Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.'],
    [403, 'FORBIDDEN', 'Diese Aktion ist nicht erlaubt.'],
    [
      429,
      'RATE_LIMITED',
      'Zu viele Versuche. Bitte warte einen Moment und versuche es erneut.',
    ],
    [
      500,
      'INTERNAL_ERROR',
      'Der Server konnte die Anfrage nicht verarbeiten. Bitte versuche es später erneut.',
    ],
  ])('ordnet Widerrufsfehler %i einer verständlichen Meldung zu', async (status, code, message) => {
    getDevicesHandler = () => apiResponse(200, { devices: [deviceFixture()] });
    deleteDeviceHandler = () => apiResponse(status, { error: code, message: 'intern' });

    renderPage();
    await waitForPage();
    await screen.findByText('Büro-PC');

    fireEvent.click(screen.getByRole('button', { name: 'Trennen' }));
    confirmRevokeDialog();

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trennen' })).toBeEnabled();
    expect(screen.getByText('Büro-PC')).toBeInTheDocument();
  });

  it('setzt „Alle trennen“ mit Pending-Zustand, Erfolg und deaktivierten Einzelbuttons um', async () => {
    let devices = [
      deviceFixture({ id: 'device-1', name: 'PC Eins' }),
      deviceFixture({ id: 'device-2', name: 'PC Zwei' }),
    ];
    const deleteAllRequest = deferred<Response>();
    let allCalls = 0;
    getDevicesHandler = () => apiResponse(200, { devices });
    deleteAllHandler = () => {
      allCalls += 1;
      return deleteAllRequest.promise;
    };

    renderPage();
    await waitForPage();
    expect(await screen.findByText('PC Eins')).toBeInTheDocument();
    expect(screen.getByText('PC Zwei')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Alle trennen' }));
    expect(
      screen.getByRole('dialog', { name: 'Alle Desktop-Geräte trennen?' }),
    ).toBeInTheDocument();
    expect(allCalls).toBe(0);
    confirmRevokeDialog('all');

    await waitFor(() => expect(allCalls).toBe(1));
    const pendingAll = await screen.findByRole('button', { name: 'Werden getrennt …' });
    expect(pendingAll).toBeDisabled();
    expect(pendingAll).toHaveAttribute('aria-busy', 'true');
    for (const button of screen.getAllByRole('button', { name: 'Trennen' })) {
      expect(button).toBeDisabled();
    }
    expect(screen.getByRole('heading', { name: 'Verknüpfte Desktop-Geräte' })).toHaveFocus();

    fireEvent.click(pendingAll);
    expect(allCalls).toBe(1);

    devices = [];
    await act(async () => {
      deleteAllRequest.resolve(
        apiResponse(200, { success: true, sessionsRevoked: 2, devicesRevoked: 2 }),
      );
    });

    expect(await screen.findByText('Alle Desktop-Geräte wurden getrennt.')).toBeInTheDocument();
    expect(await screen.findByText('Du hast noch keine Desktop-Geräte mit deinem WebRadio-Konto verknüpft.')).toBeInTheDocument();
    expect(requests.filter((request) => request.method === 'DELETE')).toHaveLength(1);
  });

  it('meldet Fehler bei „Alle trennen“ und gibt die Buttons wieder frei', async () => {
    getDevicesHandler = () => apiResponse(200, { devices: [deviceFixture()] });
    deleteAllHandler = () => apiResponse(429, { error: 'RATE_LIMITED', message: 'zu viel' });

    renderPage();
    await waitForPage();
    await screen.findByText('Büro-PC');

    fireEvent.click(screen.getByRole('button', { name: 'Alle trennen' }));
    confirmRevokeDialog('all');

    expect(
      await screen.findByText('Zu viele Versuche. Bitte warte einen Moment und versuche es erneut.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Alle trennen' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Trennen' })).toBeEnabled();
    expect(screen.getByText('Büro-PC')).toBeInTheDocument();
  });

  it('blendet bei einem Ladefehler nach erfolgreichem Widerruf die alte Liste aus', async () => {
    let failReload = false;
    getDevicesHandler = () =>
      failReload
        ? apiResponse(500, { error: 'INTERNAL_ERROR' })
        : apiResponse(200, { devices: [deviceFixture()] });
    deleteDeviceHandler = () => {
      failReload = true;
      return apiResponse(200, { success: true, alreadyRevoked: false, sessionsRevoked: 1 });
    };

    renderPage();
    await waitForPage();
    await screen.findByText('Büro-PC');

    fireEvent.click(screen.getByRole('button', { name: 'Trennen' }));
    confirmRevokeDialog();

    expect(await screen.findByText('Desktop-Gerät wurde getrennt.')).toBeInTheDocument();
    expect(
      await screen.findByText(
        'Der Server konnte die Anfrage nicht verarbeiten. Bitte versuche es später erneut.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('Büro-PC')).not.toBeInTheDocument();
    expect(screen.queryByText('Du hast noch keine Desktop-Geräte mit deinem WebRadio-Konto verknüpft.')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Verknüpfte Desktop-Geräte' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Erneut versuchen' })).toBeEnabled();
  });

  it('führt den Fokus auf die Überschrift, wenn eine Aktualisierung die fokussierte Gerätezeile entfernt', async () => {
    let devices = [deviceFixture()];
    getDevicesHandler = () => apiResponse(200, { devices });
    sessionList = [
      {
        id: 'web-1',
        ipAddress: '127.0.0.1',
        userAgent: 'Test Browser',
        createdAt: CREATED,
        isCurrent: true,
      },
      {
        id: 'web-2',
        ipAddress: '127.0.0.2',
        userAgent: 'Anderer Browser',
        createdAt: CREATED,
        isCurrent: false,
      },
    ];

    renderPage();
    await waitForPage();
    await screen.findByText('Büro-PC');

    const trigger = screen.getByRole('button', { name: 'Trennen' });
    trigger.focus();
    expect(trigger).toHaveFocus();

    devices = [];
    fireEvent.click(screen.getByRole('button', { name: 'Alle beenden' }));

    expect(
      await screen.findByText(
        'Du hast noch keine Desktop-Geräte mit deinem WebRadio-Konto verknüpft.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('Büro-PC')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Verknüpfte Desktop-Geräte' })).toHaveFocus();
  });

  it('lässt eine ältere, verspätete Antwort keinen neueren Zustand überschreiben', async () => {
    sessionList = [
      {
        id: 'web-1',
        ipAddress: '127.0.0.1',
        userAgent: 'Test Browser',
        createdAt: CREATED,
        isCurrent: true,
      },
      {
        id: 'web-2',
        ipAddress: '127.0.0.2',
        userAgent: 'Anderer Browser',
        createdAt: CREATED,
        isCurrent: false,
      },
    ];
    const staleReload = deferred<Response>();
    const freshReload = deferred<Response>();
    let deviceGets = 0;
    getDevicesHandler = () => {
      deviceGets += 1;
      if (deviceGets === 1) return apiResponse(200, { devices: [deviceFixture()] });
      if (deviceGets === 2) return staleReload.promise;
      return freshReload.promise;
    };

    renderPage();
    await waitForPage();
    await screen.findByText('Büro-PC');

    fireEvent.click(screen.getByRole('button', { name: 'Alle beenden' }));
    await waitFor(() => expect(deviceGets).toBe(2));

    fireEvent.change(screen.getByLabelText('Aktuelles Passwort'), {
      target: { value: 'OldPassword2026!' },
    });
    fireEvent.change(screen.getByLabelText('Neues Passwort'), {
      target: { value: 'ChangedDesktop2026!' },
    });
    fireEvent.change(screen.getByLabelText('Passwort bestätigen'), {
      target: { value: 'ChangedDesktop2026!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Passwort ändern' }));

    await waitFor(() => expect(deviceGets).toBe(3));

    await act(async () => {
      freshReload.resolve(apiResponse(200, { devices: [] }));
    });
    expect(await screen.findByText('Du hast noch keine Desktop-Geräte mit deinem WebRadio-Konto verknüpft.')).toBeInTheDocument();

    await act(async () => {
      staleReload.resolve(apiResponse(200, { devices: [deviceFixture({ name: 'Alter PC' })] }));
    });

    await waitFor(() => {
      expect(screen.getByText('Du hast noch keine Desktop-Geräte mit deinem WebRadio-Konto verknüpft.')).toBeInTheDocument();
    });
    expect(screen.queryByText('Alter PC')).not.toBeInTheDocument();
    expect(screen.queryByText('Büro-PC')).not.toBeInTheDocument();
  });

  it('zeigt Sitzungsdetails je Gerät und formatiert Daten in der aktiven Locale', async () => {
    const device = deviceFixture();
    getDevicesHandler = () => apiResponse(200, { devices: [device] });

    renderPage('en');
    await waitForPage();
    expect(await screen.findByText('Büro-PC')).toBeInTheDocument();

    const en = createFormatters('en');
    const de = createFormatters('de');
    const createdEn = en.dateTime(CREATED);
    const lastSeenEn = en.dateTime(LAST_SEEN);
    expect(createdEn).not.toBeNull();
    expect(lastSeenEn).not.toBeNull();
    expect(createdEn).not.toBe(de.dateTime(CREATED));

    expect(screen.getByText('Linked desktop devices')).toBeInTheDocument();
    expect(screen.getByText(`Linked since: ${createdEn}`)).toBeInTheDocument();
    expect(screen.getByText(`Last activity: ${lastSeenEn}`)).toBeInTheDocument();

    const summary = screen.getByText('Sessions (2)');
    const details = summary.closest('details');
    expect(details).not.toBeNull();
    expect(details).not.toHaveAttribute('open');
    fireEvent.click(summary);
    expect(details).toHaveAttribute('open');

    const content = within(details as HTMLElement);
    expect(content.getByText('Active')).toBeInTheDocument();
    expect(content.getByText('Disconnected')).toBeInTheDocument();
    const text = (details as HTMLElement).textContent ?? '';
    expect(text).toContain(`Created: ${en.dateTime(CREATED)}`);
    expect(text).toContain(`Last used: ${en.dateTime(SESSION_LAST_USED)}`);
    expect(text).toContain('No activity');
  });
});
