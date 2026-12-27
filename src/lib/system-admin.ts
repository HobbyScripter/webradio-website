/**
 * Audited SYSTEM_ADMIN provisioning and recovery.
 *
 * SYSTEM_ADMIN is the highest regular privilege level. It cannot be requested
 * over HTTP: `roleSchema` accepts it for reads, while `assignableRoleSchema`
 * deliberately excludes it. Only this module — called by the operator-only CLI
 * scripts — can change it.
 *
 * Phase 1B rules:
 *   - bootstrap/promote only run while no SYSTEM_ADMIN exists,
 *   - a normal promote revokes every database session and desktop session of
 *     the promoted account inside the same transaction,
 *   - recovery is a safe transfer: the old and the new SYSTEM_ADMIN are handled
 *     in one transaction, the old account is demoted first, both accounts lose
 *     all database and desktop sessions, and both steps are audited in that
 *     transaction,
 *   - role changes and revocations are atomic; any failure rolls everything
 *     back,
 *   - confirmation phrases are never written to audit logs, error messages or
 *     CLI output.
 *
 * Every privileged path uses the shared privileged-user lock order (ADMIN and
 * SYSTEM_ADMIN rows ordered by primary key) via `privileged-locks.ts`.
 */
import bcryptjs from 'bcryptjs';
// The explicit extension keeps this module loadable by Node's type-stripping
// ESM loader, which the operator CLI uses (Node does not resolve extensionless
// relative imports in ESM).
import { db } from './db.ts';
import { lockPrivilegedUsers } from './privileged-locks.ts';
import { revokeAllDesktopInTransaction } from './desktop/revocation-core.ts';
import type { Role } from './validations';

export const SYSTEM_ADMIN_BOOTSTRAP_CONFIRM = 'BOOTSTRAP_SYSTEM_ADMIN';
export const SYSTEM_ADMIN_RECOVERY_CONFIRM = 'RECOVER_SYSTEM_ADMIN_CONTROL';
export const SYSTEM_ADMIN_MIN_PASSWORD_LENGTH = 16;

const BCRYPT_ROUNDS = 12;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class SystemAdminBootstrapError extends Error {
  // Declared as a field instead of a TypeScript parameter property: the CLI is
  // executed by Node's type-stripping loader, which does not support parameter
  // properties.
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'SystemAdminBootstrapError';
    this.code = code;
  }
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function assertStrongPassword(password: string, email: string): void {
  if (password.length < SYSTEM_ADMIN_MIN_PASSWORD_LENGTH) {
    throw new SystemAdminBootstrapError(
      'WEAK_PASSWORD',
      `Das Passwort muss mindestens ${SYSTEM_ADMIN_MIN_PASSWORD_LENGTH} Zeichen lang sein.`,
    );
  }
  if (password.length > 128) {
    throw new SystemAdminBootstrapError(
      'WEAK_PASSWORD',
      'Das Passwort darf höchstens 128 Zeichen lang sein.',
    );
  }
  if (password.toLowerCase() === email.toLowerCase()) {
    throw new SystemAdminBootstrapError(
      'WEAK_PASSWORD',
      'Das Passwort darf nicht der E-Mail-Adresse entsprechen.',
    );
  }
}

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type UserRow = Awaited<ReturnType<typeof db.orm.public.User.all>>[number];

/**
 * Serialises every SYSTEM_ADMIN provisioning attempt.
 *
 * Locking privileged rows is not enough when the table has none yet: an empty
 * result locks nothing and two concurrent bootstraps could both create a
 * SYSTEM_ADMIN. This transaction-scoped advisory lock closes that gap; it is
 * released automatically on commit or rollback. The advisory lock is always
 * taken before the privileged rows, matching the global lock order.
 */
const SYSTEM_ADMIN_BOOTSTRAP_LOCK_KEY = 864201501;

