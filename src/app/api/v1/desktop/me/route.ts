import { getDesktopMe } from '@/lib/desktop/service';
import { parseDesktopToken } from '@/lib/desktop/validation';
import {
  desktopErrorResponse,
  desktopJson,
  desktopRequestMeta,
  getBearerToken,
} from '@/lib/desktop/http';
import { consumeRateLimitSafely } from '@/lib/rate-limit';

export async function GET(request: Request) {
  try {
    const token = getBearerToken(request);
    const meta = desktopRequestMeta(request);
    if (!token) {
      return desktopJson(
        { error: 'invalid_token', message: 'Bearer token required.' },
        401,
        { 'WWW-Authenticate': 'Bearer' },
      );
    }

    const parsed = parseDesktopToken(token);
    // Unauthenticated endpoint: key by IP first so rotating fake session ids
    // cannot bypass the rate limit or multiply database lookups.
    const identifier = meta.ipAddress ?? parsed?.sessionId ?? 'unknown';
    const decision = await consumeRateLimitSafely({
      scope: 'desktopMe',
      identifier,
    });
    if (!decision.allowed) {
      return desktopJson(
        { error: 'rate_limited', message: 'Zu viele Anfragen.' },
        429,
        { 'Retry-After': String(decision.retryAfterSeconds) },
      );
    }

    const profile = await getDesktopMe(token);
    return desktopJson(profile);
  } catch (error) {
    return desktopErrorResponse('api:v1:desktop:me', error);
  }
}
