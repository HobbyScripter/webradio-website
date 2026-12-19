/**
 * UI tests for the notification bell, inbox center and preferences matrix.
 * Uses the real components; only `fetch` is stubbed.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { I18nProvider } from '@/i18n/provider';
import de from '@/i18n/messages/de.json';
import NotificationBell from '@/components/notifications/NotificationBell';
import NotificationsCenter from '@/components/notifications/NotificationsCenter';
import NotificationPreferencesForm from '@/components/notifications/NotificationPreferencesForm';
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CHANNELS,
  MANDATORY_CATEGORIES,
} from '@/lib/notifications/catalog';
import type {
  NotificationPreferenceCell,
  NotificationPreferencesView,
  NotificationView,
} from '@/lib/notifications/service';

const fetchMock = jest.fn();

function renderLocalized(ui: React.ReactElement) {
  return render(
    <I18nProvider locale="de" messages={de as never}>
      {ui}
    </I18nProvider>,
  );
}
const originalFetch = global.fetch;

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

afterAll(() => {
  global.fetch = originalFetch;
});

function notification(overrides: Partial<NotificationView> = {}): NotificationView {
  return {
    id: 'n1',
    category: 'NEWS',
    priority: 'INFO',
    mandatory: false,
    title: 'Neue Ankündigung: Test',
    body: 'Ein neuer Beitrag ist verfügbar.',
    linkPath: '/news/test',
    read: false,
    archived: false,
    readAt: null,
    archivedAt: null,
    createdAt: '2026-12-18T09:00:00.000Z',
    expiresAt: '2027-03-18T09:00:00.000Z',
    ...overrides,
  };
}

function jsonResponse(body: unknown, ok = true, status = 200) {
  return Promise.resolve({
    ok,
    status,
    json: async () => body,
  });
}

describe('NotificationBell', () => {
  it('shows the unread badge, caps large counts and updates from inbox events', async () => {
    renderLocalized(<NotificationBell initialUnreadCount={120} />);
    const link = screen.getByRole('link', { name: 'Benachrichtigungen (120 ungelesen)' });
    expect(within(link).getByText('99+')).toBeInTheDocument();
    expect(link.getAttribute('href')).toContain('/account/notifications');

    act(() => {
      window.dispatchEvent(new CustomEvent('notifications:changed', { detail: 0 }));
    });
    const updated = screen.getByRole('link', { name: 'Benachrichtigungen (0 ungelesen)' });
    expect(within(updated).queryByText('0')).not.toBeInTheDocument();
  });

  it('hides the badge when there are no unread notifications', () => {
    renderLocalized(<NotificationBell initialUnreadCount={0} variant="mobile" />);
    const link = screen.getByRole('link', { name: 'Benachrichtigungen (0 ungelesen)' });
    expect(link.querySelector('span')).toBeNull();
  });
});

describe('NotificationsCenter', () => {
  it('groups entries by day and shows priority and mandatory markers', () => {
    const items = [
      notification({ id: 'today-info', createdAt: '2026-12-18T09:00:00.000Z' }),
      notification({
        id: 'yesterday-warning',
        createdAt: '2026-12-17T09:00:00.000Z',
        priority: 'WARNING',
        category: 'SECURITY',
        mandatory: true,
        title: 'Passwort geändert',
        body: 'Sicherheitshinweis',
      }),
      notification({
        id: 'earlier-critical',
        createdAt: '2026-12-01T09:00:00.000Z',
        priority: 'CRITICAL',
        title: 'Konto gesperrt',
        body: 'Gesperrt',
        category: 'ACCOUNT',
      }),
    ];
    const { container } = renderLocalized(
      <NotificationsCenter
        initialItems={items}
        initialNextCursor={null}
        initialUnreadCount={3}
        initialTotal={3}
        referenceTime="2026-12-18T12:00:00.000Z"
      />,
    );
    expect(screen.getByText('Heute')).toBeInTheDocument();
    expect(screen.getByText('Gestern')).toBeInTheDocument();
    expect(screen.getByText('Früher')).toBeInTheDocument();
    expect(screen.getByText('Warnung')).toBeInTheDocument();
    expect(screen.getByText('Kritisch')).toBeInTheDocument();
    expect(screen.getByText('Pflichtmitteilung')).toBeInTheDocument();
    expect(screen.getByText('3 ungelesen')).toBeInTheDocument();
    expect(container.querySelectorAll('ul > li')).toHaveLength(3);
  });

  it('marks one entry as read and archives it through the account API', async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/read?')) {
        return jsonResponse({
          notification: notification({ read: true, readAt: '2026-12-18T10:00:00.000Z' }),
        });
      }
      if (url.includes('/archive?')) {
        return jsonResponse({ notification: notification({ archived: true }) });
      }
      return jsonResponse({ notifications: [], nextCursor: null, unreadCount: 0, total: 0 });
    });

    renderLocalized(
      <NotificationsCenter
        initialItems={[notification()]}
        initialNextCursor={null}
        initialUnreadCount={1}
        initialTotal={1}
        referenceTime="2026-12-18T12:00:00.000Z"
      />,
    );
    expect(screen.getByText('1 ungelesen')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Als gelesen markieren' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/api/account/notifications/n1/read?locale=de'),
        expect.objectContaining({ method: 'POST' }),
      );
    });
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Als gelesen markieren' })).not.toBeInTheDocument();
    });
    expect(screen.getByText('Gelesen')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Archivieren' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/api/account/notifications/n1/archive?locale=de'),
        expect.objectContaining({ method: 'POST' }),
      );
    });
    await waitFor(() => {
      expect(screen.getByText('Keine Benachrichtigungen')).toBeInTheDocument();
    });
  });

  it('reloads with category and status filters and shows a retry state on failure', async () => {
    fetchMock
      .mockImplementationOnce(() => jsonResponse({ error: 'BOOM' }, false, 500))
      .mockImplementationOnce(() =>
        jsonResponse({ notifications: [], nextCursor: null, unreadCount: 0, total: 0 }),
      );
    renderLocalized(
      <NotificationsCenter
        initialItems={[notification()]}
        initialNextCursor={null}
        initialUnreadCount={1}
        initialTotal={1}
        referenceTime="2026-12-18T12:00:00.000Z"
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Ungelesen' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('status=unread'),
        expect.objectContaining({ credentials: 'same-origin' }),
      );
    });
    expect(await screen.findByText('Benachrichtigungen konnten nicht geladen werden.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Kategorie'), { target: { value: 'NEWS' } });
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('category=NEWS'),
        expect.anything(),
      );
    });
    expect(await screen.findByText('Keine Benachrichtigungen')).toBeInTheDocument();
  });
});

describe('NotificationPreferencesForm', () => {
  function buildPreferences(): NotificationPreferencesView {
    const preferences: NotificationPreferenceCell[] = [];
    for (const category of NOTIFICATION_CATEGORIES) {
      for (const channel of NOTIFICATION_CHANNELS) {
        const available = channel === 'IN_APP';
        const locked = channel === 'IN_APP' && MANDATORY_CATEGORIES.includes(category);
        preferences.push({
          category,
          channel,
          enabled: available,
          defaultEnabled: available,
          available,
          locked,
        });
      }
    }
    return {
      categories: NOTIFICATION_CATEGORIES.map((category) => ({
        category,
        mandatoryInApp: MANDATORY_CATEGORIES.includes(category),
      })),
      channels: NOTIFICATION_CHANNELS.map((channel) => ({
        channel,
        available: channel === 'IN_APP',
        external: channel !== 'IN_APP',
      })),
      preferences,
      newsCategories: [],
    };
  }

  it('locks mandatory in-app cells, disables prepared external channels and saves changes', async () => {
    const initial = buildPreferences();
    fetchMock.mockImplementationOnce(() =>
      jsonResponse({ preferences: initial }),
    );
    renderLocalized(<NotificationPreferencesForm initialPreferences={initial} />);

    const securityInApp = screen.getByRole('checkbox', {
      name: 'Sicherheit – In-App',
    }) as HTMLInputElement;
    expect(securityInApp.checked).toBe(true);
    expect(securityInApp.disabled).toBe(true);

    const newsInApp = screen.getByRole('checkbox', {
      name: 'News und Ankündigungen – In-App',
    }) as HTMLInputElement;
    expect(newsInApp.checked).toBe(true);
    expect(newsInApp.disabled).toBe(false);

    const newsEmail = screen.getByRole('checkbox', {
      name: 'News und Ankündigungen – E-Mail',
    }) as HTMLInputElement;
    expect(newsEmail.checked).toBe(false);
    expect(newsEmail.disabled).toBe(true);
    expect(screen.getAllByText('In Vorbereitung').length).toBeGreaterThan(0);

    fireEvent.click(newsInApp);
    fireEvent.click(screen.getByRole('button', { name: 'Einstellungen speichern' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/account/notifications/preferences',
        expect.objectContaining({ method: 'PATCH', credentials: 'same-origin' }),
      );
    });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as {
      preferences: { category: string; channel: string; enabled: boolean }[];
    };
    expect(
      body.preferences.find((cell) => cell.category === 'NEWS' && cell.channel === 'IN_APP'),
    ).toEqual({ category: 'NEWS', channel: 'IN_APP', enabled: false });
    expect(
      body.preferences.find((cell) => cell.category === 'SECURITY' && cell.channel === 'IN_APP'),
    ).toBeUndefined();
    expect(await screen.findByText('Einstellungen gespeichert.')).toBeInTheDocument();
    expect(screen.getByText('Sicherheits- und Pflichtmitteilungen lassen sich nicht vollständig deaktivieren.')).toBeInTheDocument();
  });

  it('lets users opt out of individual news categories and sends the opt-out', async () => {
    const initial = {
      ...buildPreferences(),
      newsCategories: [
        { categoryId: 'cat-1', slug: 'sicherheit', name: 'Sicherheit', icon: 'shield', color: '#ef4444', enabled: true },
      ],
    };
    fetchMock.mockImplementationOnce(() => jsonResponse({ preferences: initial }));
    renderLocalized(<NotificationPreferencesForm initialPreferences={initial} />);

    expect(screen.getByText('News-Kategorien')).toBeInTheDocument();
    const toggle = screen.getByRole('checkbox', {
      name: 'Benachrichtigungen für Kategorie: Sicherheit',
    }) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole('button', { name: 'Einstellungen speichern' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as {
      newsCategories: { categoryId: string; enabled: boolean }[];
    };
    expect(body.newsCategories).toEqual([{ categoryId: 'cat-1', enabled: false }]);
  });
});
