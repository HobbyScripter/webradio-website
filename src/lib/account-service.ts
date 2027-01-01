/**
 * Account recovery and e-mail verification workflows.
 *
 * The HTTP layer always returns the same generic answer for a reset request,
 * whether or not the address exists. Only the database knows the difference.
 * Audit entries record the action, never a token, password or hash.
 */
import { db } from './db';
import {
  hashPassword,
  AuthError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  lockPrivilegedUsers,
} from './auth-service';
import { lockUserTarget } from './privileged-locks';
import { isAccountAccessible } from './roles';
import { notifySafely } from './notifications/service';
import type { Role } from './validations';
import { getEffectivePermissionsWithOrm } from './permission-resolver';
import { hasPermissionKey } from './permissions';
import { recordPrivilegedActionDenied } from './audit-log';
import {
  consumeEmailVerificationToken,
  consumePasswordResetToken,
  issueAuthTokenInTransaction,
} from './auth-tokens';
import {
  isEmailDeliveryPaused,
  sendEmailVerificationEmail,
  sendPasswordResetEmail,
  type EmailDeliveryResult,
} from './email';

/**
 * Result of a deliberate pause. No token is issued, so no unusable, never
 * delivered link accumulates in the database while delivery is switched off.
 */
const PAUSED_DELIVERY: EmailDeliveryResult = {
  delivered: false,
  mode: 'paused',
  failure: 'delivery_paused',
};

type RequestMeta = {
  ipAddress?: string;
  userAgent?: string;
};

export type PasswordResetRequestResult = {
  accountFound: boolean;
  delivery: EmailDeliveryResult;
};

/**
 * Start a password reset. Unknown addresses return the same shape as known
 * addresses; the caller must not branch its response on `accountFound`.
 */
export async function requestPasswordReset(
  emailInput: string,
  meta: RequestMeta = {},
): Promise<PasswordResetRequestResult> {
  const email = emailInput.trim().toLowerCase();
  const user = await db.orm.public.User.first({ email });

  if (!user) {
    return { accountFound: false, delivery: { delivered: false, mode: 'unconfigured' } };
  }

  // Paused delivery: the caller's answer is unchanged and generic, but no
  // token is created for a link that could never reach the mailbox.
  if (isEmailDeliveryPaused()) {
    return { accountFound: true, delivery: PAUSED_DELIVERY };
  }

  // Issue the token under the user-row lock and re-check that the address is
  // still the one the request was made for. A concurrent e-mail change
  // therefore cannot produce a reset link for the new address that is sent to
  // the old one.
  const issued = await db.transaction(async (tx) => {
    const users = await tx.orm.public.User.where({ id: user.id }).forNoKeyUpdate().all();
    const lockedUser = users[0];
    if (!lockedUser || lockedUser.email.trim().toLowerCase() !== email) {
      return null;
    }
    const token = await issueAuthTokenInTransaction(tx, lockedUser.id, 'PASSWORD_RESET');
    return { token, email: lockedUser.email, locale: lockedUser.locale };
  });
  if (!issued) {
    return { accountFound: false, delivery: { delivered: false, mode: 'unconfigured' } };
  }

  try {
    await db.orm.public.AuditLog.create({
      userId: user.id,
      action: 'PASSWORD_RESET_REQUESTED',
      details: null,
      ipAddress: meta.ipAddress ?? null,
      userAgent: meta.userAgent ?? null,
    });
  } catch {
    // Audit failure must not turn a valid request into an enumeration oracle.
  }

  const delivery = await sendPasswordResetEmail(issued.email, issued.token.raw, issued.locale);
  return { accountFound: true, delivery };
}

/**
 * Finish a password reset. Returns false for an invalid, expired, already used
 * or concurrently consumed token. Existing sessions are revoked by
 * `consumePasswordResetToken`.
 */
export async function resetPasswordWithToken(
  rawToken: string,
  newPassword: string,
): Promise<boolean> {
  const passwordHash = await hashPassword(newPassword);
  const result = await consumePasswordResetToken(rawToken, passwordHash);
  if (result !== null) {
    await notifySafely({
      userId: result.userId,
      templateKey: 'security.password_reset_completed',
      linkPath: '/account/security',
    }, 'account.reset.notify');
    return true;
  }
  return false;
}

/**
 * Send (or resend) a verification link for an authenticated account. Calling
 * it for an already verified account is a no-op from the caller's perspective.
 */
export async function requestEmailVerification(
  userId: string,
): Promise<{ sent: boolean; delivery: EmailDeliveryResult }> {
  const user = await db.orm.public.User.first({ id: userId });
  if (!user || user.emailVerified !== null) {
    return {
      sent: false,
      delivery: { delivered: false, mode: 'unconfigured' },
    };
  }

  if (isEmailDeliveryPaused()) {
    return { sent: false, delivery: PAUSED_DELIVERY };
  }

  // Issue the token under the user-row lock and send it only to the address
  // that was locked together with the token. A concurrent e-mail change marks
  // this token used before any mail leaves, so an old address can never verify
  // a newly changed address.
  const issued = await db.transaction(async (tx) => {
    const users = await tx.orm.public.User.where({ id: userId }).forNoKeyUpdate().all();
    const lockedUser = users[0];
    if (!lockedUser || lockedUser.emailVerified !== null) {
      return null;
    }
    const token = await issueAuthTokenInTransaction(tx, lockedUser.id, 'EMAIL_VERIFICATION');
    return { token, email: lockedUser.email, locale: lockedUser.locale };
  });
  if (!issued) {
    return { sent: false, delivery: { delivered: false, mode: 'unconfigured' } };
  }

  try {
    await db.orm.public.AuditLog.create({
      userId: user.id,
      action: 'EMAIL_VERIFICATION_REQUESTED',
      details: null,
      ipAddress: null,
      userAgent: null,
    });
  } catch {
    // Non-critical.
  }

  const delivery = await sendEmailVerificationEmail(issued.email, issued.token.raw, issued.locale);
  return { sent: true, delivery };
}

