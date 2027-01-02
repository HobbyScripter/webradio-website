/**
 * Template rendering and content checks for operator-managed legal documents.
 *
 * The built-in texts in `legal.ts` are the source for a new draft. Nothing here
 * publishes anything: an administrator reviews the generated draft, sees the
 * differences to the current version and publishes explicitly.
 */
import {
  impressumSections,
  privacySections,
  termsSections,
  type LegalDetails,
  type LegalSection,
  type LegalTable,
} from './legal';

export type LegalTemplateType = 'IMPRESSUM' | 'DATENSCHUTZ' | 'NUTZUNGSBEDINGUNGEN';

export type LegalContentProblem = {
  code: 'EMPTY' | 'PLACEHOLDER' | 'FOREIGN_RESPONSIBLE';
  message: string;
};

export type LegalDiffLine = {
  kind: 'unchanged' | 'added' | 'removed';
  text: string;
};

export function legalSectionsFor(
  type: LegalTemplateType,
  details: LegalDetails,
  options: { mailDeliveryConfigured?: boolean; translationConfigured?: boolean } = {},
): LegalSection[] {
  if (type === 'IMPRESSUM') {
    return impressumSections(details.operator);
  }
  if (type === 'DATENSCHUTZ') {
    return privacySections(
      details.operator,
      options.mailDeliveryConfigured ?? false,
      options.translationConfigured ?? false,
    );
  }
  return termsSections(details.operator);
}

function renderTable(table: LegalTable): string {
  return table.rows
    .map((row) =>
      row
        .map((cell, index) => `${table.columns[index] ?? ''}: ${cell}`)
        .filter((entry) => entry.trim().length > 0)
        .join(' · '),
    )
    .map((line) => `- ${line}`)
    .join('\n');
}

/** Markdown the admin editor understands; tables become readable bullet rows. */
export function renderLegalTemplate(
  type: LegalTemplateType,
  details: LegalDetails,
  options: { mailDeliveryConfigured?: boolean; translationConfigured?: boolean } = {},
): string {
  const sections = legalSectionsFor(type, details, options);

  return sections
    .map((section) => {
      const parts: string[] = [`## ${section.heading}`];
      if (section.address && section.address.length > 0) {
        parts.push(section.address.join('\n'));
      }
      for (const paragraph of section.paragraphs) {
        parts.push(paragraph);
      }
      if (section.table) {
        parts.push(renderTable(section.table));
      }
      return parts.join('\n\n');
    })
    .join('\n\n');
}

