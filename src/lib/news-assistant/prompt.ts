/**
 * Deterministic prompt builder for the WebRadio AI news assistant.
 *
 * No AI service, no network request and no database access happen here. The
 * function turns validated administrator input plus the central editorial
 * rules into a complete, copyable prompt for ChatGPT. All user input is kept
 * as plain text data; nothing is evaluated or rendered as HTML.
 */
import type { Locale } from '@/i18n/config';
import {
  NEWS_ASSISTANT_LANGUAGE_LABELS,
  WEBRADIO_EDITORIAL_RULE_GROUPS,
  WEBRADIO_PROJECT_DESCRIPTION,
  WEBRADIO_TARGET_AUDIENCE_DESCRIPTION,
} from './editorial-rules';
import type {
  NewsAssistantAudience,
  NewsAssistantInput,
  NewsAssistantLength,
  NewsAssistantTone,
} from './schema';

const LENGTH_LABELS: Record<NewsAssistantLength, string> = {
  short: 'kurz (ca. 300–500 Wörter)',
  medium: 'mittel (ca. 600–900 Wörter)',
  long: 'ausführlich (ca. 1.000–1.500 Wörter)',
};

const TONE_LABELS: Record<NewsAssistantTone, string> = {
  professional: 'professionell und sachlich',
  friendly: 'freundlich und nahbar',
  technical: 'technisch präzise',
  informative: 'informativ und neutral',
  promotional: 'werblich, aber zurückhaltend und ohne Übertreibung',
};

const AUDIENCE_LABELS: Record<NewsAssistantAudience, string> = {
  community: 'WebRadio-Community',
  existing_users: 'bestehende WebRadio-Benutzer',
  new_users: 'neue Interessenten und Benutzer',
  developers: 'Entwickler und Plugin-/Theme-Autoren',
};

function languageLabel(locale: Locale): string {
  return `${NEWS_ASSISTANT_LANGUAGE_LABELS[locale]} (${locale})`;
}

function valueOrFallback(value: string, fallback: string): string {
  return value.trim().length > 0 ? value.trim() : fallback;
}

function targetLanguagesFor(input: NewsAssistantInput): Locale[] {
  return Array.from(new Set(input.targetLanguages)).filter(
    (locale) => locale !== input.language,
  );
}

/**
 * Build the complete prompt. Section order follows the documented assistant
 * contract: role, project, rules, topic, instructions, language, style,
 * category, facts/sources, structure, title/intro/outro, SEO, missing data,
 * source discipline and output format.
 */
