/**
 * Shared guards for admin JSON APIs.
 *
 * The Origin check runs before authorization, the session is resolved from the
 * database, and every mutation is rate limited per administrator account.
 */
import { NextResponse } from 'next/server';
import {
  requireAdminSession,
  requireAnyPermissionSession,
  requirePermissionSession,
  type ServerAuthUser,
} from './server-auth';
import { errorResponse, isStrictSameOriginRequest } from './api-response';
import { enforceRateLimits } from './rate-limit-http';
import type { RateLimitScope } from './rate-limit';
import type { PermissionKey } from './permissions';

export function forbiddenCrossOrigin(): NextResponse {
  return NextResponse.json(
    { error: 'FORBIDDEN', message: 'Cross-origin request rejected.' },
    { status: 403, headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function authorizeAdminMutation(
  request: Request,
  scope: RateLimitScope = 'contentWrite',
  permission?: PermissionKey,
): Promise<{ user: ServerAuthUser } | { response: NextResponse }> {
  if (!isStrictSameOriginRequest(request)) {
    return { response: forbiddenCrossOrigin() };
  }

  try {
    const user = await requireAdminSession(permission);
    const limited = await enforceRateLimits([{ scope, identifier: user.id }]);
    if (limited) {
      return { response: limited };
    }
    return { user };
  } catch (error) {
    return { response: errorResponse('api:admin:mutation', error) };
  }
}

/**
 * Same-origin, rate-limited mutation guard that only checks a granular
 * permission (no fixed ADMIN role). Used by news routes so editors with the
 * matching `news.*` permission can work through the API, while the service
 * still performs ownership and workflow checks.
 */
export async function authorizePermissionMutation(
  request: Request,
  scope: RateLimitScope,
  permission: PermissionKey,
): Promise<{ user: ServerAuthUser } | { response: NextResponse }> {
  return authorizeAnyPermissionMutation(request, scope, [permission]);
}

export async function authorizeAnyPermissionMutation(
  request: Request,
  scope: RateLimitScope,
  permissions: readonly PermissionKey[],
): Promise<{ user: ServerAuthUser } | { response: NextResponse }> {
  if (!isStrictSameOriginRequest(request)) {
    return { response: forbiddenCrossOrigin() };
  }

  try {
    const user = await requireAnyPermissionSession(permissions);
    const limited = await enforceRateLimits([{ scope, identifier: user.id }]);
    if (limited) {
      return { response: limited };
    }
    return { user };
  } catch (error) {
    return { response: errorResponse('api:admin:mutation', error) };
  }
}

export { requirePermissionSession };
