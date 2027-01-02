import { getLegalDetails } from '../legal';
import {
  diffLegalContent,
  findLegalContentProblems,
  renderLegalTemplate,
} from '../legal-template';

const COMPLETE_ENV = {
  LEGAL_OPERATOR_NAME: 'Testwert name',
  LEGAL_OPERATOR_STREET: 'Teststraße 1',
  LEGAL_OPERATOR_POSTAL_CODE: '12345',
  LEGAL_OPERATOR_CITY: 'Teststadt',
  LEGAL_OPERATOR_COUNTRY: 'Deutschland',
  LEGAL_OPERATOR_EMAIL: 'kontakt@example.test',
  LEGAL_OPERATOR_CONTENT_RESPONSIBLE: 'Testwert name',
  LEGAL_HOSTING_PROVIDER: 'Hosting Test',
  LEGAL_HOSTING_REGION: 'Frankfurt',
  LEGAL_DATABASE_PROVIDER: 'Datenbank Test',
  LEGAL_DATABASE_REGION: 'Frankfurt',
  LEGAL_MAIL_PROVIDER: 'Mail Test',
  LEGAL_RETENTION_SESSIONS: '30 Tage',
  LEGAL_RETENTION_AUDIT_LOGS: '90 Tage',
  LEGAL_RETENTION_RATE_LIMITS: '24 Stunden',
  LEGAL_SUPERVISORY_AUTHORITY: 'Aufsicht Test',
};

describe('legal template', () => {
  it('renders all three document types without placeholders', () => {
    const details = getLegalDetails(COMPLETE_ENV);

    for (const type of ['IMPRESSUM', 'DATENSCHUTZ', 'NUTZUNGSBEDINGUNGEN'] as const) {
      const content = renderLegalTemplate(type, details);

      expect(content.length).toBeGreaterThan(200);
      expect(content).toContain('Testwert name');
      expect(findLegalContentProblems(content)).toEqual([]);
      expect(content).not.toMatch(/Verantwortlicher[^\n]*vercel\.com/i);
    }
  });

  it('includes DeepL only when translation is configured and respects the mail gate', () => {
    const details = getLegalDetails(COMPLETE_ENV);

    const without = renderLegalTemplate('DATENSCHUTZ', details);
    expect(without).not.toContain('DeepL');

    const withTranslation = renderLegalTemplate('DATENSCHUTZ', details, {
      mailDeliveryConfigured: true,
      translationConfigured: true,
    });
    expect(withTranslation).toContain('DeepL');
    expect(withTranslation).toContain('Mail Test');
    expect(findLegalContentProblems(withTranslation)).toEqual([]);
  });

  it('refuses a template while operator details are missing', () => {
    const details = getLegalDetails({});
    expect(details.complete).toBe(false);
  });

  it('reports each missing mandatory operator detail', () => {
    const details = getLegalDetails({
      ...COMPLETE_ENV,
      LEGAL_OPERATOR_NAME: '',
      LEGAL_OPERATOR_EMAIL: '',
    });

    expect(details.complete).toBe(false);
    expect(details.missing).toHaveLength(2);
  });
});

