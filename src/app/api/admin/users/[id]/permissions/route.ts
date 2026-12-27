/**
 * Per-user permission overrides.
 *
 * GET /api/admin/users/[id]/permissions – overrides and effective permissions
 *   (`users.view` or `roles.view`)
 * PUT /api/admin/users/[id]/permissions – set GRANT / DENY / NONE
 *   (`roles.assign` for GRANT, `roles.revoke` for DENY/NONE)
 *
 * The service re-checks permissions and protection rules inside a transaction
 * and writes exactly one audit entry per actual change.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import {
  requireAdminSession,
  requireAnyPermissionSession,
} from '@/lib/server-auth';
import {
  getEffectivePermissions,
  listUserPermissionOverrides,
  setUserPermissionOverride,
} from '@/lib/permission-service';
import { PERMISSION_KEYS } from '@/lib/permissions';
import type { Role } from '@/lib/validations';
import {
  errorResponse,
  isStrictSameOriginRequest,
  noStoreJson,
  readJsonObject,
} from '@/lib/api-response';
import { getClientIp } from '@/lib/rate-limit';
import { enforceRateLimits } from '@/lib/rate-limit-http';
import { readReauthTokenFromRequest } from '@/lib/reauth';

const putSchema = z.object({
  permissionKey: z.string().min(1),
  effect: z.enum(['GRANT', 'DENY', 'NONE']),
  reason: z.string().trim().min(3).max(500),
  expiresAt: z
    .string()
    .trim()
    .min(1)
    .refine((value) => Number.isFinite(new Date(value).getTime()), {
      message: 'Ungültiges Ablaufdatum.',
    })
    .nullable()
    .optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requireAnyPermissionSession(['users.view', 'roles.view']);
    const { id } = await context.params;
    const target = await db.orm.public.User.first({ id });
    if (!target) {
      return NextResponse.json(
        { error: 'NOT_FOUND', message: 'Benutzerkonto nicht gefunden.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const overrides = await listUserPermissionOverrides(target.id);
    const effectivePermissions =
      target.role === 'SYSTEM_ADMIN'
        ? [...PERMISSION_KEYS]
        : [...(await getEffectivePermissions({ id: target.id, role: target.role as Role }))];

    return noStoreJson({ overrides, effectivePermissions });
  } catch (error) {
    return errorResponse('api:admin:users:permissions:GET', error);
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    if (!isStrictSameOriginRequest(request)) {
      return NextResponse.json(
        { error: 'FORBIDDEN', message: 'Cross-origin request rejected.' },
        { status: 403 },
      );
    }

    const parsedBody = await readJsonObject(request);
    if (!parsedBody.ok) {
      return parsedBody.response;
    }
    const parsed = putSchema.safeParse(parsedBody.body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'VALIDATION_ERROR',
          message: 'Ungültige Eingabe.',
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 },
      );
    }

    const requiredPermission =
      parsed.data.effect === 'GRANT' ? 'roles.assign' : 'roles.revoke';
    const admin = await requireAdminSession(requiredPermission);

    const limited = await enforceRateLimits([
      { scope: 'adminUserWrite', identifier: admin.id },
    ]);
    if (limited) {
      return limited;
    }

    const { id } = await context.params;
    const expiresAt = parsed.data.expiresAt
      ? Temporal.Instant.from(new Date(parsed.data.expiresAt).toISOString())
      : null;

    const result = await setUserPermissionOverride({
      actorId: admin.id,
      targetUserId: id,
      permissionKey: parsed.data.permissionKey,
      effect: parsed.data.effect,
      reason: parsed.data.reason,
      expiresAt,
      reauth: { sessionId: admin.sessionId, token: readReauthTokenFromRequest(request) },
      ipAddress: getClientIp(request.headers) ?? null,
      userAgent: request.headers.get('user-agent') ?? null,
    });

    return noStoreJson(result);
  } catch (error) {
    return errorResponse('api:admin:users:permissions:PUT', error);
  }
}
