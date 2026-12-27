/**
 * Append-only security audit events.
 *
 * This helper writes only structured, non-sensitive metadata for rejected
 * privileged actions: actor id (when available), action name, resource type,
 * result and a stable reason code. It never stores request bodies, passwords,
 * tokens, cookies, raw user input or free-text reasons.
 *
 * Failures to write an audit row are swallowed so they can never weaken or
 * change the authorization decision itself. The existing AuditLog table has no
 * update/delete endpoint in the application; database-level immutability is a
 * separate migration/DB-role concern and remains documented as open work.
 */
import { db } from './db';

type AuditDetailValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | readonly string[];

export type AuditDetails = Record<string, AuditDetailValue>;

export type AuditEventInput = {
  actorId?: string | null;
  action: string;
  details?: AuditDetails | null;
  ipAddress?: string | null;
  userAgent?: string | null;
};

export type PrivilegedActionDeniedInput = {
  actorId?: string | null;
  action: string;
  resourceType: string;
  requestedAction: string;
  reason: string;
  targetId?: string | null;
  targetRole?: string | null;
  permissionKey?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  extra?: AuditDetails;
};

function compactDetails(details: AuditDetails): AuditDetails {
  const result: AuditDetails = {};
  for (const [key, value] of Object.entries(details)) {
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result;
}

/** Persist one audit row. Never throws, so callers keep their control flow. */
export async function recordAuditEvent(input: AuditEventInput): Promise<void> {
  try {
    await db.orm.public.AuditLog.create({
      userId: input.actorId ?? null,
      action: input.action,
      details: input.details ? JSON.stringify(compactDetails(input.details)) : null,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
    });
  } catch {
    // Audit persistence is best-effort for denied requests; the denial itself
    // still stands and no internal error details are exposed.
  }
}

/** Persist a rejected privileged action with a stable, secret-free schema. */
export async function recordPrivilegedActionDenied(
  input: PrivilegedActionDeniedInput,
): Promise<void> {
  // Extra metadata is untrusted input for the schema: spread it first so it
  // can never overwrite the fixed result/reason/resource fields.
  const details: AuditDetails = {
    ...(input.extra ?? {}),
    resourceType: input.resourceType,
    requestedAction: input.requestedAction,
    result: 'denied',
    reason: input.reason,
    targetId: input.targetId ?? undefined,
    targetRole: input.targetRole ?? undefined,
    permissionKey: input.permissionKey ?? undefined,
  };

  await recordAuditEvent({
    actorId: input.actorId,
    action: input.action,
    details,
    ipAddress: input.ipAddress,
    userAgent: input.userAgent,
  });
}
