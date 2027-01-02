/**
 * Central operator dataset and legal page content.
 *
 * Impressum, Datenschutzerklärung and Nutzungsbedingungen are generated from a
 * single `OperatorDetails` record, so the three pages cannot drift apart. The
 * `LEGAL_*` variables carry the operator facts; they are not an activation
 * switch and never enable or disable a page.
 *
 * While a required fact is missing, the page answers normally but renders a
 * clearly marked notice instead of a plausible-looking placeholder, because
 * inventing operator details is not an option. As soon as every required value
 * is present, the texts below are rendered.
 *
 * Every statement about processing is derived from this application's code:
 * session and reauth cookies, database session rows, audit log, hashed
 * rate-limit counters, abuse reports, desktop account linking, in-app
 * notifications, developer applications, station submissions, advertising/sponsoring enquiries, aggregate
 * analytics, DeepL-powered content translation and the gated transactional e-mail path. There is no personalized
 * advertising, no tracking and no consent banner.
 *
 * Nothing here is legal advice. The texts describe the verified technical state
 * of the application and must be reviewed by a qualified person together with
 * the operator details.
 */

export type OperatorDetails = {
  name: string;
  street: string;
  postalCode: string;
  city: string;
  country: string;
  email: string;
  phone: string | null;
  representedBy: string | null;
  registerCourt: string | null;
  registerNumber: string | null;
  vatId: string | null;
  responsibleForContent: string;
  hostingProvider: string;
  hostingRegion: string;
  databaseProvider: string;
  databaseRegion: string;
  mailProvider: string;
  retentionSessions: string;
  retentionAuditLogs: string;
  retentionRateLimits: string;
  supervisoryAuthority: string;
};

type FieldSpec = {
  key: keyof OperatorDetails;
  variable: string;
  label: string;
  required: boolean;
  /** Required only while transactional e-mail delivery is configured. */
  requiredWhenMailConfigured?: boolean;
};

export const OPERATOR_FIELDS: readonly FieldSpec[] = [
  { key: 'name', variable: 'LEGAL_OPERATOR_NAME', label: 'Anbietername', required: true },
  { key: 'street', variable: 'LEGAL_OPERATOR_STREET', label: 'Straße und Hausnummer', required: true },
  { key: 'postalCode', variable: 'LEGAL_OPERATOR_POSTAL_CODE', label: 'Postleitzahl', required: true },
  { key: 'city', variable: 'LEGAL_OPERATOR_CITY', label: 'Ort', required: true },
  { key: 'country', variable: 'LEGAL_OPERATOR_COUNTRY', label: 'Land', required: true },
  { key: 'email', variable: 'LEGAL_OPERATOR_EMAIL', label: 'Kontakt-E-Mail', required: true },
  { key: 'phone', variable: 'LEGAL_OPERATOR_PHONE', label: 'Telefon', required: false },
  { key: 'representedBy', variable: 'LEGAL_OPERATOR_REPRESENTED_BY', label: 'Vertretungsberechtigte Person', required: false },
  { key: 'registerCourt', variable: 'LEGAL_OPERATOR_REGISTER_COURT', label: 'Registergericht', required: false },
  { key: 'registerNumber', variable: 'LEGAL_OPERATOR_REGISTER_NUMBER', label: 'Registernummer', required: false },
  { key: 'vatId', variable: 'LEGAL_OPERATOR_VAT_ID', label: 'Umsatzsteuer-ID', required: false },
  {
    key: 'responsibleForContent',
    variable: 'LEGAL_OPERATOR_CONTENT_RESPONSIBLE',
    label: 'Verantwortlich für den Inhalt',
    required: true,
  },
  { key: 'hostingProvider', variable: 'LEGAL_HOSTING_PROVIDER', label: 'Hosting-Anbieter', required: true },
  { key: 'hostingRegion', variable: 'LEGAL_HOSTING_REGION', label: 'Hosting-Region', required: true },
  { key: 'databaseProvider', variable: 'LEGAL_DATABASE_PROVIDER', label: 'Datenbank-Anbieter', required: true },
  { key: 'databaseRegion', variable: 'LEGAL_DATABASE_REGION', label: 'Datenbank-Region', required: true },
  {
    key: 'mailProvider',
    variable: 'LEGAL_MAIL_PROVIDER',
    label: 'E-Mail-Anbieter',
    required: false,
    requiredWhenMailConfigured: true,
  },
  {
    key: 'retentionSessions',
    variable: 'LEGAL_RETENTION_SESSIONS',
    label: 'Speicherdauer von Sitzungen',
    required: true,
  },
  {
    key: 'retentionAuditLogs',
    variable: 'LEGAL_RETENTION_AUDIT_LOGS',
    label: 'Speicherdauer des Sicherheitsprotokolls',
    required: true,
  },
  {
    key: 'retentionRateLimits',
    variable: 'LEGAL_RETENTION_RATE_LIMITS',
    label: 'Speicherdauer der Missbrauchszähler',
    required: true,
  },
  {
    key: 'supervisoryAuthority',
    variable: 'LEGAL_SUPERVISORY_AUTHORITY',
    label: 'Zuständige Aufsichtsbehörde',
    required: true,
  },
];

export type LegalDetails = {
  /** True when every required operator detail is present. */
  complete: boolean;
  /** Human-readable labels of missing required fields — never values. */
  missing: string[];
  operator: OperatorDetails;
};

function read(env: Record<string, string | undefined>, name: string): string {
  return (env[name] ?? '').trim();
}

/**
 * Read the operator details. `missing` lists human-readable field labels only —
 * never values, so the list is safe to render and to log.
 */
