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

/**
 * Permissions that only SYSTEM_ADMIN may hold. They are filtered out of every
 * other role's effective permission set, including role bundles and GRANT
 * overrides. `system.audit.view` is deliberately NOT in this list: ADMIN may
 * read the audit log.
 */
export const SYSTEM_ADMIN_ONLY_PERMISSIONS = [
  'roles.manage',
  'system.settings.manage',
  'heartbeat.manage',
  'discord.bot.manage',
] as const satisfies readonly PermissionKey[];

const SYSTEM_ADMIN_ONLY_SET = new Set<string>(SYSTEM_ADMIN_ONLY_PERMISSIONS);

export function isSystemAdminOnlyPermission(key: string): boolean {
  return SYSTEM_ADMIN_ONLY_SET.has(key);
}

function keysWhere(predicate: (key: PermissionKey) => boolean): PermissionKey[] {
  return PERMISSION_KEYS.filter(predicate);
}

/**
 * Role allowlist for permissions (Phase 1B binding model):
 *   - SYSTEM_ADMIN: every permission (implicit, never editable),
 *   - ADMIN: every catalog permission except the SYSTEM_ADMIN-exclusive four,
 *   - DEVELOPER: only developer-portal permissions plus the store catalog view
 *     and the news editorial workflow rights (content work, no user/system
 *     administration),
 *   - USER: only the news editorial workflow rights and the store catalog view.
 *
 * `resolveEffectivePermissions()` and every permission-change service use this
 * allowlist, so legacy database rows can never activate a forbidden permission.
 */
export const ROLE_ALLOWED_PERMISSIONS: Record<Role, readonly PermissionKey[]> = {
  USER: keysWhere((key) => key.startsWith('news.') || key === 'store.view'),
  DEVELOPER: keysWhere(
    (key) => key.startsWith('developer.') || key.startsWith('news.') || key === 'store.view',
  ),
  ADMIN: keysWhere((key) => !isSystemAdminOnlyPermission(key)),
  SYSTEM_ADMIN: PERMISSION_KEYS,
};

export function isPermissionAllowedForRole(role: Role, key: string): boolean {
  if (!isPermissionKey(key)) {
    return false;
  }
  return ROLE_ALLOWED_PERMISSIONS[role].includes(key);
}

