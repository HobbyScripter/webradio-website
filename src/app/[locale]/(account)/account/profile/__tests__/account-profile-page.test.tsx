/**
 * Profile settings – linked desktop devices (Phase 6 follow-up).
 *
 * The real profile page and the shared device section are rendered with the
 * real i18n provider and formatters. Only fetch, NextAuth and the Next router
 * are mocked, so the tests cover the actual user-visible integration.
 */
import { act } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { getSession } from 'next-auth/react';
import * as nextNavigation from 'next/navigation';
import { createFormatters } from '@/i18n/format';
import { getMergedMessages } from '@/i18n/messages';
import type { Locale } from '@/i18n/config';
import { I18nProvider } from '@/i18n/provider';
import AccountProfilePage from '../page';

jest.mock('next/navigation', () => {
  const router = { push: jest.fn(), refresh: jest.fn() };
  return {
    useRouter: () => router,
    usePathname: () => '/account/profile',
    __testRouter: router,
  };
});

jest.mock('next-auth/react', () => ({
  getSession: jest.fn(),
  signOut: jest.fn(),
}));

const mockGetSession = jest.mocked(getSession);
const router = (
  nextNavigation as unknown as { __testRouter: { push: jest.Mock; refresh: jest.Mock } }
).__testRouter;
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
const EMPTY_TEXT = 'Du hast noch keine Desktop-Geräte mit deinem WebRadio-Konto verknüpft.';
const EMPTY_TEXT_EN = 'You have not linked any desktop devices to your WebRadio account yet.';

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

const requests: Array<{ url: string; method: string; cache: RequestCache | undefined }> = [];
let profileHandler: () => Promise<Response> | Response = () =>
  apiResponse(200, {
    profile: { name: 'Test User', email: 'user@example.test', emailVerified: true },
  });
let getDevicesHandler: () => Promise<Response> | Response = () =>
  apiResponse(200, { devices: [], maxActiveDevices: 10 });
let deleteDeviceHandler: (url: string) => Promise<Response> | Response = () =>
  apiResponse(200, { success: true, alreadyRevoked: false, sessionsRevoked: 1 });
let deleteAllHandler: () => Promise<Response> | Response = () =>
  apiResponse(200, { success: true, sessionsRevoked: 1, devicesRevoked: 1 });

beforeEach(() => {
  jest.clearAllMocks();
  requests.length = 0;
  profileHandler = () =>
    apiResponse(200, {
      profile: { name: 'Test User', email: 'user@example.test', emailVerified: true },
    });
  getDevicesHandler = () => apiResponse(200, { devices: [], maxActiveDevices: 10 });
  deleteDeviceHandler = () =>
    apiResponse(200, { success: true, alreadyRevoked: false, sessionsRevoked: 1 });
  deleteAllHandler = () =>
    apiResponse(200, { success: true, sessionsRevoked: 1, devicesRevoked: 1 });
  mockGetSession.mockResolvedValue({ user: { id: 'user-1' } } as never);

  fetchMock.mockImplementation(async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    requests.push({ url, method, cache: init?.cache });
    if (url === '/api/account/profile' && method === 'GET') {
      return profileHandler();
    }
    if (url === '/api/account/profile' && method === 'PUT') {
      return apiResponse(200, { success: true, emailChanged: false });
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
    throw new Error(`Unexpected fetch: ${method} ${url}`);
  });
  (globalThis as unknown as { fetch: typeof fetch }).fetch = fetchMock as unknown as typeof fetch;
});

function renderPage(locale: Locale = 'de') {
  return render(
    <I18nProvider locale={locale} messages={getMergedMessages(locale)}>
      <AccountProfilePage />
    </I18nProvider>,
  );
}

async function waitForDevices(locale: Locale = 'de') {
  await screen.findByRole('heading', {
    name: locale === 'en' ? 'Linked desktop devices' : 'Verknüpfte Desktop-Geräte',
  });
}

function expectLimit(active: number, max: number, locale: Locale = 'de') {
  expect(
    screen.getByText(`${locale === 'en' ? 'Active devices' : 'Aktive Geräte'}: ${active}`),
  ).toBeInTheDocument();
  expect(
    screen.getByText(
      `${locale === 'en' ? 'Maximum active devices' : 'Maximale Anzahl aktiver Geräte'}: ${max}`,
    ),
  ).toBeInTheDocument();
}

function clickRevokeDevice(name = 'Büro-PC') {
  fireEvent.click(within(screen.getByText(name).closest('li')!).getByRole('button', { name: 'Trennen' }));
}

function confirmRevokeDialog(kind: 'device' | 'all' = 'device', locale: Locale = 'de') {
  const dialog = screen.getByRole('dialog');
  const confirmName =
    locale === 'en'
      ? kind === 'all'
        ? 'Disconnect all devices'
        : 'Disconnect device'
      : kind === 'all'
        ? 'Alle Geräte trennen'
        : 'Gerät trennen';
  fireEvent.click(within(dialog).getByRole('button', { name: confirmName }));
}

