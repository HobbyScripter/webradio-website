import {
  BUILTIN_LEGAL_DOCUMENT_IDS,
  OPERATOR_FIELDS,
  REAUTH_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  getLegalDetails,
  impressumSections,
  isMailDeliveryConfigured,
  isTranslationConfigured,
  privacySections,
  termsSections,
} from '@/lib/legal';

const LEGAL_VARIABLES = OPERATOR_FIELDS.map((field) => field.variable);

/** Synthetic test values. Never real operator details. */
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

function privacyText(): string {
  const { operator } = getLegalDetails(COMPLETE_ENV);
  return privacySections(operator)
    .flatMap((section) => [
      section.heading,
      ...section.paragraphs,
      ...(section.table?.rows.flat() ?? []),
    ])
    .join(' ');
}

function allParagraphs(detailsCompleteEnv: Record<string, string> = COMPLETE_ENV) {
  const { operator } = getLegalDetails(detailsCompleteEnv);
  return [
    ...impressumSections(operator).flatMap((section) => section.paragraphs),
    ...privacySections(operator).flatMap((section) => section.paragraphs),
    ...termsSections(operator).flatMap((section) => section.paragraphs),
  ];
}

describe('getLegalDetails', () => {
  it('works without any LEGAL_ variable and reports the missing labels', () => {
    const details = getLegalDetails();

    expect(details.complete).toBe(false);
    expect(details.missing.length).toBeGreaterThan(0);
    expect(details.missing).toContain('Anbietername');
    expect(details.operator.name).toBe('');
  });

  it('never leaks values through the missing list', () => {
    const details = getLegalDetails({ LEGAL_OPERATOR_NAME: '   ' });

    expect(details.missing).toContain('Anbietername');
    expect(details.missing.join(' ')).not.toContain('LEGAL_OPERATOR_NAME');
  });

  it('reports details as complete once every required value is set', () => {
    const details = getLegalDetails(COMPLETE_ENV);

    expect(details.complete).toBe(true);
    expect(details.missing).toEqual([]);
    expect(details.operator.name).toBe('Testwert name');
    expect(details.operator.country).toBe('Testwert country');
  });

  it('accepts missing optional values without blocking completeness', () => {
    const env = { ...COMPLETE_ENV };
    for (const field of OPERATOR_FIELDS) {
      if (!field.required) {
        delete env[field.variable];
      }
    }

    const details = getLegalDetails(env);

    expect(details.complete).toBe(true);
    expect(details.operator.phone).toBeNull();
    expect(details.operator.vatId).toBeNull();
  });

  it('accepts a missing mail provider while e-mail delivery is disabled', () => {
    const env: Record<string, string> = { ...COMPLETE_ENV, LEGAL_MAIL_PROVIDER: '' };
    delete env.EMAIL_DELIVERY_ENABLED;
    delete env.EMAIL_FROM;
    delete env.RESEND_API_KEY;
    delete env.EMAIL_SERVER_HOST;

    const details = getLegalDetails(env);

    expect(details.complete).toBe(true);
    expect(details.missing).toEqual([]);
    expect(details.operator.mailProvider).toBe('');
  });

  it('requires the mail provider once transactional e-mail delivery is configured', () => {
    const env = {
      ...COMPLETE_ENV,
      LEGAL_MAIL_PROVIDER: '',
      EMAIL_DELIVERY_ENABLED: 'true',
      EMAIL_FROM: 'noreply@example.test',
      EMAIL_SERVER_HOST: 'smtp.example.test',
    };

    const details = getLegalDetails(env);

    expect(details.complete).toBe(false);
    expect(details.missing).toEqual(['E-Mail-Anbieter']);
  });
});

