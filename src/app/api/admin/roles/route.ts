/**
 * GET /api/admin/roles  – permission catalog and role bundles (`roles.view`)
 * PATCH /api/admin/roles – change one permission in a role bundle (`roles.manage`)
 *
 * All protections (SYSTEM_ADMIN bundle immutable, protected permissions only
 * for SYSTEM_ADMIN, verified actor e-mail, reason, audit log) live in
 * `setRolePermission` and are re-checked inside its transaction.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAnyPermissionSession, requirePermissionSession } from '@/lib/server-auth';
import { getPermissionMatrix, setRolePermission } from '@/lib/permission-service';
import { PERMISSION_DEFINITIONS } from '@/lib/permissions';
import { errorResponse, isStrictSameOriginRequest, noStoreJson } from '@/lib/api-response';
import { readReauthTokenFromRequest } from '@/lib/reauth';
import { getClientIp } from '@/lib/rate-limit';
import { enforceRateLimits } from '@/lib/rate-limit-http';

const patchSchema = z.object({
  role: z.enum(['USER', 'DEVELOPER', 'ADMIN']),
  permissionKey: z.string().min(1),
  granted: z.boolean(),
  reason: z.string().trim().min(3).max(500),
});

export async function GET() {
  try {
    await requirePermissionSession('roles.view');
    const matrix = await getPermissionMatrix();
    return noStoreJson({ permissions: PERMISSION_DEFINITIONS, matrix });
  } catch (error) {
    return errorResponse('api:admin:roles:GET', error);
  }
}

export async function PATCH(request: Request) {
  try {
    if (!isStrictSameOriginRequest(request)) {
      return NextResponse.json(
        { error: 'FORBIDDEN', message: 'Cross-origin request rejected.' },
        { status: 403 },
      );
    }

    const admin = await requireAnyPermissionSession(['roles.manage', 'roles.assign', 'roles.revoke']);

    const limited = await enforceRateLimits([
      { scope: 'adminUserWrite', identifier: admin.id },
    ]);
    if (limited) {
      return limited;
    }

    const json: unknown = await request.json();
    const parsed = patchSchema.safeParse(json);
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

    const result = await setRolePermission({
      actorId: admin.id,
      role: parsed.data.role,
      permissionKey: parsed.data.permissionKey,
      granted: parsed.data.granted,
      reason: parsed.data.reason,
      reauth: { sessionId: admin.sessionId, token: readReauthTokenFromRequest(request) },
      ipAddress: getClientIp(request.headers) ?? null,
      userAgent: request.headers.get('user-agent') ?? null,
    });

    return noStoreJson(result);
  } catch (error) {
    return errorResponse('api:admin:roles:PATCH', error);
  }
}
