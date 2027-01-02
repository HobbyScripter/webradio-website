import Link from '@/i18n/navigation';
import { fireEvent, render, screen } from '@testing-library/react';
import CatalogCard from '@/components/public/CatalogCard';
import HeroDownloadCta, { pickHeroAsset, type HeroAsset } from '@/components/public/home/HeroDownloadCta';
import ProductPreview from '@/components/public/home/ProductPreview';
import MobileMenu from '@/components/public/MobileMenu';
import CatalogPagination from '@/components/public/CatalogPagination';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { formatFileSize } from '@/lib/format';

const item = {
  slug: 'alpha-plugin',
  name: 'Alpha Plugin',
  description: 'Eine Erweiterung für Playlists.',
  developerName: 'Studio Nord',
  tags: ['audio', 'playlist'],
  downloads: 12,
  latestVersion: '1.4.0',
  updatedAt: '2026-10-24T12:00:00.000Z',
};

describe('CatalogCard', () => {
  it('renders only real metadata and links to the detail page', () => {
    render(<CatalogCard item={item} kind="plugin" basePath="/plugins" />);

    const link = screen.getByRole('link', { name: /Alpha Plugin/ });
    expect(link).toHaveAttribute('href', '/de/plugins/alpha-plugin');
    expect(screen.getByText('von Studio Nord')).toBeInTheDocument();
    expect(screen.getByText('v1.4.0')).toBeInTheDocument();
    expect(screen.getByText('audio')).toBeInTheDocument();
    expect(screen.getByText(/Zuletzt aktualisiert 24\. Oktober 2026/)).toBeInTheDocument();
  });

  it('does not label a theme as a plugin', () => {
    render(<CatalogCard item={item} kind="theme" basePath="/themes" />);
    expect(screen.getByText('Theme')).toBeInTheDocument();
    expect(screen.queryByText('Plugin')).not.toBeInTheDocument();
  });

  it('shows a decorative theme-colour placeholder instead of a pseudo screenshot', () => {
    const { container } = render(
      <CatalogCard
        item={{ ...item, imageUrl: null }}
        kind="theme"
        basePath="/themes"
      />,
    );

    expect(container.querySelector('[data-placeholder="theme"]')).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
    expect(screen.queryByText(/App-Vorschau|App preview/i)).not.toBeInTheDocument();
  });

  it('shows a plugin-icon placeholder for plugins without a preview', () => {
    const { container } = render(
      <CatalogCard item={{ ...item, imageUrl: null }} kind="plugin" basePath="/plugins" />,
    );

    expect(container.querySelector('[data-placeholder="plugin"]')).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
  });

  it('prefers the entry own screenshot and clamps the description to two lines', () => {
    const { container } = render(
      <CatalogCard
        item={{ ...item, imageUrl: 'https://example.test/alpha.png' }}
        kind="plugin"
        basePath="/plugins"
      />,
    );

    expect(screen.getByAltText('Alpha Plugin')).toHaveAttribute('src', 'https://example.test/alpha.png');
    expect(screen.getByText('Eine Erweiterung für Playlists.')).toHaveClass('line-clamp-2');
    expect(container.querySelector('[data-placeholder]')).toBeNull();
    expect(screen.queryByText(/App-Vorschau|App preview/i)).not.toBeInTheDocument();
  });
});