// A bracketed link such as `[Meldefunktion](/report)` is Markdown, not a
// placeholder, so only brackets that are not followed by a target count.
// The validator is a heuristic publication guard, not legal advice.
const PLACEHOLDER_PATTERN =
  /\[[^\]\n]{2,}\](?!\()|\{\{[^{}\n]{2,}\}\}|<[^<>\n]{2,}>|\b(?:TODO|TBD|Platzhalter)\b/g;
function isHtmlOrAutolink(token: string): boolean {
  if (!token.startsWith('<')) return false;
  const inner = token.slice(1, -1).trim();
  const lower = inner.toLowerCase();
  if (lower.startsWith('http://') || lower.startsWith('https://') || lower.startsWith('mailto:')) return true;
  if (inner.includes('@') && !inner.includes(' ')) return true;
  if (token.startsWith('</')) return true;
  let end = 0;
  while (end < inner.length && /[A-Za-z0-9]/.test(inner[end] ?? '')) end += 1;
  if (end === 0) return false;
  const tag = inner.slice(0, end).toLowerCase();
  const rest = inner.slice(end).trim();
  const simpleTags = new Set(['br', 'hr', 'strong', 'em', 'b', 'i', 'p', 'div', 'span', 'a', 'ul', 'ol', 'li', 'code', 'pre']);
  if ((rest === '' || rest === '/') && simpleTags.has(tag)) return true;
  return rest.includes('=');
}

function collectPlaceholders(content: string): string[] {
  const tokens: string[] = [];
  for (const match of content.matchAll(PLACEHOLDER_PATTERN)) {
    const token = match[0];
    if (isHtmlOrAutolink(token)) {
      continue;
    }
    if (!tokens.includes(token)) {
      tokens.push(token);
    }
  }
  return tokens;
}

const NEGATION_PATTERN =
  /\b(?:nicht|kein(?:e|en|em|er|es)?|nie|niemals|keineswegs|not|never|no|none|neither)\b/i;

function matchesNonNegatedClaim(content: string, patterns: RegExp[]): boolean {
  for (const pattern of patterns) {
    const flags = pattern.flags.includes('g') ? pattern.flags : String.raw`${pattern.flags}g`;
    const globalPattern = new RegExp(pattern.source, flags);
    for (const match of content.matchAll(globalPattern)) {
      const start = match.index ?? 0;
      const before = content.slice(Math.max(0, start - 30), start);
      const clauseBefore = (before.split(/[.!?;]/).pop() ?? '').split(String.fromCharCode(10)).pop() ?? '';
      const after = content.slice(start + match[0].length);
      const trimmedAfter = after.trimStart();
      const trailingNegation = new RegExp('^(?:nicht|nie|niemals|keineswegs|not|never)(?:$|[^A-Za-z0-9_])', 'i').test(
        trimmedAfter,
      );
      if (!NEGATION_PATTERN.test(match[0]) && !NEGATION_PATTERN.test(clauseBefore) && !trailingNegation) {
        return true;
      }
    }
  }
  return false;
}

// Only statements that actually name a foreign service (Vercel) as the
// responsible party are blocked. A legitimate hosting mention such as
// "Hosting: Vercel (vercel.com)" must remain publishable. The patterns stay
// inside one sentence (no period between subject and provider) so an unrelated
// hosting sentence next to the operator cannot trigger a false positive.
const RESPONSIBLE_SUBJECT = String.raw`(?:Verantwortlich(?:er|e|en)?(?:\s+(?:Stelle|Person))?|Verantwortlich\s+für[^.\n]{0,40})`;
const FOREIGN_PROVIDER = String.raw`(?:vercel\.com|vercel\s+(?:inc|gmbh|ltd|llc|b\.v)\.?|vercel\b(?=\s|[.,;:)]|$))`;
const RESPONSIBLE_ROLE = '(?:Firma|Hoster|Anbieter|Betreiber|Dienstleister)';
const SITE_TERM =
  '(?:Website|Webseite|Internetseite|Onlineangebot|Online-Angebot|Angebot|Plattform|Dienst|Service|Seite|site|website)';
const SITE_OBJECT = String.raw`${SITE_TERM}(?![\w-])`;
const RESPONSIBLE_FALLBACK_PATTERN = new RegExp(
  String.raw`${RESPONSIBLE_SUBJECT}[^.\n]{0,20}(?::|ist|sind|wird|–|-)?\s*(?:(?:die\s+|der\s+|den\s+)?(?:${RESPONSIBLE_ROLE}\s+)?)?${FOREIGN_PROVIDER}`,
  'i',
);
const VERCEL_AS_RESPONSIBLE_PATTERN =
  /\bvercel(?:\.com)?\s+(?:ist|sind|als|wird)\s+(?:der\s+|die\s+)?(?:als\s+)?Verantwortlich/i;
const VERCEL_BARE_AS_RESPONSIBLE_PATTERN =
  /\bVerantwortlich(?:er|e|en)?(?:\s+(?:Stelle|Person|für\s+[^.\n]{0,40}))?\s*(?::|ist|sind|wird)?\s*(?:(?:die\s+|der\s+|den\s+)?(?:Firma\s+|Hoster\s+|Anbieter\s+|Betreiber\s+|Dienstleister\s+)?)?Vercel(?=\s*(?:[.,;)]|$))/i;
const RESPONSIBILITY_NOUN_PATTERN =
  /\b(?:Verantwortung|Verantwortlichkeit)\b(?:\s+für\s+[^.\n]{0,80}?)?\s*(?::|–|-|liegt\s+bei(?:m)?|liegen\s+bei(?:m)?|obliegt|obliegen|trägt|tragen|übernimmt|übernehmen|hat|haben|bleibt\s+bei(?:m)?|ist\s+bei(?:m)?|sind\s+bei(?:m)?)\s*[:–-]?\s*(?:(?:die|der|den|das|dem)\s+)*(?:(?:Firma|Unternehmen|Hoster|Anbieter|Betreiber|Dienstleister|Stelle)\s+)?(?:vercel\.com|vercel\s+(?:inc|gmbh|ltd|llc|b\.v)\.?|vercel\b(?=\s|[.,;:)]|$))/i;
