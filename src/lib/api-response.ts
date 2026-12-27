/**
 * Shared API error handling.
 *
 * Errors that are safe to show (AuthError and its subclasses) keep their code
 * and message. Everything else becomes a generic 500, so SQL, driver and
 * constraint details never reach the client. Only the error type and code are
 * logged.
 */
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { logServerError, toPublicError } from './auth-service';
import { RuleError } from './rule-error';

type JsonObjectResult =
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; response: NextResponse };

/** Parse a JSON object body, rejecting arrays, scalars and invalid JSON. */
export async function readJsonObject(request: Request): Promise<JsonObjectResult> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'INVALID_JSON', message: 'Ungültiger JSON-Inhalt.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      ),
    };
  }

  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'INVALID_BODY', message: 'Es wird ein JSON-Objekt erwartet.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      ),
    };
  }

  return { ok: true, body: body as Record<string, unknown> };
}

export function errorResponse(scope: string, error: unknown): NextResponse {
  // A schema rejection is a client error, not an internal one. The issues are
  // safe to return; they name fields and messages, never values.
  if (error instanceof ZodError) {
    logServerError(scope, error);
    return NextResponse.json(
      {
        error: 'VALIDATION_ERROR',
        message: 'Bitte prüfe die Angaben.',
        issues: error.issues.map((issue) => ({
          path: issue.path.map(String).join('.'),
          message: issue.message,
        })),
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  // A refused status transition or date order is the client's mistake, not a
  // server failure; its message is written for the operator and safe to show.
  if (error instanceof RuleError) {
    logServerError(scope, error);
    return NextResponse.json(
      { error: 'RULE_VIOLATION', message: error.message },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  logServerError(scope, error);

  const { status, body } = toPublicError(error);
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

/**
 * A response that must never be stored by a browser, proxy or CDN. Used for
 * authentication, session and other personalized endpoints.
 */
export function noStoreJson(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

/**
 * CSRF defense-in-depth for state-changing routes.
 *
 * The session cookie is SameSite=Lax, which already blocks cross-site POSTs in
 * current browsers. This additional check rejects a browser request whose
 * Origin does not match the app host (or NEXTAUTH_URL). Non-browser clients
 * such as curl send no Origin and are unaffected.
 */
export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) {
    return true;
  }

  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    return false;
  }

  const host = request.headers.get('host');
  if (host && originUrl.host === host) {
    return true;
  }

  const configured = process.env['NEXTAUTH_URL'];
  if (configured) {
    try {
      return new URL(configured).origin === originUrl.origin;
    } catch {
      return false;
    }
  }

  return false;
}

/**
 * Strict CSRF origin check for cookie-authenticated admin/developer mutations.
 *
 * Unlike `isSameOriginRequest` (kept unchanged for existing public/account
 * routes), this check:
 *   - rejects a missing, malformed, opaque (`null`) or path-bearing Origin,
 *   - prefers the configured `NEXTAUTH_URL` origin as the only trusted origin,
 *   - falls back to the request `Host` only outside production and only for a
 *     loopback Host that exactly matches the Origin host (no wildcard, no
 *     `X-Forwarded-Host`, no `Sec-Fetch-Site` replacement check).
 *
 * There is no fallback when the Origin is missing: a caller without a trusted
 * Origin gets 403 before authorization or any service call.
 */
export function isStrictSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) {
    return false;
  }

  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    return false;
  }

  if (originUrl.protocol !== 'http:' && originUrl.protocol !== 'https:') {
    return false;
  }
  if (originUrl.username || originUrl.password) {
    return false;
  }
  if (originUrl.pathname !== '/' || originUrl.search !== '' || originUrl.hash !== '') {
    return false;
  }

  const configured = process.env['NEXTAUTH_URL']?.trim();
  if (configured) {
    try {
      return new URL(configured).origin === originUrl.origin;
    } catch {
      return false;
    }
  }

  // Without NEXTAUTH_URL a production deployment fails closed. Outside
  // production (local development, tests) only a loopback Host that matches the
  // Origin host is accepted. X-Forwarded-Host is never consulted.
  if (process.env['NODE_ENV'] === 'production') {
    return false;
  }

  const host = request.headers.get('host')?.trim().toLowerCase() ?? '';
  if (!host) {
    return false;
  }
  const hostname = originUrl.hostname.toLowerCase();
  const isLoopback =
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname === '[::1]';
  if (!isLoopback) {
    return false;
  }
  return originUrl.host.toLowerCase() === host;
}

/** Standard 403 response for a rejected cross-origin mutation. */
export function strictOriginErrorResponse(): NextResponse {
  return noStoreJson(
    { error: 'FORBIDDEN', message: 'Cross-origin request rejected.' },
    403,
  );
}
