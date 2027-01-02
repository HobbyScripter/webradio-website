/**
 * Shared desktop revocation helpers used by account security hooks
 * (suspension, password reset, password change, role changes, "all sessions"
 * logout) and by the desktop device management service.
 */
import { db } from '@/lib/db';
import {
  revokeAllDesktopInTransaction,
  type DesktopRevocationReason,
  type DesktopTx,
} from './revocation-core';

export {
  revokeAllDesktopInTransaction,
  type DesktopRevocationReason,
  type DesktopTx,
};

/** Non-transactional convenience wrapper for routes that only revoke. */
export async function revokeAllDesktopForUser(
  userId: string,
  reason: DesktopRevocationReason,
  now: Temporal.Instant = Temporal.Now.instant(),
): Promise<{ sessionsRevoked: number; devicesRevoked: number; authRequestsInvalidated: number }> {
  return db.transaction((tx) => revokeAllDesktopInTransaction(tx, userId, reason, now));
}
