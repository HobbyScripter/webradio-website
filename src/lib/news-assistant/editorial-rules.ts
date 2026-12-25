/**
 * Central editorial configuration for the WebRadio AI news assistant.
 *
 * The assistant does not call an AI service. It builds a plain-text prompt that
 * an administrator copies into ChatGPT. These rules are prepended to every
 * generated prompt, so editorial standards can be changed in one place without
 * touching the UI or the prompt builder.
 *
 * Keep this module free of server, database and browser imports: it is shared
 * by the prompt builder, tests and documentation.
 *
 * The existing admin settings cover integrations, legal documents, custom
 * links, translations and notifications. They have no editorial-rule field, so
 * this typed configuration is the single source of truth instead of adding a
 * new database table just for prompt text.
 */
import type { Locale } from '@/i18n/config';

export const WEBRADIO_PROJECT_DESCRIPTION =
  'WebRadio ist ein Open-Source-Internetradio-Programm mit eigenem Plugin- und Theme-System. Die offizielle WebRadio-Website informiert über die Anwendung, verwaltet freigegebene Plugins und Themes und veröffentlicht offizielle News, Ankündigungen und Release-Hinweise.';

export const WEBRADIO_TARGET_AUDIENCE_DESCRIPTION =
  'Die Zielgruppe sind die WebRadio-Community, bestehende und neue Benutzer sowie Entwickler und Plugin- bzw. Theme-Autoren.';

export type EditorialRuleGroup = {
  id: string;
  title: string;
  rules: readonly string[];
};

/**
 * WebRadio editorial standards. Every rule is included verbatim in the prompt.
 * Section titles and rules are intentionally written in German because the
 * generated prompt is an internal editorial working document for the German
 * WebRadio team; the requested article language is controlled separately.
 */
export const WEBRADIO_EDITORIAL_RULE_GROUPS: readonly EditorialRuleGroup[] = [
  {
    id: 'tone',
    title: 'Ton, Stil und Lesbarkeit',
    rules: [
      'Schreibe professionell, glaubwürdig und natürlich.',
      'Vermeide übertriebene Werbung und reißerische Formulierungen.',
      'Blähe den Text nicht künstlich auf und vermeide unnötige Wiederholungen.',
      'Achte auf gute Lesbarkeit, sinnvolle Absätze und eine klare Gliederung.',
      'Verwende passende Überschriften und Zwischenüberschriften.',
    ],
  },
  {
    id: 'accuracy',
    title: 'Fakten, Planungen und Vermutungen',
    rules: [
      'Erfinde keine Produktfunktionen, Termine, Zahlen, Versprechen, Zitate oder Quellen.',
      'Behaupte nicht, dass etwas bereits veröffentlicht wurde, wenn es lediglich geplant oder angekündigt ist.',
      'Unterscheide klar zwischen Fakten, Planungen, Ankündigungen und Vermutungen.',
      'Stelle Vermutungen, Schätzungen und unbestätigte Angaben ausdrücklich als solche dar.',
    ],
  },
  {
    id: 'security',
    title: 'Sicherheit, Datenschutz und Freigaben',
    rules: [
      'Triff keine unbestätigten Aussagen über Sicherheitsstatus, Datenschutz, Zertifizierungen oder Freigaben.',
      'Füge keine automatische Veröffentlichungsfreigabe hinzu und suggeriere nicht, dass ein Beitrag bereits freigegeben oder veröffentlicht sei.',
      'Veröffentliche nichts automatisch: Der Beitrag wird ausschließlich manuell von der Redaktion geprüft, freigegeben und veröffentlicht.',
    ],
  },
  {
    id: 'terminology',
    title: 'Einheitliche WebRadio-Terminologie',
    rules: [
      'Verwende die Produktnamen durchgehend einheitlich: „WebRadio“, „WebRadio Desktop“, „Plugins“ und „Themes“.',
      'Schreibe neutrale, konsistente Bezeichnungen für Funktionen, Rollen und Bereiche; erfinde keine neuen Produktnamen.',
    ],
  },
  {
    id: 'sources',
    title: 'Quellen und Zitate',
    rules: [
      'Erfinde keine Quellen und keine Zitate.',
      'Verwende bei aktuellen oder überprüfbaren Fakten die bereitgestellten Quellen und nenne sie nachvollziehbar.',
      'Kennzeichne nicht erreichbare oder nicht geprüfte Quellen ausdrücklich als ungeprüft.',
    ],
  },
];

/** German display names used inside the generated prompt. */
export const NEWS_ASSISTANT_LANGUAGE_LABELS: Record<Locale, string> = {
  de: 'Deutsch',
  en: 'Englisch',
  nl: 'Niederländisch',
  fr: 'Französisch',
  es: 'Spanisch',
  it: 'Italienisch',
  pl: 'Polnisch',
};

/** Flattened rules in stable order (useful for tests and documentation). */
export function listEditorialRules(): string[] {
  return WEBRADIO_EDITORIAL_RULE_GROUPS.flatMap((group) => [...group.rules]);
}
