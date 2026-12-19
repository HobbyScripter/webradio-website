/**
 * Central permission catalog and pure resolution rules (Phase 2).
 *
 * This module is deliberately free of database and Next.js imports so client
 * components, unit tests, migration seeds and server code use one catalog.
 * Authorization itself is always resolved from PostgreSQL on the server
 * (`src/lib/permission-service.ts`); this module only names permissions and
 * describes the default bundles.
 */
import type { Role } from './validations';

export const PERMISSION_MODULES = [
  'users',
  'roles',
  'news',
  'store',
  'developer',
  'system',
  'heartbeat',
  'discord',
  'moderation',
  'reports',
  'radio_stations',
  'partners',
  'advertising',
  'analytics',
] as const;

export type PermissionModule = (typeof PERMISSION_MODULES)[number];

export const PERMISSION_MODULE_LABELS: Record<PermissionModule, string> = {
  users: 'Benutzerverwaltung',
  roles: 'Rollen und Berechtigungen',
  news: 'News',
  store: 'Store',
  developer: 'Entwicklerportal',
  system: 'Systemverwaltung',
  heartbeat: 'Heartbeat',
  discord: 'Discord',
  moderation: 'Moderation',
  reports: 'Meldungen',
  radio_stations: 'Senderverzeichnis',
  partners: 'Partner',
  advertising: 'Werbung',
  analytics: 'Analytics',
};

export type PermissionDefinition = {
  key: PermissionKey;
  module: PermissionModule;
  description: string;
  /**
   * Protected permissions may only be changed (bundle or user override) by a
   * SYSTEM_ADMIN. A normal ADMIN may still hold them through the default ADMIN
   * bundle, so no existing admin capability is lost.
   */
  protected: boolean;
};

/**
 * Single source of truth for every permission key. New modules add their
 * permissions here plus a database migration that inserts the rows; existing
 * grants stay untouched.
 */
const DEFINITIONS = [
  // Benutzerverwaltung
  { key: 'users.view', module: 'users', description: 'Benutzerkonten ansehen', protected: false },
  { key: 'users.manage', module: 'users', description: 'Benutzerkonten und Profile bearbeiten', protected: false },
  { key: 'users.suspend', module: 'users', description: 'Konten sperren und entsperren', protected: false },
  { key: 'users.delete', module: 'users', description: 'Konten löschen', protected: false },
  { key: 'users.verify_email', module: 'users', description: 'E-Mail-Adressen manuell verifizieren', protected: false },

  // Rollenverwaltung
  { key: 'roles.view', module: 'roles', description: 'Rollen und Berechtigungen ansehen', protected: false },
  { key: 'roles.manage', module: 'roles', description: 'Berechtigungsbündel der Rollen ändern', protected: true },
  { key: 'roles.assign', module: 'roles', description: 'Rollen und Berechtigungen zuweisen', protected: false },
  { key: 'roles.revoke', module: 'roles', description: 'Rollen und Berechtigungen entziehen', protected: false },

  // News
  { key: 'news.view', module: 'news', description: 'News-Verwaltung ansehen', protected: false },
  { key: 'news.create', module: 'news', description: 'News-Artikel erstellen', protected: false },
  { key: 'news.edit_own', module: 'news', description: 'Eigene News-Artikel bearbeiten', protected: false },
  { key: 'news.edit_any', module: 'news', description: 'Alle News-Artikel bearbeiten', protected: false },
  { key: 'news.submit', module: 'news', description: 'News-Artikel zur Prüfung einreichen', protected: false },
  { key: 'news.review', module: 'news', description: 'News-Artikel prüfen, freigeben und Änderungen anfordern', protected: false },
  { key: 'news.publish', module: 'news', description: 'News veröffentlichen und planen', protected: false },
  { key: 'news.archive', module: 'news', description: 'News archivieren und wiederherstellen', protected: false },
  { key: 'news.categories.manage', module: 'news', description: 'News-Kategorien verwalten', protected: false },
  { key: 'news.media.manage', module: 'news', description: 'News-Medien verwalten', protected: false },

  // Store
  { key: 'store.view', module: 'store', description: 'Store-Verwaltung und Katalog ansehen', protected: false },
  { key: 'store.manage', module: 'store', description: 'Store-Inhalte verwalten', protected: false },
  { key: 'store.moderate', module: 'store', description: 'Store-Einreichungen moderieren', protected: false },
  { key: 'store.publish', module: 'store', description: 'Store-Inhalte veröffentlichen', protected: false },

  // Entwicklerportal
  { key: 'developer.view', module: 'developer', description: 'Entwicklerportal ansehen', protected: false },
  { key: 'developer.manage', module: 'developer', description: 'Eigene Plugins, Themes und Profile verwalten', protected: false },
  { key: 'developer.publish', module: 'developer', description: 'Veröffentlichung eigener Inhalte beantragen', protected: false },

  // Systemverwaltung
  { key: 'system.settings.manage', module: 'system', description: 'System- und Integrationseinstellungen verwalten', protected: true },
  { key: 'system.audit.view', module: 'system', description: 'Audit-Protokoll ansehen', protected: false },
  { key: 'system.notifications.manage', module: 'system', description: 'Systembenachrichtigungen und Vorlagen verwalten', protected: true },
  { key: 'system.translations.manage', module: 'system', description: 'Übersetzungen verwalten', protected: false },
  { key: 'system.legal.manage', module: 'system', description: 'Rechtstexte verwalten', protected: false },
  { key: 'system.custom_links.manage', module: 'system', description: 'Benutzerdefinierte Links verwalten', protected: false },

  // Heartbeat
  { key: 'heartbeat.view', module: 'heartbeat', description: 'Heartbeat-Status ansehen', protected: false },
  { key: 'heartbeat.manage', module: 'heartbeat', description: 'Heartbeat-Einstellungen verwalten', protected: true },

  // Discord
  { key: 'discord.integration.manage', module: 'discord', description: 'Discord-Integration verwalten', protected: false },
  { key: 'discord.accounts.view', module: 'discord', description: 'Verknüpfte Discord-Konten einsehen', protected: false },
  { key: 'discord.bot.manage', module: 'discord', description: 'Discord-Bot-Zugänge verwalten', protected: true },

  // Moderation
  { key: 'moderation.view', module: 'moderation', description: 'Moderationsaufgaben ansehen', protected: false },
  { key: 'moderation.decide', module: 'moderation', description: 'Moderationsentscheidungen treffen', protected: false },

  // Meldungen
  { key: 'reports.view', module: 'reports', description: 'Meldungen ansehen', protected: false },
  { key: 'reports.manage', module: 'reports', description: 'Meldungen bearbeiten und entscheiden', protected: false },

  // Senderverzeichnis
  { key: 'radio_stations.view', module: 'radio_stations', description: 'Senderverwaltung ansehen', protected: false },
  { key: 'radio_stations.moderate', module: 'radio_stations', description: 'Sender und Partnerstatus moderieren', protected: false },

  // Partner
  { key: 'partners.view', module: 'partners', description: 'Partner ansehen', protected: false },
  { key: 'partners.manage', module: 'partners', description: 'Partner und Beziehungen verwalten', protected: false },

  // Werbung
  { key: 'advertising.view', module: 'advertising', description: 'Werbung und Kampagnen ansehen', protected: false },
  { key: 'advertising.manage', module: 'advertising', description: 'Werbekampagnen und Bewerbungen verwalten', protected: false },

  // Analytics
  { key: 'analytics.view', module: 'analytics', description: 'Analytics und Datenquellen ansehen', protected: false },
] as const satisfies readonly {
  key: string;
  module: PermissionModule;
  description: string;
  protected: boolean;
}[];

