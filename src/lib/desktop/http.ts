import { NextResponse } from 'next/server';
import { AuthError, logServerError } from '@/lib/auth-service';
import { getClientIp } from '@/lib/rate-limit';
import { DesktopOAuthError } from '@/lib/desktop/service';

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

export type BoundedTextResult =
  | { ok: true; text: string }
  | { ok: false; tooLarge: boolean };

/** Read a body with a hard byte cap, stopping before an oversized body is buffered. */
export async function readBoundedText(
  request: Request,
  maxBytes = 16_384,
): Promise<BoundedTextResult> {
  const declared = request.headers.get('content-length');
  if (declared !== null) {
    const length = Number(declared);
    if (!Number.isFinite(length) || length < 0) return { ok: false, tooLarge: false };
    if (length > maxBytes) return { ok: false, tooLarge: true };
  }
  if (!request.body) return { ok: true, text: '' };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        try { await reader.cancel(); } catch { /* body is discarded */ }
        return { ok: false, tooLarge: true };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, tooLarge: false };
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(merged) };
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