async function lockBootstrap(tx: Transaction): Promise<void> {
  await tx.execute(
    tx.raw.sql`SELECT pg_advisory_xact_lock(${SYSTEM_ADMIN_BOOTSTRAP_LOCK_KEY})`
      .affectedCount()
      .build(),
  );
}

function isUsableAccount(user: UserRow, now: Temporal.Instant): boolean {
  if (user.status === 'ACTIVE') {
    return true;
  }
  return (
    user.status === 'SUSPENDED' &&
    user.suspendedUntil !== null &&
    Temporal.Instant.compare(user.suspendedUntil, now) <= 0
  );
}

async function revokeSessionsInTransaction(tx: Transaction, userId: string, reason: 'system_admin_bootstrapped' | 'system_admin_recovery') {
  const sessions = await tx.orm.public.Session.where({ userId }).all();
  if (sessions.length > 0) {
    await tx.orm.public.Session.where({ userId }).deleteAll();
  }
  const desktop = await revokeAllDesktopInTransaction(tx, userId, reason);
  return {
    sessionsRevoked: sessions.length,
    desktopSessionsRevoked: desktop.sessionsRevoked,
    desktopDevicesRevoked: desktop.devicesRevoked,
  };
}

/**
 * Create a brand-new SYSTEM_ADMIN account. Refuses once any SYSTEM_ADMIN
 * exists; use the recovery transfer explicitly to move control.
 */
export async function bootstrapNewSystemAdmin(input: {
  email: string;
  password: string;
  name?: string | null;
}): Promise<{ id: string; email: string }> {
  const email = normalizeEmail(input.email);
  if (!EMAIL_PATTERN.test(email)) {
    throw new SystemAdminBootstrapError(
      'INVALID_EMAIL',
      'Die E-Mail-Adresse ist ungültig.',
    );
  }
  assertStrongPassword(input.password, email);

  const passwordHash = await bcryptjs.hash(input.password, BCRYPT_ROUNDS);
  const name = input.name?.trim() || null;

  return db.transaction(async (tx) => {
    // Serialises concurrent bootstrap attempts and reads the current state in
    // the same transaction as the write.
    await lockBootstrap(tx);
    const privileged = await lockPrivilegedUsers(tx);
    const existingSystemAdmin = privileged.find(
      (user) => user.role === 'SYSTEM_ADMIN',
    );
    if (existingSystemAdmin) {
      throw new SystemAdminBootstrapError(
        'SYSTEM_ADMIN_EXISTS',
        'Es existiert bereits ein Systemadministrator. Normale Bootstraps sind deaktiviert; nutze den ausdrücklich autorisierten Recovery-Weg.',
      );
    }

    const duplicate = await tx.orm.public.User.first({ email });
    if (duplicate) {
      throw new SystemAdminBootstrapError(
        'EMAIL_EXISTS',
        'Für diese E-Mail-Adresse existiert bereits ein Konto. Nutze den Promote-Modus mit der unveränderlichen User-ID.',
      );
    }

    const created = await tx.orm.public.User.create({
      email,
      passwordHash,
      name,
      role: 'SYSTEM_ADMIN',
      // The operator controls both this CLI invocation and the chosen address.
      // This is the one-time bootstrap account; normal role assignment still
      // requires a verified address.
      emailVerified: Temporal.Now.instant(),
    });

    await tx.orm.public.AuditLog.create({
      userId: created.id,
      action: 'SYSTEM_ADMIN_BOOTSTRAPPED',
      details: JSON.stringify({
        method: 'created',
        promotedExistingUser: false,
        targetUserId: created.id,
        previousRole: 'USER',
        newRole: 'SYSTEM_ADMIN',
      }),
      ipAddress: null,
      userAgent: 'system-admin-bootstrap-cli',
    });

    return { id: created.id, email: created.email };
  });
}

/**
 * Promote an existing, already verified account to SYSTEM_ADMIN. This is the
 * normal bootstrap path when the operator already has an account. Refuses once
 * a SYSTEM_ADMIN exists. Every existing database session and desktop session of
 * the promoted account is revoked in the same transaction, so stale sessions
 * never survive the privilege escalation.
 */
