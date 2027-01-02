import 'temporal-polyfill/global';
import { db } from './db';
import { cleanupExpiredRateLimits } from './rate-limit';

export type AuthDataCleanupResult = {
  sessionsDeleted: number;
  authTokensDeleted: number;
  rateLimitsDeleted: number;
};

/**
 * Periodic retention cleanup for short-lived authentication data. Called from
 * the notification maintenance job (portable cron and Vercel schedule).
 */
export async function cleanupExpiredAuthData(): Promise<AuthDataCleanupResult> {
  const now = Temporal.Now.instant();
  const sessions = await db.orm.public.Session.where((row) => row.expiresAt.lt(now)).deleteAll();
  const tokens = await db.orm.public.AuthToken.where((row) => row.expiresAt.lt(now)).deleteAll();
  const rateLimitsDeleted = await cleanupExpiredRateLimits();
  return {
    sessionsDeleted: sessions.length,
    authTokensDeleted: tokens.length,
    rateLimitsDeleted,
  };
}
