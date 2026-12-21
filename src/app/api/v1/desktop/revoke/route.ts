import { revokeDesktopTokenByValue } from '@/lib/desktop/service';
import { parseDesktopToken } from '@/lib/desktop/validation';
import {
  desktopErrorResponse,
  desktopJson,
  desktopRequestMeta,
  readBoundedText,
} from '@/lib/desktop/http';
import { consumeRateLimitSafely } from '@/lib/rate-limit';

export async function POST(request: Request) {
  try {
    const meta = desktopRequestMeta(request);
    let token: string | null = null;
    const contentType = (request.headers.get('content-type') ?? '').toLowerCase();

    const bounded = await readBoundedText(request, 16_384);
    if (!bounded.ok) {
      return desktopJson(
        {
          error: 'invalid_request',
          error_description: bounded.tooLarge
            ? 'Request body is too large.'
            : 'Request body could not be read.',
        },
        400,
      );
    }
    if (contentType.includes('application/json')) {
      let body: unknown;
      try {
        body = JSON.parse(bounded.text);
      } catch {
        return desktopJson({ error: 'invalid_request' }, 400);
      }
      if (body && typeof body === 'object' && !Array.isArray(body)) {
        const candidate = (body as Record<string, unknown>).token;
        if (typeof candidate === 'string') {
          token = candidate;
        }
      }
    } else {
      token = new URLSearchParams(bounded.text).get('token');
    }

    const parsed = token ? parseDesktopToken(token) : null;
    // Unauthenticated endpoint: key by IP first so rotating fake session ids
    // cannot bypass the rate limit.
    const identifier = meta.ipAddress ?? parsed?.sessionId ?? 'unknown';
    const decision = await consumeRateLimitSafely({
      scope: 'desktopRevoke',
      identifier,
    });
    if (!decision.allowed) {
      return desktopJson(
        { error: 'rate_limited', error_description: 'Too many requests.' },
        429,
        { 'Retry-After': String(decision.retryAfterSeconds) },
      );
    }

    if (token) {
      await revokeDesktopTokenByValue(token, meta);
    }

    // RFC 7009-style idempotent answer: never reveal whether a token existed.
    return desktopJson({ success: true });
  } catch (error) {
    return desktopErrorResponse('api:v1:desktop:revoke', error);
  }
}

export function GET() {
  return desktopJson(
    { error: 'invalid_request', error_description: 'Only POST is allowed.' },
    405,
    { Allow: 'POST' },
  );
}