/**
 * Verify an address with a one-time link. Returns false for an invalid,
 * expired, already used or concurrently consumed token.
 */
export async function verifyEmailWithToken(rawToken: string): Promise<boolean> {
  const result = await consumeEmailVerificationToken(rawToken);
  return result !== null;
}

/**
 * Manually mark a user's e-mail address as verified.
 *
 * Performed exclusively server-side by an authenticated administrator. No
 * token is issued or sent, no role is changed and no e-mail is delivered.
 * Re-verifying an already verified account is a no-op (idempotent).
 */
async function verifyUserEmailManuallyInternal(input: {
  actorId: string;
  targetUserId?: string;
  userId?: string;
  ipAddress?: string;
  userAgent?: string;
}): Promise<{
  id: string;
  email: string;
  emailVerified: Temporal.Instant;
  alreadyVerified: boolean;
}> {
  const targetUserId = (input.targetUserId ?? input.userId ?? '').trim();
  if (!targetUserId) {
    throw new AuthError('Benutzer-ID fehlt.', 400, 'VALIDATION_ERROR');
  }

  return db.transaction(async (tx) => {
    const privileged = await lockPrivilegedUsers(tx);
    const actor =
      privileged.find((user) => user.id === input.actorId) ??
      (await tx.orm.public.User.first({ id: input.actorId }));
    if (!actor) {
      throw new UnauthorizedError();
    }
    if (actor.role !== 'ADMIN' && actor.role !== 'SYSTEM_ADMIN') {
      throw new ForbiddenError('Fuer diese Aktion ist die Berechtigung users.verify_email erforderlich.', 'MISSING_PERMISSION');
    }
    // Manual verification is the one administrative action that must work while
    // transactional e-mail is paused: the operator accounts themselves are not
    // verified yet. Every other admin action keeps the verified-email guard.
    if (!isAccountAccessible(actor.status, actor.suspendedUntil)) {
      throw new ForbiddenError('Ein gesperrtes Konto kann keine Konten verwalten.');
    }

    const actorPermissions = await getEffectivePermissionsWithOrm(tx.orm, {
      id: actor.id,
      role: actor.role as Role,
    });
    if (!hasPermissionKey(actorPermissions, 'users.verify_email')) {
      throw new ForbiddenError(
        'Fuer diese Aktion ist die Berechtigung users.verify_email erforderlich.',
        'MISSING_PERMISSION',
      );
    }

    const target = await lockUserTarget(tx, targetUserId, privileged);
    if (!target) {
      throw new NotFoundError('Benutzerkonto nicht gefunden.');
    }

    if (
      actor.role !== 'SYSTEM_ADMIN' &&
      (target.role === 'ADMIN' || target.role === 'SYSTEM_ADMIN')
    ) {
      throw new ForbiddenError(
        'Nur ein Systemadministrator darf die E-Mail-Verifikation privilegierter Konten aendern.',
        'PRIVILEGED_TARGET',
      );
    }

    const alreadyVerified = target.emailVerified !== null;
    if (alreadyVerified) {
      return {
        id: target.id,
        email: target.email,
        emailVerified: target.emailVerified as Temporal.Instant,
        alreadyVerified: true,
      };
    }

    const now = Temporal.Now.instant();
    await tx.orm.public.User.where({ id: target.id }).update({
      emailVerified: now,
    });

    await tx.orm.public.AuditLog.create({
      userId: actor.id,
      action: 'EMAIL_MANUALLY_VERIFIED',
      details: JSON.stringify({
        targetUserId: target.id,
        actorRole: actor.role,
        targetRole: target.role,
        verifiedAt: now.toString(),
      }),
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
    });

    return {
      id: target.id,
      email: target.email,
      emailVerified: now,
      alreadyVerified: false,
    };
  });
}

export async function verifyUserEmailManually(input: {
  actorId: string;
  targetUserId?: string;
  userId?: string;
  ipAddress?: string;
  userAgent?: string;
}): Promise<{
  id: string;
  email: string;
  emailVerified: Temporal.Instant;
  alreadyVerified: boolean;
}> {
  try {
    return await verifyUserEmailManuallyInternal(input);
  } catch (error) {
    if (error instanceof ForbiddenError) {
      await recordPrivilegedActionDenied({
        actorId: input.actorId,
        action: 'EMAIL_VERIFICATION_DENIED',
        resourceType: 'user_email_verification',
        requestedAction: 'verify_user_email_manually',
        reason: error.code,
        targetId: (input.targetUserId ?? input.userId ?? '').trim() || undefined,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      });
    }
    throw error;
  }
}

// Aliases for compatibility with differently named callers/tests.
export const manuallyVerifyEmail = verifyUserEmailManually;
export const manuallyVerifyUserEmail = verifyUserEmailManually;
export const markEmailVerified = verifyUserEmailManually;
export const markUserEmailVerified = verifyUserEmailManually;
export const verifyEmailManually = verifyUserEmailManually;
export const adminVerifyEmail = verifyUserEmailManually;
export const adminVerifyUserEmail = verifyUserEmailManually;
export const manualEmailVerification = verifyUserEmailManually;