export async function promoteExistingSystemAdmin(input: {
  targetUserId: string;
  targetEmail: string;
}): Promise<{ id: string; email: string; previousRole: Role }> {
  const email = normalizeEmail(input.targetEmail);

  return db.transaction(async (tx) => {
    await lockBootstrap(tx);
    const privileged = await lockPrivilegedUsers(tx);
    if (privileged.some((user) => user.role === 'SYSTEM_ADMIN')) {
      throw new SystemAdminBootstrapError(
        'SYSTEM_ADMIN_EXISTS',
        'Es existiert bereits ein Systemadministrator. Nutze den ausdrücklich autorisierten Recovery-Weg.',
      );
    }

    const target =
      privileged.find((user) => user.id === input.targetUserId) ??
      (await tx.orm.public.User.first({ id: input.targetUserId }));
    if (!target) {
      throw new SystemAdminBootstrapError(
        'TARGET_NOT_FOUND',
        'Das angegebene Benutzerkonto existiert nicht.',
      );
    }
    if (target.email !== email) {
      throw new SystemAdminBootstrapError(
        'TARGET_MISMATCH',
        'User-ID und E-Mail-Adresse gehören nicht zum selben Konto.',
      );
    }
    if (target.emailVerified === null) {
      throw new SystemAdminBootstrapError(
        'EMAIL_NOT_VERIFIED',
        'Das Zielkonto muss seine E-Mail-Adresse bestätigt haben, bevor es zum Systemadministrator wird.',
      );
    }
    if (target.role === 'SYSTEM_ADMIN') {
      throw new SystemAdminBootstrapError(
        'ALREADY_SYSTEM_ADMIN',
        'Das Zielkonto ist bereits Systemadministrator.',
      );
    }

    const previousRole = target.role as Role;
    await tx.orm.public.User.where({ id: target.id }).update({
      role: 'SYSTEM_ADMIN',
    });
    const revoked = await revokeSessionsInTransaction(tx, target.id, 'system_admin_bootstrapped');

    await tx.orm.public.AuditLog.create({
      userId: target.id,
      action: 'SYSTEM_ADMIN_BOOTSTRAPPED',
      details: JSON.stringify({
        method: 'promoted-existing',
        targetUserId: target.id,
        previousRole,
        newRole: 'SYSTEM_ADMIN',
        promotedExistingUser: true,
        ...revoked,
      }),
      ipAddress: null,
      userAgent: 'system-admin-bootstrap-cli',
    });

    return { id: target.id, email: target.email, previousRole };
  });
}

export type SystemAdminRecoveryResult = {
  from: {
    id: string;
    email: string;
    previousRole: 'SYSTEM_ADMIN';
    newRole: 'USER' | 'ADMIN';
  };
  to: {
    id: string;
    email: string;
    previousRole: Role;
    newRole: 'SYSTEM_ADMIN';
  };
  revoked: {
    fromSessionsRevoked: number;
    fromDesktopSessionsRevoked: number;
    fromDesktopDevicesRevoked: number;
    targetSessionsRevoked: number;
    targetDesktopSessionsRevoked: number;
    targetDesktopDevicesRevoked: number;
  };
};

/**
 * Explicitly authorised recovery as a safe SYSTEM_ADMIN transfer.
 *
 * One transaction:
 *   - verifies the confirmation phrase, both accounts (immutable id + e-mail)
 *     and the explicit roles: the source MUST be SYSTEM_ADMIN, the target MUST
 *     NOT be SYSTEM_ADMIN,
 *   - demotes the old SYSTEM_ADMIN first (to USER or ADMIN) and promotes the
 *     target to SYSTEM_ADMIN,
 *   - revokes every database session and desktop session of both accounts,
 *   - writes the complete audit record (no confirmation phrase, no secrets).
 *
 * Any error rolls back role changes, revocations and audit rows together.
 */