/** Role bundles granted by the migration and used as the default state. */
export const DEFAULT_ROLE_PERMISSIONS: Record<Role, readonly PermissionKey[]> = {
  USER: [],
  DEVELOPER: ['developer.view', 'developer.manage', 'developer.publish', 'store.view'],
  // ADMIN holds every non-exclusive catalog permission. The four
  // SYSTEM_ADMIN-exclusive permissions are never part of the ADMIN bundle.
  ADMIN: [...ROLE_ALLOWED_PERMISSIONS.ADMIN],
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
 *   otherwise    -> allowed role bundle + allowed active GRANT overrides
 *                   - allowed active DENY overrides
 * Role-forbidden permissions (including legacy rows and overrides) are filtered
 * before and after merging, so no database row can activate them. Expired
 * overrides are ignored; a DENY wins over a GRANT.
 */
export function resolveEffectivePermissions(input: ResolvePermissionsInput): Set<PermissionKey> {
  if (input.role === 'SYSTEM_ADMIN') {
    return new Set(PERMISSION_KEYS);
  }

  const result = new Set<PermissionKey>();
  for (const key of input.rolePermissions) {
    if (isPermissionKey(key) && isPermissionAllowedForRole(input.role, key)) {
      result.add(key);
    }
  }

  const nowMs = input.now?.epochMilliseconds ?? Date.now();
  const overrides = input.overrides ? Array.from(input.overrides) : [];
  const activeOverrides = overrides.filter((override) => {
    if (!isPermissionKey(override.key)) {
      return false;
    }
    if (!isPermissionAllowedForRole(input.role, override.key)) {
      return false;
    }
    if (override.expiresAt && override.expiresAt.epochMilliseconds <= nowMs) {
      return false;
    }
    return true;
  });

  // Apply every GRANT first and every DENY afterwards so a DENY always wins,
  // independent of the order in which callers or rows supply the overrides.
  for (const override of activeOverrides) {
    if (override.effect === 'GRANT') {
      result.add(override.key);
    }
  }
  for (const override of activeOverrides) {
    if (override.effect === 'DENY') {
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
  if (actorRole === 'SYSTEM_ADMIN') {
    return true;
  }
  if (actorRole !== 'ADMIN') {
    return false;
  }
  return !isProtectedPermission(permissionKey) && !isSystemAdminOnlyPermission(permissionKey);
}

/**
 * True when an actor may add or remove one permission in a role bundle.
 *
 * SYSTEM_ADMIN may manage USER, DEVELOPER and ADMIN bundles (never
 * SYSTEM_ADMIN) within the target role's allowlist. ADMIN may manage only USER
 * and DEVELOPER bundles, only permissions they hold themselves, only allowed
 * for the target role, and never protected permissions.
 */
export function canActorChangeRolePermission(input: {
  actorRole: Role;
  actorPermissions: Iterable<PermissionKey>;
  targetRole: Role;
  permissionKey: PermissionKey;
}): boolean {
  if (input.targetRole === 'SYSTEM_ADMIN') {
    return false;
  }
  if (!isPermissionAllowedForRole(input.targetRole, input.permissionKey)) {
    return false;
  }
  if (input.actorRole === 'SYSTEM_ADMIN') {
    return true;
  }
  if (input.actorRole !== 'ADMIN' || input.targetRole === 'ADMIN') {
    return false;
  }
  if (
    isProtectedPermission(input.permissionKey) ||
    isSystemAdminOnlyPermission(input.permissionKey)
  ) {
    return false;
  }
  return hasPermissionKey(input.actorPermissions, input.permissionKey);
}

/**
 * True when an actor may set a per-user override (GRANT / DENY / NONE).
 *
 * SYSTEM_ADMIN may manage every non-SYSTEM_ADMIN account; a GRANT must still be
 * allowed for the target role. ADMIN may manage only USER and DEVELOPER
 * accounts, only permissions they hold themselves, allowed for the target role
 * and never protected permissions. ADMIN accounts are never editable by ADMIN.
 */
export function canActorManageUserPermission(input: {
  actorRole: Role;
  actorPermissions: Iterable<PermissionKey>;
  targetRole: Role;
  permissionKey: PermissionKey;
  effect: 'GRANT' | 'DENY' | 'NONE';
}): boolean {
  if (input.targetRole === 'SYSTEM_ADMIN') {
    return false;
  }
  if (input.actorRole === 'SYSTEM_ADMIN') {
    return input.effect !== 'GRANT' || isPermissionAllowedForRole(input.targetRole, input.permissionKey);
  }
  if (input.actorRole !== 'ADMIN' || input.targetRole === 'ADMIN') {
    return false;
  }
  if (!isPermissionAllowedForRole(input.targetRole, input.permissionKey)) {
    return false;
  }
  if (
    isProtectedPermission(input.permissionKey) ||
    isSystemAdminOnlyPermission(input.permissionKey)
  ) {
    return false;
  }
  return hasPermissionKey(input.actorPermissions, input.permissionKey);
}

/**
 * Permissions the administration UI may offer for a per-user override on one
 * target account. Mirrors `canActorManageUserPermission`, so the form never
 * suggests an action the server would reject:
 *   - SYSTEM_ADMIN targets: none,
 *   - ADMIN actors: none for ADMIN targets, never protected or
 *     SYSTEM_ADMIN-exclusive permissions, only permissions the actor holds,
 *   - only permissions allowed for the target role (so ADMIN targets offered to
 *     SYSTEM_ADMIN exclude the four SYSTEM_ADMIN-exclusive keys).
 */
export function listManageableUserOverridePermissions(input: {
  actorRole: Role;
  actorPermissions: Iterable<PermissionKey>;
  targetRole: Role;
}): PermissionKey[] {
  if (input.targetRole === 'SYSTEM_ADMIN') {
    return [];
  }
  return PERMISSION_KEYS.filter((permissionKey) => {
    if (!isPermissionAllowedForRole(input.targetRole, permissionKey)) {
      return false;
    }
    return (['GRANT', 'DENY', 'NONE'] as const).some((effect) =>
      canActorManageUserPermission({
        actorRole: input.actorRole,
        actorPermissions: input.actorPermissions,
        targetRole: input.targetRole,
        permissionKey,
        effect,
      }),
    );
  });
}
