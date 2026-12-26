/**
 * UI tests for the news assistant form. The real component and i18n provider
 * run; only fetch, clipboard, confirm and localStorage failure cases are stubbed.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nProvider } from '@/i18n/provider';
import de from '@/i18n/messages/de.json';
import en from '@/i18n/messages/en.json';
import { createTranslator, type MessageTree } from '@/i18n/translate';
import NewsAssistantForm from '@/components/news-assistant/NewsAssistantForm';
import {
  NEWS_ASSISTANT_TEMPLATES_MAX,
  templatesStorageKey,
  type NewsAssistantTemplate,
} from '@/lib/news-assistant/templates';

const CATEGORIES = [
  { id: 'cat-1', name: 'Releases' },
  { id: 'cat-2', name: 'Technik' },
];

const deTree = de as MessageTree;
const enTree = en as MessageTree;
const tDe = createTranslator('de', deTree, deTree);
const tEn = createTranslator('en', enTree, enTree);

const fetchMock = jest.fn();
const originalFetch = global.fetch;

const writeTextMock = jest.fn<Promise<void>, [string]>();
const execCommandMock = jest.fn<boolean, [string]>();

function labelRegex(text: string): RegExp {
  return new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
}

function renderForm(options: {
  locale?: 'de' | 'en';
  categories?: typeof CATEGORIES;
  userId?: string;
} = {}) {
  const { locale = 'de', categories = CATEGORIES, userId = 'editor-1' } = options;
  return render(
    <I18nProvider locale={locale} messages={(locale === 'en' ? enTree : deTree) as never}>
      <NewsAssistantForm userId={userId} categories={categories} />
    </I18nProvider>,
  );
}

function respond(body: unknown, ok = true, status = 200) {
  return Promise.resolve({
    ok,
    status,
    json: async () => body,
  });
}

function fillMinimal(tr = tDe): void {
  fireEvent.change(screen.getByLabelText(labelRegex(tr('newsAssistant.form.topicLabel'))), {
    target: { value: 'WebRadio 1.0.8 erschienen' },
  });
  fireEvent.change(screen.getByLabelText(labelRegex(tr('newsAssistant.form.instructionsLabel'))), {
    target: { value: 'Schreibe eine sachliche Ankündigung mit den wichtigsten Neuerungen.' },
  });
  fireEvent.change(screen.getByLabelText(labelRegex(tr('newsAssistant.form.categoryLabel'))), {
    target: { value: 'Releases' },
  });
}

function submit(tr = tDe): void {
  fireEvent.click(screen.getByRole('button', { name: tr('newsAssistant.form.generate') }));
}

function sentBody(callIndex = 0): Record<string, unknown> {
  const call = fetchMock.mock.calls[callIndex] as [string, RequestInit];
  return JSON.parse(String(call[1].body)) as Record<string, unknown>;
}

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
  window.localStorage.clear();
  writeTextMock.mockReset();
  writeTextMock.mockResolvedValue(undefined);
  execCommandMock.mockReset();
  execCommandMock.mockReturnValue(true);
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: writeTextMock },
    configurable: true,
  });
  Object.defineProperty(document, 'execCommand', {
    value: execCommandMock,
    configurable: true,
  });
  jest.spyOn(window, 'confirm').mockReturnValue(true);
});

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(() => {
  global.fetch = originalFetch;
});

describe('NewsAssistantForm – validation and generation', () => {
  it('validates required fields locally, focuses the first invalid field and does not call fetch', () => {
    renderForm();
    submit();

    expect(fetchMock).not.toHaveBeenCalled();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(tDe('newsAssistant.errors.validation'));
    const topic = screen.getByLabelText(labelRegex(tDe('newsAssistant.form.topicLabel')));
    expect(topic).toHaveAttribute('aria-invalid', 'true');
    expect(topic).toHaveFocus();
    expect(screen.getAllByText(tDe('newsAssistant.validation.topicMin')).length).toBeGreaterThan(0);
    expect(
      screen.getAllByText(tDe('newsAssistant.validation.instructionsRequired')).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByText(tDe('newsAssistant.validation.categoryRequired')).length,
    ).toBeGreaterThan(0);
  });

  it('shows a loading state and builds a minimal prompt through the API', async () => {
    let resolveFetch: ((value: unknown) => void) | undefined;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        }),
    );
    renderForm();
    fillMinimal();
    submit();

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/news/assistant',
      expect.objectContaining({
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    expect(sentBody()).toMatchObject({
      topic: 'WebRadio 1.0.8 erschienen',
      instructions: 'Schreibe eine sachliche Ankündigung mit den wichtigsten Neuerungen.',
      language: 'de',
      category: 'Releases',
      length: 'medium',
      tone: 'professional',
      audience: 'community',
      seoEnabled: true,
      socialTeaser: false,
      targetLanguages: [],
    });

    const generating = screen.getByRole('button', { name: tDe('newsAssistant.form.generating') });
    expect(generating).toBeDisabled();
    expect(generating.closest('form')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getAllByText(tDe('newsAssistant.prompt.loading')).length).toBeGreaterThan(0);

    await act(async () => {
      resolveFetch?.({
        ok: true,
        status: 200,
        json: async () => ({ prompt: 'PROMPT TEXT' }),
      });
    });

    expect(await screen.findByText('PROMPT TEXT')).toBeInTheDocument();
    expect(screen.getByText(tDe('newsAssistant.prompt.generatedStatus'))).toBeInTheDocument();
    expect(
      screen.getAllByText(tDe('newsAssistant.prompt.chars', { count: 'PROMPT TEXT'.length }))
        .length,
    ).toBeGreaterThan(0);
    expect(
      screen.getByRole('button', { name: tDe('newsAssistant.form.generate') }),
    ).not.toBeDisabled();
  });

  it('sends every optional field and the selected target languages', async () => {
    fetchMock.mockResolvedValueOnce(respond({ prompt: 'VOLLSTAENDIGER PROMPT' }));
    renderForm();
    fillMinimal();

    fireEvent.change(screen.getByLabelText(labelRegex(tDe('newsAssistant.form.languageLabel'))), {
      target: { value: 'en' },
    });
    fireEvent.change(screen.getByLabelText(labelRegex(tDe('newsAssistant.form.lengthLabel'))), {
      target: { value: 'long' },
    });
    fireEvent.change(screen.getByLabelText(labelRegex(tDe('newsAssistant.form.toneLabel'))), {
      target: { value: 'promotional' },
    });
    fireEvent.change(screen.getByLabelText(labelRegex(tDe('newsAssistant.form.audienceLabel'))), {
      target: { value: 'developers' },
    });
    fireEvent.change(screen.getByLabelText(labelRegex(tDe('newsAssistant.form.timingLabel'))), {
      target: { value: 'Release am 15. Januar 2027' },
    });
    fireEvent.change(screen.getByLabelText(labelRegex(tDe('newsAssistant.form.factsLabel'))), {
      target: { value: 'Version 1.0.8 behebt zwei Fehler.' },
    });
    fireEvent.change(screen.getByLabelText(labelRegex(tDe('newsAssistant.form.sourcesLabel'))), {
      target: { value: 'https://webradio.example/release-notes\nRelease Notes 1.0.8' },
    });
    fireEvent.change(
      screen.getByLabelText(labelRegex(tDe('newsAssistant.form.requiredTermsLabel'))),
      { target: { value: 'WebRadio Desktop' } },
    );
    fireEvent.change(screen.getByLabelText(labelRegex(tDe('newsAssistant.form.avoidTermsLabel'))), {
      target: { value: 'garantiert sicher' },
    });
    fireEvent.change(
      screen.getByLabelText(labelRegex(tDe('newsAssistant.form.seoInstructionsLabel'))),
      { target: { value: 'Fokus auf WebRadio Update' } },
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'Français' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Italiano' }));
    fireEvent.click(
      screen.getByRole('checkbox', {
        name: new RegExp(tDe('newsAssistant.form.socialTeaserLabel')),
      }),
    );
    submit();

    await screen.findByText('VOLLSTAENDIGER PROMPT');
    expect(sentBody()).toEqual({
      topic: 'WebRadio 1.0.8 erschienen',
      instructions: 'Schreibe eine sachliche Ankündigung mit den wichtigsten Neuerungen.',
      language: 'en',
      category: 'Releases',
      length: 'long',
      tone: 'promotional',
      audience: 'developers',
      timing: 'Release am 15. Januar 2027',
      facts: 'Version 1.0.8 behebt zwei Fehler.',
      sources: 'https://webradio.example/release-notes\nRelease Notes 1.0.8',
      requiredTerms: 'WebRadio Desktop',
      avoidTerms: 'garantiert sicher',
      seoEnabled: true,
      seoInstructions: 'Fokus auf WebRadio Update',
      socialTeaser: true,
      targetLanguages: ['fr', 'it'],
    });
  });

  it('can disable SEO fields and removes the article language from target languages', async () => {
    fetchMock.mockResolvedValueOnce(respond({ prompt: 'PROMPT' }));
    renderForm();
    fillMinimal();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Français' }));
    fireEvent.change(screen.getByLabelText(labelRegex(tDe('newsAssistant.form.languageLabel'))), {
      target: { value: 'fr' },
    });
    fireEvent.click(
      screen.getByRole('checkbox', {
        name: new RegExp(tDe('newsAssistant.form.seoEnabledLabel')),
      }),
    );
    submit();

    await screen.findByText('PROMPT');
    expect(sentBody()).toMatchObject({
      language: 'fr',
      seoEnabled: false,
      targetLanguages: [],
    });
    expect(screen.queryByRole('checkbox', { name: 'Français' })).not.toBeInTheDocument();
  });

  it('accepts special characters and very long valid input', async () => {
    fetchMock.mockResolvedValueOnce(respond({ prompt: 'LANGER PROMPT' }));
    renderForm();
    const special = '<script>alert("xss")</script> & „Zitat“ – €';
    fireEvent.change(screen.getByLabelText(labelRegex(tDe('newsAssistant.form.topicLabel'))), {
      target: { value: special },
    });
    fireEvent.change(
      screen.getByLabelText(labelRegex(tDe('newsAssistant.form.instructionsLabel'))),
      { target: { value: 'Anweisung mit Sonderzeichen: äöüß & <b>fett</b>' } },
    );
    fireEvent.change(screen.getByLabelText(labelRegex(tDe('newsAssistant.form.categoryLabel'))), {
      target: { value: 'Technik' },
    });
    fireEvent.change(screen.getByLabelText(labelRegex(tDe('newsAssistant.form.factsLabel'))), {
      target: { value: 'F'.repeat(8000) },
    });
    submit();

    expect(await screen.findByText('LANGER PROMPT')).toBeInTheDocument();
    expect(sentBody()['topic']).toBe(special);
    expect(String(sentBody()['facts'])).toHaveLength(8000);
  });

  it('shows a clear notice and disables generation when no active category exists', () => {
    renderForm({ categories: [] });
    expect(screen.getByText(tDe('newsAssistant.form.noCategories'))).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: tDe('newsAssistant.form.generate') }),
    ).toBeDisabled();
    const link = screen.getByRole('link', {
      name: tDe('newsAssistant.form.manageCategories'),
    });
    expect(link.getAttribute('href')).toContain('/admin/news/categories');
  });
});

describe('NewsAssistantForm – API and error handling', () => {
  it.each([
    [401, { error: 'UNAUTHORIZED' }, 'newsAssistant.errors.unauthorized'],
    [403, { error: 'FORBIDDEN' }, 'newsAssistant.errors.forbidden'],
    [429, { error: 'RATE_LIMITED' }, 'newsAssistant.errors.rateLimited'],
    [500, { error: 'INTERNAL_ERROR' }, 'newsAssistant.errors.server'],
  ])('shows a localized message for HTTP %i', async (status, body, key) => {
    fetchMock.mockResolvedValueOnce(respond(body, false, status));
    renderForm();
    fillMinimal();
    submit();
    expect(await screen.findByText(tDe(key))).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(tDe(key));
  });

  it('maps server validation issues to translated field errors', async () => {
    fetchMock.mockResolvedValueOnce(
      respond(
        {
          error: 'VALIDATION_ERROR',
          issues: [
            { path: 'topic', key: 'newsAssistant.validation.topicMin' },
            { path: 'sources', key: 'newsAssistant.validation.sourcesInvalid' },
            { path: 'unknown', key: 'newsAssistant.unknown.key' },
          ],
        },
        false,
        400,
      ),
    );
    renderForm();
    fillMinimal();
    submit();

    expect(
      (await screen.findAllByText(tDe('newsAssistant.validation.topicMin'))).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getByLabelText(labelRegex(tDe('newsAssistant.form.topicLabel'))),
    ).toHaveAttribute('aria-invalid', 'true');
    expect(
      screen.getByLabelText(labelRegex(tDe('newsAssistant.form.sourcesLabel'))),
    ).toHaveAttribute('aria-invalid', 'true');
    expect(
      screen.getAllByText(tDe('newsAssistant.errors.validation')).length,
    ).toBeGreaterThan(0);
  });

  it('handles an unexpected response shape and a network failure', async () => {
    fetchMock.mockResolvedValueOnce(respond({ nope: true }));
    renderForm();
    fillMinimal();
    submit();
    expect(await screen.findByText(tDe('newsAssistant.errors.responseInvalid'))).toBeInTheDocument();

    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    submit();
    expect(await screen.findByText(tDe('newsAssistant.errors.network'))).toBeInTheDocument();
  });

  it('does not expose raw server messages or submitted values in errors', async () => {
    fetchMock.mockResolvedValueOnce(
      respond(
        {
          error: 'VALIDATION_ERROR',
          message: 'SQL_ERROR: relation "News" does not exist',
          issues: [{ path: 'topic', key: 'newsAssistant.validation.topicMin' }],
        },
        false,
        400,
      ),
    );
    renderForm();
    fillMinimal();
    submit();
    await screen.findByText(tDe('newsAssistant.errors.validation'));
    expect(screen.queryByText(/SQL_ERROR/)).not.toBeInTheDocument();
  });
});

describe('NewsAssistantForm – preview, copy, edit and reset', () => {
  const PROMPT = '# Auftrag\n\nVollständiger Prompt mit Umlauten: äöüß & <script>x</script>';

  async function generate(): Promise<void> {
    fetchMock.mockResolvedValueOnce(respond({ prompt: PROMPT }));
    renderForm();
    fillMinimal();
    submit();
    await screen.findByText(tDe('newsAssistant.prompt.generatedStatus'));
  }

  it('renders the full prompt as editable text and announces the generated state', async () => {
    await generate();
    const preview = screen.getByLabelText(tDe('newsAssistant.prompt.previewLabel'));
    expect(preview.tagName).toBe('PRE');
    expect(preview.textContent).toBe(PROMPT);
    expect(preview).toHaveTextContent('# Auftrag');
    expect(screen.getByText(tDe('newsAssistant.prompt.generatedStatus'))).toBeInTheDocument();
    expect(screen.getByText(tDe('newsAssistant.prompt.workflowNote'))).toBeInTheDocument();
    expect(
      screen.getAllByRole('link', { name: tDe('newsAssistant.editorLink') }).length,
    ).toBeGreaterThanOrEqual(2);
    expect(
      screen
        .getAllByRole('link', { name: tDe('newsAssistant.editorLink') })
        .every((link) => link.getAttribute('href')?.endsWith('/admin/news/create')),
    ).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: tDe('newsAssistant.prompt.edit') }));
    const editor = screen.getByLabelText(tDe('newsAssistant.prompt.editLabel'));
    expect(editor).toHaveValue(PROMPT);
    expect(editor).toHaveFocus();
    fireEvent.change(editor, { target: { value: 'Bearbeiteter Prompt' } });
    fireEvent.click(screen.getByRole('button', { name: tDe('newsAssistant.prompt.finishEdit') }));
    expect(screen.getByText('Bearbeiteter Prompt')).toBeInTheDocument();
    expect(screen.getByText(tDe('newsAssistant.prompt.editedNote'))).toBeInTheDocument();
  });

  it('copies the full prompt and confirms success', async () => {
    await generate();
    fireEvent.click(screen.getByRole('button', { name: tDe('newsAssistant.prompt.copy') }));
    await waitFor(() => expect(writeTextMock).toHaveBeenCalledWith(PROMPT));
    expect(await screen.findByText(tDe('newsAssistant.prompt.copied'))).toBeInTheDocument();
  });

  it('copies the edited prompt instead of the original', async () => {
    await generate();
    fireEvent.click(screen.getByRole('button', { name: tDe('newsAssistant.prompt.edit') }));
    fireEvent.change(screen.getByLabelText(tDe('newsAssistant.prompt.editLabel')), {
      target: { value: 'Meine bearbeitete Version' },
    });
    fireEvent.click(screen.getByRole('button', { name: tDe('newsAssistant.prompt.finishEdit') }));
    fireEvent.click(screen.getByRole('button', { name: tDe('newsAssistant.prompt.copy') }));
    await waitFor(() => expect(writeTextMock).toHaveBeenCalledWith('Meine bearbeitete Version'));
    expect(await screen.findByText(tDe('newsAssistant.prompt.copied'))).toBeInTheDocument();
  });

  it('falls back to execCommand when the clipboard API fails, and reports an error when both fail', async () => {
    await generate();
    writeTextMock.mockRejectedValueOnce(new Error('denied'));
    execCommandMock.mockReturnValueOnce(true);
    fireEvent.click(screen.getByRole('button', { name: tDe('newsAssistant.prompt.copy') }));
    expect(await screen.findByText(tDe('newsAssistant.prompt.copied'))).toBeInTheDocument();
    expect(execCommandMock).toHaveBeenCalledWith('copy');

    writeTextMock.mockRejectedValueOnce(new Error('denied'));
    execCommandMock.mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: tDe('newsAssistant.prompt.copy') }));
    expect(await screen.findByText(tDe('newsAssistant.prompt.copyError'))).toBeInTheDocument();
  });

  it('asks before overwriting an edited prompt on regenerate and keeps the edit on cancel', async () => {
    await generate();
    fireEvent.click(screen.getByRole('button', { name: tDe('newsAssistant.prompt.edit') }));
    fireEvent.change(screen.getByLabelText(tDe('newsAssistant.prompt.editLabel')), {
      target: { value: 'Meine bearbeitete Version' },
    });
    fireEvent.click(screen.getByRole('button', { name: tDe('newsAssistant.prompt.finishEdit') }));
    const confirmMock = jest.mocked(window.confirm);

    fetchMock.mockResolvedValueOnce(respond({ prompt: '# NEU' }));
    confirmMock.mockReturnValueOnce(false);
    submit();
    expect(confirmMock).toHaveBeenCalledWith(tDe('newsAssistant.form.regenerateConfirm'));
    expect(screen.getByText('Meine bearbeitete Version')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    confirmMock.mockReturnValueOnce(true);
    submit();
    expect(await screen.findByText('# NEU')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('asks before resetting dirty input and clears everything after confirmation', async () => {
    fetchMock.mockResolvedValueOnce(respond({ prompt: PROMPT }));
    renderForm();
    fillMinimal();
    const confirmMock = jest.mocked(window.confirm);

    confirmMock.mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: tDe('newsAssistant.form.reset') }));
    expect(confirmMock).toHaveBeenCalledWith(tDe('newsAssistant.form.resetConfirm'));
    expect(
      screen.getByLabelText(labelRegex(tDe('newsAssistant.form.topicLabel'))),
    ).toHaveValue('WebRadio 1.0.8 erschienen');

    confirmMock.mockReturnValueOnce(true);
    fireEvent.click(screen.getByRole('button', { name: tDe('newsAssistant.form.reset') }));
    expect(
      screen.getByLabelText(labelRegex(tDe('newsAssistant.form.topicLabel'))),
    ).toHaveValue('');
    expect(
      screen.getByLabelText(labelRegex(tDe('newsAssistant.form.instructionsLabel'))),
    ).toHaveValue('');
    expect(
      screen.getByLabelText(labelRegex(tDe('newsAssistant.form.categoryLabel'))),
    ).toHaveValue('');
    expect(screen.queryByText(PROMPT)).not.toBeInTheDocument();
    expect(screen.getByText(tDe('newsAssistant.prompt.empty'))).toBeInTheDocument();
  });
});

describe('NewsAssistantForm – unsaved input protection', () => {
  type NavigationIndexMock = { currentEntry: { index: number } };
  const ASSISTANT_STATE = { __NA: true, tree: 'assistant' };
  const NEWS_STATE = { __NA: true, tree: 'news' };
  const ADMIN_STATE = { __NA: true, tree: 'admin' };
  const CREATE_STATE = { __NA: true, tree: 'create' };
  const popstateCleanups: Array<() => void> = [];

  function setLocation(url: string, state: unknown = null): void {
    window.history.replaceState(state, '', url);
  }

  function installNavigationIndex(index: number): NavigationIndexMock {
    const navigation: NavigationIndexMock = { currentEntry: { index } };
    Object.defineProperty(window, 'navigation', {
      value: navigation,
      configurable: true,
    });
    return navigation;
  }

  function traverseTo(
    navigation: NavigationIndexMock,
    index: number,
    url: string,
    state: unknown,
  ): PopStateEvent {
    navigation.currentEntry.index = index;
    setLocation(url, state);
    const event = new PopStateEvent('popstate', { state });
    window.dispatchEvent(event);
    return event;
  }

  function installHistoryGoMock(
    navigation: NavigationIndexMock,
    restoreUrl: string,
    restoreState: unknown,
  ): jest.SpyInstance {
    return jest.spyOn(window.history, 'go').mockImplementation((delta?: number) => {
      navigation.currentEntry.index += delta ?? 0;
      setLocation(restoreUrl, restoreState);
      window.dispatchEvent(new PopStateEvent('popstate', { state: restoreState }));
    });
  }

  function addNextPopstateListener(): jest.Mock {
    const listener = jest.fn();
    window.addEventListener('popstate', listener);
    popstateCleanups.push(() => window.removeEventListener('popstate', listener));
    return listener;
  }

  afterEach(() => {
    for (const cleanup of popstateCleanups.splice(0)) cleanup();
    Reflect.deleteProperty(window, 'navigation');
    window.history.replaceState(null, '', '/');
  });

  it('prevents unload while input is dirty and asks before following navigation links', () => {
    renderForm();

    const cleanEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(cleanEvent);
    expect(cleanEvent.defaultPrevented).toBe(false);

    fireEvent.change(screen.getByLabelText(labelRegex(tDe('newsAssistant.form.topicLabel'))), {
      target: { value: 'Entwurf' },
    });
    const dirtyEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirtyEvent);
    expect(dirtyEvent.defaultPrevented).toBe(true);

    const confirmMock = jest.mocked(window.confirm);
    confirmMock.mockReturnValue(false);
    const backLink = screen.getByRole('link', { name: tDe('newsAssistant.backToNews') });
    const result = fireEvent.click(backLink);
    expect(confirmMock).toHaveBeenCalledWith(tDe('newsAssistant.form.leaveConfirm'));
    expect(result).toBe(false);
  });

  it('guards in-app links outside the form without prompting for external links', () => {
    renderForm();
    fireEvent.change(screen.getByLabelText(labelRegex(tDe('newsAssistant.form.topicLabel'))), {
      target: { value: 'Entwurf' },
    });
    const confirmMock = jest.mocked(window.confirm);

    const adminLink = document.createElement('a');
    adminLink.href = '/admin';
    adminLink.textContent = 'Dashboard';
    document.body.appendChild(adminLink);
    confirmMock.mockReturnValueOnce(false);
    const blocked = fireEvent.click(adminLink);
    expect(confirmMock).toHaveBeenCalledWith(tDe('newsAssistant.form.leaveConfirm'));
    expect(blocked).toBe(false);
    adminLink.remove();

    const externalLink = document.createElement('a');
    externalLink.href = 'https://example.com/';
    externalLink.textContent = 'Extern';
    externalLink.addEventListener('click', (event) => event.preventDefault());
    document.body.appendChild(externalLink);
    fireEvent.click(externalLink);
    expect(confirmMock).toHaveBeenCalledTimes(1);
    externalLink.remove();

    const allowedLink = document.createElement('a');
    allowedLink.href = '/admin/news';
    allowedLink.textContent = 'News';
    const followed = jest.fn((event: Event) => event.preventDefault());
    allowedLink.addEventListener('click', followed);
    document.body.appendChild(allowedLink);
    confirmMock.mockReturnValueOnce(true);
    fireEvent.click(allowedLink);
    expect(confirmMock).toHaveBeenCalledTimes(2);
    expect(followed).toHaveBeenCalledTimes(1);
    allowedLink.remove();
  });

  it('cancels Browser Back without extra history entries and lets the triggered Back through after confirmation', () => {
    setLocation('/de/admin/news/assistant', ASSISTANT_STATE);
    const navigation = installNavigationIndex(2);
    renderForm();
    const nextRouter = addNextPopstateListener();
    const pushStateSpy = jest.spyOn(window.history, 'pushState');
    const backSpy = jest.spyOn(window.history, 'back');
    const forwardSpy = jest.spyOn(window.history, 'forward');
    const goMock = installHistoryGoMock(
      navigation,
      '/de/admin/news/assistant',
      ASSISTANT_STATE,
    );
    const confirmMock = jest.mocked(window.confirm);
    const topic = screen.getByLabelText(labelRegex(tDe('newsAssistant.form.topicLabel')));
    fireEvent.change(topic, { target: { value: 'Entwurf' } });

    expect(pushStateSpy).not.toHaveBeenCalled();
    expect(navigation.currentEntry.index).toBe(2);

    // Back across multiple entries (index 2 -> 0) is cancelled and restored.
    confirmMock.mockReturnValueOnce(false);
    traverseTo(navigation, 0, '/de/admin', ADMIN_STATE);
    expect(confirmMock).toHaveBeenCalledWith(tDe('newsAssistant.form.leaveConfirm'));
    expect(nextRouter).not.toHaveBeenCalled();
    expect(goMock).toHaveBeenCalledTimes(1);
    expect(goMock).toHaveBeenCalledWith(2);
    expect(navigation.currentEntry.index).toBe(2);
    expect(window.location.pathname).toBe('/de/admin/news/assistant');
    expect(topic).toHaveValue('Entwurf');
    expect(pushStateSpy).not.toHaveBeenCalled();
    expect(backSpy).not.toHaveBeenCalled();
    expect(forwardSpy).not.toHaveBeenCalled();

    // The same Back is triggered again and confirmed: it propagates unchanged.
    const timeoutSpy = jest.spyOn(window, 'setTimeout');
    confirmMock.mockReturnValueOnce(true);
    traverseTo(navigation, 1, '/de/admin/news', NEWS_STATE);
    expect(confirmMock).toHaveBeenLastCalledWith(tDe('newsAssistant.form.leaveConfirm'));
    expect(nextRouter).toHaveBeenCalledTimes(1);
    expect(nextRouter.mock.calls[0]?.[0]).toMatchObject({ state: NEWS_STATE });
    expect(goMock).toHaveBeenCalledTimes(1);
    expect(navigation.currentEntry.index).toBe(1);
    expect(window.location.pathname).toBe('/de/admin/news');
    expect(pushStateSpy).not.toHaveBeenCalled();
    expect(backSpy).not.toHaveBeenCalled();
    expect(forwardSpy).not.toHaveBeenCalled();

    // A reload triggered by Next.js right after confirmation must not ask again.
    const unloadWhileConfirmed = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unloadWhileConfirmed);
    expect(unloadWhileConfirmed.defaultPrevented).toBe(false);

    // After the confirmation window expires without leaving, the guard re-arms.
    const resetCall = timeoutSpy.mock.calls
      .filter(([, delay]) => delay === 1000)
      .pop();
    expect(resetCall).toBeDefined();
    act(() => {
      (resetCall?.[0] as () => void)();
    });
    const unloadAfterReset = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unloadAfterReset);
    expect(unloadAfterReset.defaultPrevented).toBe(true);

    confirmMock.mockReturnValueOnce(false);
    traverseTo(navigation, 0, '/de/admin', ADMIN_STATE);
    expect(confirmMock).toHaveBeenCalledTimes(3);
    expect(nextRouter).toHaveBeenCalledTimes(1);
    expect(goMock).toHaveBeenCalledTimes(2);
    expect(goMock).toHaveBeenLastCalledWith(2);
    expect(window.location.pathname).toBe('/de/admin/news/assistant');
  });

  it('cancels Browser Forward by restoring its index and confirms Forward without a further jump', () => {
    setLocation('/de/admin/news/assistant', ASSISTANT_STATE);
    const navigation = installNavigationIndex(1);
    renderForm();
    const nextRouter = addNextPopstateListener();
    const pushStateSpy = jest.spyOn(window.history, 'pushState');
    const backSpy = jest.spyOn(window.history, 'back');
    const forwardSpy = jest.spyOn(window.history, 'forward');
    const goMock = installHistoryGoMock(
      navigation,
      '/de/admin/news/assistant',
      ASSISTANT_STATE,
    );
    const confirmMock = jest.mocked(window.confirm);
    const topic = screen.getByLabelText(labelRegex(tDe('newsAssistant.form.topicLabel')));
    fireEvent.change(topic, { target: { value: 'Entwurf' } });

    confirmMock.mockReturnValueOnce(false);
    traverseTo(navigation, 2, '/de/admin/news/create', CREATE_STATE);
    expect(confirmMock).toHaveBeenCalledWith(tDe('newsAssistant.form.leaveConfirm'));
    expect(nextRouter).not.toHaveBeenCalled();
    expect(goMock).toHaveBeenCalledTimes(1);
    expect(goMock).toHaveBeenCalledWith(-1);
    expect(navigation.currentEntry.index).toBe(1);
    expect(window.location.pathname).toBe('/de/admin/news/assistant');
    expect(topic).toHaveValue('Entwurf');
    expect(pushStateSpy).not.toHaveBeenCalled();
    expect(backSpy).not.toHaveBeenCalled();
    expect(forwardSpy).not.toHaveBeenCalled();

    confirmMock.mockReturnValueOnce(true);
    traverseTo(navigation, 2, '/de/admin/news/create', CREATE_STATE);
    expect(nextRouter).toHaveBeenCalledTimes(1);
    expect(nextRouter.mock.calls[0]?.[0]).toMatchObject({ state: CREATE_STATE });
    expect(goMock).toHaveBeenCalledTimes(1);
    expect(navigation.currentEntry.index).toBe(2);
    expect(window.location.pathname).toBe('/de/admin/news/create');
    expect(pushStateSpy).not.toHaveBeenCalled();
    expect(backSpy).not.toHaveBeenCalled();
    expect(forwardSpy).not.toHaveBeenCalled();
  });

  it('ignores same-page hash traversal while dirty and keeps the history index in sync', () => {
    setLocation('/de/admin/news/assistant', ASSISTANT_STATE);
    const navigation = installNavigationIndex(2);
    renderForm();
    const nextRouter = addNextPopstateListener();
    const confirmMock = jest.mocked(window.confirm);
    const topic = screen.getByLabelText(labelRegex(tDe('newsAssistant.form.topicLabel')));
    fireEvent.change(topic, { target: { value: 'Entwurf' } });

    traverseTo(navigation, 3, '/de/admin/news/assistant#prompt', ASSISTANT_STATE);
    expect(confirmMock).not.toHaveBeenCalled();
    expect(nextRouter).toHaveBeenCalledTimes(1);

    confirmMock.mockReturnValueOnce(false);
    const goMock = installHistoryGoMock(
      navigation,
      '/de/admin/news/assistant',
      ASSISTANT_STATE,
    );
    traverseTo(navigation, 1, '/de/admin/news', NEWS_STATE);
    expect(goMock).toHaveBeenCalledWith(2);
    expect(navigation.currentEntry.index).toBe(3);
    expect(topic).toHaveValue('Entwurf');
  });

  it('restores the hash URL and state in the fallback after same-page traversal', () => {
    const HASH_STATE = { __NA: true, tree: 'assistant', hash: true };
    setLocation('/de/admin/news/assistant', ASSISTANT_STATE);
    const navigation = installNavigationIndex(2);
    renderForm();
    const nextRouter = addNextPopstateListener();
    const pushStateSpy = jest.spyOn(window.history, 'pushState');
    const confirmMock = jest.mocked(window.confirm);
    const topic = screen.getByLabelText(labelRegex(tDe('newsAssistant.form.topicLabel')));
    fireEvent.change(topic, { target: { value: 'Entwurf' } });

    traverseTo(navigation, 3, '/de/admin/news/assistant#prompt', HASH_STATE);
    expect(confirmMock).not.toHaveBeenCalled();
    expect(nextRouter).toHaveBeenCalledTimes(1);

    Reflect.deleteProperty(window, 'navigation');
    confirmMock.mockReturnValueOnce(false);
    setLocation('/de/admin/news', NEWS_STATE);
    window.dispatchEvent(new PopStateEvent('popstate', { state: NEWS_STATE }));

    expect(confirmMock).toHaveBeenCalledTimes(1);
    expect(nextRouter).toHaveBeenCalledTimes(1);
    expect(pushStateSpy).toHaveBeenCalledWith(
      HASH_STATE,
      '',
      'http://localhost/de/admin/news/assistant#prompt',
    );
    expect(window.location.pathname + window.location.hash).toBe(
      '/de/admin/news/assistant#prompt',
    );
    expect(topic).toHaveValue('Entwurf');
  });

  it('falls back to restoring the protected URL without history.back when the Navigation API is unavailable', () => {
    setLocation('/de/admin/news/assistant', ASSISTANT_STATE);
    renderForm();
    const nextRouter = addNextPopstateListener();
    const pushStateSpy = jest.spyOn(window.history, 'pushState');
    const backSpy = jest.spyOn(window.history, 'back');
    const forwardSpy = jest.spyOn(window.history, 'forward');
    const confirmMock = jest.mocked(window.confirm);
    const topic = screen.getByLabelText(labelRegex(tDe('newsAssistant.form.topicLabel')));
    fireEvent.change(topic, { target: { value: 'Entwurf' } });

    confirmMock.mockReturnValueOnce(false);
    setLocation('/de/admin/news', NEWS_STATE);
    window.dispatchEvent(new PopStateEvent('popstate', { state: NEWS_STATE }));

    expect(confirmMock).toHaveBeenCalledWith(tDe('newsAssistant.form.leaveConfirm'));
    expect(nextRouter).not.toHaveBeenCalled();
    expect(pushStateSpy).toHaveBeenCalledWith(
      ASSISTANT_STATE,
      '',
      'http://localhost/de/admin/news/assistant',
    );
    expect(backSpy).not.toHaveBeenCalled();
    expect(forwardSpy).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe('/de/admin/news/assistant');
    expect(topic).toHaveValue('Entwurf');
  });
});

describe('NewsAssistantForm – local templates', () => {
  function storedTemplates(userId = 'editor-1'): NewsAssistantTemplate[] {
    const raw = window.localStorage.getItem(templatesStorageKey(userId));
    return raw ? (JSON.parse(raw) as NewsAssistantTemplate[]) : [];
  }

  it('saves, reloads, loads and deletes a local template for the account without a server request', async () => {
    renderForm();
    await waitFor(() =>
      expect(screen.getByText(tDe('newsAssistant.templates.empty'))).toBeInTheDocument(),
    );
    expect(fetchMock).not.toHaveBeenCalled();
    fillMinimal();

    fireEvent.click(screen.getByRole('button', { name: tDe('newsAssistant.templates.save') }));
    expect(
      await screen.findByText(tDe('newsAssistant.templates.nameRequired')),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(labelRegex(tDe('newsAssistant.templates.nameLabel'))), {
      target: { value: 'Release-Vorlage' },
    });
    fireEvent.click(screen.getByRole('button', { name: tDe('newsAssistant.templates.save') }));
    expect(await screen.findByText(tDe('newsAssistant.templates.saved'))).toBeInTheDocument();
    expect(screen.getByText('Release-Vorlage')).toBeInTheDocument();

    const stored = storedTemplates();
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      name: 'Release-Vorlage',
      values: expect.objectContaining({
        topic: 'WebRadio 1.0.8 erschienen',
        category: 'Releases',
        language: 'de',
      }),
    });
    expect(window.localStorage.getItem(templatesStorageKey('another-user'))).toBeNull();

    const confirmMock = jest.mocked(window.confirm);
    confirmMock.mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: tDe('newsAssistant.form.reset') }));
    expect(
      screen.getByLabelText(labelRegex(tDe('newsAssistant.form.topicLabel'))),
    ).toHaveValue('');

    const loadButton = screen.getByRole('button', {
      name: `${tDe('newsAssistant.templates.load')}: Release-Vorlage`,
    });
    // A clean form loads without a confirmation dialog.
    fireEvent.click(loadButton);
    expect(confirmMock).not.toHaveBeenCalledWith(tDe('newsAssistant.templates.loadConfirm'));
    expect(
      screen.getByLabelText(labelRegex(tDe('newsAssistant.form.topicLabel'))),
    ).toHaveValue('WebRadio 1.0.8 erschienen');
    expect(
      screen.getByLabelText(labelRegex(tDe('newsAssistant.form.categoryLabel'))),
    ).toHaveValue('Releases');
    expect(
      await screen.findByText(
        tDe('newsAssistant.templates.loaded', { name: 'Release-Vorlage' }),
      ),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(labelRegex(tDe('newsAssistant.form.topicLabel'))), {
      target: { value: 'Geändertes Thema' },
    });
    confirmMock.mockReturnValueOnce(false);
    fireEvent.click(loadButton);
    expect(confirmMock).toHaveBeenCalledWith(tDe('newsAssistant.templates.loadConfirm'));
    expect(
      screen.getByLabelText(labelRegex(tDe('newsAssistant.form.topicLabel'))),
    ).toHaveValue('Geändertes Thema');

    confirmMock.mockReturnValueOnce(true);
    fireEvent.click(loadButton);
    expect(
      screen.getByLabelText(labelRegex(tDe('newsAssistant.form.topicLabel'))),
    ).toHaveValue('WebRadio 1.0.8 erschienen');

    fireEvent.click(
      screen.getByRole('button', {
        name: `${tDe('newsAssistant.templates.delete')}: Release-Vorlage`,
      }),
    );
    expect(confirmMock).toHaveBeenCalledWith(
      tDe('newsAssistant.templates.deleteConfirm', { name: 'Release-Vorlage' }),
    );
    await waitFor(() =>
      expect(screen.getByText(tDe('newsAssistant.templates.empty'))).toBeInTheDocument(),
    );
    expect(storedTemplates()).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('loads stored templates after mounting and ignores corrupt storage', async () => {
    const template: NewsAssistantTemplate = {
      id: 'tpl-1',
      name: 'Gespeicherte Vorlage',
      createdAt: '2026-12-25T10:00:00.000Z',
      values: {
        topic: 'Gespeichertes Thema',
        instructions: 'Gespeicherte Anweisung',
        language: 'en',
        category: 'Technik',
        length: 'short',
        tone: 'friendly',
        audience: 'new_users',
        timing: '',
        facts: '',
        sources: '',
        requiredTerms: '',
        avoidTerms: '',
        seoEnabled: false,
        seoInstructions: '',
        socialTeaser: true,
        targetLanguages: ['fr'],
      },
    };
    window.localStorage.setItem(
      templatesStorageKey('editor-1'),
      JSON.stringify([template, { id: 'broken' }]),
    );

    const first = renderForm();
    expect(await screen.findByText('Gespeicherte Vorlage')).toBeInTheDocument();
    first.unmount();

    window.localStorage.setItem(templatesStorageKey('editor-1'), '{not valid json');
    renderForm();
    await waitFor(() =>
      expect(screen.getByText(tDe('newsAssistant.templates.empty'))).toBeInTheDocument(),
    );
  });

  it('enforces the template limit and reports unavailable browser storage', async () => {
    const seed: NewsAssistantTemplate[] = Array.from(
      { length: NEWS_ASSISTANT_TEMPLATES_MAX },
      (_, index) => ({
        id: `tpl-${index}`,
        name: `Vorlage ${index}`,
        createdAt: '2026-12-25T10:00:00.000Z',
        values: {
          topic: 'Thema',
          instructions: 'Anweisung',
          language: 'de',
          category: 'Releases',
          length: 'medium',
          tone: 'professional',
          audience: 'community',
          timing: '',
          facts: '',
          sources: '',
          requiredTerms: '',
          avoidTerms: '',
          seoEnabled: true,
          seoInstructions: '',
          socialTeaser: false,
          targetLanguages: [],
        },
      }),
    );
    window.localStorage.setItem(templatesStorageKey('editor-1'), JSON.stringify(seed));
    renderForm({ userId: 'editor-1' });
    expect(await screen.findByText('Vorlage 0')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(labelRegex(tDe('newsAssistant.templates.nameLabel'))), {
      target: { value: 'Eine zu viel' },
    });
    fireEvent.click(screen.getByRole('button', { name: tDe('newsAssistant.templates.save') }));
    expect(
      await screen.findByText(
        tDe('newsAssistant.templates.limitReached', { max: NEWS_ASSISTANT_TEMPLATES_MAX }),
      ),
    ).toBeInTheDocument();
    expect(storedTemplates()).toHaveLength(NEWS_ASSISTANT_TEMPLATES_MAX);

    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    fireEvent.change(screen.getByLabelText(labelRegex(tDe('newsAssistant.templates.nameLabel'))), {
      target: { value: 'Speicherfehler' },
    });
    jest.mocked(window.confirm).mockReturnValue(true);
    fireEvent.click(
      screen.getByRole('button', {
        name: `${tDe('newsAssistant.templates.delete')}: Vorlage 0`,
      }),
    );
    expect(
      await screen.findByText(tDe('newsAssistant.templates.storageError')),
    ).toBeInTheDocument();
    expect(screen.getByText('Vorlage 0')).toBeInTheDocument();
  });
});

describe('NewsAssistantForm – localization and accessibility', () => {
  it('renders the English UI and English validation messages', () => {
    renderForm({ locale: 'en' });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      tEn('newsAssistant.title'),
    );
    expect(screen.getByText(tEn('newsAssistant.introText'))).toBeInTheDocument();
    submit(tEn);
    expect(screen.getByRole('alert')).toHaveTextContent(tEn('newsAssistant.errors.validation'));
    expect(screen.getAllByText(tEn('newsAssistant.validation.topicMin')).length).toBeGreaterThan(0);
    const englishOnly = /Assistant|Create|Copy|Reset/;
    expect(englishOnly.test(document.body.textContent ?? '')).toBe(true);
  });

  it('exposes labels, required markers, live regions and responsive container classes', () => {
    renderForm();
    for (const key of [
      'newsAssistant.form.topicLabel',
      'newsAssistant.form.instructionsLabel',
      'newsAssistant.form.languageLabel',
      'newsAssistant.form.categoryLabel',
      'newsAssistant.form.lengthLabel',
      'newsAssistant.form.toneLabel',
      'newsAssistant.form.audienceLabel',
      'newsAssistant.form.timingLabel',
      'newsAssistant.form.factsLabel',
      'newsAssistant.form.sourcesLabel',
      'newsAssistant.form.requiredTermsLabel',
      'newsAssistant.form.avoidTermsLabel',
      'newsAssistant.form.seoInstructionsLabel',
      'newsAssistant.templates.nameLabel',
    ]) {
      expect(screen.getByLabelText(labelRegex(tDe(key)))).toBeInTheDocument();
    }
    expect(
      screen.getByRole('group', {
        name: labelRegex(tDe('newsAssistant.form.targetLanguagesLabel')),
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText(labelRegex(tDe('newsAssistant.form.topicLabel'))),
    ).toBeRequired();
    expect(
      screen.getByLabelText(labelRegex(tDe('newsAssistant.form.instructionsLabel'))),
    ).toBeRequired();
    expect(
      screen.getByLabelText(labelRegex(tDe('newsAssistant.form.languageLabel'))),
    ).toBeRequired();
    expect(
      screen.getByLabelText(labelRegex(tDe('newsAssistant.form.categoryLabel'))),
    ).toBeRequired();

    const advancedSummary = screen
      .getByText(tDe('newsAssistant.form.advancedSummary'))
      .closest('summary');
    expect(advancedSummary).not.toBeNull();
    fireEvent.click(advancedSummary as HTMLElement);

    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.getAllByRole('button').every((button) => button.getAttribute('type') !== null)).toBe(
      true,
    );
    const root = document.querySelector('.min-w-0');
    expect(root).not.toBeNull();
    expect(document.querySelector('form')).toHaveAttribute('noValidate');
    expect(screen.getByText(tDe('newsAssistant.workflowTitle'))).toBeInTheDocument();
    expect(screen.getByText(tDe('newsAssistant.workflowStep4'))).toBeInTheDocument();
  });
});