export function getLegalDetails(
  env: Record<string, string | undefined> = process.env,
): LegalDetails {
  const values = new Map<keyof OperatorDetails, string>();
  const missing: string[] = [];

  const mailConfigured = isMailDeliveryConfigured(env);
  for (const field of OPERATOR_FIELDS) {
    const value = read(env, field.variable);
    values.set(field.key, value);
    const required =
      field.required || (field.requiredWhenMailConfigured === true && mailConfigured);
    if (required && value === '') {
      missing.push(field.label);
    }
  }

  const operator: OperatorDetails = {
    name: values.get('name') ?? '',
    street: values.get('street') ?? '',
    postalCode: values.get('postalCode') ?? '',
    city: values.get('city') ?? '',
    country: values.get('country') ?? '',
    email: values.get('email') ?? '',
    phone: values.get('phone') || null,
    representedBy: values.get('representedBy') || null,
    registerCourt: values.get('registerCourt') || null,
    registerNumber: values.get('registerNumber') || null,
    vatId: values.get('vatId') || null,
    responsibleForContent: values.get('responsibleForContent') ?? '',
    hostingProvider: values.get('hostingProvider') ?? '',
    hostingRegion: values.get('hostingRegion') ?? '',
    databaseProvider: values.get('databaseProvider') ?? '',
    databaseRegion: values.get('databaseRegion') ?? '',
    mailProvider: values.get('mailProvider') ?? '',
    retentionSessions: values.get('retentionSessions') ?? '',
    retentionAuditLogs: values.get('retentionAuditLogs') ?? '',
    retentionRateLimits: values.get('retentionRateLimits') ?? '',
    supervisoryAuthority: values.get('supervisoryAuthority') ?? '',
  };

  return {
    complete: missing.length === 0,
    missing,
    operator,
  };
}

export type LegalTable = {
  columns: string[];
  rows: string[][];
};

export type LegalSection = {
  heading: string;
  paragraphs: string[];
  /** Rendered as an `<address>` element with real line breaks. */
  address?: string[];
  table?: LegalTable;
};

/**
 * Name of the session cookie. NextAuth prefixes its cookies with `__Secure-`
 * when the site is served over HTTPS, so both spellings are documented.
 */
export const SESSION_COOKIE_NAME = 'next-auth.session-token';
export const SESSION_COOKIE_NAME_SECURE = '__Secure-next-auth.session-token';

/** Short-lived HMAC proof for fresh password confirmation (desktop linking). */
export const REAUTH_COOKIE_NAME = 'webradio-reauth';

/**
 * Transactional e-mail is only delivered when delivery is switched on and a
 * provider plus sender are configured — the same gate `src/lib/email.ts`
 * applies. The privacy text states exactly that, instead of claiming a delivery
 * that does not take place.
 */
export function isMailDeliveryConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (read(env, 'EMAIL_DELIVERY_ENABLED').toLowerCase() !== 'true') {
    return false;
  }

  const configured =
    read(env, 'RESEND_API_KEY') !== '' || read(env, 'EMAIL_SERVER_HOST') !== '';
  return read(env, 'EMAIL_FROM') !== '' && configured;
}

/**
 * Machine translation sends text to DeepL only when the DeepL provider is
 * selected and an API key is set — the same gate `src/lib/translation/registry.ts`
 * applies. The privacy text names the processor only when translations can be sent.
 */
export function isTranslationConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return read(env, 'TRANSLATION_PROVIDER').toLowerCase() !== 'mock' && read(env, 'DEEPL_API_KEY') !== '';
}

/**
 * Identifiers for the built-in texts of this module. They are written to the
 * consent record when no operator-published version exists, so a registration
 * always stores which version was accepted and when.
 */
export const BUILTIN_LEGAL_DOCUMENT_IDS = {
  IMPRESSUM: 'builtin:impressum:1',
  DATENSCHUTZ: 'builtin:datenschutz:2',
  NUTZUNGSBEDINGUNGEN: 'builtin:nutzungsbedingungen:1',
} as const;

/**
 * Impressum. The structure follows the usual § 5 DDG facts and adds nothing
 * that has not been confirmed.
 */