export type SystemAdminRecoveryInput = {
  fromUserId: string;
  fromEmail: string;
  targetUserId: string;
  targetEmail: string;
  demoteTo: 'USER' | 'ADMIN';
};

/**
 * Transaction body of the recovery transfer. Exported so integration tests can
 * wrap it in an outer transaction and force a late failure to prove that role
 * changes, revocations and audit rows roll back together. Normal callers must
 * use `recoverSystemAdmin`, which validates the confirmation phrase first.
 */
export async function applySystemAdminRecoveryInTransaction(
  tx: Transaction,
  input: SystemAdminRecoveryInput,
): Promise<SystemAdminRecoveryResult> {
  await lockBootstrap(tx);
  const privileged = await lockPrivilegedUsers(tx);
  const now = Temporal.Now.instant();

  const from =
    privileged.find((user) => user.id === input.fromUserId) ??
    (await tx.orm.public.User.first({ id: input.fromUserId }));
  if (!from) {
    throw new SystemAdminBootstrapError(
      'SOURCE_NOT_FOUND',
      'Das bisherige SYSTEM_ADMIN-Konto existiert nicht.',
    );
  }
  if (from.email !== input.fromEmail) {
    throw new SystemAdminBootstrapError(
      'SOURCE_MISMATCH',
      'User-ID und E-Mail-Adresse des bisherigen SYSTEM_ADMIN-Kontos gehören nicht zusammen.',
    );
  }
  if (from.role !== 'SYSTEM_ADMIN') {
    throw new SystemAdminBootstrapError(
      'SOURCE_NOT_SYSTEM_ADMIN',
      'Das bisherige Konto ist nicht (mehr) SYSTEM_ADMIN; der Transfer wurde abgebrochen.',
    );
  }

  const target =
    privileged.find((user) => user.id === input.targetUserId) ??
    (await tx.orm.public.User.first({ id: input.targetUserId }));
  if (!target) {
    throw new SystemAdminBootstrapError(
      'TARGET_NOT_FOUND',
      'Das angegebene Zielkonto existiert nicht.',
    );
  }
  if (target.email !== input.targetEmail) {
    throw new SystemAdminBootstrapError(
      'TARGET_MISMATCH',
      'User-ID und E-Mail-Adresse gehören nicht zum selben Konto.',
    );
  }
  if (target.emailVerified === null) {
    throw new SystemAdminBootstrapError(
      'EMAIL_NOT_VERIFIED',
      'Das Zielkonto muss seine E-Mail-Adresse bestätigt haben.',
    );
  }
  if (!isUsableAccount(target, now)) {
    throw new SystemAdminBootstrapError(
      'TARGET_NOT_ACTIVE',
      'Das Zielkonto ist gesperrt und kann nicht zum SYSTEM_ADMIN werden.',
    );
  }
  if (target.role === 'SYSTEM_ADMIN') {
    throw new SystemAdminBootstrapError(
      'TARGET_ALREADY_SYSTEM_ADMIN',
      'Das Zielkonto ist bereits SYSTEM_ADMIN; der Transfer wurde abgebrochen.',
    );
  }

  // Demote the old SYSTEM_ADMIN first, then promote the new one, inside the
  // same transaction. At no point are there two active SYSTEM_ADMIN sessions.
  await tx.orm.public.User.where({ id: from.id }).update({ role: input.demoteTo });
  const fromRevoked = await revokeSessionsInTransaction(tx, from.id, 'system_admin_recovery');

  const targetPreviousRole = target.role as Role;
  await tx.orm.public.User.where({ id: target.id }).update({ role: 'SYSTEM_ADMIN' });
  const targetRevoked = await revokeSessionsInTransaction(tx, target.id, 'system_admin_recovery');

  await tx.orm.public.AuditLog.create({
    userId: from.id,
    action: 'SYSTEM_ADMIN_RECOVERY_DEMOTED',
    details: JSON.stringify({
      trigger: 'recovery_transfer',
      operatorSupplied: true,
      targetUserId: from.id,
      previousRole: 'SYSTEM_ADMIN',
      newRole: input.demoteTo,
      replacedByUserId: target.id,
      ...fromRevoked,
    }),
    ipAddress: null,
    userAgent: 'system-admin-recovery-cli',
  });

  await tx.orm.public.AuditLog.create({
    userId: target.id,
    action: 'SYSTEM_ADMIN_RECOVERED',
    details: JSON.stringify({
      trigger: 'recovery_transfer',
      operatorSupplied: true,
      targetUserId: target.id,
      previousRole: targetPreviousRole,
      newRole: 'SYSTEM_ADMIN',
      demotedFromUserId: from.id,
      ...targetRevoked,
    }),
    ipAddress: null,
    userAgent: 'system-admin-recovery-cli',
  });

  return {
    from: {
      id: from.id,
      email: from.email,
      previousRole: 'SYSTEM_ADMIN',
      newRole: input.demoteTo,
    },
    to: {
      id: target.id,
      email: target.email,
      previousRole: targetPreviousRole,
      newRole: 'SYSTEM_ADMIN',
    },
    revoked: {
      fromSessionsRevoked: fromRevoked.sessionsRevoked,
      fromDesktopSessionsRevoked: fromRevoked.desktopSessionsRevoked,
      fromDesktopDevicesRevoked: fromRevoked.desktopDevicesRevoked,
      targetSessionsRevoked: targetRevoked.sessionsRevoked,
      targetDesktopSessionsRevoked: targetRevoked.desktopSessionsRevoked,
      targetDesktopDevicesRevoked: targetRevoked.desktopDevicesRevoked,
    },
  };

}