export type PermissionKey = (typeof DEFINITIONS)[number]['key'];

export const PERMISSION_DEFINITIONS: readonly PermissionDefinition[] = DEFINITIONS;

export const PERMISSION_KEYS: readonly PermissionKey[] = PERMISSION_DEFINITIONS.map(
  (definition) => definition.key,
);

const PERMISSION_BY_KEY = new Map<string, PermissionDefinition>(
  PERMISSION_DEFINITIONS.map((definition) => [definition.key, definition as PermissionDefinition]),
);

export function isPermissionKey(value: string): value is PermissionKey {
  return PERMISSION_BY_KEY.has(value);
}

export function getPermissionDefinition(key: string): PermissionDefinition | undefined {
  return PERMISSION_BY_KEY.get(key);
}

export function isProtectedPermission(key: string): boolean {
  return PERMISSION_BY_KEY.get(key)?.protected === true;
}

/** Role bundles granted by the migration and used as the default state. */
export const DEFAULT_ROLE_PERMISSIONS: Record<Role, readonly PermissionKey[]> = {
  USER: [],
  DEVELOPER: ['developer.view', 'developer.manage', 'developer.publish', 'store.view'],
  // The ADMIN bundle mirrors every capability an ADMIN had before granular
  // permissions existed. Protected permissions can still only be changed by a
  // SYSTEM_ADMIN.
  ADMIN: PERMISSION_KEYS,
  // SYSTEM_ADMIN implicitly holds every permission; the list is returned for
  // display and completeness only.
  SYSTEM_ADMIN: PERMISSION_KEYS,
};

export type PermissionEffect = 'GRANT' | 'DENY';

export type PermissionOverride = {
  key: PermissionKey;
  effect: PermissionEffect;
  expiresAt?: { epochMilliseconds: number } | null;
};

export type ResolvePermissionsInput = {
  role: Role;
  /** Permissions granted to the role bundle (already filtered to known keys). */
  rolePermissions: Iterable<PermissionKey>;
  overrides?: Iterable<PermissionOverride>;
  now?: { epochMilliseconds: number };
};

/**
 * Pure resolution rule:
 *   SYSTEM_ADMIN -> every catalog permission (never lockout-able)
 *   otherwise    -> role bundle + active GRANT overrides - active DENY overrides
 * Expired overrides are ignored; a DENY wins over a GRANT.
 */
export function resolveEffectivePermissions(input: ResolvePermissionsInput): Set<PermissionKey> {
  if (input.role === 'SYSTEM_ADMIN') {
    return new Set(PERMISSION_KEYS);
  }

  const result = new Set<PermissionKey>();
  for (const key of input.rolePermissions) {
    if (isPermissionKey(key)) {
      result.add(key);
    }
  }

  const nowMs = input.now?.epochMilliseconds ?? Date.now();
  const overrides = input.overrides ? Array.from(input.overrides) : [];

  for (const override of overrides) {
    if (!isPermissionKey(override.key)) {
      continue;
    }
    if (override.expiresAt && override.expiresAt.epochMilliseconds <= nowMs) {
      continue;
    }
    if (override.effect === 'GRANT') {
      result.add(override.key);
    } else if (override.effect === 'DENY') {
      result.delete(override.key);
    }
  }

  return result;
}

export function hasPermissionKey(
  permissions: Iterable<PermissionKey>,
  key: PermissionKey,
): boolean {
  for (const permission of permissions) {
    if (permission === key) {
      return true;
    }
  }
  return false;
}

/** True when the actor's role is allowed to change a given permission. */
export function canActorModifyPermission(
  actorRole: Role,
  permissionKey: PermissionKey,
): boolean {
  return !isProtectedPermission(permissionKey) || actorRole === 'SYSTEM_ADMIN';
}
