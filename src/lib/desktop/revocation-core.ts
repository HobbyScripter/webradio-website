/**
 * Transaction-only desktop revocation core.
 *
 * Kept free of runtime imports so the operator CLI (`system-admin.ts`) can use
 * the exact same revocation logic through Node's type-stripping loader.
 */
import type { db as Database } from '../db';

export type DesktopTx = Parameters<Parameters<typeof Database.transaction>[0]>[0];

export type DesktopRevocationReason =
  | 'user_revoked'
  | 'all_devices_revoked'
  | 'client_revoked'
  | 'password_changed'
  | 'password_reset'
  | 'account_suspended'
  | 'all_web_sessions_revoked'
  | 'refresh_token_reuse'
  | 'expired'
  | 'account_deleted'
  | 'role_changed'
  | 'system_admin_bootstrapped'
  | 'system_admin_recovery';

/**
 * Revoke every non-revoked desktop session and device row for one account.
 * Existing rows are kept for the security page / audit trail; cleanup removes
 * them later. Returns the number of sessions that changed from active to
 * revoked.
 */
export async function revokeAllDesktopInTransaction(
  tx: DesktopTx,
  userId: string,
  reason: DesktopRevocationReason,
  now: Temporal.Instant = Temporal.Now.instant(),
): Promise<{ sessionsRevoked: number; devicesRevoked: number }> {
  const activeSessions = await tx.orm.public.DesktopSession.where({
    userId,
    revokedAt: null,
  }).all();
  const activeDevices = await tx.orm.public.DesktopDevice.where({
    userId,
    revokedAt: null,
  }).all();

  if (activeSessions.length > 0) {
    await tx.orm.public.DesktopSession.where({
      userId,
      revokedAt: null,
    }).updateAll({ revokedAt: now, revokedReason: reason });
  }
  if (activeDevices.length > 0) {
    await tx.orm.public.DesktopDevice.where({
      userId,
      revokedAt: null,
    }).updateAll({ revokedAt: now, revokedReason: reason });
  }

  return {
    sessionsRevoked: activeSessions.length,
    devicesRevoked: activeDevices.length,
  };
}
