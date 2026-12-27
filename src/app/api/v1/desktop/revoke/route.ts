import { revokeDesktopTokenByValue } from '@/lib/desktop/service';
import { parseDesktopToken } from '@/lib/desktop/validation';
import { desktopErrorResponse, desktopJson, desktopRequestMeta } from '@/lib/desktop/http';
import { consumeRateLimitSafely } from '@/lib/rate-limit';

export async function POST(request: Request) {
  try {
    const meta = desktopRequestMeta(request);
    let token: string | null = null;
    const contentType = (request.headers.get('content-type') ?? '').toLowerCase();

    if (contentType.includes('application/json')) {
      let body: unknown;
      try {
        body = await request.json();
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
      const text = await request.text();
      if (text.length <= 16_384) {
        token = new URLSearchParams(text).get('token');
      }
    }

    const parsed = token ? parseDesktopToken(token) : null;
    const identifier = parsed?.sessionId ?? meta.ipAddress ?? 'unknown';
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