describe('ProductPreview', () => {
  const images = [
    {
      id: 'main',
      label: 'Hauptfenster',
      src: '/screenshots/01-main-de.png',
      alt: 'Hauptfenster der App',
      caption: 'Hauptfenster',
      width: 1100,
      height: 700,
    },
    {
      id: 'themes',
      label: 'Themes',
      src: '/screenshots/02-themes-de.png',
      alt: 'Themes der App',
      caption: 'Themes',
    },
    {
      id: 'plugins',
      label: 'Plugins',
      src: '/screenshots/08-plugins-en.png',
      alt: 'Plugins der App',
      caption: 'Plugins',
    },
  ];

  function renderGallery() {
    return render(
      <ProductPreview
        eyebrow="Produktvorschau"
        title="WebRadio im Überblick"
        description="Alles in einem Fenster."
        placeholderTitle="App-Vorschau"
        placeholderBody="Screenshot folgt."
        windowLabel="WebRadio Desktop"
        images={images}
        highlights={[{ title: 'Ein Fenster für alles', body: 'Sender suchen und hören.' }]}
      />,
    );
  }

  it('shows the main window first with all three tabs', () => {
    renderGallery();

    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Hauptfenster', 'Themes', 'Plugins']);
    expect(screen.getByRole('tab', { name: 'Hauptfenster' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByAltText('Hauptfenster der App')).toBeInTheDocument();
  });

  it('switches the large image by click and arrow keys', () => {
    renderGallery();

    fireEvent.click(screen.getByRole('tab', { name: 'Themes' }));
    expect(screen.getByRole('tab', { name: 'Themes' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Hauptfenster' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByAltText('Themes der App')).toBeInTheDocument();

    fireEvent.keyDown(screen.getByRole('tab', { name: 'Themes' }), { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Plugins' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByAltText('Plugins der App')).toBeInTheDocument();
  });

  it('points every tab at the one stable tab panel', () => {
    renderGallery();

    const panel = screen.getByRole('tabpanel');
    for (const tab of screen.getAllByRole('tab')) {
      expect(tab).toHaveAttribute('aria-controls', panel.id);
    }
    expect(screen.getByAltText('Hauptfenster der App')).toBeInTheDocument();
  });
});

describe('HeroDownloadCta', () => {
  const originalUserAgent = Object.getOwnPropertyDescriptor(window.navigator, 'userAgent');
  const originalPlatform = Object.getOwnPropertyDescriptor(window.navigator, 'platform');
  const asset: HeroAsset = {
    id: 7,
    name: 'WebRadio-Setup-1.0.7.exe',
    platform: 'windows',
    platformLabel: 'Windows (x64)',
    size: 130_400_000,
    downloadUrl: 'https://example.test/WebRadio-Setup-1.0.7.exe',
  };
  const linuxAsset: HeroAsset = {
    id: 8,
    name: 'WebRadio-1.0.7-linux-x86_64.AppImage',
    platform: 'linux',
    platformLabel: 'Linux (x86_64)',
    size: 153_600_000,
    downloadUrl: 'https://example.test/WebRadio-1.0.7-linux-x86_64.AppImage',
  };
  const archAsset: HeroAsset = {
    id: 9,
    name: 'webradio-1.0.7-1-x86_64.pkg.tar.zst',
    platform: 'arch',
    platformLabel: 'Arch Linux (x86_64)',
    size: 42_500_000,
    downloadUrl: 'https://example.test/webradio-1.0.7-1-x86_64.pkg.tar.zst',
  };
  const labels = {
    forOs: 'Für {os} herunterladen (v{version}, {size})',
    generic: 'Downloads öffnen',
    otherPlatforms: 'Andere Plattformen',
    copyLink: 'Link kopieren',
    copyLinkContext: 'Download-Link für {os}',
    copyLinkCopied: 'Link kopiert',
    copyLinkError: 'Kopieren nicht möglich',
  };

  function setNavigator(userAgent: string, platform: string): void {
    Object.defineProperty(window.navigator, 'userAgent', { configurable: true, value: userAgent });
    Object.defineProperty(window.navigator, 'platform', { configurable: true, value: platform });
  }

  afterEach(() => {
    if (originalUserAgent) {
      Object.defineProperty(window.navigator, 'userAgent', originalUserAgent);
    } else {
      delete (window.navigator as unknown as Record<string, unknown>).userAgent;
    }
    if (originalPlatform) {
      Object.defineProperty(window.navigator, 'platform', originalPlatform);
    } else {
      delete (window.navigator as unknown as Record<string, unknown>).platform;
    }
  });

  it('falls back to #downloads on an unknown OS and keeps the small secondary link', () => {
    setNavigator('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel');

    render(
      <HeroDownloadCta assets={[asset]} version="1.0.7" locale="de" labels={labels} />,
    );

    expect(screen.getByRole('link', { name: 'Downloads öffnen' })).toHaveAttribute(
      'href',
      '#downloads',
    );
    expect(screen.getByRole('link', { name: 'Andere Plattformen' })).toHaveAttribute(
      'href',
      '#downloads',
    );
  });

  it('selects the Windows package with version and real size after mount', async () => {
    setNavigator('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Win32');
    const size = formatFileSize(asset.size, 'de');

    render(
      <HeroDownloadCta assets={[asset]} version="1.0.7" locale="de" labels={labels} />,
    );

    const link = await screen.findByRole('link', {
      name: `Für Windows herunterladen (v1.0.7, ${size})`,
    });
    expect(link).toHaveAttribute('href', '/api/downloads/7?src=home');
    expect(screen.getByRole('link', { name: 'Andere Plattformen' })).toHaveAttribute(
      'href',
      '#downloads',
    );
  });

  it('selects the Linux AppImage for x86_64 Linux after mount', async () => {
    setNavigator('Mozilla/5.0 (X11; Linux x86_64)', 'Linux x86_64');
    const size = formatFileSize(linuxAsset.size, 'de');

    render(
      <HeroDownloadCta
        assets={[asset, linuxAsset, archAsset]}
        version="1.0.7"
        locale="de"
        labels={labels}
      />,
    );

    const link = await screen.findByRole('link', {
      name: `Für Linux herunterladen (v1.0.7, ${size})`,
    });
    expect(link).toHaveAttribute('href', '/api/downloads/8?src=home');
  });

  it.each([
    ['ChromeOS', 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0)', 'Linux x86_64'],
    ['Linux on ARM', 'Mozilla/5.0 (X11; Linux aarch64)', 'Linux aarch64'],
    ['32-bit Linux', 'Mozilla/5.0 (X11; Linux i686)', 'Linux i686'],
  ])('falls back to #downloads on %s', (_name, userAgent, platform) => {
    setNavigator(userAgent, platform);

    render(
      <HeroDownloadCta
        assets={[asset, linuxAsset, archAsset]}
        version="1.0.7"
        locale="de"
        labels={labels}
      />,
    );

    expect(screen.getByRole('link', { name: 'Downloads öffnen' })).toHaveAttribute(
      'href',
      '#downloads',
    );
  });

  it('offers a copy-link button for the desktop download on mobile', async () => {
    setNavigator(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
      'Linux armv8l',
    );
    const writeText = jest.fn().mockResolvedValue(undefined);
    const originalClipboard = Object.getOwnPropertyDescriptor(window.navigator, 'clipboard');
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    try {
      render(
        <HeroDownloadCta
          assets={[asset, linuxAsset, archAsset]}
          version="1.0.7"
          locale="de"
          labels={labels}
        />,
      );

      const button = await screen.findByRole('button', {
        name: /Link kopieren.*Download-Link für Windows/,
      });
      expect(button).toHaveTextContent('Link kopieren');
      expect(screen.queryByRole('link', { name: 'Downloads öffnen' })).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Andere Plattformen' })).toHaveAttribute(
        'href',
        '#downloads',
      );

      fireEvent.click(button);
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(writeText.mock.calls[0][0]).toMatch(/\/api\/downloads\/7\?src=home$/);
      expect(await screen.findByText('Link kopiert')).toBeInTheDocument();
    } finally {
      if (originalClipboard) {
        Object.defineProperty(window.navigator, 'clipboard', originalClipboard);
      } else {
        delete (window.navigator as unknown as Record<string, unknown>).clipboard;
      }
    }
  });

  it('treats iPadOS in desktop mode as mobile', async () => {
    setNavigator(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
      'MacIntel',
    );
    const originalTouch = Object.getOwnPropertyDescriptor(window.navigator, 'maxTouchPoints');
    Object.defineProperty(window.navigator, 'maxTouchPoints', { configurable: true, value: 5 });

    try {
      render(
        <HeroDownloadCta assets={[asset]} version="1.0.7" locale="de" labels={labels} />,
      );
      expect(
        await screen.findByRole('button', { name: /Link kopieren.*Download-Link für Windows/ }),
      ).toBeInTheDocument();
    } finally {
      if (originalTouch) {
        Object.defineProperty(window.navigator, 'maxTouchPoints', originalTouch);
      } else {
        delete (window.navigator as unknown as Record<string, unknown>).maxTouchPoints;
      }
    }
  });

  it('picks the matching package per OS and falls back cleanly', () => {
    const assets = [asset, linuxAsset, archAsset];

    expect(pickHeroAsset(assets, 'windows')?.id).toBe(7);
    expect(pickHeroAsset(assets, 'linux')?.id).toBe(8);
    expect(pickHeroAsset([asset, archAsset], 'linux')?.id).toBe(9);
    expect(pickHeroAsset([asset], 'linux')).toBeNull();
    expect(pickHeroAsset(assets, 'mobile')?.id).toBe(7);
    expect(pickHeroAsset(assets, null)).toBeNull();
  });
});

describe('MobileMenu', () => {
  const items = [
    { labelKey: 'nav.plugins', href: '/plugins' },
    { labelKey: 'nav.docs', href: '/docs' },
  ];

  it('exposes an expanded state and closes with Escape', () => {
    render(<MobileMenu items={items} />);

    const toggle = screen.getByRole('button', { name: 'Navigation öffnen' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Navigation schließen' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(screen.getByRole('navigation', { name: 'Mobile Hauptnavigation' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Plugins' })).toHaveAttribute('href', '/de/plugins');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Navigation öffnen' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });
});

describe('CatalogPagination', () => {
  it('renders previous and next links that preserve filters', () => {
    render(
      <CatalogPagination
        basePath="/plugins"
        query={{ q: 'radio', sort: 'name', page: 2 }}
        hasNext
      />,
    );

    expect(screen.getByRole('link', { name: /Zurück/ })).toHaveAttribute(
      'href',
      '/de/plugins?q=radio&sort=name',
    );
    expect(screen.getByRole('link', { name: /Weiter/ })).toHaveAttribute(
      'href',
      '/de/plugins?q=radio&sort=name&page=3',
    );
    expect(screen.getByText('Seite 2')).toBeInTheDocument();
  });

  it('renders nothing for a single page without a next page', () => {
    const { container } = render(
      <CatalogPagination basePath="/themes" query={{ q: '', sort: 'newest', page: 1 }} hasNext={false} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe('empty and error states', () => {
  it('explains an empty search and offers a reset', () => {
    render(
      <EmptyState
        title="Keine Plugins gefunden"
        description="Versuche einen anderen Suchbegriff."
        tone="warning"
        action={<Link href="/plugins">Filter zurücksetzen</Link>}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Keine Plugins gefunden' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Filter zurücksetzen' })).toHaveAttribute(
      'href',
      '/de/plugins',
    );
  });

  it('announces a data error without exposing internals', () => {
    render(
      <ErrorState
        title="Katalog nicht erreichbar"
        description="Die Datenbank konnte nicht abgefragt werden."
        retryHref="/plugins"
      />,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Katalog nicht erreichbar');
    expect(alert).not.toHaveTextContent(/SQL|relation|password/i);
    expect(screen.getByRole('link', { name: 'Erneut versuchen' })).toHaveAttribute(
      'href',
      '/de/plugins',
    );
  });
});