describe('findLegalContentProblems', () => {
  it('flags a bracketed placeholder', () => {
    const problems = findLegalContentProblems('Anbieter: [Name des Anbieters]');

    expect(problems.map((problem) => problem.code)).toContain('PLACEHOLDER');
  });

  it('does not treat a Markdown link as a placeholder', () => {
    expect(findLegalContentProblems('Nutze die [Meldefunktion](/report).')).toEqual([]);
  });

  it('flags statements that name Vercel as the responsible party', () => {
    for (const content of [
      'Verantwortlicher: vercel.com',
      'Verantwortlich für diese Website ist Vercel Inc.',
      'Verantwortliche Stelle: Vercel Inc., vercel.com',
      'Verantwortlicher ist die Firma Vercel.',
      'Verantwortlich ist der Hoster Vercel.',
      'Verantwortlich ist der Anbieter Vercel.',
      'Verantwortlich ist der Betreiber Vercel Inc.',
      'Verantwortlicher: Anbieter Vercel',
      'Vercel ist der Verantwortliche.',
      'vercel.com ist als Verantwortlicher genannt.',
      'Verantwortlich für den Inhalt dieser Internetseite: Vercel',
      'Verantwortlich für den Inhalt dieser Internetseite ist die Vercel Inc.',
      'Verantwortlich zeichnet Vercel Inc.',
      'Verantwortlich: Vercel',
      'Verantwortlich für den Betrieb der Website ist die Firma Vercel Inc.',
      'Verantwortlich für diese Website: Vercel Inc.',
      'VERANTWORTLICH FÜR DIESE WEBSITE IST VERCEL INC.',
      'Die Verantwortung für diese Website liegt bei Vercel Inc.',
      'Die Verantwortung für diese Website liegt bei Vercel.',
      'Die Verantwortung liegt bei Vercel GmbH.',
      'Die Verantwortung für den Inhalt trägt Vercel Inc.',
      'Die Verantwortung für diese Website übernimmt die Vercel Inc.',
      'Verantwortung: Vercel Inc.',
      'Verantwortung für diese Website: Vercel',
      'Die Verantwortlichkeit für diese Website liegt bei Vercel Inc.',
      'Verantwortlichkeit: Vercel Inc.',
      'Die Verantwortung für diese Website liegt beim Hoster Vercel Inc.',
      'Die Verantwortung liegt bei der Firma Vercel.',
      'Die Verantwortung für die Website liegt bei der Vercel Inc.',
      'Die Verantwortung für diese Website liegt bei vercel.com.',
      'Die Verantwortung für diese Website liegt bei: Vercel Inc.',
      'VERANTWORTUNG FÜR DIESE WEBSITE LIEGT BEI VERCEL INC.',
      'Vercel Inc. ist verantwortlich für diese Website.',
      'Vercel Inc. trägt die Verantwortung für diese Website.',
      'Vercel GmbH übernimmt die Verantwortung.',
      'Der Betreiber der Website ist Vercel Inc.',
      'Betreiber: Vercel Inc.',
      'Betreiberin: Vercel GmbH',
      'Anbieter der Website ist Vercel Inc.',
      'Anbieter: Vercel Inc.',
      'Hoster und Betreiber: Vercel Inc.',
      'Betreiber und Hoster: Vercel Inc.',
      'Vercel Inc. ist der Betreiber der Website.',
      'Vercel ist der Anbieter der Website.',
      'Vercel Inc. ist als Betreiber der Website genannt.',
    ]) {
      const problems = findLegalContentProblems(content);
      expect(problems.map((problem) => problem.code)).toContain('FOREIGN_RESPONSIBLE');
    }
  });

  it('allows a legitimate hosting mention of Vercel next to the real operator', () => {
    for (const content of [
      'Hosting: Vercel (vercel.com)',
      'Hosting-Anbieter: Vercel Inc. (vercel.com)',
      'Hosting: Vercel Inc., 440 N Barranca Ave, Covina, CA.',
      'Die Website wird bei Vercel gehostet. Verantwortlicher ist Testwert name, Teststraße 1.',
      'Verantwortlich für den Inhalt: Testwert name. Technischer Hoster: Vercel.',
      'Anbieter: Testwert name. Hosting durch Vercel (vercel.com).',
      'Technischer Hoster: Vercel Inc.',
      'Hoster der Website ist Vercel Inc.',
      'Das Hosting erfolgt durch Vercel Inc.',
      'Verantwortlich für den Inhalt: Testwert name. Hosting: Vercel Inc.',
      'Betreiber der Website ist Testwert name. Hoster: Vercel Inc.',
      'Die Website wird bei Vercel Inc. gehostet und von Testwert name betrieben.',
      'Verantwortlicher für die Datenverarbeitung ist Testwert name. Hosting: Vercel Inc.',
      'Die Verantwortung für die Datenverarbeitung liegt bei Testwert name. Hosting: Vercel Inc.',
      'Die Verantwortung für den Inhalt liegt bei Testwert name, Hosting bei Vercel.',
      'Hosting bei Vercel. Verantwortlich ist Testwert name, Verantwortung liegt bei Testwert.',
      'Vercel ist der Hoster der Website.',
      'Vercel ist Anbieter von Hosting-Dienstleistungen.',
      'Datenbank-Anbieter: Vercel Inc.',
      'E-Mail-Anbieter: Vercel Inc.',
      'Betreiber: Testwert name. Technischer Hoster: Vercel Inc.',
    ]) {
      expect(findLegalContentProblems(content)).toEqual([]);
    }
  });

  it('flags empty content', () => {
    expect(findLegalContentProblems('   ').map((problem) => problem.code)).toEqual(['EMPTY']);
  });
});

