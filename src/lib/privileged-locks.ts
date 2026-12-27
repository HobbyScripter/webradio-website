/**
 * Shared row-locking helpers.
 *
 * The lock order is part of the security contract:
 *   1. optional advisory lock (bootstrap / recovery / application submission),
 *   2. every ADMIN and SYSTEM_ADMIN user, ordered by the stable primary key,
 *   3. the target user row.
 *
 * `ORDER BY id` in the locking SELECT makes PostgreSQL acquire the row locks in
 * one deterministic order, so concurrent role changes, suspensions and
 * permission changes serialise instead of deadlocking.
 *
 * This module must stay free of runtime imports from app modules that use
 * `@/` aliases: `system-admin.ts` loads it through Node's type-stripping CLI
 * loader (explicit `.ts` extension).
 */
import { or } from '@prisma/orm-postgres/orm-client';
import type { db as Database } from './db';

type Transaction = Parameters<Parameters<typeof Database.transaction>[0]>[0];
type UserRow = Awaited<ReturnType<typeof Database.orm.public.User.all>>[number];

/** Lock all privileged accounts in stable id order for the transaction. */
export async function lockPrivilegedUsers(tx: Transaction): Promise<UserRow[]> {
  return tx.orm.public.User.where((user) =>
    or(user.role.eq('ADMIN'), user.role.eq('SYSTEM_ADMIN')),
  )
    .orderBy((user) => user.id.asc())
    .forNoKeyUpdate()
    .all();
}