describe('legal sections', () => {
  it('builds all three texts from the same operator record', () => {
    const { operator } = getLegalDetails(COMPLETE_ENV);

    expect(impressumSections(operator)[0]?.heading).toBe('Anbieter');
    expect(impressumSections(operator)[0]?.address).toEqual([
      'Testwert name',
      'Testwert street',
      'Testwert postalCode Testwert city',
      'Testwert country',
    ]);
    expect(privacySections(operator)[0]?.heading).toBe('Kurzfassung');
    expect(termsSections(operator)[0]?.heading).toBe('1. Geltungsbereich');
  });

  it('names the operator and links the Impressum in the terms', () => {
    const { operator } = getLegalDetails(COMPLETE_ENV);
    const text = termsSections(operator)
      .flatMap((section) => section.paragraphs)
      .join(' ');

    expect(text).toContain('Testwert name');
    expect(text).toContain('](/impressum)');
  });

  it('describes the report flow with the real route and no role identifiers', () => {
    const { operator } = getLegalDetails(COMPLETE_ENV);
    const text = termsSections(operator)
      .flatMap((section) => section.paragraphs)
      .join(' ');

    expect(text).toContain('](/report)');
    for (const role of ['USER', 'DEVELOPER', 'ADMIN', 'SYSTEM_ADMIN']) {
      expect(text).not.toContain(role);
    }
    expect(text).not.toContain('Legal-Bereich');
  });

  it('uses the real session cookie name, lifetime and storage notes', () => {
    const { operator } = getLegalDetails(COMPLETE_ENV);
    const text = privacySections(operator)
      .flatMap((section) => section.paragraphs)
      .join(' ');

    expect(text).toContain(SESSION_COOKIE_NAME);
    expect(text).toContain('30 Tagen');
    expect(text).not.toContain('können verwendet werden');
  });

  it('documents the technical reauth cookie without the outdated cookie claim', () => {
    const text = privacyText();

    expect(text).toContain(REAUTH_COOKIE_NAME);
    expect(text).toContain('10 Minuten');
    expect(text).toContain('HttpOnly');
    expect(text).toContain('SameSite=Lax');
    expect(text).toContain('Passwortänderung');
    expect(text).toContain('Widerruf der Web-Sitzung');
    expect(text).not.toContain('Weitere Cookies werden nicht gesetzt');
  });

  it('documents desktop account linking, hashed tokens, retention and revoke', () => {
    const text = privacyText();

    expect(text).toContain('Desktop-Kontoverknüpfung');
    expect(text).toContain('account:read');
    expect(text).toContain('SHA-256-Hash');
    expect(text).toContain('keine Klartext-Tokens');
    expect(text).toContain('safeStorage');
    expect(text).toContain('basic_text');
    expect(text).toContain('30 Tage');
    expect(text).toContain('90 Tage');
    expect(text).toContain('60 Sekunden');
    expect(text).toContain('15 Minuten');
    expect(text).toContain('/account/security');
    expect(text).toContain('Kaskaden');
    expect(text).not.toContain('Client-Secret');
  });

  it('describes notifications and advertising consistently with the implementation', () => {
    const text = privacyText();

    expect(text).toContain('Benachrichtigungen');
    expect(text).toContain('In-App-Benachrichtigungen');
    expect(text).toContain('als übersprungen vermerkt');
    expect(text).toContain('90 Tagen');
    expect(text).toContain('Werbung und Sponsoring');
    expect(text).toContain('Impressionen und Klicks');
    expect(text).toContain('keine personalisierte Werbung');
    expect(text).toContain('keine Werbe- oder Nutzungsprofile');
    expect(text).toContain('ohne automatische Löschung');
    expect(text).not.toContain('keine Werbedienste');
    expect(text).not.toContain('keine Newsletter');
  });

  it('renders the data categories as a table with purpose, data, basis, retention and recipients', () => {
    const { operator } = getLegalDetails(COMPLETE_ENV);
    const table = privacySections(operator)[0]?.table;

    expect(table).toBeDefined();
    expect(table?.columns).toEqual([
      'Zweck',
      'Daten',
      'Rechtsgrundlage',
      'Speicherdauer',
      'Empfänger',
    ]);
    expect(table?.rows.length).toBeGreaterThanOrEqual(5);
    for (const row of table?.rows ?? []) {
      expect(row).toHaveLength(5);
      expect(row.every((cell) => cell.trim().length > 0)).toBe(true);
    }
  });

  it('states the paused e-mail delivery instead of promising it', () => {
    const { operator } = getLegalDetails(COMPLETE_ENV);

    const paused = privacySections(operator, false)
      .flatMap((section) => section.paragraphs)
      .join(' ');
    expect(paused).toContain('nicht eingerichtet');

    const active = privacySections(operator, true)
      .flatMap((section) => section.paragraphs)
      .join(' ');
    expect(active).toContain('Testwert mailProvider');
  });

  it('documents developer applications, station submissions, analytics fields and DeepL translation', () => {
    const { operator } = getLegalDetails(COMPLETE_ENV);
    const collect = (sections: ReturnType<typeof privacySections>) =>
      sections
        .flatMap((section) => [
          section.heading,
          ...section.paragraphs,
          ...(section.table?.rows.flat() ?? []),
        ])
        .join(' ');

    const withoutTranslation = collect(privacySections(operator));
    expect(withoutTranslation).toContain('Entwicklerzugang beantragen und prüfen');
    expect(withoutTranslation).toContain('Radiosender einreichen und moderieren');
    expect(withoutTranslation).toContain('Browser-Version');
    expect(withoutTranslation).toContain('Derzeit werden keine öffentlichen Inhalte maschinell');
    expect(withoutTranslation).not.toContain('DeepL');

    const withTranslation = collect(privacySections(operator, false, true));
    expect(withTranslation).toContain('15. Übersetzungen öffentlicher Inhalte');
    expect(withTranslation).toContain('DeepL');
    expect(withTranslation).toContain('16. Stand');
  });

  it('contains no bracketed placeholders in rendered text', () => {
    for (const paragraph of allParagraphs()) {
      expect(paragraph).not.toMatch(/\[[A-ZÄÖÜ_ ]+\]/);
    }
  });

  it('does not contain fabricated responsible parties like "vercel.com"', () => {
    expect(allParagraphs().join(' ').toLowerCase()).not.toContain('vercel.com');
  });

  it('contains no unresolved pre-publication notes or hedges', () => {
    const text = allParagraphs().join(' ');

    for (const hedge of [
      'gegebenenfalls',
      'vor der Veröffentlichung zu prüfen',
      'sind vor der Veröffentlichung',
      'vor einer Veröffentlichung rechtlich',
      'Nicht vorhanden',
    ]) {
      expect(text).not.toContain(hedge);
    }
  });
});