export function impressumSections(operator: OperatorDetails): LegalSection[] {
  const contact = [
    operator.phone ? `Telefon: ${operator.phone}` : null,
    `E-Mail: ${operator.email}`,
  ]
    .filter(Boolean)
    .join('\n');

  const register = [
    operator.registerCourt && operator.registerNumber
      ? `Register: ${operator.registerCourt}, ${operator.registerNumber}`
      : null,
    operator.vatId ? `Umsatzsteuer-ID: ${operator.vatId}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  return [
    {
      heading: 'Anbieter',
      address: [
        operator.name,
        operator.street,
        `${operator.postalCode} ${operator.city}`,
        operator.country,
      ],
      paragraphs: [],
    },
    {
      heading: 'Kontakt',
      paragraphs: [contact],
    },
    ...(operator.representedBy
      ? [{ heading: 'Vertretung', paragraphs: [operator.representedBy] }]
      : []),
    ...(register ? [{ heading: 'Registereintrag', paragraphs: [register] }] : []),
    {
      heading: 'Verantwortlich für den Inhalt',
      paragraphs: [operator.responsibleForContent],
    },
    {
      heading: 'Über diese Website',
      paragraphs: [
        'Diese Website stellt Informationen, Downloads und einen Katalog für das quelloffene Desktop-Programm WebRadio bereit. Plugins und Themes werden von Dritten eingereicht und vor der Veröffentlichung geprüft.',
        `Anbieter dieser Website ist ${operator.name}. Die Website begleitet das Projekt „WebRadio“; Hosting- und Datenbankanbieter sind Dienstleister und nicht Anbieter dieser Website.`,
        'Das Kontaktformular ist nur aktiv, wenn der Betreiber es ausdrücklich eingeschaltet hat; ansonsten steht die im Impressum genannte E-Mail-Adresse als Kontaktweg bereit.',
      ],
    },
  ];
}

/**
 * Datenschutzerklärung. A short summary at the top, then one section per
 * processing activity that actually exists in this application.
 */
export function privacySections(
  operator: OperatorDetails,
  mailConfigured = false,
  translationConfigured = false,
): LegalSection[] {
  const sharedRecipients = `${operator.hostingProvider}, ${operator.databaseProvider}`;

  const categories: LegalTable = {
    columns: ['Zweck', 'Daten', 'Rechtsgrundlage', 'Speicherdauer', 'Empfänger'],
    rows: [
      [
        'Konto bereitstellen und anmelden',
        'E-Mail-Adresse, Anzeigename, nicht umkehrbarer Prüfwert des Passworts, Rolle des Kontos, Zeitstempel, Nachweis der Zustimmung zu Rechtstexten',
        'Art. 6 Abs. 1 lit. b DSGVO',
        'bis zur Löschung des Kontos',
        sharedRecipients,
      ],
      [
        'Sitzung aufrechterhalten',
        'Sitzungskennung im Cookie, Zeitpunkt, IP-Adresse, Browserkennung',
        'Art. 6 Abs. 1 lit. b und lit. f DSGVO',
        operator.retentionSessions,
        sharedRecipients,
      ],
      [
        'Frische Bestätigung für sensible Aktionen',
        'Sitzungs- und Benutzerkennung, Zeitstempel, HMAC-signierter Nachweis im Cookie webradio-reauth',
        'Art. 6 Abs. 1 lit. b und lit. f DSGVO (technische Einordnung)',
        '10 Minuten; Löschung bei Passwortänderung, Sitzungswiderruf und Abmeldung',
        sharedRecipients,
      ],
      [
        'Sicherheitsvorfälle nachvollziehen',
        'Zeitpunkt, Vorgang, beteiligtes Konto, IP-Adresse, Browserkennung; bei Desktop-Verknüpfung Geräte- und Sitzungskennung, Gerätename, Plattform und Ergebnis, niemals Tokens, Codes oder Passwörter',
        'Art. 6 Abs. 1 lit. f DSGVO',
        operator.retentionAuditLogs,
        sharedRecipients,
      ],
      [
        'Automatisierte Angriffe abwehren',
        'Zählerstand, HMAC-SHA-256-Prüfwert der Kennung mit geheimem Schlüssel, Zeitfenster',
        'Art. 6 Abs. 1 lit. f DSGVO',
        operator.retentionRateLimits,
        operator.databaseProvider,
      ],
      [
        'Desktop-App verknüpfen und angemeldet halten',
        'Gerätename, Plattform, App-Version, Geräte- und Sitzungskennung, Zeitstempel, Berechtigungsumfang account:read, Sitzungsstatus; Autorisierungscodes und Tokens ausschließlich als SHA-256-Hash, keine Klartext-Tokens',
        'Art. 6 Abs. 1 lit. b DSGVO; Art. 6 Abs. 1 lit. f für Sicherheitsmaßnahmen (technische Einordnung)',
        'Autorisierungsanfrage 10 Minuten, Code 60 Sekunden, Access-Token 15 Minuten, Refresh-Token 30 Tage inaktiv / 90 Tage absolut; Bereinigung abgelaufener Anfragen und 30 Tage nach Widerruf oder Ablauf von Geräten; Löschung mit dem Konto',
        sharedRecipients,
      ],
      [
        'Meldungen zu Kataloginhalten bearbeiten',
        'meldendes Konto, gemeldetes Ziel, Grund, Beschreibung',
        'Art. 6 Abs. 1 lit. f DSGVO',
        operator.retentionAuditLogs,
        sharedRecipients,
      ],
      [
        'Entwicklerzugang beantragen und prüfen',
        'Konto, Begründung, optionale Portfolio-Adresse, Entscheidungsnotizen, Zeitstempel',
        'Art. 6 Abs. 1 lit. b und lit. f DSGVO (technische Einordnung)',
        'bis zur Kontolöschung; keine automatische Löschfrist',
        sharedRecipients,
      ],
      [
        'Radiosender einreichen und moderieren',
        'bei angemeldeter Einreichung das Konto, bei anonymer Einreichung Kontaktname und Kontakt-E-Mail, Senderangaben, Moderationsnotizen, Zeitstempel',
        'Art. 6 Abs. 1 lit. b und lit. f DSGVO (technische Einordnung)',
        'bis zur Löschung; keine automatische Löschfrist',
        sharedRecipients,
      ],
      [
        'Benachrichtigungen im Konto bereitstellen',
        'Benachrichtigungskategorie, Inhalt und Vorlage, Parameter, Link, Lese- und Archivstatus, Zeitstempel, Zustellstatus und Kanalpräferenzen',
        'Art. 6 Abs. 1 lit. b und lit. f DSGVO (technische Einordnung)',
        '90 Tage für aktive und archivierte Benachrichtigungen; Präferenzen bis zur Löschung des Kontos',
        sharedRecipients,
      ],
      [
        'Reichweite datensparsam messen',
        'Tagesaggregate: Tag, normalisierter Pfad, Referrer-Hostname, Land, Geräte- und Betriebssystemklasse, Zählerstand; je Download-Anfrage zusätzlich Asset-Kennung, Release-Tag, Kanal, Plattform, Architektur, Dateiname und Zählerstand; Download-Ereignis: Zeitpunkt, Release-Tag, Kanal, Asset-Kennungen, Dateiname, Plattform, Format und Einstiegspunkt. Die Tabelle enthält migrationsbedingt bis zur separaten Bereinigung zusätzlich die Spalten Land, Referrer-Hostname, Betriebssystem, Geräteklasse, Browser und Browser-Version; der aktuelle Anwendungscode befüllt diese nicht, sie bleiben auf Standardwerten (XX, unknown, leer); keine IP-Adresse, keine Cookies, keine vollständige Browserkennung',
        'Art. 6 Abs. 1 lit. f DSGVO',
        '90 Tage für granulare Tagesaggregate und Download-Ereignisse',
        operator.databaseProvider ?? 'Datenbankanbieter',
      ],
      [
        'Werbung und Sponsoring bewerben und messen',
        'Unternehmens- und Kontaktdaten, Ansprechpartner, E-Mail, Telefon, Website, gewünschtes Format und Platzierung, Zeitraum, Budget, Nachricht; aggregierte Impressionen und Klicks je Tag, Kampagne und Platzierung ohne IP-Adresse, Cookies oder Profil',
        'Art. 6 Abs. 1 lit. b DSGVO für Bewerbungen, Art. 6 Abs. 1 lit. f für aggregierte Reichweitenmessung (technische Einordnung)',
        'Bewerbungsdaten bis zur abschließenden Bearbeitung, derzeit ohne automatische Löschung; Werbeaggregate ohne automatische Löschung',
        sharedRecipients,
      ],
      ...(mailConfigured
        ? [
            [
              'Bestätigungs-, Passwort-Reset-, Kontakt- und Benachrichtigungs-E-Mails zustellen',
              'E-Mail-Adresse, Name, Inhalt der Nachricht, einmalig gültiger Link, Zeitpunkt',
              'Art. 6 Abs. 1 lit. b DSGVO; für Betriebsalarme Art. 6 Abs. 1 lit. f DSGVO (technische Einordnung)',
              'bis zum Ablauf oder zur Verwendung des Links',
              operator.mailProvider,
            ],
          ]
        : []),
      ...(translationConfigured
        ? [
            [
              'Öffentliche Inhalte maschinell übersetzen',
              'öffentliche Texte (Nachrichten, Katalogeinträge, veröffentlichte Rechtstexte), Zielsprache, Zeitstempel, Übersetzungs- und Nutzungsnachweise ohne Kontodaten',
              'Art. 6 Abs. 1 lit. f DSGVO (technische Einordnung)',
              'Übersetzungsergebnisse bis zur Änderung oder Löschung des Ausgangstexts; Nachweise ohne automatische Löschfrist',
              'DeepL',
            ],
          ]
        : []),
    ],
  };

  return [
    {
      heading: 'Kurzfassung',
      paragraphs: [
        `Diese Website verarbeitet Daten für Konto, Anmeldung, Katalog, sichere Desktop-Verknüpfung, Benachrichtigungen, Entwickleranträge, Senderverzeichnis, Missbrauchsschutz, Werbe- und Sponsoringanfragen sowie eine datensparsame Reichweiten- und Werbeplatzmessung ohne direkte Kennungen. Es gibt keine personalisierte Werbung, keine Werbe- oder Nutzungsprofile, keine Weitergabe von Nutzungsdaten an Werbenetzwerke und keine Tracking-Cookies. Technisch notwendige Cookies werden für Anmeldung und erneute Bestätigung eingesetzt; Reichweiten- und Werbeplatzmessung arbeiten ohne Cookies, ohne IP-Speicherung und ohne geräteübergreifende Kennungen.${translationConfigured ? ' Öffentliche Inhalte werden bei Bedarf über DeepL maschinell übersetzt.' : ''}`,
      ],
      table: categories,
    },
    {
      heading: '1. Verantwortlicher',
      paragraphs: [
        `Verantwortlich für die Datenverarbeitung auf dieser Website ist ${operator.name}, ${operator.street}, ${operator.postalCode} ${operator.city}, ${operator.country}.`,
        `Kontakt: ${operator.email}${operator.phone ? `, Telefon ${operator.phone}` : ''}. Die Anbieterangaben stehen auch im [Impressum](/impressum).`,
      ],
    },
    {
      heading: '2. Hosting und Datenbank',
      paragraphs: [
        `Die Website wird bei ${operator.hostingProvider} betrieben (Region: ${operator.hostingRegion}). Die Datenbank wird bei ${operator.databaseProvider} betrieben (Region: ${operator.databaseRegion}).`,
        'Der Hosting-Anbieter verarbeitet beim Aufruf einer Seite technisch notwendige Verbindungsdaten: IP-Adresse, Zeitpunkt, aufgerufene Adresse, übertragene Datenmenge und Statuscode. Diese Protokolle dienen dem sicheren Betrieb und der Fehleranalyse.',
      ],
    },
    {
      heading: '3. Konto und Anmeldung',
      paragraphs: [
        'Bei der Registrierung speichert die Website die E-Mail-Adresse, den freiwilligen Anzeigenamen, einen nicht umkehrbaren Prüfwert des Passworts, die Rolle des Kontos und Zeitstempel. Das Passwort selbst wird nicht gespeichert.',
        'Ein Konto ist nach der Registrierung sofort nutzbar. Eine Bestätigung der E-Mail-Adresse ist nicht erforderlich.',
        'Bei der Registrierung wird festgehalten, welcher Fassung der Nutzungsbedingungen und der Datenschutzerklärung zugestimmt wurde und zu welchem Zeitpunkt. Diese Angaben werden nicht überschrieben.',
      ],
    },
    {
      heading: '4. Sitzung und Cookie',
      paragraphs: [
        `Für die Anmeldung setzt die Website ein technisch notwendiges Sitzungscookie mit dem Namen \`${SESSION_COOKIE_NAME}\`, unter HTTPS \`${SESSION_COOKIE_NAME_SECURE}\`. Es ist für Skripte unlesbar (HttpOnly), wird nur bei same-site Anfragen gesendet (SameSite=Lax) und ist unter HTTPS verschlüsselt übertragen (Secure).`,
        'Der Inhalt ist eine verschlüsselte Sitzungskennung, die auf einen Datensatz in der Datenbank verweist. NextAuth setzt außerdem technisch notwendige Schutz-Cookies für CSRF-Schutz und Rücksprungadresse.',
        `Für sensible Aktionen wie die Freigabe einer Desktop-Verknüpfung setzt die Website nach erneuter Passwortbestätigung das technisch notwendige Cookie \`${REAUTH_COOKIE_NAME}\` (10 Minuten; HttpOnly, SameSite=Lax, Secure unter HTTPS). Es enthält einen HMAC-signierten Nachweis, der an die aktuelle Web-Sitzung und das Benutzerkonto gebunden ist und serverseitig zusätzlich an den aktuellen Sitzungsnachweis gebunden wird. Bei Passwortänderung, Änderung der E-Mail-Adresse, Widerruf der Web-Sitzung und Abmeldung wird das Cookie gelöscht; ein zuvor ausgestellter Nachweis wird serverseitig ungültig, auch wenn er kopiert wurde, und spätestens nach Ablauf der 10 Minuten ungültig.`,
        'Weitere Cookies, insbesondere Analyse-, Marketing- oder Tracking-Cookies, werden nicht gesetzt. Eine Einwilligung ist für die genannten technisch notwendigen Cookies nicht vorgesehen, weil sie für Anmeldung, Sitzungsschutz und sichere Bestätigung unentbehrlich sind.',
        `Die Sitzung endet nach 30 Tagen, beim Abmelden oder wenn sie beendet wird. Bei einer Änderung der E-Mail-Adresse werden alle anderen Web-Sitzungen und alle Desktop-Sitzungen widerrufen; die aktuelle Web-Sitzung bleibt angemeldet. ${operator.retentionSessions}`,
      ],
    },
    {
      heading: '5. Sicherheitsprotokoll',
      paragraphs: [
        'Sicherheitsrelevante Vorgänge werden mit Zeitpunkt, Vorgang, beteiligtem Konto, IP-Adresse und Browserkennung protokolliert. Dazu gehören Registrierung, Anmeldung, Passwort- und Rollenänderungen, erneute Passwortbestätigungen, Moderationsentscheidungen, Meldungen, Kontosperren sowie bei der Desktop-Verknüpfung Anfrage, Freigabe, Ablehnung, Verknüpfung, Widerruf und erkannte Token-Wiederverwendung. Das Protokoll dient dem Nachweis und der Nachvollziehbarkeit von Entscheidungen. Zugangs-, Autorisierungs- und Refresh-Tokens, Codes, PKCE-Verifier, State-Werte und Passwörter werden nicht in Audit-Details gespeichert.',
        `Speicherdauer: ${operator.retentionAuditLogs}`,
      ],
    },
    {
      heading: '6. Missbrauchsschutz',
      paragraphs: [
        'Zur Abwehr automatisierter Angriffe speichert die Website Zähler. Der Schlüssel ist ein mit einem geheimen Schlüssel berechneter HMAC-Prüfwert (HMAC-SHA-256) aus Zweck, normalisierter Kennung und Zeitfenster; ohne den geheimen Schlüssel lässt er sich nicht auf die Kennung zurückführen, und E-Mail-Adressen und IP-Adressen werden nicht im Klartext abgelegt.',
        `Speicherdauer: ${operator.retentionRateLimits}`,
      ],
    },
    {
      heading: '7. E-Mail-Versand',
      paragraphs: mailConfigured
        ? [
            `Bestätigungs-, Passwort-Reset-, Kontakt-, Senderbenachrichtigungs- und Betriebsalarm-E-Mails werden über ${operator.mailProvider} versendet. Die Links sind zeitlich begrenzt und nur einmal verwendbar; gespeichert wird nur ein nicht umkehrbarer Prüfwert des Links. E-Mail-Adressen und Nachrichteninhalte werden nur für den konkreten Versand verarbeitet.`,
          ]
        : [
            'Der E-Mail-Versand ist derzeit nicht eingerichtet. Es werden daher keine Bestätigungs-, Passwort-Reset-, Kontakt- oder Benachrichtigungs-E-Mails versendet und keine Adressen an einen Zustelldienst übergeben.',
          ],
    },
    {
      heading: '8. Meldungen, Entwickleranträge und Senderverzeichnis',
      paragraphs: [
        'Angemeldete Konten können Kataloginhalte melden. Gespeichert werden das meldende Konto, das gemeldete Ziel, der gewählte Grund und eine optionale Beschreibung. Meldungen prüft ausschließlich die Administration; eine Meldung allein löst keine Maßnahme aus.',
        'Für einen Entwicklerantrag werden das Konto, die Begründung, eine optionale Portfolio-Adresse, Entscheidungsnotizen und Zeitstempel gespeichert. Ein Antrag kann zurückgezogen werden; die Angaben bleiben bis zur Löschung des Kontos gespeichert, eine automatische Löschfrist ist derzeit nicht implementiert. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b und lit. f DSGVO (technische Einordnung).',
        'Für das Senderverzeichnis können angemeldete Konten oder anonyme Einsendungen Senderdaten einreichen. Bei anonymen Einsendungen werden ein Kontaktname und eine Kontakt-E-Mail-Adresse zur Bearbeitung gespeichert; bei angemeldeten Konten ist das Konto zugeordnet. Moderationsnotizen und Zeitstempel werden zur Prüfung gespeichert. Die Angaben bleiben bis zur Löschung gespeichert, eine automatische Löschfrist ist derzeit nicht implementiert. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b und lit. f DSGVO (technische Einordnung).',
      ],
    },
    {
      heading: '9. Reichweitenmessung ohne direkte Kennungen',
      paragraphs: [
        'Die Website zählt Seitenaufrufe und Download-Anfragen ohne direkte Kennungen und aggregiert sie. Gespeichert werden Tag (UTC), ein normalisierter Pfad ohne Query oder Fragment, der Hostname eines externen Referrers, das Land aus einem Hoster-Header, eine grobe Geräte- und Betriebssystemklasse sowie ein Zählerstand; bei Download-Anfragen zusätzlich Asset-Kennung, Release-Tag, Kanal, Plattform, Architektur, Land, Referrer-Hostname und Zählerstand. Zusätzlich wird je Download-Anfrage ein Ereignis gespeichert mit Zeitpunkt, Release-Tag, Kanal, Asset-Kennungen, Dateiname, Plattform, Format und Einstiegspunkt. Die Tabelle enthält migrationsbedingt bis zur separaten Bereinigung zusätzlich die Spalten Land, Referrer-Hostname, Betriebssystem, Geräteklasse, Browser und Browser-Version; der aktuelle Anwendungscode befüllt diese nicht, sie bleiben auf Standardwerten (XX, unknown, leer). In den Analyse-Tabellen werden keine IP-Adressen, Cookies, vollständigen Browserkennungen (User-Agents), Query-Strings oder personenbezogenen Kennungen gespeichert.',
        'Die Anfragen an `/api/analytics/pageview` und die Weiterleitung unter `/api/downloads` verwenden keine Cookies und keine geräteübergreifenden Kennungen. `DNT: 1` und `Sec-GPC: 1` werden bei der Zählung respektiert; bekannte Bots und Prefetch-Anfragen werden nicht gezählt. Die Weiterleitung unter `/api/downloads` funktioniert auch bei Nichtzählung. Rate-Limits zum Schutz dieser Endpunkte gelten unabhängig davon und verwenden den HMAC-Prüfwert nach Abschnitt 6. Administrations-, Anmelde-, Konto- und API-Pfade sind ausgeschlossen. Eine Download-Anfrage belegt keinen erfolgreichen Download.',
        'Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an einer datensparsamen Reichweitenmessung). Granulare Tagesaggregate und Download-Ereignisse werden nach 90 Tagen gelöscht; es werden keine personenbezogenen Profile gebildet. Für Werbeplätze gelten dieselben Grundsätze ohne Cookies und ohne personenbezogene Kennungen.',
      ],
    },
    {
      heading: '10. Desktop-Kontoverknüpfung',
      paragraphs: [
        'Die Desktop-App WebRadio kann über den Systembrowser mit einem WebRadio-Konto verknüpft werden (Authorization Code mit PKCE S256 und Loopback-Rückleitung an 127.0.0.1). Die Freigabe erfordert eine Anmeldung auf der Website und eine erneute Bestätigung mit dem Passwort. Die App erhält niemals das Passwort und keinen Zugriff auf E-Mail-Adresse, Rollen- oder Administrationsrechte; der Berechtigungsumfang ist auf account:read beschränkt und liefert Anzeigename, Rolle, Geräteinformationen und Sitzungszeitpunkte.',
        'Verarbeitet werden Gerätename, Plattform, App-Version, Geräte- und Sitzungskennung, Zeitstempel, Sitzungsstatus und Berechtigungsumfang. Autorisierungscodes, State-Werte, Access-Tokens und Refresh-Tokens werden in der Datenbank ausschließlich als SHA-256-Hash gespeichert; Klartext-Tokens, Codes, Verifier, States und Passwörter werden weder in Audit-Details noch in Protokollen abgelegt. Der State-Wert wird gehasht, die PKCE-Challenge dient der Prüfung des einmaligen Codes.',
        'Die Desktop-App speichert Access- und Refresh-Token ausschließlich verschlüsselt über den Schlüsseldienst des Betriebssystems (Electron safeStorage). Ist kein sicherer Schlüsseldienst verfügbar oder nutzt Linux nur basic_text, legt die App keine Klartextdatei an; Tokens bleiben dann nur im Speicher der laufenden Sitzung. Die Tokens verlassen den Hauptprozess der App nicht und werden nicht an den Renderer weitergegeben.',
        'Speicherdauern: Autorisierungsanfragen laufen nach 10 Minuten ab, Autorisierungscodes nach 60 Sekunden, Access-Tokens nach 15 Minuten; Refresh-Tokens gelten 30 Tage bei Inaktivität und höchstens 90 Tage absolut. Abgelaufene Autorisierungsanfragen werden nach Ablauf bereinigt; widerrufene oder abgelaufene Geräte werden nach 30 Tagen entfernt. Bei Löschung des Kontos entfernt die Datenbank Anfragen, Geräte und Sitzungen über Kaskaden. Audit-Einträge unterliegen der oben genannten Aufbewahrungsdauer für das Sicherheitsprotokoll.',
        'Die Verknüpfung kann jederzeit unter /account/security oder in der App getrennt werden; der Widerruf beendet die zugehörigen Sitzungen sofort. Passwortänderung, Passwort-Reset, Änderung der E-Mail-Adresse, Sitzungswiderruf und Kontosperrung widerrufen Desktop-Sitzungen ebenfalls. Rechtsgrundlage ist die Bereitstellung der Verknüpfung nach Art. 6 Abs. 1 lit. b DSGVO sowie das berechtigte Interesse an Sicherheit und Missbrauchsschutz nach Art. 6 Abs. 1 lit. f DSGVO (technische Einordnung).',
      ],
    },
    {
      heading: '11. Benachrichtigungen',
      paragraphs: [
        'Für angemeldete Konten speichert die Website Benachrichtigungen in einem persönlichen Postfach. Dazu gehören Kategorie, Vorlage und Inhalt, Parameter, ein interner Link, Lese- und Archivstatus, Zeitstempel, Zustellstatus sowie die gewählten Kanalpräferenzen. Pflichtbenachrichtigungen zu Sicherheit und Konto können nicht abbestellt werden; optionale Kategorien und die Einstellungen für Nachrichtenkategorien sind im Konto änderbar.',
        'Aktive und archivierte Benachrichtigungen werden nach 90 Tagen gelöscht; die Bereinigung läuft über den dafür vorgesehenen Wartungslauf. Kanalpräferenzen bleiben bis zur Löschung des Kontos gespeichert. Es gibt keinen Newsletter und keine Werbe-Benachrichtigungen.',
        'Als Zustellkanäle sind derzeit ausschließlich In-App-Benachrichtigungen verfügbar. Vorbereitete externe Kanäle (E-Mail, Desktop, Discord, Push) sind nicht aktiv; entsprechende Zustellungen werden als übersprungen vermerkt und nicht versendet. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO für kontobezogene Hinweise und Art. 6 Abs. 1 lit. f DSGVO für Sicherheits- und Systemhinweise (technische Einordnung).',
      ],
    },
    {
      heading: '12. Werbung und Sponsoring',
      paragraphs: [
        'Die Website bietet Werbe- und Sponsoringplätze an. Über das Bewerbungsformular übermittelte Unternehmens- und Kontaktdaten (Unternehmen, Ansprechpartner, E-Mail-Adresse, optional Telefon, Website, gewünschtes Format und Platzierung, Zeitraum, Budget und Nachricht) werden ausschließlich zur Prüfung und Bearbeitung der Anfrage sowie zur Vorbereitung einer möglichen Zusammenarbeit verwendet. Eine automatische Löschfrist für Bewerbungsdaten ist derzeit nicht implementiert; die Daten bleiben bis zur abschließenden Bearbeitung gespeichert. Partner- und Sponsorenangaben werden nur nach Freigabe öffentlich dargestellt.',
        'Werbeplätze werden manuell freigegeben und nicht anhand personenbezogener Merkmale ausgewählt. Soweit Werbeplätze ausgeliefert werden, werden Impressionen und Klicks ausschließlich tagesweise je Kampagne und Platzierung summiert; dabei werden keine IP-Adressen, Cookies, Browserkennungen oder Nutzerprofile gespeichert und keine Daten an Werbenetzwerke übermittelt.',
        'Rechtsgrundlage für die Bearbeitung von Bewerbungen ist Art. 6 Abs. 1 lit. b DSGVO (vorvertragliche Maßnahmen) und für die aggregierte Reichweitenmessung Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an einer datensparsamen Erfolgsmessung); die endgültige rechtliche Bewertung erfolgt durch den Verantwortlichen.',
      ],
    },
    {
      heading: '13. Empfänger',
      paragraphs: [
        `Empfänger der Daten sind ausschließlich die genannten Dienstleister (${operator.hostingProvider}, ${operator.databaseProvider}${mailConfigured ? `, ${operator.mailProvider}` : ''}${translationConfigured ? ', DeepL (Übersetzungsdienst)' : ''}) sowie Stellen, an die eine gesetzliche Pflicht zur Weitergabe besteht. Andere Empfänger gibt es nicht.`,
      ],
    },
    {
      heading: '14. Rechte der betroffenen Personen',
      paragraphs: [
        `Betroffene Personen haben das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch. Anfragen richten sich an ${operator.email}.`,
        'Desktop-Verknüpfungen können jederzeit unter /account/security widerrufen werden; Benachrichtigungseinstellungen lassen sich im Konto ändern, technisch notwendige Cookies im Browser verwalten.',
        `Beschwerden können bei der zuständigen Aufsichtsbehörde erhoben werden: ${operator.supervisoryAuthority}.`,
      ],
    },
    {
      heading: '15. Übersetzungen öffentlicher Inhalte',
      paragraphs: translationConfigured
        ? [
            'Öffentliche Inhalte wie Nachrichten, Katalogeinträge und veröffentlichte Rechtstexte werden maschinell über den Dienst DeepL übersetzt. Dabei werden ausschließlich die öffentlichen Texte, die Zielsprache und technische Metadaten an DeepL übermittelt; Kontodaten, E-Mail-Adressen oder Passwörter werden nicht übermittelt. Übersetzte Rechtstexte werden nur nach ausdrücklicher Prüfung und Freigabe veröffentlicht; maßgeblich bleibt der deutsche Originaltext.',
            'Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (Bereitstellung mehrsprachiger öffentlicher Inhalte); die endgültige rechtliche Bewertung erfolgt durch den Verantwortlichen.',
          ]
        : ['Derzeit werden keine öffentlichen Inhalte maschinell an einen externen Übersetzungsdienst übermittelt.'],
    },
    {
      heading: '16. Stand',
      paragraphs: [
        'Diese Erklärung beschreibt die Datenverarbeitung der derzeit betriebenen Website. Änderungen an der Anwendung werden in dieser Erklärung nachgeführt.',
      ],
    },
  ];
}