const PROVIDER_BEFORE_RESPONSIBILITY_PATTERN =
  /(?:vercel\.com|vercel\s+(?:inc|gmbh|ltd|llc|b\.v)\.?|vercel\b)(?=\s|[.,;:)]|$)[^.\n]{0,20}?(?:\b(?:ist|sind|wird|werden|als|bleibt|trägt|tragen|zeichnet)\b|übernimmt|übernehmen)[^.\n]{0,30}?\b(?:verantwortlich(?:e[nr]?)?|verantwortet|Verantwortung|Verantwortlichkeit|Verantwortungsträger)\b/i;
const SITE_ROLE_BEFORE_PROVIDER_PATTERN =
  /(?:(?<![\w-])|(?<=Website-)|(?<=Seiten-)|(?<=Angebots-)|(?<=Internetseiten-))(?<!Hosting )(?<!Hosting-)(?<!Datenbank )(?<!Datenbank-)(?<!E-Mail )(?<!E-Mail-)(?<!Cloud )(?<!Cloud-)(?<!CDN )(?<!CDN-)(?<!Server )(?<!Server-)(?<!Infrastruktur )(?<!Infrastruktur-)(?:Betreiber(?:in)?|Anbieter(?:in)?)(?:\s*(?:und|&|\/|,)\s*(?:Hoster|Anbieter(?:in)?|Betreiber(?:in)?))?(?:\s+(?:der|des|dieser|dieses))?(?:\s+(?:Website|Internetseite|Seite|Angebots|Angebotes|Domain))?\s*(?::|–|-|\b(?:ist|sind|wird|werden|bleibt|heißt|heisst)\b)\s*(?:(?:die|der|den|das)\s+)?(?:(?:Firma|Unternehmen)\s+)?(?:vercel\.com|vercel\s+(?:inc|gmbh|ltd|llc|b\.v)\.?|vercel\b(?=\s|[.,;:)]|$))/i;
const PROVIDER_AS_SITE_ROLE_PATTERN =
  /(?:vercel\.com|vercel\s+(?:inc|gmbh|ltd|llc|b\.v)\.?|vercel\b)(?=\s|[.,;:)]|$)[^.\n]{0,20}?\b(?:ist|sind|wird|werden|als|bleibt)\b[^.\n]{0,25}?\b(?:Betreiber(?:in)?|Anbieter(?:in)?)\b(?:\s*(?:und|&|\/|,)\s*(?:Hoster|Anbieter(?:in)?|Betreiber(?:in)?))?\s+(?:der|des|dieser|dieses)\s+(?:Website|Internetseite|Seite|Angebots|Angebotes|Domain)\b/i;