describe('bilingual and boundary validation matrix', () => {
  it('flags operator and responsibility claims in German and English', () => {
    for (const content of [
      "Vercel betreibt die Website.",
      "Vercel Inc. betreibt diese Website.",
      "Die Website wird von Vercel betrieben.",
      "Die Website wird durch die Vercel GmbH betrieben.",
      "Website-Betreiber: Vercel Inc.",
      "Verantwortlich: Max Mustermann und Vercel Inc.",
      "Verantwortlich sind Max Mustermann, Erika Musterfrau und Vercel GmbH.",
      "Verantwortlich: Max Mustermann / Vercel Inc.",
      "Verantwortlich für diese Website: Max Mustermann, Vercel Inc.",
      "Die Verantwortung für die Website liegt bei Max Mustermann und Vercel Inc.",
      "Vercel operates the website.",
      "Vercel Inc. runs this website.",
      "The website is operated by Vercel Inc.",
      "The website is managed by Vercel.",
      "Vercel is the website operator.",
      "Vercel Inc. is the operator of the website.",
      "Vercel is responsible for the website.",
      "Vercel Inc. is responsible for this website.",
      "The website operator is Vercel Inc.",
      "Website operator: Vercel",
      "Operator of the website: Vercel GmbH",
      "Operator: Vercel Inc.",
      "Responsible for the website: Vercel Inc.",
      "Responsible party: Vercel",
      "Data controller: Vercel Inc.",
      "Controller of the website is Vercel.",
      "Responsible for the website: Max Mustermann and Vercel Inc.",
      "Website provider: Vercel Inc.",
      "Vercel Inc. is the provider of the website.",
    ]) {
      expect(findLegalContentProblems(content).map((problem) => problem.code)).toContain(
        'FOREIGN_RESPONSIBLE',
      );
    }
  });

  it('does not block hosting, negation, monitoring or separate sentences', () => {
    for (const content of [
      "Hosting: Vercel (vercel.com)",
      "Hosting-Anbieter: Vercel Inc. (vercel.com)",
      "Die Website wird bei Vercel gehostet.",
      "Vercel ist der Hoster der Website.",
      "Vercel ist Anbieter von Hosting-Dienstleistungen.",
      "Vercel is the hosting provider for the website.",
      "Hosting provider: Vercel Inc.",
      "Hosting provider is Vercel Inc.",
      "Cloud provider: Vercel Inc.",
      "Infrastructure provider: Vercel Inc.",
      "Vercel provides hosting for the website.",
      "Vercel hosts the website.",
      "Website monitoring is operated by Vercel.",
      "The website is not operated by Vercel.",
      "Vercel does not operate the website.",
      "Vercel is not the operator of the website.",
      "Vercel is not responsible for the website.",
      "Website operator is not Vercel.",
      "Responsible for the website is not Vercel.",
      "Responsible for hosting: Vercel Inc.",
      "Vercel is responsible for hosting the website.",
      "Verantwortlich ist nicht Vercel.",
      "Nicht verantwortlich ist Vercel.",
      "Betreiber der Website ist nicht Vercel.",
      "Vercel ist nicht der Betreiber der Website.",
      "Vercel betreibt die Website nicht.",
      "Die Website wird nicht von Vercel betrieben.",
      "Die Website wird von Vercel nicht betrieben.",
      "Die Website-Überwachung wird von Vercel betrieben.",
      "Vercel betreibt die Website-Überwachung.",
      "Die Website-Überwachung erfolgt durch Vercel.",
      "Vercel betreibt Hosting für die Website.",
      "Verantwortlich für den Inhalt: Testwert name. Hosting bei Vercel.",
      "Verantwortlich: Max Mustermann, Hosting: Vercel Inc.",
      "Verantwortlich: Max Mustermann, Hosting bei Vercel.",
      "Responsible for hosting: Max Mustermann, Vercel Inc.",
      "Die Website wird von Vercel gehostet und von Testwert name betrieben.",
      "Die Verantwortung für die Website liegt bei Max Mustermann. Hosting: Vercel Inc.",
    ]) {
      expect(findLegalContentProblems(content)).toEqual([]);
    }
  });

  it('flags generic placeholders in common formats and reports multiple tokens', () => {
    for (const content of [
      'Anbieter: {{operatorName}}',
      'Anbieter: <Name des Anbieters>',
      'Anbieter: TODO',
      'Anbieter: TBD',
      'Anbieter: Platzhalter',
      'Anschrift: [bitte ergänzen]',
    ]) {
      expect(findLegalContentProblems(content).map((problem) => problem.code)).toContain(
        'PLACEHOLDER',
      );
    }
    expect(findLegalContentProblems('[Name] [Adresse]')).toHaveLength(2);
  });

  it('does not flag Markdown links, HTML tags or autolinks as placeholders', () => {
    for (const content of [
      'Nutze die [Meldefunktion](/report).',
' <p>Kontakt: <a href="mailto:test@example.test">test@example.test</a></p>',
      '<https://example.test>',
      '<kontakt@example.test>',
    ]) {
      expect(findLegalContentProblems(content)).toEqual([]);
    }
  });
});

describe('diffLegalContent', () => {
  it('reports removed and added lines with context', () => {
    const diff = diffLegalContent('A\nB\nC\nD', 'A\nB\nX\nD');

    expect(diff.some((line) => line.kind === 'removed' && line.text === 'C')).toBe(true);
    expect(diff.some((line) => line.kind === 'added' && line.text === 'X')).toBe(true);
    expect(diff.some((line) => line.kind === 'unchanged' && line.text === 'A')).toBe(true);
  });

  it('returns no lines for identical content', () => {
    expect(diffLegalContent('A\nB', 'A\nB')).toEqual([]);
  });
});