describe('Impressum and terms wording', () => {
  it('names the operator and the project separately and never a fabricated party', () => {
    const { operator } = getLegalDetails(COMPLETE_ENV);
    const text = impressumSections(operator)
      .flatMap((section) => section.paragraphs)
      .join(' ');

    expect(text).toContain('Anbieter dieser Website ist Testwert name');
    expect(text).toContain('WebRadio');
    expect(text.toLowerCase()).not.toContain('vercel.com');
    expect(text.toLowerCase()).not.toContain('verantwortlicher: vercel.com');
  });

  it('uses user-facing role names and no internal role keys', () => {
    const { operator } = getLegalDetails(COMPLETE_ENV);
    const text = termsSections(operator)
      .flatMap((section) => section.paragraphs)
      .join(' ');

    expect(text).toContain('Nutzer, Entwickler, Administratoren und Systemadministratoren');
    for (const internal of ['SYSTEM_ADMIN', 'USER', 'ADMIN']) {
      expect(text).not.toContain(internal);
    }
    expect(text).not.toContain('Nutzungsregeln');
    expect(text).not.toContain('Legal-Bereich');
  });

  it('describes reporting, objection and the developer application as implemented', () => {
    const { operator } = getLegalDetails(COMPLETE_ENV);
    const sections = termsSections(operator);
    const text = sections.flatMap((section) => section.paragraphs).join(' ');

    expect(sections.map((section) => section.heading)).toContain('3. Zulässige Inhalte');
    expect(text).toContain('[Meldefunktion](/report)');
    expect(text).toContain('Widerspruch');
    expect(text).toContain('50 Zeichen');
  });
});

describe('legal configuration helpers', () => {
  it('treats paused e-mail delivery as not configured', () => {
    expect(
      isMailDeliveryConfigured({
        EMAIL_SERVER_HOST: 'smtp.example.test',
        EMAIL_FROM: 'noreply@example.test',
      }),
    ).toBe(false);
  });

  it('reports delivery as configured only with a provider, sender and explicit switch', () => {
    expect(
      isMailDeliveryConfigured({
        EMAIL_DELIVERY_ENABLED: 'true',
        EMAIL_SERVER_HOST: 'smtp.example.test',
        EMAIL_FROM: 'noreply@example.test',
      }),
    ).toBe(true);

    expect(
      isMailDeliveryConfigured({
        EMAIL_DELIVERY_ENABLED: 'true',
        EMAIL_FROM: 'noreply@example.test',
      }),
    ).toBe(false);
  });

  it('treats translation as configured only for the DeepL provider with an API key', () => {
    expect(isTranslationConfigured({})).toBe(false);
    expect(isTranslationConfigured({ DEEPL_API_KEY: 'test-key' })).toBe(true);
    expect(
      isTranslationConfigured({ DEEPL_API_KEY: 'test-key', TRANSLATION_PROVIDER: 'mock' }),
    ).toBe(false);
  });

  it('keeps stable identifiers for the built-in text versions', () => {
    expect(BUILTIN_LEGAL_DOCUMENT_IDS.NUTZUNGSBEDINGUNGEN).toBe(
      'builtin:nutzungsbedingungen:1',
    );
    // Version 2 accompanies the expanded privacy text (reauth cookie, desktop linking, notifications, advertising).
    expect(BUILTIN_LEGAL_DOCUMENT_IDS.DATENSCHUTZ).toBe('builtin:datenschutz:2');
  });
});
