/**
 * Client-safe view types for linked desktop devices.
 *
 * Mirrors the shapes returned by `listDesktopDevices` and the session-scoped
 * `/api/account/desktop/devices` endpoint. Tokens, codes and hashes are never
 * part of these views.
 */
export type DesktopDeviceStatus = 'active' | 'revoked' | 'expired';

export type DesktopDeviceSessionView = {
  id: string;
  createdAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  revokedReason: string | null;
  status: DesktopDeviceStatus;
};

export type DesktopDeviceView = {
  id: string;
  name: string;
  platform: string | null;
  appVersion: string | null;
  createdAt: string | null;
  lastSeenAt: string | null;
  lastRefreshedAt: string | null;
  revokedAt: string | null;
  revokedReason: string | null;
  status: DesktopDeviceStatus;
  sessions: DesktopDeviceSessionView[];
};