export function buildNewsAssistantPrompt(input: NewsAssistantInput): string {
  const targets = targetLanguagesFor(input);
  const lines: string[] = [];

  lines.push('# Auftrag: WebRadio-News-Beitrag mit ChatGPT erstellen', '');

  lines.push('## 1. Rolle und Aufgabe');
  lines.push(
    'Du arbeitest als erfahrene Redakteurin bzw. erfahrener Redakteur für das offizielle WebRadio-Newsportal. Erstelle auf Grundlage der folgenden Vorgaben einen vollständigen, redaktionell prüfbaren News-Beitrag. Halte dich an alle Regeln und erfinde nichts hinzu.',
  );
  lines.push('');

  lines.push('## 2. WebRadio-Projekt und Zielgruppe');
  lines.push(WEBRADIO_PROJECT_DESCRIPTION);
  lines.push(WEBRADIO_TARGET_AUDIENCE_DESCRIPTION);
  lines.push('');

  lines.push('## 3. Verbindliche WebRadio-Redaktionsregeln');
  for (const group of WEBRADIO_EDITORIAL_RULE_GROUPS) {
    lines.push(`### ${group.title}`);
    for (const rule of group.rules) {
      lines.push(`- ${rule}`);
    }
  }
  lines.push('');

  lines.push('## 4. Thema und Anlass');
  lines.push(`Thema oder Anlass: ${input.topic}`);
  lines.push(
    `Veröffentlichungsanlass oder gewünschter Zeitpunkt: ${valueOrFallback(
      input.timing,
      'Keine besondere Angabe.',
    )}`,
  );
  lines.push('');

  lines.push('## 5. Individuelle Anweisungen der Redaktion');
  lines.push(input.instructions);
  lines.push('');

  lines.push('## 6. Sprache');
  lines.push(`Sprache des gewünschten Beitrags: ${languageLabel(input.language)}`);
  if (targets.length > 0) {
    lines.push(
      `Zusätzliche Zielsprachen für Übersetzungen: ${targets
        .map((locale) => languageLabel(locale))
        .join(', ')}`,
    );
  } else {
    lines.push('Zusätzliche Zielsprachen für Übersetzungen: keine.');
  }
  lines.push('');

  lines.push('## 7. Gewünschte Länge, Tonalität und Zielgruppe');
  lines.push(`Länge: ${LENGTH_LABELS[input.length]}`);
  lines.push(`Tonalität: ${TONE_LABELS[input.tone]}`);
  lines.push(`Zielgruppe: ${AUDIENCE_LABELS[input.audience]}`);
  lines.push('');

  lines.push('## 8. News-Kategorie');
  lines.push(`Kategorie: ${input.category}`);
  lines.push('');

  lines.push('## 9. Fakten und Referenzmaterial');
  lines.push('Zusätzliche Informationen und Fakten:');
  lines.push(
    valueOrFallback(input.facts, 'Keine zusätzlichen Fakten angegeben.'),
  );
  lines.push('');
  lines.push(
    'Vorhandene URLs und Referenzquellen (von der Redaktion bereitgestellt; nicht automatisch geprüft):',
  );
  lines.push(valueOrFallback(input.sources, 'Keine Quellen angegeben.'));
  lines.push('');
  lines.push('Besondere Formulierungen oder Begriffe, die verwendet werden sollen:');
  lines.push(valueOrFallback(input.requiredTerms, 'Keine Vorgaben.'));
  lines.push('');
  lines.push('Begriffe oder Inhalte, die vermieden werden sollen:');
  lines.push(valueOrFallback(input.avoidTerms, 'Keine Vorgaben.'));
  lines.push('');

  lines.push('## 10. Vorgaben zur Gliederung');
  lines.push('- Beginne mit einer prägnanten Einleitung, die die wichtigsten W-Fragen beantwortet.');
  lines.push(
    '- Gliedere den Beitrag mit sinnvollen Zwischenüberschriften (im WebRadio-News-Editor als Markdown-Überschriften der Ebene ## oder ###).',
  );
  lines.push('- Verwende kurze, gut lesbare Absätze. Setze Listen nur ein, wo sie den Inhalt wirklich strukturieren.');
  lines.push(
    '- Unterstützte Formatierung im WebRadio-News-Editor: ## und ### Überschriften, - oder 1. Listen, > Zitate, **fett**, *kursiv*, `Code` und [Link](https://…). Verwende kein HTML und keine externen Bilder.',
  );
  lines.push('');

  lines.push('## 11. Anforderungen an Titel, Einleitung und Schluss');
  lines.push('- Titel: prägnant und sachlich, höchstens 200 Zeichen, keine Clickbait-Formulierung.');
  lines.push(
    '- Untertitel (optional): nur wenn er einen echten Mehrwert bietet. Der News-Editor hat kein separates Untertitelfeld; verwende ihn bei Bedarf als Einleitungssatz im Beitrag.',
  );
  lines.push('- Kurzbeschreibung: ein bis zwei Sätze, höchstens 500 Zeichen.');
  lines.push('- Einleitung: beantwortet die wichtigsten W-Fragen im ersten Absatz.');
  lines.push('- Schluss: sachlicher Ausblick oder klarer Hinweis, ohne erfundene Versprechen.');
  lines.push('');

  lines.push('## 12. SEO-Anforderungen');
  if (input.seoEnabled) {
    lines.push('SEO-Anforderungen: aktiviert.');
    lines.push('- SEO-Titel: höchstens 200 Zeichen, empfohlen etwa 60–70 Zeichen.');
    lines.push('- Meta-Beschreibung: höchstens 500 Zeichen, empfohlen etwa 150–160 Zeichen.');
    lines.push('- Schlagwörter: 3 bis 8 passende Begriffe, keine erfundenen Marken oder Personen.');
    lines.push(
      `- Zusätzliche SEO-Anweisungen: ${valueOrFallback(
        input.seoInstructions,
        'Keine weiteren Vorgaben.',
      )}`,
    );
  } else {
    lines.push(
      'SEO-Anforderungen: nicht aktiviert. Erzeuge keine separaten SEO-Felder und keine Meta-Beschreibung.',
    );
  }
  lines.push('');

  lines.push('## 13. Umgang mit fehlenden Informationen');
  lines.push('- Erfinde keine fehlenden Informationen.');
  lines.push('- Kennzeichne fehlende Angaben klar, zum Beispiel als „[Angabe fehlt: …]“.');
  lines.push(
    '- Wenn Angaben widersprüchlich sind oder wesentliche Informationen fehlen, stelle vor dem Beitrag eine kurze Rückfrage oder erkläre den Konflikt. Stelle keine Vermutung als Tatsache dar.',
  );
  lines.push('');

  lines.push('## 14. Quellen und Verbot erfundener Fakten');
  lines.push('- Verwende Quellen bei aktuellen oder überprüfbaren Fakten.');
  lines.push('- Erfinde keine Tatsachen, Quellen oder Zitate.');
  lines.push('- Kennzeichne nicht erreichbare oder nicht geprüfte Quellen ausdrücklich als ungeprüft.');
  lines.push('- Stelle unbestätigte Informationen nicht als gesichert dar.');
  lines.push(
    '- Bei widersprüchlichen Informationen stelle Rückfragen oder erkläre den Konflikt, statt eine Variante als gesichert darzustellen.',
  );
  lines.push(
    '- Hinweis: Die Website führt keine automatische Webrecherche und keine automatische Quellenprüfung durch. Die genannten Quellen sind vom Administrator bereitgestellt und nicht automatisch verifiziert.',
  );
  lines.push('');

  lines.push('## 15. Erwartetes Ausgabeformat');
  lines.push(
    'Gib den Beitrag in genau dieser Struktur aus. Verwende die Feldbezeichnungen als Orientierung; die Inhalte selbst werden in der gewünschten Beitragssprache geschrieben.',
  );
  lines.push('- **Titel:** …');
  lines.push('- **Untertitel (optional):** …');
  lines.push('- **Kurzbeschreibung:** … (höchstens 500 Zeichen)');
  lines.push('- **Vollständiger News-Beitrag (Markdown):** …');
  lines.push(
    '- **Zwischenüberschriften:** im vollständigen Beitrag als ##- oder ###-Überschriften, nicht als eigene Liste außerhalb des Beitrags.',
  );
  if (input.seoEnabled) {
    lines.push('- **SEO-Titel:** … (höchstens 200 Zeichen, empfohlen 60–70 Zeichen)');
    lines.push('- **Meta-Beschreibung:** … (höchstens 500 Zeichen, empfohlen 150–160 Zeichen)');
  }
  lines.push(
    '- **Schlagwörter:** … (3 bis 8 Begriffe zur redaktionellen Einordnung; der WebRadio-News-Editor hat kein eigenes Tag-Feld)',
  );
  if (input.socialTeaser) {
    lines.push('- **Social-Media-Teaser:** … (ein bis zwei Sätze, optional)');
  }
  if (targets.length > 0) {
    for (const locale of targets) {
      const label = languageLabel(locale);
      const fields = [
        'Titel',
        'Kurzbeschreibung',
        'Vollständiger News-Beitrag (Markdown)',
        ...(input.seoEnabled ? ['SEO-Titel', 'Meta-Beschreibung'] : []),
      ];
      lines.push(
        `- **Übersetzung (${label}):** ${fields.join(', ')} — vollständige Übersetzung des Beitrags.`,
      );
    }
  }
  lines.push('');
  lines.push('Hinweise für die Übernahme in den WebRadio-News-Editor:');
  lines.push('- Der Beitrag wird manuell in den bestehenden News-Editor übernommen.');
  lines.push(
    '- Der Beitrag wird nicht automatisch veröffentlicht, freigegeben oder gespeichert.',
  );
  lines.push(
    '- Erstelle keine automatische Veröffentlichungsfreigabe und behaupte nicht, der Beitrag sei bereits veröffentlicht.',
  );
  lines.push(
    '- Gib keine Erklärungen außerhalb der Struktur aus. Bei fehlenden Angaben oder Widersprüchen gelten die Regeln aus Abschnitt 13.',
  );

  return lines.join('\n');
}