describe('Desktop-Geräteverwaltung in den Profileinstellungen', () => {
  it('zeigt die Geräteübersicht des angemeldeten Benutzers samt Limit und Sitzungen', async () => {
    getDevicesHandler = () =>
      apiResponse(200, { devices: [deviceFixture()], maxActiveDevices: 10 });

    renderPage();
    await waitForDevices();

    expect(screen.getByRole('heading', { name: 'Verknüpfte Desktop-Geräte' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Profil speichern' })).toBeInTheDocument();

    const deviceName = await screen.findByText('Büro-PC');
    const header = deviceName.parentElement!;
    expect(within(header).getByText('Aktiv')).toBeInTheDocument();
    expect(screen.getByText('Windows · v1.0.8')).toBeInTheDocument();

    const de = createFormatters('de');
    expect(screen.getByText(`Verknüpft seit: ${de.dateTime(CREATED)}`)).toBeInTheDocument();
    expect(screen.getByText(`Letzte Aktivität: ${de.dateTime(LAST_SEEN)}`)).toBeInTheDocument();

    expectLimit(1, 10);
    expect(screen.queryByText(/Das Geräte-Limit ist erreicht/)).not.toBeInTheDocument();

    const summary = screen.getByText('Sitzungen (2)');
    const details = summary.closest('details')!;
    expect(details).not.toHaveAttribute('open');
    fireEvent.click(summary);
    expect(details).toHaveAttribute('open');
    expect(within(details).getByText('Aktiv')).toBeInTheDocument();
    expect(within(details).getByText('Getrennt')).toBeInTheDocument();
    const detailsText = details.textContent ?? '';
    expect(detailsText).toContain(
      `Erstellt: ${de.dateTime(CREATED)} · Letzte Nutzung: ${de.dateTime(SESSION_LAST_USED)}`,
    );
    expect(detailsText).toContain('Letzte Nutzung: Keine Aktivität');

    // Only the fixed, session-scoped endpoints are called.
    expect(requests.filter((request) => request.url === '/api/account/desktop/devices')).toHaveLength(1);
    expect(
      requests.find((request) => request.url === '/api/account/desktop/devices')?.cache,
    ).toBe('no-store');
    expect(requests.some((request) => /userId|token|secret/i.test(request.url))).toBe(false);
    expect(document.body.textContent).not.toMatch(/accessToken|refreshToken|wbr_d/);
  });

  it('zeigt den geforderten Leerzustand mit Hinweis zur Verknüpfung über die Desktop-App', async () => {
    renderPage();
    await waitForDevices();

    expect(await screen.findByText(EMPTY_TEXT)).toBeInTheDocument();
    expect(screen.getByText('So verknüpfst du ein Gerät:')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Öffne die WebRadio-Desktop-App, wähle dort in den Einstellungen die Kontoverknüpfung und bestätige die Anfrage im Browser. Danach erscheint das Gerät hier.',
      ),
    ).toBeInTheDocument();
    expectLimit(0, 10);
    expect(screen.queryByRole('button', { name: 'Trennen' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Alle trennen' })).not.toBeInTheDocument();
  });

  it('zeigt den Leerzustand nicht, solange aktive Geräte vorhanden sind, und keine Historie', async () => {
    getDevicesHandler = () =>
      apiResponse(200, {
        devices: [
          deviceFixture({ id: 'device-1', name: 'Büro-PC' }),
          deviceFixture({
            id: 'device-2',
            name: 'Alter Laptop',
            status: 'revoked',
            revokedAt: '2026-11-15T09:00:00.000Z',
            sessions: [],
          }),
        ],
        maxActiveDevices: 10,
      });

    renderPage();
    await waitForDevices();

    expect(await screen.findByText('Büro-PC')).toBeInTheDocument();
    expect(screen.queryByText(EMPTY_TEXT)).not.toBeInTheDocument();
    expect(screen.queryByText('Frühere Geräte')).not.toBeInTheDocument();
    expectLimit(1, 10);
  });

  it('zeigt bei ausschließlich getrennten Geräten den Leerzustand und die Gerätehistorie', async () => {
    getDevicesHandler = () =>
      apiResponse(200, {
        devices: [
          deviceFixture({
            id: 'device-old',
            name: 'Alter PC',
            status: 'revoked',
            revokedAt: '2026-11-20T10:00:00.000Z',
            sessions: [],
          }),
        ],
        maxActiveDevices: 10,
      });

    renderPage();
    await waitForDevices();

    expect(await screen.findByText(EMPTY_TEXT)).toBeInTheDocument();
    expect(screen.getByText('Frühere Geräte')).toBeInTheDocument();
    expect(screen.getByText('Alter PC')).toBeInTheDocument();
    expect(
      within(screen.getByText('Alter PC').parentElement!).getByText('Getrennt'),
    ).toBeInTheDocument();
    expectLimit(0, 10);
    expect(screen.queryByRole('button', { name: 'Trennen' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Alle trennen' })).not.toBeInTheDocument();
  });

  it('listet mehrere verknüpfte Geräte mit Plattform, Status und Widerrufsaktionen', async () => {
    getDevicesHandler = () =>
      apiResponse(200, {
        devices: [
          deviceFixture({ id: 'device-1', name: 'Büro-PC' }),
          deviceFixture({
            id: 'device-2',
            name: 'MacBook',
            platform: 'darwin',
            appVersion: '1.1.0',
          }),
          deviceFixture({
            id: 'device-3',
            name: 'Alter Laptop',
            platform: 'linux',
            appVersion: null,
            status: 'revoked',
            revokedAt: '2026-11-15T09:00:00.000Z',
            sessions: [],
          }),
        ],
        maxActiveDevices: 10,
      });

    renderPage();
    await waitForDevices();

    for (const name of ['Büro-PC', 'MacBook', 'Alter Laptop']) {
      expect(await screen.findByText(name)).toBeInTheDocument();
    }
    expect(
      within(screen.getByText('MacBook').parentElement!).getByText('Aktiv'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByText('Alter Laptop').parentElement!).getByText('Getrennt'),
    ).toBeInTheDocument();
    expect(screen.getByText('macOS · v1.1.0')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Trennen' })).toHaveLength(2);
    expect(
      within(screen.getByText('Alter Laptop').closest('li')!).queryByRole('button', {
        name: 'Trennen',
      }),
    ).not.toBeInTheDocument();
    expectLimit(2, 10);
    expect(screen.queryByText('Frühere Geräte')).not.toBeInTheDocument();
    expect(screen.queryByText(/Das Geräte-Limit ist erreicht/)).not.toBeInTheDocument();
  });

  it('zeigt das Limit korrekt an und warnt bei 10 von 10 aktiven Geräten', async () => {
    const devices = Array.from({ length: 10 }, (_, index) =>
      deviceFixture({
        id: `device-${index + 1}`,
        name: `PC ${index + 1}`,
        sessions: [],
      }),
    );
    getDevicesHandler = () => apiResponse(200, { devices, maxActiveDevices: 10 });

    renderPage();
    await waitForDevices();

    expect(await screen.findByText('PC 1')).toBeInTheDocument();
    expect(screen.getByText('PC 10')).toBeInTheDocument();
    expectLimit(10, 10);
    expect(
      screen.getByText(
        'Das Geräte-Limit ist erreicht. Du hast 10 aktive Desktop-Geräte verknüpft. Trenne ein Gerät, bevor du ein neues verknüpfst.',
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Trennen' })).toHaveLength(10);
    expect(screen.getByRole('button', { name: 'Alle trennen' })).toBeEnabled();
  });

  it('warnt bei 9 von 10 Geräten noch nicht und übernimmt ein vom Server gemeldetes Limit', async () => {
    const devices = Array.from({ length: 10 }, (_, index) =>
      deviceFixture({
        id: `device-${index + 1}`,
        name: `PC ${index + 1}`,
        status: index === 9 ? ('revoked' as const) : ('active' as const),
        sessions: [],
      }),
    );
    getDevicesHandler = () => apiResponse(200, { devices, maxActiveDevices: 10 });

    const first = renderPage();
    await waitForDevices();
    expect(await screen.findByText('PC 1')).toBeInTheDocument();
    expectLimit(9, 10);
    expect(screen.queryByText(/Das Geräte-Limit ist erreicht/)).not.toBeInTheDocument();
    first.unmount();

    getDevicesHandler = () =>
      apiResponse(200, {
        devices: [deviceFixture({ id: 'device-a' }), deviceFixture({ id: 'device-b', name: 'PC B' })],
        maxActiveDevices: 2,
      });
    renderPage();
    await waitForDevices();
    expect(await screen.findByText('Büro-PC')).toBeInTheDocument();
    expectLimit(2, 2);
    expect(
      screen.getByText(
        'Das Geräte-Limit ist erreicht. Du hast 2 aktive Desktop-Geräte verknüpft. Trenne ein Gerät, bevor du ein neues verknüpfst.',
      ),
    ).toBeInTheDocument();
  });

  it('fällt ohne Server-Limit auf den Standardwert 10 zurück', async () => {
    getDevicesHandler = () => apiResponse(200, { devices: [] });

    renderPage();
    await waitForDevices();
    await screen.findByText(EMPTY_TEXT);
    expectLimit(0, 10);
  });

  it('öffnet vor dem Widerruf einen Bestätigungsdialog und bricht per Abbrechen und Escape ab', async () => {
    getDevicesHandler = () =>
      apiResponse(200, { devices: [deviceFixture()], maxActiveDevices: 10 });

    renderPage();
    await waitForDevices();
    await screen.findByText('Büro-PC');

    clickRevokeDevice();

    let dialog = screen.getByRole('dialog', { name: 'Desktop-Gerät trennen?' });
    expect(
      within(dialog).getByText(
        'Möchtest du „Büro-PC“ wirklich trennen? Die App wird sofort abgemeldet.',
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Abbrechen' })).toHaveFocus();
    expect(requests.filter((request) => request.method === 'DELETE')).toHaveLength(0);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(requests.filter((request) => request.method === 'DELETE')).toHaveLength(0);
    expect(screen.getByText('Büro-PC')).toBeInTheDocument();

    clickRevokeDevice();
    dialog = screen.getByRole('dialog');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(requests.filter((request) => request.method === 'DELETE')).toHaveLength(0);

    // Fokusfalle: Tab springt zwischen den beiden Dialogaktionen.
    clickRevokeDevice();
    const focusDialog = screen.getByRole('dialog');
    const cancelButton = within(focusDialog).getByRole('button', { name: 'Abbrechen' });
    const confirmButton = within(focusDialog).getByRole('button', { name: 'Gerät trennen' });
    expect(cancelButton).toHaveFocus();
    confirmButton.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(cancelButton).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(confirmButton).toHaveFocus();

    // Klick auf den Hintergrund schließt den Dialog ohne Widerruf.
    fireEvent.click(focusDialog.parentElement!);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(requests.filter((request) => request.method === 'DELETE')).toHaveLength(0);
    expect(screen.getByText('Büro-PC')).toBeInTheDocument();
  });

  it('widerruft ein eigenes Gerät nach Bestätigung, zeigt den Pending-Zustand und aktualisiert die Liste', async () => {
    let currentDevices = [deviceFixture()];
    const deleteRequest = deferred<Response>();
    let deleteCalls = 0;
    getDevicesHandler = () => apiResponse(200, { devices: currentDevices, maxActiveDevices: 10 });
    deleteDeviceHandler = (url) => {
      expect(url).toBe('/api/account/desktop/devices/device-1');
      deleteCalls += 1;
      return deleteRequest.promise;
    };

    renderPage();
    await waitForDevices();
    await screen.findByText('Büro-PC');

    clickRevokeDevice();
    confirmRevokeDialog();

    await waitFor(() => expect(deleteCalls).toBe(1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const pendingButton = await screen.findByRole('button', { name: 'Wird getrennt …' });
    expect(pendingButton).toBeDisabled();
    expect(pendingButton).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Alle trennen' })).toBeDisabled();

    fireEvent.click(pendingButton);
    fireEvent.click(pendingButton);
    expect(deleteCalls).toBe(1);

    // The API keeps revoked devices for the retention window; the UI must still
    // show the empty state because no active device is linked any more.
    currentDevices = [
      deviceFixture({
        status: 'revoked',
        revokedAt: '2026-12-02T12:35:00.000Z',
        sessions: [],
      }),
    ];
    await act(async () => {
      deleteRequest.resolve(
        apiResponse(200, { success: true, alreadyRevoked: false, sessionsRevoked: 1 }),
      );
    });

    expect(await screen.findByText('Desktop-Gerät wurde getrennt.')).toBeInTheDocument();
    expect(await screen.findByText(EMPTY_TEXT)).toBeInTheDocument();
    expect(screen.getByText('Frühere Geräte')).toBeInTheDocument();
    const historyHeader = screen.getByText('Büro-PC').parentElement!;
    expect(within(historyHeader).getByText('Getrennt')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Trennen' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Alle trennen' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Wird getrennt …' })).not.toBeInTheDocument();
    expectLimit(0, 10);
    expect(requests.filter((request) => request.method === 'DELETE')).toHaveLength(1);
    expect(
      requests.filter((request) => request.url === '/api/account/desktop/devices' && request.method === 'GET'),
    ).toHaveLength(2);
  });

  it('verweigert den Widerruf eines fremden oder ungültigen Geräts und behält die Liste', async () => {
    let mode: 'notFound' | 'server' = 'notFound';
    getDevicesHandler = () =>
      apiResponse(200, { devices: [deviceFixture({ id: 'foreign-device' })], maxActiveDevices: 10 });
    deleteDeviceHandler = (url) => {
      expect(url).toBe('/api/account/desktop/devices/foreign-device');
      return mode === 'notFound'
        ? apiResponse(404, { error: 'not_found', message: 'Gerät nicht gefunden.' })
        : apiResponse(500, { error: 'INTERNAL_ERROR', message: 'intern' });
    };

    renderPage();
    await waitForDevices();
    await screen.findByText('Büro-PC');

    clickRevokeDevice();
    confirmRevokeDialog();

    expect(await screen.findByText('Das Desktop-Gerät wurde nicht gefunden.')).toBeInTheDocument();
    expect(screen.getByText('Büro-PC')).toBeInTheDocument();
    expect(screen.queryByText('Desktop-Gerät wurde getrennt.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trennen' })).toBeEnabled();

    mode = 'server';
    clickRevokeDevice();
    confirmRevokeDialog();

    expect(
      await screen.findByText(
        'Der Server konnte die Anfrage nicht verarbeiten. Bitte versuche es später erneut.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('Das Desktop-Gerät wurde nicht gefunden.')).not.toBeInTheDocument();
    expect(screen.getByText('Büro-PC')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trennen' })).toBeEnabled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('widerruft alle Geräte über den Bestätigungsdialog und meldet den Erfolg', async () => {
    let currentDevices = [
      deviceFixture({ id: 'device-1', name: 'PC Eins' }),
      deviceFixture({ id: 'device-2', name: 'PC Zwei' }),
    ];
    const deleteAllRequest = deferred<Response>();
    let allCalls = 0;
    getDevicesHandler = () => apiResponse(200, { devices: currentDevices, maxActiveDevices: 10 });
    deleteAllHandler = () => {
      allCalls += 1;
      return deleteAllRequest.promise;
    };

    renderPage();
    await waitForDevices();
    expect(await screen.findByText('PC Eins')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Alle trennen' }));
    const dialog = screen.getByRole('dialog', { name: 'Alle Desktop-Geräte trennen?' });
    expect(
      within(dialog).getByText(
        'Möchtest du wirklich alle Desktop-Geräte trennen? Die Apps werden sofort abgemeldet.',
      ),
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

    currentDevices = [];
    await act(async () => {
      deleteAllRequest.resolve(
        apiResponse(200, { success: true, sessionsRevoked: 2, devicesRevoked: 2 }),
      );
    });

    expect(await screen.findByText('Alle Desktop-Geräte wurden getrennt.')).toBeInTheDocument();
    expect(await screen.findByText(EMPTY_TEXT)).toBeInTheDocument();
    expect(requests.filter((request) => request.method === 'DELETE')).toHaveLength(1);
  });

  it('hält die Geräteliste während der Aktualisierung und führt den Fokus nach dem Einzelwiderruf auf die Überschrift', async () => {
    let currentDevices = [deviceFixture()];
    const refreshRequest = deferred<Response>();
    let deviceGets = 0;
    getDevicesHandler = () => {
      deviceGets += 1;
      return deviceGets === 1
        ? apiResponse(200, { devices: currentDevices, maxActiveDevices: 10 })
        : refreshRequest.promise;
    };
    deleteDeviceHandler = () =>
      apiResponse(200, { success: true, alreadyRevoked: false, sessionsRevoked: 1 });

    renderPage();
    await waitForDevices();
    await screen.findByText('Büro-PC');

    const trigger = screen.getByRole('button', { name: 'Trennen' });
    trigger.focus();
    expect(trigger).toHaveFocus();
    fireEvent.click(trigger);
    expect(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Abbrechen' }),
    ).toHaveFocus();
    confirmRevokeDialog();

    expect(await screen.findByText('Desktop-Gerät wurde getrennt.')).toBeInTheDocument();
    await waitFor(() => expect(deviceGets).toBe(2));

    const heading = screen.getByRole('heading', { name: 'Verknüpfte Desktop-Geräte' });
    expect(heading).toHaveFocus();
    expect(heading).toHaveAttribute('tabindex', '-1');

    // Während der Aktualisierung bleibt die Liste im DOM und bedienbar.
    expect(screen.getByText('Büro-PC')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trennen' })).toBeEnabled();
    const refreshStatus = screen.getByText('Geräteliste wird aktualisiert …');
    const refreshStatusRegion = refreshStatus.closest('[role="status"]');
    expect(refreshStatusRegion).not.toBeNull();
    expect(refreshStatusRegion).toHaveAttribute('aria-live', 'polite');
    const busyRegion = heading.closest('section')!.querySelector('[aria-busy="true"]');
    expect(busyRegion).not.toBeNull();
    expect(within(busyRegion as HTMLElement).getByText('Büro-PC')).toBeInTheDocument();
    expect(
      screen.getByText('Desktop-Gerät wurde getrennt.').closest('[role="status"]'),
    ).not.toBeNull();

    currentDevices = [
      deviceFixture({
        status: 'revoked',
        revokedAt: '2026-12-02T12:35:00.000Z',
        sessions: [],
      }),
    ];
    await act(async () => {
      refreshRequest.resolve(apiResponse(200, { devices: currentDevices, maxActiveDevices: 10 }));
    });

    expect(await screen.findByText(EMPTY_TEXT)).toBeInTheDocument();
    expect(screen.getByText('Frühere Geräte')).toBeInTheDocument();
    expect(screen.queryByText('Geräteliste wird aktualisiert …')).not.toBeInTheDocument();
    expect(heading.closest('section')!.querySelector('[aria-busy="true"]')).toBeNull();
    expect(heading).toHaveFocus();
    expect(screen.getByText('Büro-PC')).toBeInTheDocument();
  });

  it('führt den Fokus nach dem Widerruf aller Geräte auf die Überschrift und hält die Liste bis zum Ende der Aktualisierung', async () => {
    const refreshRequest = deferred<Response>();
    let deviceGets = 0;
    getDevicesHandler = () => {
      deviceGets += 1;
      return deviceGets === 1
        ? apiResponse(200, {
            devices: [
              deviceFixture({ id: 'device-1', name: 'PC Eins' }),
              deviceFixture({ id: 'device-2', name: 'PC Zwei' }),
            ],
            maxActiveDevices: 10,
          })
        : refreshRequest.promise;
    };
    deleteAllHandler = () =>
      apiResponse(200, { success: true, sessionsRevoked: 2, devicesRevoked: 2 });

    renderPage();
    await waitForDevices();
    expect(await screen.findByText('PC Eins')).toBeInTheDocument();

    const allButton = screen.getByRole('button', { name: 'Alle trennen' });
    allButton.focus();
    fireEvent.click(allButton);
    expect(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Abbrechen' }),
    ).toHaveFocus();
    confirmRevokeDialog('all');

    expect(await screen.findByText('Alle Desktop-Geräte wurden getrennt.')).toBeInTheDocument();
    await waitFor(() => expect(deviceGets).toBe(2));

    const heading = screen.getByRole('heading', { name: 'Verknüpfte Desktop-Geräte' });
    expect(heading).toHaveFocus();
    expect(screen.getByText('Geräteliste wird aktualisiert …')).toBeInTheDocument();
    expect(screen.getByText('PC Eins')).toBeInTheDocument();
    expect(screen.getByText('PC Zwei')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Alle trennen' })).toBeEnabled();

    await act(async () => {
      refreshRequest.resolve(apiResponse(200, { devices: [], maxActiveDevices: 10 }));
    });

    expect(await screen.findByText(EMPTY_TEXT)).toBeInTheDocument();
    expect(screen.queryByText('PC Eins')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Alle trennen' })).not.toBeInTheDocument();
    expect(screen.queryByText('Geräteliste wird aktualisiert …')).not.toBeInTheDocument();
    expect(heading).toHaveFocus();
  });

  it('behält Fokus und Bedienbarkeit, wenn die Aktualisierung nach dem Widerruf fehlschlägt', async () => {
    const refreshRequest = deferred<Response>();
    let deviceGets = 0;
    getDevicesHandler = () => {
      deviceGets += 1;
      if (deviceGets === 1) {
        return apiResponse(200, { devices: [deviceFixture()], maxActiveDevices: 10 });
      }
      if (deviceGets === 2) return refreshRequest.promise;
      return apiResponse(200, { devices: [deviceFixture()], maxActiveDevices: 10 });
    };
    deleteDeviceHandler = () =>
      apiResponse(200, { success: true, alreadyRevoked: false, sessionsRevoked: 1 });

    renderPage();
    await waitForDevices();
    await screen.findByText('Büro-PC');

    clickRevokeDevice();
    confirmRevokeDialog();

    expect(await screen.findByText('Desktop-Gerät wurde getrennt.')).toBeInTheDocument();
    await waitFor(() => expect(deviceGets).toBe(2));
    const heading = screen.getByRole('heading', { name: 'Verknüpfte Desktop-Geräte' });
    expect(heading).toHaveFocus();
    expect(screen.getByText('Geräteliste wird aktualisiert …')).toBeInTheDocument();
    expect(screen.getByText('Büro-PC')).toBeInTheDocument();

    await act(async () => {
      refreshRequest.resolve(apiResponse(500, { error: 'INTERNAL_ERROR' }));
    });

    const errorMessage =
      'Der Server konnte die Anfrage nicht verarbeiten. Bitte versuche es später erneut.';
    expect(await screen.findByText(errorMessage)).toBeInTheDocument();
    expect(heading).toHaveFocus();
    expect(screen.queryByText('Büro-PC')).not.toBeInTheDocument();
    expect(screen.queryByText('Geräteliste wird aktualisiert …')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(errorMessage);
    expect(screen.getByText('Desktop-Gerät wurde getrennt.')).toBeInTheDocument();

    const retryButton = screen.getByRole('button', { name: 'Erneut versuchen' });
    expect(retryButton).toBeEnabled();
    retryButton.focus();
    expect(retryButton).toHaveFocus();
    fireEvent.click(retryButton);

    // Der Retry entfernt die Fehlermeldung; der Fokus bleibt auf der Überschrift.
    expect(heading).toHaveFocus();
    expect(await screen.findByText('Büro-PC')).toBeInTheDocument();
    expect(heading).toHaveFocus();
    expect(deviceGets).toBe(3);
  });

  it('stellt den Dialogfokus per Escape und Abbrechen wieder her und hält die Tastaturbedienung stabil', async () => {
    let currentDevices = [deviceFixture()];
    getDevicesHandler = () =>
      apiResponse(200, { devices: currentDevices, maxActiveDevices: 10 });

    renderPage();
    await waitForDevices();
    await screen.findByText('Büro-PC');

    const trigger = screen.getByRole('button', { name: 'Trennen' });
    trigger.focus();
    expect(trigger).toHaveFocus();
    fireEvent.click(trigger);

    let dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Abbrechen' })).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    trigger.focus();
    fireEvent.click(trigger);
    dialog = screen.getByRole('dialog');
    const cancelButton = within(dialog).getByRole('button', { name: 'Abbrechen' });
    const confirmButton = within(dialog).getByRole('button', { name: 'Gerät trennen' });
    expect(cancelButton).toHaveFocus();
    confirmButton.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(cancelButton).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(confirmButton).toHaveFocus();

    fireEvent.click(cancelButton);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    currentDevices = [
      deviceFixture({
        status: 'revoked',
        revokedAt: '2026-12-02T12:35:00.000Z',
        sessions: [],
      }),
    ];
    trigger.focus();
    fireEvent.click(trigger);
    dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Gerät trennen' }));

    expect(await screen.findByText('Desktop-Gerät wurde getrennt.')).toBeInTheDocument();
    expect(await screen.findByText(EMPTY_TEXT)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Verknüpfte Desktop-Geräte' })).toHaveFocus();
  });

  it('hält den Fokus nach einem fehlgeschlagenen Widerruf auf der Überschrift und gibt die Aktion wieder frei', async () => {
    getDevicesHandler = () =>
      apiResponse(200, { devices: [deviceFixture()], maxActiveDevices: 10 });
    deleteDeviceHandler = () => apiResponse(500, { error: 'INTERNAL_ERROR' });

    renderPage();
    await waitForDevices();
    await screen.findByText('Büro-PC');

    const trigger = screen.getByRole('button', { name: 'Trennen' });
    trigger.focus();
    fireEvent.click(trigger);
    confirmRevokeDialog();

    expect(
      await screen.findByText(
        'Der Server konnte die Anfrage nicht verarbeiten. Bitte versuche es später erneut.',
      ),
    ).toBeInTheDocument();
    const heading = screen.getByRole('heading', { name: 'Verknüpfte Desktop-Geräte' });
    expect(heading).toHaveFocus();

    const enabledTrigger = screen.getByRole('button', { name: 'Trennen' });
    expect(enabledTrigger).toBeEnabled();
    enabledTrigger.focus();
    expect(enabledTrigger).toHaveFocus();
    fireEvent.click(enabledTrigger);
    expect(screen.getByRole('dialog', { name: 'Desktop-Gerät trennen?' })).toBeInTheDocument();
  });

  it('zeigt einen eigenen Ladezustand für die Geräte', async () => {
    const pendingDevices = deferred<Response>();
    getDevicesHandler = () => pendingDevices.promise;

    renderPage();
    await waitForDevices();

    expect(await screen.findByText('Desktop-Geräte werden geladen …')).toBeInTheDocument();
    expect(screen.queryByText(EMPTY_TEXT)).not.toBeInTheDocument();
    expect(screen.queryByText('Büro-PC')).not.toBeInTheDocument();
    expect(screen.queryByText(/Aktive Geräte:/)).not.toBeInTheDocument();

    await act(async () => {
      pendingDevices.resolve(
        apiResponse(200, { devices: [deviceFixture()], maxActiveDevices: 10 }),
      );
    });

    expect(await screen.findByText('Büro-PC')).toBeInTheDocument();
    expect(screen.queryByText('Desktop-Geräte werden geladen …')).not.toBeInTheDocument();
  });

  it('behandelt fehlerhafte API-Antworten beim Laden und bietet einen Retry an', async () => {
    let calls = 0;
    getDevicesHandler = () => {
      calls += 1;
      return calls === 1
        ? apiResponse(500, { error: 'INTERNAL_ERROR' })
        : apiResponse(200, { devices: [deviceFixture()], maxActiveDevices: 10 });
    };

    renderPage();
    await waitForDevices();

    expect(
      await screen.findByText(
        'Der Server konnte die Anfrage nicht verarbeiten. Bitte versuche es später erneut.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(EMPTY_TEXT)).not.toBeInTheDocument();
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
    [401, { error: 'UNAUTHORIZED' }, 'Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.'],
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
    [400, { error: 'BAD_REQUEST' }, 'Die Desktop-Geräte konnten nicht geladen werden. Bitte versuche es erneut.'],
  ])('ordnet Ladefehler %i einer verständlichen Meldung zu', async (status, body, message) => {
    getDevicesHandler = () => apiResponse(status, body);

    renderPage();
    await waitForDevices();

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByText(EMPTY_TEXT)).not.toBeInTheDocument();
  });

  it('behandelt unlesbare und strukturell ungültige Antworten als Ladefehler', async () => {
    getDevicesHandler = () => unparsableResponse(200);

    const first = renderPage();
    await waitForDevices();
    expect(
      await screen.findByText(
        'Die Desktop-Geräte konnten nicht geladen werden. Bitte versuche es erneut.',
      ),
    ).toBeInTheDocument();
    first.unmount();

    getDevicesHandler = () => apiResponse(200, { devices: null });
    renderPage();
    await waitForDevices();
    expect(
      await screen.findByText(
        'Die Desktop-Geräte konnten nicht geladen werden. Bitte versuche es erneut.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(EMPTY_TEXT)).not.toBeInTheDocument();
  });

  it('rendert die englische Übersetzung vollständig und formatiert Daten in der aktiven Sprache', async () => {
    getDevicesHandler = () =>
      apiResponse(200, {
        devices: [
          deviceFixture({ id: 'device-1', name: 'Office PC' }),
          deviceFixture({ id: 'device-2', name: 'Home PC' }),
        ],
        maxActiveDevices: 2,
      });

    renderPage('en');
    await waitForDevices('en');

    expect(await screen.findByText('Office PC')).toBeInTheDocument();
    expect(screen.getByText('Linked desktop devices')).toBeInTheDocument();
    expectLimit(2, 2, 'en');
    expect(
      screen.getByText(
        'You have reached the device limit. You have linked 2 active desktop devices. Disconnect a device before you link a new one.',
      ),
    ).toBeInTheDocument();

    const en = createFormatters('en');
    const de = createFormatters('de');
    expect(en.dateTime(CREATED)).not.toBe(de.dateTime(CREATED));
    const officeRow = screen.getByText('Office PC').closest('li')!;
    expect(within(officeRow).getByText(`Linked since: ${en.dateTime(CREATED)}`)).toBeInTheDocument();
    expect(within(officeRow).getByText(`Last activity: ${en.dateTime(LAST_SEEN)}`)).toBeInTheDocument();
    expect(within(officeRow).getByText('Sessions (2)')).toBeInTheDocument();

    fireEvent.click(
      within(screen.getByText('Office PC').closest('li')!).getByRole('button', {
        name: 'Disconnect',
      }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Disconnect desktop device?' });
    expect(
      within(dialog).getByText(
        'Really disconnect “Office PC”? The app will be signed out immediately.',
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Disconnect device' })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(requests.filter((request) => request.method === 'DELETE')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Disconnect all' }));
    const allDialog = screen.getByRole('dialog', { name: 'Disconnect all desktop devices?' });
    expect(within(allDialog).getByRole('button', { name: 'Disconnect all devices' })).toBeInTheDocument();
    fireEvent.click(within(allDialog).getByRole('button', { name: 'Cancel' }));
  });

  it('zeigt auch den englischen Leerzustand mit Verknüpfungshinweis', async () => {
    renderPage('en');
    await waitForDevices('en');

    expect(await screen.findByText(EMPTY_TEXT_EN)).toBeInTheDocument();
    expect(screen.getByText('How to link a device:')).toBeInTheDocument();
    expect(screen.getByText(/Open the WebRadio desktop app/)).toBeInTheDocument();
    expectLimit(0, 10, 'en');
  });

  it('verwendet ohne Anmeldung keine Gerätedaten und leitet zur Anmeldung um', async () => {
    mockGetSession.mockResolvedValue(null);

    renderPage();
    await waitFor(() => {
      expect(router.push).toHaveBeenCalledWith('/auth/login?callbackUrl=/account/profile');
    });
    expect(screen.getByText('Profil wird geladen...')).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Verknüpfte Desktop-Geräte' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Büro-PC')).not.toBeInTheDocument();
    expect(screen.queryByText(EMPTY_TEXT)).not.toBeInTheDocument();
    expect(requests).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('lädt bei einem fehlgeschlagenen Profilabruf keine Geräte und leitet zur Anmeldung um', async () => {
    profileHandler = () => apiResponse(500, { error: 'INTERNAL_ERROR' });

    renderPage();
    await waitFor(() => {
      expect(router.push).toHaveBeenCalledWith('/auth/login?callbackUrl=/account/profile');
    });
    expect(screen.queryByText('Büro-PC')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Verknüpfte Desktop-Geräte' })).not.toBeInTheDocument();
    expect(
      requests.filter((request) => request.url === '/api/account/desktop/devices'),
    ).toHaveLength(0);
  });

  it('bleibt für schmale und breite Ansichten responsiv strukturiert', async () => {
    getDevicesHandler = () =>
      apiResponse(200, { devices: [deviceFixture()], maxActiveDevices: 10 });

    renderPage();
    await waitForDevices();
    await screen.findByText('Büro-PC');

    const section = screen
      .getByRole('heading', { name: 'Verknüpfte Desktop-Geräte' })
      .closest('section')!;
    expect(section.className).toContain('p-4');
    expect(section.className).toContain('sm:p-6');

    const row = screen.getByText('Büro-PC').closest('li')!;
    const layout = row.querySelector('div.flex');
    expect(layout?.className).toContain('flex-col');
    expect(layout?.className).toContain('sm:flex-row');
    const revokeButton = within(row).getByRole('button', { name: 'Trennen' });
    expect(revokeButton.className).toContain('self-start');
    expect(revokeButton.className).toContain('sm:self-auto');

    fireEvent.click(revokeButton);
    const dialog = screen.getByRole('dialog');
    expect(dialog.className).toContain('max-w-md');
    expect(dialog.className).toContain('w-full');
  });
});