/**
 * Nutzungsbedingungen. Deliberately factual: the site hosts a catalogue of
 * third-party submissions, reviews them before publication, and can remove
 * content or restrict accounts. No automatic detection is claimed.
 */
export function termsSections(operator: OperatorDetails): LegalSection[] {
  return [
    {
      heading: '1. Geltungsbereich',
      paragraphs: [
        `Diese Nutzungsbedingungen gelten für die Nutzung der Website von ${operator.name} sowie für Konten, Entwickleranträge und eingereichte Kataloginhalte.`,
        `Betreiber der Website ist ${operator.name}. Anbieterangaben, Vertretung und Kontakt stehen im [Impressum](/impressum).`,
      ],
    },
    {
      heading: '2. Konto',
      paragraphs: [
        'Für Entwicklerfunktionen und Meldungen ist ein Konto erforderlich. Zugangsdaten sind geheim zu halten. Ein Konto darf nicht automatisiert oder missbräuchlich angelegt werden.',
        'Es gibt vier Rollen: Nutzer, Entwickler, Administratoren und Systemadministratoren. Eine Registrierung vergibt immer nur die Rolle „Nutzer“; Entwicklerrechte werden über einen Antrag vergeben, Administratorenrechte und Systemadministratorenrechte ausschließlich durch die Betreiber.',
        'Ein Anspruch auf ein Konto oder auf besondere Rechte besteht nicht.',
      ],
    },
    {
      heading: '3. Zulässige Inhalte',
      paragraphs: [
        'Nicht zulässig sind insbesondere rechtswidrige Inhalte, Malware oder Schadcode, Inhalte, die Rechte Dritter verletzen, irreführende Angaben sowie Spam.',
        'Katalogeinträge sind ausschließlich für das Programm WebRadio bestimmt. Beschreibungen, Screenshots und Versionslinks müssen den eingereichten Inhalt zutreffend darstellen.',
      ],
    },
    {
      heading: '4. Verantwortung für Inhalte',
      paragraphs: [
        'Für eingereichte Inhalte ist die einreichende Person im gesetzlich zulässigen Umfang verantwortlich. Sie versichert, über die erforderlichen Rechte zu verfügen.',
      ],
    },
    {
      heading: '5. Prüfung und Entfernung',
      paragraphs: [
        'Einreichungen prüfen Administratoren vor der Veröffentlichung. Eine solche Prüfung ist keine Garantie für die Rechtmäßigkeit eines Inhalts.',
        'Bei hinreichendem Verdacht wird ein Inhalt vorläufig eingeschränkt; bei festgestellten Verstößen wird er entfernt und dauerhaft gesperrt. Ein entferntes Angebot kann nicht erneut eingereicht werden.',
      ],
    },
    {
      heading: '6. Meldungen',
      paragraphs: [
        'Angemeldete Konten können problematische Inhalte über die [Meldefunktion](/report) melden. Gemeldet werden können Katalogeinträge (Plugins und Themes); die Meldung enthält das gemeldete Ziel, einen Grund und optional eine Beschreibung. Dasselbe Ziel kann pro Konto einmal gemeldet werden. Alternativ ist eine Nachricht an die im Impressum genannte Kontaktadresse möglich.',
        'Eine Meldung ist ein Hinweis und keine Feststellung eines Verstoßes. Administratoren prüfen jede Meldung und halten die Entscheidung mit Begründung fest. Gegen eine Entscheidung kann Widerspruch über die im Impressum genannte Kontaktadresse eingelegt werden.',
      ],
    },
    {
      heading: '7. Maßnahmen bei Verstößen',
      paragraphs: [
        'Je nach Schwere, Wiederholung und Umständen kommt eine Verwarnung, die Einschränkung oder Entfernung von Inhalten sowie eine befristete oder dauerhafte Sperrung des Kontos in Betracht.',
        'Maßnahmen werden mit Zeitpunkt, handelnden Administratoren und Begründung protokolliert. Eine Sperre beendet bestehende Sitzungen sofort.',
      ],
    },
    {
      heading: '8. Entwicklerantrag',
      paragraphs: [
        'Entwicklerrechte werden nicht mit der Registrierung vergeben. Ein Antrag enthält eine Begründung von mindestens 50 Zeichen und optional eine Portfolio-Adresse. Pro Konto ist ein offener Antrag möglich; ein gestellter Antrag kann zurückgezogen werden.',
        'Administratoren entscheiden über den Antrag und begründen eine Ablehnung. Nach einer Ablehnung kann ein neuer Antrag gestellt werden. Bei Verstößen werden Entwicklerrechte entzogen.',
      ],
    },
    {
      heading: '9. Änderungen und Kontakt',
      paragraphs: [
        `Diese Nutzungsbedingungen werden angepasst, wenn sich Funktionen oder rechtliche Anforderungen ändern. Es gilt die bei der Registrierung angenommene Fassung; der Zeitpunkt der Annahme wird festgehalten. Rückfragen und Beschwerden: ${operator.email}.`,
      ],
    },
  ];
}
