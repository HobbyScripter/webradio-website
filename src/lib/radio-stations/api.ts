/**
 * Shared helpers for the station-directory route handlers.
 *
 * Authorization is always resolved from the validated database session and the
 * role stored in PostgreSQL — never from a request header or body. A missing
 * session answers 401; an authenticated account without the required role
 * answers 403, so the two cases stay distinguishable for clients and tests.
 */
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { getServerAuthSession } from '@/lib/server-auth';
import { assertPermission } from '@/lib/permission-service';
import { isStrictSameOriginRequest } from '@/lib/api-response';
import type { PermissionKey } from '@/lib/permissions';
import { DataSourceError } from './datasource-service';
import { PartnerStatusError } from './partner-service';
import {
  StationForbiddenError,
  StationNotFoundError,
  StationValidationError,
} from './service';

export const NO_STORE = { 'Cache-Control': 'no-store' } as const;

export type AdminActor = { userId: string };

/**
 * Actor with the required granular permission, or a ready-made 401/403
 * response. Pass the `Request` for mutations: the strict same-origin check then
 * runs before the session/permission check.
 */
export async function requireAdminActor(
  permission: PermissionKey = 'radio_stations.view',
  request?: Request,
): Promise<AdminActor | NextResponse> {
  if (request && !isStrictSameOriginRequest(request)) {
    return NextResponse.json(
      { error: 'FORBIDDEN', message: 'Cross-origin request rejected.' },
      { status: 403, headers: NO_STORE },
    );
  }

  const session = await getServerAuthSession();

  if (!session?.user) {
    return NextResponse.json(
      { error: 'UNAUTHORIZED', message: 'Anmeldung erforderlich.' },
      { status: 401, headers: NO_STORE },
    );
  }

  try {
    await assertPermission(session.user, permission);
  } catch {
    return NextResponse.json(
      { error: 'FORBIDDEN', message: 'Keine Berechtigung für diese Aktion.' },
      { status: 403, headers: NO_STORE },
    );
  }

  return { userId: session.user.id };
}

export function isAdminActor(value: AdminActor | NextResponse): value is AdminActor {
  return !(value instanceof NextResponse);
}

/** Map a thrown service/schema error to a safe response. */
export function stationErrorResponse(scope: string, error: unknown): NextResponse {
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: 'VALIDATION_ERROR',
        message: 'Bitte prüfe die Angaben.',
        issues: error.issues.map((issue) => ({
          path: issue.path.map(String).join('.'),
          message: issue.message,
        })),
      },
      { status: 400, headers: NO_STORE },
    );
  }

  if (
    error instanceof StationValidationError ||
    error instanceof DataSourceError ||
    error instanceof PartnerStatusError
  ) {
    return NextResponse.json(
      { error: 'VALIDATION_ERROR', message: error.message },
      { status: 400, headers: NO_STORE },
    );
  }

  if (error instanceof StationNotFoundError) {
    return NextResponse.json(
      { error: 'NOT_FOUND', message: error.message },
      { status: 404, headers: NO_STORE },
    );
  }

  if (error instanceof StationForbiddenError) {
    return NextResponse.json(
      { error: 'FORBIDDEN', message: error.message },
      { status: 403, headers: NO_STORE },
    );
  }

  console.error(`[radio-stations] ${scope} failed`, error instanceof Error ? error.name : 'unknown');
  return NextResponse.json(
    { error: 'INTERNAL_ERROR', message: 'Die Aktion ist fehlgeschlagen.' },
    { status: 500, headers: NO_STORE },
  );
}
