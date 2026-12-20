/**
 * Presentation metadata and validation constants for dynamic news categories.
 * Kept pure so admin forms, API validation, public pages and tests share one
 * allowlist instead of duplicating icon/colour rules.
 */
export const NEWS_CATEGORY_ICONS = [
  'megaphone',
  'package',
  'sparkles',
  'server',
  'shield',
  'users',
  'code',
  'plug',
  'book',
  'eye',
  'layers',
  'alert',
  'news',
  'globe',
  'radio',
  'settings',
  'bell',
] as const;

export type NewsCategoryIconName = (typeof NEWS_CATEGORY_ICONS)[number];

export const DEFAULT_NEWS_CATEGORY_ICON: NewsCategoryIconName = 'news';
export const DEFAULT_NEWS_CATEGORY_COLOR = '#8b5cf6';
export const NEWS_CATEGORY_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

export const NEWS_CATEGORY_ICON_LABELS: Record<NewsCategoryIconName, string> = {
  megaphone: 'Megafon',
  package: 'Paket / Release',
  sparkles: 'Neue Funktionen',
  server: 'Server / Wartung',
  shield: 'Schild / Sicherheit',
  users: 'Community',
  code: 'Code / Entwicklung',
  plug: 'Plugin',
  book: 'Buch / Anleitung',
  eye: 'Einblick',
  layers: 'Ebenen / Roadmap',
  alert: 'Hinweis',
  news: 'Nachricht',
  globe: 'Globus',
  radio: 'Radio',
  settings: 'Einstellungen',
  bell: 'Glocke',
};

export function isNewsCategoryIcon(value: unknown): value is NewsCategoryIconName {
  return (
    typeof value === 'string' &&
    (NEWS_CATEGORY_ICONS as readonly string[]).includes(value)
  );
}

export function validCategoryIcon(value: string | null | undefined): NewsCategoryIconName {
  return isNewsCategoryIcon(value) ? value : DEFAULT_NEWS_CATEGORY_ICON;
}

export function validCategoryColor(value: string | null | undefined): string {
  return typeof value === 'string' && NEWS_CATEGORY_COLOR_PATTERN.test(value)
    ? value
    : DEFAULT_NEWS_CATEGORY_COLOR;
}

/** Suggested initial categories for the additive migration seed. */
export const SUGGESTED_NEWS_CATEGORIES = [
  {
    slug: 'ankuendigungen',
    name: 'Ankündigungen',
    description: 'Offizielle Ankündigungen und wichtige Neuigkeiten rund um WebRadio.',
    icon: 'megaphone',
    color: '#8b5cf6',
    sortOrder: 10,
  },
  {
    slug: 'updates-releases',
    name: 'Updates & Releases',
    description: 'Neue Versionen, Release-Hinweise und Aktualisierungen.',
    icon: 'package',
    color: '#06b6d4',
    sortOrder: 20,
  },
  {
    slug: 'neue-funktionen',
    name: 'Neue Funktionen',
    description: 'Neue Features und Verbesserungen im Überblick.',
    icon: 'sparkles',
    color: '#ec4899',
    sortOrder: 30,
  },
  {
    slug: 'wartung-status',
    name: 'Wartung & Status',
    description: 'Geplante Wartungen, Betriebsstatus und Verfügbarkeitshinweise.',
    icon: 'server',
    color: '#f59e0b',
    sortOrder: 40,
  },
  {
    slug: 'sicherheit',
    name: 'Sicherheit',
    description: 'Sicherheitshinweise, Empfehlungen und Schutzmaßnahmen.',
    icon: 'shield',
    color: '#ef4444',
    sortOrder: 50,
  },
  {
    slug: 'community',
    name: 'Community',
    description: 'Neuigkeiten aus der WebRadio-Community und rund um Mitwirkende.',
    icon: 'users',
    color: '#10b981',
    sortOrder: 60,
  },
  {
    slug: 'entwickler-news',
    name: 'Entwickler-News',
    description: 'Informationen für Entwickler von Plugins, Themes und Integrationen.',
    icon: 'code',
    color: '#6366f1',
    sortOrder: 70,
  },
  {
    slug: 'plugins-themes',
    name: 'Plugins & Themes',
    description: 'Neuigkeiten zu Plugins, Themes und Erweiterungen im Store.',
    icon: 'plug',
    color: '#14b8a6',
    sortOrder: 80,
  },
  {
    slug: 'tutorials-anleitungen',
    name: 'Tutorials & Anleitungen',
    description: 'Schritt-für-Schritt-Anleitungen und Tipps zur Nutzung.',
    icon: 'book',
    color: '#f97316',
    sortOrder: 90,
  },
  {
    slug: 'behind-the-scenes',
    name: 'Behind the Scenes',
    description: 'Einblicke in die Entwicklung und den Alltag hinter WebRadio.',
    icon: 'eye',
    color: '#a855f7',
    sortOrder: 100,
  },
  {
    slug: 'roadmap-entwicklung',
    name: 'Roadmap & Entwicklung',
    description: 'Geplante Vorhaben, Meilensteine und der aktuelle Entwicklungsstand.',
    icon: 'layers',
    color: '#3b82f6',
    sortOrder: 110,
  },
  {
    slug: 'wichtige-hinweise',
    name: 'Wichtige Hinweise',
    description: 'Wichtige Informationen, die alle Nutzer beachten sollten.',
    icon: 'alert',
    color: '#eab308',
    sortOrder: 120,
  },
] as const;