export async function recoverSystemAdmin(input: {
  fromUserId: string;
  fromEmail: string;
  targetUserId: string;
  targetEmail: string;
  demoteTo?: 'USER' | 'ADMIN';
  confirmation: string;
}): Promise<SystemAdminRecoveryResult> {
  if (input.confirmation !== SYSTEM_ADMIN_RECOVERY_CONFIRM) {
    // Never echo the expected phrase (or the supplied value) in the error.
    throw new SystemAdminBootstrapError(
      'INVALID_CONFIRMATION',
      'Die Bestätigungsphrase für den Recovery-Transfer ist ungültig.',
    );
  }

  const fromEmail = normalizeEmail(input.fromEmail);
  const targetEmail = normalizeEmail(input.targetEmail);
  const demoteTo = input.demoteTo ?? 'USER';
  if (demoteTo !== 'USER' && demoteTo !== 'ADMIN') {
    throw new SystemAdminBootstrapError(
      'INVALID_DEMOTE_ROLE',
      'Die alte SYSTEM_ADMIN-Rolle kann nur zu USER oder ADMIN herabgestuft werden.',
    );
  }
  if (!input.fromUserId || !input.targetUserId || !fromEmail || !targetEmail) {
    throw new SystemAdminBootstrapError(
      'MISSING_ARGUMENT',
      'Alte und neue User-ID sowie E-Mail-Adresse müssen angegeben werden.',
    );
  }
  if (input.fromUserId === input.targetUserId) {
    throw new SystemAdminBootstrapError(
      'SAME_ACCOUNT',
      'Altes und neues SYSTEM_ADMIN-Konto müssen unterschiedlich sein.',
    );
  }

  return db.transaction((tx) =>
    applySystemAdminRecoveryInTransaction(tx, {
      fromUserId: input.fromUserId,
      fromEmail,
      targetUserId: input.targetUserId,
      targetEmail,
      demoteTo,
    }),
  );
}

/** Number of SYSTEM_ADMIN accounts (safe for CLI output). */
export async function countSystemAdmins(): Promise<number> {
  const admins = await db.orm.public.User.where({ role: 'SYSTEM_ADMIN' }).all();
  return admins.length;
}
