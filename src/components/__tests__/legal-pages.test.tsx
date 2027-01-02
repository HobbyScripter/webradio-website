import { render, screen } from '@testing-library/react';
import Footer from '@/components/public/Footer';
import AuthLayout from '@/app/[locale]/(auth)/layout';
import ErrorBoundary from '@/app/[locale]/error';
import NotFound from '@/app/[locale]/not-found';
import DatenschutzPage, {
  generateMetadata as datenschutzMetadata,
} from '@/app/[locale]/(public)/datenschutz/page';
import ImpressumPage, { generateMetadata as impressumMetadata } from '@/app/[locale]/(public)/impressum/page';
import NutzungsbedingungenPage, {
  generateMetadata as termsMetadata,
} from '@/app/[locale]/(public)/nutzungsbedingungen/page';
import { OPERATOR_FIELDS } from '@/lib/legal';

// The cache wrapper needs the Next cache runtime; the tests drive it directly
// (missing document, database failure, translated / untranslated content).
const mockGetCachedLegalDocument = jest.fn();
jest.mock('@/lib/cached-content', () => ({
  getCachedLegalDocument: (...args: unknown[]) => mockGetCachedLegalDocument(...args),
}));

// `generateMetadata` is locale-aware now; the tests render the German pages.
const DE_PARAMS = { params: Promise.resolve({ locale: 'de' }) };

const LEGAL_VARIABLES = OPERATOR_FIELDS.map((field) => field.variable);
const COMPLETE_ENV: Record<string, string> = Object.fromEntries(
  OPERATOR_FIELDS.map((field) => [field.variable, `Testwert ${field.key}`]),
);

const saved: Record<string, string | undefined> = {};

beforeAll(() => {
  for (const variable of LEGAL_VARIABLES) {
    saved[variable] = process.env[variable];
  }
});

beforeEach(() => {
  for (const variable of LEGAL_VARIABLES) {
    delete process.env[variable];
  }
  mockGetCachedLegalDocument.mockReset();
  mockGetCachedLegalDocument.mockResolvedValue(null);
});

afterEach(() => {
  for (const variable of LEGAL_VARIABLES) {
    delete process.env[variable];
  }
});

afterAll(() => {
  for (const variable of LEGAL_VARIABLES) {
    const value = saved[variable];
    if (value === undefined) {
      delete process.env[variable];
    } else {
      process.env[variable] = value;
    }
  }
});

const PAGE_PROPS = { params: Promise.resolve({ locale: 'de' as const }) };

function setCompleteEnv() {
  for (const [variable, value] of Object.entries(COMPLETE_ENV)) {
    process.env[variable] = value;
  }
}

describe('legal pages without any LEGAL_ configuration', () => {
  it('renders the Impressum and states which details are still missing', async () => {
    const page = await ImpressumPage(PAGE_PROPS);
    render(page);

    expect(screen.getByRole('heading', { level: 1, name: 'Impressum' })).toBeInTheDocument();
    expect(screen.getByText('Angaben noch nicht vollständig')).toBeInTheDocument();
  });

  it('renders the Datenschutzerklärung and states which details are still missing', async () => {
    const page = await DatenschutzPage(PAGE_PROPS);
    render(page);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Datenschutzerklärung' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Angaben noch nicht vollständig')).toBeInTheDocument();
  });

  it('renders the Nutzungsbedingungen and states which details are still missing', async () => {
    const page = await NutzungsbedingungenPage(PAGE_PROPS);
    render(page);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Nutzungsbedingungen' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Angaben noch nicht vollständig')).toBeInTheDocument();
  });

  it('renders both pages without any session or role context', async () => {
    // No NextAuth provider, no session mock, no role: rendering must not require
    // authentication at all.
    const impressum = await ImpressumPage(PAGE_PROPS);
    const { unmount } = render(impressum);
    expect(screen.getByRole('link', { name: 'Datenschutzerklärung' })).toHaveAttribute(
      'href',
      '/de/datenschutz',
    );
    unmount();

    const datenschutz = await DatenschutzPage(PAGE_PROPS);
    render(datenschutz);
    expect(screen.getByRole('link', { name: 'Impressum' })).toHaveAttribute('href', '/de/impressum');
  });

  it('keeps incomplete texts out of search indexes without blocking the page', async () => {
    expect((await impressumMetadata(DE_PARAMS)).robots).toEqual({ index: false, follow: false });
    expect((await datenschutzMetadata(DE_PARAMS)).robots).toEqual({ index: false, follow: false });
    expect((await termsMetadata(DE_PARAMS)).robots).toEqual({ index: false, follow: false });
  });

  it('renders no bracketed placeholders in the incomplete notice', async () => {
    const impressum = await ImpressumPage(PAGE_PROPS);
    render(impressum);

    const container = screen.getByText('Angaben noch nicht vollständig');
    expect(container.textContent).not.toMatch(/\[.*\]/);
  });
});