const MULTI_RESPONSIBLE_PATTERN = new RegExp(
  String.raw`\b(?:Verantwortlich(?:er|e|en)?|Verantwortung|Verantwortlichkeit|Responsible|Controller|Operator)\b(?!\s+(?:für|for)\s+(?:hosting|host|infrastructure|infrastruktur|server|database|datenbank|e-?mail)\b)(?:\s+(?:für|for)\s+[^.\n]{0,60}?)?(?:\s*(?::|sind|ist|liegen\s+bei|liegt\s+bei|obliegt|obliegen))?\s+[^.\n]{0,160}?(?:,|\bund\b|\band\b|&|\/)\s*(?:(?:die|der|das|den|the)\s+)?(?:(?:Firma|Unternehmen|company)\s+)?${FOREIGN_PROVIDER}`,
  'i',
);
const PROVIDER_OPERATES_SITE_PATTERN = new RegExp(
  String.raw`${FOREIGN_PROVIDER}[^.\n]{0,20}?\b(?:betreibt|betreiben|bewirtschaftet|bewirtschaften|operates|operate|runs?)\b\s+(?:(?:auch|selbst|exklusiv|derzeit|komplett|vollständig|currently|exclusively|also)\s+)*(?:(?:die|das|den|diese[nr]?|unser[e]?|the|our|this)\s+)?${SITE_OBJECT}(?:\s+(?:nicht|nie|niemals|keineswegs|not|never))?`,
  'i',
);
const SITE_OPERATED_DE_PATTERN = new RegExp(
  String.raw`\b${SITE_TERM}\b\s+(?:wird|werden)\s+(?:[^.,;\n]{0,35}?\s)?(?:von|durch)\s+(?:(?:der|die|das|den|the)\s+)?(?:(?:Firma|Unternehmen|company)\s+)?${FOREIGN_PROVIDER}(?:\s+[^.,;\n]{0,15}?)?\s+(?:betrieben|bewirtschaftet)(?![\w-])(?:\s+(?:nicht|nie|niemals|keineswegs|not|never))?`,
  'i',
);
const SITE_OPERATED_EN_PATTERN = new RegExp(
  String.raw`\b${SITE_TERM}s?\b\s+(?:is|are)\s+(?:[^.,;\n]{0,25}?\s)?(?:operated|run|managed)\s+by\s+(?:(?:the|our)\s+)?${FOREIGN_PROVIDER}`,
  'i',
);
const OPERATOR_BEFORE_PROVIDER_EN_PATTERN = new RegExp(
  String.raw`(?<![\w-])(?<!hosting )(?<!hosting-)(?<!cloud )(?<!cloud-)(?<!infrastructure )(?:operator|controller)(?:\s+(?:of|for)\s+(?:the\s+|this\s+|our\s+)?${SITE_OBJECT})?\s*(?::|is|are|remains|-)\s*(?:the\s+)?(?:company\s+)?${FOREIGN_PROVIDER}`,
  'i',
);
const WEBSITE_PROVIDER_BEFORE_EN_PATTERN = new RegExp(
  String.raw`\b${SITE_OBJECT}\s+provider(?:\s+(?:of|for)\s+(?:the\s+|this\s+|our\s+)?${SITE_OBJECT})?\s*(?::|is|are|remains|-)\s*(?:the\s+)?(?:company\s+)?${FOREIGN_PROVIDER}`,
  'i',
);
const PROVIDER_SITE_ROLE_EN_PATTERN = new RegExp(
  String.raw`${FOREIGN_PROVIDER}[^.\n]{0,20}?\b(?:is|are|remains|becomes)\b[^.\n]{0,15}?\b(?:(?:(?:the|sole)\s+)?${SITE_OBJECT}\s+(?:operator|controller)|(?<!hosting )(?<!hosting-)(?<!managed )(?:(?:the|sole)\s+)?(?:operator|controller|provider|responsible\s+party)\s+(?:of|for)\s+(?:the\s+|this\s+|our\s+)?${SITE_OBJECT})`,
  'i',
);
const PROVIDER_RESPONSIBLE_EN_PATTERN = new RegExp(
  String.raw`${FOREIGN_PROVIDER}[^.\n]{0,20}?\b(?:is|are|remains|becomes)\b[^.\n]{0,20}?\b(?:responsible|liable)\b\s+(?:for\s+)?(?:(?:the|this|our)\s+)?${SITE_OBJECT}`,
  'i',
);
const RESPONSIBLE_BEFORE_PROVIDER_EN_PATTERN = new RegExp(
  String.raw`\b(?:Responsible(?:\s+(?:party|person|entity))?|(?:Data\s+)?Controller|Operator)(?:\s+(?:for|of)\s+(?:the\s+|this\s+|our\s+)?${SITE_OBJECT})?\s*(?::|is|are|remains|-)\s*(?:the\s+)?(?:company\s+)?${FOREIGN_PROVIDER}`,
  'i',
);

/**
 * Heuristic publication guard, not legal advice. It recognises common German
 * and English wording that names Vercel as the responsible party or website
 * operator while keeping legitimate hosting mentions publishable. Both false
 * positives and false negatives are possible; every publication still needs a
 * manual editorial and legal review.
 */
