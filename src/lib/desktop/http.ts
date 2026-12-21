import { NextResponse } from 'next/server';
import { AuthError, logServerError } from '@/lib/auth-service';
import { getClientIp } from '@/lib/rate-limit';
import { DesktopOAuthError } from '@/lib/desktop/service';
import { readBoundedText } from '@/lib/bounded-body';

export { readBoundedText } from '@/lib/bounded-body';
export type { BoundedTextResult } from '@/lib/bounded-body';

export const DESKTOP_NO_STORE_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
} as const;

export function desktopJson(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { ...DESKTOP_NO_STORE_HEADERS, ...extraHeaders },
  });
}

export function desktopErrorResponse(scope: string, error: unknown): NextResponse {
  if (error instanceof DesktopOAuthError) {
    return desktopJson(
      {
        error: error.error,
        error_description: 'Die Desktop-Anfrage wurde abgelehnt.',
        reason: error.reason,
      },
      error.status,
    );
  }
  if (error instanceof AuthError) {
    return desktopJson({ error: error.code, message: error.message }, error.statusCode);
  }
  logServerError(scope, error);
  return desktopJson(
    { error: 'INTERNAL_ERROR', message: 'Ein unerwarteter Fehler ist aufgetreten.' },
    500,
  );
}

export function desktopRequestMeta(request: Request): {
  ipAddress: string | null;
  userAgent: string | null;
} {
  const userAgent = request.headers.get('user-agent');
  return {
    ipAddress: getClientIp(request.headers),
    userAgent: userAgent ? userAgent.slice(0, 300) : null,
  };
}

export function getBearerToken(request: Request): string | null {
  const header = request.headers.get('authorization');
  if (!header) {
    return null;
  }
  const match = /^Bearer[ \t]+(\S+)$/i.exec(header.trim());
  if (!match) {
    return null;
  }
  const token = match[1].trim();
  return token.length > 0 && token.length <= 512 ? token : null;
}

export async function readOAuthForm(
  request: Request,
): Promise<{ ok: true; params: URLSearchParams } | { ok: false; response: NextResponse }> {
  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/x-www-form-urlencoded')) {
    return {
      ok: false,
      response: desktopJson(
        { error: 'invalid_request', error_description: 'Form encoding is required.' },
        400,
      ),
    };
  }
  const bounded = await readBoundedText(request, 16_384);
  if (!bounded.ok) {
    return {
      ok: false,
      response: desktopJson(
        {
          error: 'invalid_request',
          error_description: bounded.tooLarge
            ? 'Request body is too large.'
            : 'Request body could not be read.',
        },
        400,
      ),
    };
  }
  const body = bounded.text;
  const params = new URLSearchParams(body);
  const keys = new Set<string>();
  for (const key of params.keys()) {
    if (keys.has(key)) {
      return {
        ok: false,
        response: desktopJson(
          { error: 'invalid_request', error_description: 'Duplicate parameters are not allowed.' },
          400,
        ),
      };
    }
    keys.add(key);
  }
  return { ok: true, params };
}

export function oauthRateLimited(retryAfterSeconds: number): NextResponse {
  return desktopJson(
    { error: 'rate_limited', error_description: 'Too many requests.' },
    429,
    { 'Retry-After': String(Math.max(1, retryAfterSeconds)) },
  );
}
