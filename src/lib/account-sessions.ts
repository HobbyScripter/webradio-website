/**
 * Active web sessions.
 *
 * A `Session` row stays in the database until it is revoked or cleaned up
 * opportunistically. Expired rows are not active and must not be shown or
 * counted as active sessions in the account or admin views.
 */
import 'temporal-polyfill/global';
import { db } from './db';

export type WebSessionRow = {
  id: string;
  userId: string;
  expiresAt: Temporal.Instant;
  createdAt: Temporal.Instant;
  ipAddress: string | null;
  userAgent: string | null;
};

export function isWebSessionActive(
  session: { expiresAt: Temporal.Instant },
  now: Temporal.Instant = Temporal.Now.instant(),
): boolean {
  return Temporal.Instant.compare(session.expiresAt, now) > 0;
}

/** Sessions of one user whose expiry is still in the future. */
export async function listActiveWebSessions(
  userId: string,
  now: Temporal.Instant = Temporal.Now.instant(),
): Promise<WebSessionRow[]> {
  const rows = await db.orm.public.Session.where({ userId }).all();
  return (rows as unknown as WebSessionRow[]).filter((session) =>
    isWebSessionActive(session, now),
  );
}

export async function countActiveWebSessions(
  userId: string,
  now: Temporal.Instant = Temporal.Now.instant(),
): Promise<number> {
  return (await listActiveWebSessions(userId, now)).length;
}

/** Active sessions across all users, for system-admin counters. */
export async function countAllActiveWebSessions(
  now: Temporal.Instant = Temporal.Now.instant(),
): Promise<number> {
  const rows = await db.orm.public.Session.all();
  return (rows as unknown as WebSessionRow[]).filter((session) =>
    isWebSessionActive(session, now),
  ).length;
}