export function findLegalContentProblems(content: string): LegalContentProblem[] {
  const problems: LegalContentProblem[] = [];

  if (!content.trim()) {
    problems.push({ code: 'EMPTY', message: 'Der Text ist leer.' });
    return problems;
  }

  const placeholders = collectPlaceholders(content);
  for (const placeholder of placeholders.slice(0, 5)) {
    problems.push({
      code: 'PLACEHOLDER',
      message: `Platzhalter ${placeholder} muss durch eine echte Angabe ersetzt werden.`,
    });
  }

  if (
    matchesNonNegatedClaim(content, [
      RESPONSIBLE_FALLBACK_PATTERN,
      VERCEL_AS_RESPONSIBLE_PATTERN,
      VERCEL_BARE_AS_RESPONSIBLE_PATTERN,
      RESPONSIBILITY_NOUN_PATTERN,
      PROVIDER_BEFORE_RESPONSIBILITY_PATTERN,
      SITE_ROLE_BEFORE_PROVIDER_PATTERN,
      PROVIDER_AS_SITE_ROLE_PATTERN,
      MULTI_RESPONSIBLE_PATTERN,
      PROVIDER_OPERATES_SITE_PATTERN,
      SITE_OPERATED_DE_PATTERN,
      SITE_OPERATED_EN_PATTERN,
      OPERATOR_BEFORE_PROVIDER_EN_PATTERN,
      WEBSITE_PROVIDER_BEFORE_EN_PATTERN,
      PROVIDER_SITE_ROLE_EN_PATTERN,
      PROVIDER_RESPONSIBLE_EN_PATTERN,
      RESPONSIBLE_BEFORE_PROVIDER_EN_PATTERN,
    ])
  ) {
    problems.push({
      code: 'FOREIGN_RESPONSIBLE',
      message: 'Der Text nennt einen fremden Dienst als Verantwortlichen.',
    });
  }

  return problems;
}

/**
 * Line diff with a small amount of context. Lines longer than the comparison
 * budget fall back to a positional comparison instead of allocating a huge
 * matrix.
 */
export function diffLegalContent(previous: string, next: string): LegalDiffLine[] {
  const a = previous.replace(/\r/g, '').split('\n');
  const b = next.replace(/\r/g, '').split('\n');

  const ops: LegalDiffLine[] = [];

  if (a.length * b.length > 250_000) {
    const length = Math.max(a.length, b.length);
    for (let index = 0; index < length; index += 1) {
      const left = a[index];
      const right = b[index];
      if (left === right) {
        ops.push({ kind: 'unchanged', text: left ?? '' });
        continue;
      }
      if (left !== undefined) ops.push({ kind: 'removed', text: left });
      if (right !== undefined) ops.push({ kind: 'added', text: right });
    }
  } else {
    const width = b.length + 1;
    const dp = new Uint32Array((a.length + 1) * width);

    for (let i = a.length - 1; i >= 0; i -= 1) {
      for (let j = b.length - 1; j >= 0; j -= 1) {
        dp[i * width + j] =
          a[i] === b[j]
            ? (dp[(i + 1) * width + j + 1] ?? 0) + 1
            : Math.max(dp[(i + 1) * width + j] ?? 0, dp[i * width + j + 1] ?? 0);
      }
    }

    let i = 0;
    let j = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) {
        ops.push({ kind: 'unchanged', text: a[i] ?? '' });
        i += 1;
        j += 1;
      } else if ((dp[(i + 1) * width + j] ?? 0) >= (dp[i * width + j + 1] ?? 0)) {
        ops.push({ kind: 'removed', text: a[i] ?? '' });
        i += 1;
      } else {
        ops.push({ kind: 'added', text: b[j] ?? '' });
        j += 1;
      }
    }
    while (i < a.length) {
      ops.push({ kind: 'removed', text: a[i] ?? '' });
      i += 1;
    }
    while (j < b.length) {
      ops.push({ kind: 'added', text: b[j] ?? '' });
      j += 1;
    }
  }

  const keep = new Set<number>();
  ops.forEach((line, index) => {
    if (line.kind === 'unchanged') return;
    for (
      let cursor = Math.max(0, index - 2);
      cursor <= Math.min(ops.length - 1, index + 2);
      cursor += 1
    ) {
      keep.add(cursor);
    }
  });

  return ops.filter((_, index) => keep.has(index));
}