describe('legal pages with complete operator details', () => {
  it('renders the Impressum with a real address element and no fabricated party', async () => {
    setCompleteEnv();

    const { container } = render(await ImpressumPage(PAGE_PROPS));

    expect(screen.getByRole('heading', { name: 'Anbieter' })).toBeInTheDocument();
    const address = container.querySelector('address');
    expect(address).not.toBeNull();
    expect(address?.textContent).toContain('Testwert name');
    expect(address?.textContent).toContain('Testwert street');
    expect(container.textContent?.toLowerCase()).not.toContain('vercel.com');
    expect(container.textContent).not.toMatch(/\[.*\]/);
  });

  it('renders the privacy summary and the data table from the central dataset', async () => {
    setCompleteEnv();

    render(await DatenschutzPage(PAGE_PROPS));

    expect(screen.getByRole('heading', { name: 'Kurzfassung' })).toBeInTheDocument();
    expect(
      screen.getByRole('columnheader', { name: 'Rechtsgrundlage' }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/next-auth\.session-token/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/webradio-reauth/).length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: '10. Desktop-Kontoverknüpfung' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '12. Werbung und Sponsoring' })).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('Weitere Cookies werden nicht gesetzt');
    expect(document.body.textContent?.toLowerCase()).not.toContain('vercel.com');
  });

  it('renders the terms with a link to the Impressum', async () => {
    setCompleteEnv();

    render(await NutzungsbedingungenPage(PAGE_PROPS));

    expect(screen.getByRole('heading', { name: '1. Geltungsbereich' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Impressum' }).length).toBeGreaterThan(0);
  });

  it('drops the noindex when the text is complete', async () => {
    setCompleteEnv();

    expect((await impressumMetadata(DE_PARAMS)).robots).toBeUndefined();
    expect((await datenschutzMetadata(DE_PARAMS)).robots).toBeUndefined();
    expect((await termsMetadata(DE_PARAMS)).robots).toBeUndefined();
  });

  it('keeps a page out of search indexes when published content fails the guard', async () => {
    setCompleteEnv();
    mockGetCachedLegalDocument.mockResolvedValue({
      title: 'Datenschutzerklärung',
      content: 'Verantwortlicher: vercel.com',
      translated: false,
    });

    expect((await datenschutzMetadata(DE_PARAMS)).robots).toEqual({ index: false, follow: false });
  });

  it('keeps a page out of search indexes during a database failure', async () => {
    setCompleteEnv();
    mockGetCachedLegalDocument.mockRejectedValue(new Error('database unavailable'));

    expect((await impressumMetadata(DE_PARAMS)).robots).toEqual({ index: false, follow: false });
  });
});

describe('missing published document versus database failure', () => {
  it('uses the built-in template when no published document exists', async () => {
    setCompleteEnv();
    mockGetCachedLegalDocument.mockResolvedValue(null);

    render(await ImpressumPage(PAGE_PROPS));

    expect(screen.getByRole('heading', { name: 'Anbieter' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows an error state on all three pages on a database failure instead of the template', async () => {
    setCompleteEnv();
    mockGetCachedLegalDocument.mockRejectedValue(new Error('database unavailable'));

    for (const [Page, fallbackHeading] of [
      [ImpressumPage, 'Anbieter'],
      [DatenschutzPage, 'Kurzfassung'],
      [NutzungsbedingungenPage, '1. Geltungsbereich'],
    ] as const) {
      const { container, unmount } = render(await Page(PAGE_PROPS));

      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent('Rechtstext derzeit nicht verfügbar');
      expect(alert).toHaveTextContent('Es wird bewusst keine veraltete Fassung angezeigt.');
      expect(screen.queryByRole('heading', { name: fallbackHeading })).not.toBeInTheDocument();
      expect(container.textContent).not.toContain('database unavailable');
      expect(screen.queryByTestId('legal-language-notice')).not.toBeInTheDocument();
      unmount();
    }
  });

  it('still renders the legal navigation and footer links during an outage', async () => {
    setCompleteEnv();
    mockGetCachedLegalDocument.mockRejectedValue(new Error('connection refused'));

    render(await DatenschutzPage(PAGE_PROPS));

    expect(screen.getByRole('link', { name: 'Impressum' })).toHaveAttribute('href', '/de/impressum');
    expect(screen.getByRole('link', { name: 'Nutzungsbedingungen' })).toHaveAttribute(
      'href',
      '/de/nutzungsbedingungen',
    );
  });
});

describe('legal pages in non-German locales', () => {
  const EN = { params: Promise.resolve({ locale: 'en' as const }) };

  beforeEach(() => {
    setCompleteEnv();
  });

  it('labels the German original as original and not as a translation', async () => {
    mockGetCachedLegalDocument.mockResolvedValue({
      title: 'Datenschutzerklärung',
      content: '## Datenschutz\n\nDeutscher Originaltext.',
      translated: false,
    });

    render(await DatenschutzPage(EN));

    expect(screen.getByRole('heading', { level: 1, name: 'Privacy policy' })).toBeInTheDocument();
    const notice = screen.getByTestId('legal-language-notice');
    expect(notice).toHaveTextContent('This page shows the German original text.');
    expect(notice.textContent).not.toContain('This is a translation of the German original.');
    expect(screen.getByText('Deutscher Originaltext.')).toBeInTheDocument();
  });

  it('uses legal.translationNotice when an approved translation is shown', async () => {
    mockGetCachedLegalDocument.mockResolvedValue({
      title: 'Privacy policy',
      content: '## Privacy\n\nThis is translated content.',
      translated: true,
    });

    render(await DatenschutzPage(EN));

    expect(screen.getByTestId('legal-language-notice')).toHaveTextContent(
      'This is a translation of the German original.',
    );
    expect(screen.getByText('This is translated content.')).toBeInTheDocument();
  });

  it('labels the German fallback template as German original on non-German locales', async () => {
    mockGetCachedLegalDocument.mockResolvedValue(null);

    render(await ImpressumPage(EN));

    expect(screen.getByRole('heading', { level: 1, name: 'Legal notice' })).toBeInTheDocument();
    expect(screen.getByTestId('legal-language-notice')).toHaveTextContent(
      'This page shows the German original text.',
    );
    expect(screen.getByRole('heading', { name: 'Anbieter' })).toBeInTheDocument();
  });

  it.each([
    ['de', 'Datenschutzerklärung', 'Welche Daten diese Website verarbeitet, zu welchem Zweck und wie lange.', null],
    ['en', 'Privacy policy', 'Which data this website processes, for what purpose and for how long.', 'This page shows the German original text. Only the German version is legally binding.'],
    ['nl', 'Privacyverklaring', 'Welke gegevens deze website verwerkt, met welk doel en hoe lang.', 'Deze pagina toont de Duitse originele tekst. Alleen de Duitse versie is juridisch bindend.'],
    ['fr', 'Politique de confidentialité', 'Quelles données ce site traite, dans quel but et pendant combien de temps.', 'Cette page affiche le texte original allemand. Seule la version allemande fait foi juridiquement.'],
    ['es', 'Política de privacidad', 'Qué datos trata este sitio web, con qué finalidad y durante cuánto tiempo.', 'Esta página muestra el texto original alemán. Solo la versión alemana tiene validez jurídica.'],
    ['it', 'Informativa sulla privacy', 'Quali dati tratta questo sito, per quale scopo e per quanto tempo.', 'Questa pagina mostra il testo originale tedesco. Solo la versione tedesca è giuridicamente vincolante.'],
    ['pl', 'Polityka prywatności', 'Jakie dane przetwarza ta strona, w jakim celu i jak długo.', 'Ta strona zawiera niemiecki tekst oryginalny. Prawnie wiążąca jest wyłącznie wersja niemiecka.'],
  ] as const)(
    'uses localized title, description and notice for %s',
    async (locale, title, description, notice) => {
      const props = { params: Promise.resolve({ locale }) };
      const metadata = await datenschutzMetadata(props);
      expect(metadata.title).toBe(title);
      expect(metadata.description).toBe(description);

      mockGetCachedLegalDocument.mockResolvedValue(null);
      const { unmount } = render(await DatenschutzPage(props));
      expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
      if (notice) {
        expect(screen.getByTestId('legal-language-notice')).toHaveTextContent(notice);
      } else {
        expect(screen.queryByTestId('legal-language-notice')).not.toBeInTheDocument();
      }
      unmount();
    },
  );
});

describe('permanent legal links', () => {
  it('links Impressum, Datenschutz and Nutzungsbedingungen in the footer without any configuration', () => {
    render(<Footer />);

    expect(screen.getByRole('link', { name: 'Impressum' })).toHaveAttribute('href', '/de/impressum');
    expect(screen.getByRole('link', { name: 'Datenschutz' })).toHaveAttribute('href', '/de/datenschutz');
    expect(screen.getByRole('link', { name: 'Nutzungsbedingungen' })).toHaveAttribute(
      'href',
      '/de/nutzungsbedingungen',
    );
  });

  it('links both pages from the auth layout used by login and registration', async () => {
    render(
      await AuthLayout({
        children: <div>Anmeldeformular</div>,
        params: Promise.resolve({ locale: 'de' }),
      }),
    );

    expect(screen.getByRole('link', { name: 'Impressum' })).toHaveAttribute('href', '/de/impressum');
    expect(screen.getByRole('link', { name: 'Datenschutz' })).toHaveAttribute('href', '/de/datenschutz');
  });

  it('links both pages from the not-found and error pages', async () => {
    const { unmount } = render(await NotFound());
    expect(screen.getByRole('link', { name: 'Impressum' })).toHaveAttribute('href', '/de/impressum');
    expect(screen.getByRole('link', { name: 'Datenschutz' })).toHaveAttribute('href', '/de/datenschutz');
    unmount();

    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    render(<ErrorBoundary error={new Error('Testfehler')} reset={() => {}} />);
    expect(screen.getByRole('link', { name: 'Impressum' })).toHaveAttribute('href', '/de/impressum');
    expect(screen.getByRole('link', { name: 'Datenschutz' })).toHaveAttribute('href', '/de/datenschutz');
    consoleError.mockRestore();
  });
});
