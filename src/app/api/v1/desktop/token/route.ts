import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_ABSOLUTE_DAYS,
  REFRESH_IDLE_DAYS,
  isAllowedDesktopScope,
  parseDesktopToken,
  sanitizeAppVersion,
  sanitizeClientId,
} from '@/lib/desktop/validation';
import {
  DesktopOAuthError,
  exchangeDesktopAuthorizationCode,
  rotateDesktopRefreshToken,
} from '@/lib/desktop/service';
import {
  desktopErrorResponse,
  desktopJson,
  desktopRequestMeta,
  oauthRateLimited,
  readOAuthForm,
} from '@/lib/desktop/http';
import { consumeRateLimitSafely } from '@/lib/rate-limit';

function tokensResponse(result: {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAt: Temporal.Instant;
  idleExpiresAt: Temporal.Instant;
  absoluteExpiresAt: Temporal.Instant;
  deviceId?: string;
  scope?: string;
}) {
  return desktopJson({
    access_token: result.accessToken,
    token_type: 'Bearer',
    expires_in: ACCESS_TOKEN_TTL_SECONDS,
    access_expires_at: result.accessTokenExpiresAt.toString(),
    refresh_token: result.refreshToken,
    refresh_idle_expires_in: REFRESH_IDLE_DAYS * 24 * 60 * 60,
    refresh_idle_expires_at: result.idleExpiresAt.toString(),
    refresh_absolute_expires_in: REFRESH_ABSOLUTE_DAYS * 24 * 60 * 60,
    refresh_absolute_expires_at: result.absoluteExpiresAt.toString(),
    scope: result.scope ?? 'account:read',
    ...(result.deviceId ? { device_id: result.deviceId } : {}),
  });
}

export async function POST(request: Request) {
  try {
    const form = await readOAuthForm(request);
    if (!form.ok) {
      return form.response;
    }
    const params = form.params;
    const grantType = params.get('grant_type');
    const clientId = sanitizeClientId(params.get('client_id'));
    const meta = desktopRequestMeta(request);
    const appVersion = sanitizeAppVersion(request.headers.get('x-webradio-app-version'));

    const rateChecks: Array<{ scope: 'desktopToken' | 'desktopTokenClient' | 'desktopRefresh'; identifier: string }> = [];
    if (meta.ipAddress) {
      rateChecks.push({ scope: 'desktopToken', identifier: meta.ipAddress });
    }
    if (clientId) {
      rateChecks.push({
        scope: 'desktopTokenClient',
        identifier: `${clientId}:${meta.ipAddress ?? 'unknown-ip'}`,
      });
    }
    if (grantType === 'refresh_token') {
      const parsedRefresh = parseDesktopToken(params.get('refresh_token') ?? '');
      if (parsedRefresh?.kind === 'refresh') {
        rateChecks.push({ scope: 'desktopRefresh', identifier: parsedRefresh.sessionId });
      }
    }
    const decisions = await Promise.all(
      rateChecks.map((check) => consumeRateLimitSafely(check)),
    );
    const denied = decisions.filter((decision) => !decision.allowed);
    if (denied.length > 0) {
      const retryAfter = Math.max(...denied.map((decision) => decision.retryAfterSeconds));
      return oauthRateLimited(retryAfter);
    }

    if (!clientId) {
      throw new DesktopOAuthError('invalid_client', 'invalid_client', 401);
    }

    if (grantType === 'authorization_code') {
      const code = params.get('code');
      const redirectUri = params.get('redirect_uri');
      const codeVerifier = params.get('code_verifier');
      if (!code || !redirectUri || !codeVerifier) {
        throw new DesktopOAuthError('invalid_request', 'missing_parameter', 400);
      }
      const result = await exchangeDesktopAuthorizationCode({
        code,
        clientId,
        redirectUri,
        codeVerifier,
        appVersion,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      return tokensResponse(result);
    }

    if (grantType === 'refresh_token') {
      const refreshToken = params.get('refresh_token');
      if (!refreshToken) {
        throw new DesktopOAuthError('invalid_request', 'missing_parameter', 400);
      }
      const requestedScope = params.get('scope');
      if (requestedScope !== null && !isAllowedDesktopScope(requestedScope)) {
        throw new DesktopOAuthError('invalid_scope', 'invalid_scope', 400);
      }
      const result = await rotateDesktopRefreshToken({
        refreshToken,
        clientId,
        appVersion,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      return tokensResponse(result);
    }

    throw new DesktopOAuthError('unsupported_grant_type', 'unsupported_grant_type', 400);
  } catch (error) {
    return desktopErrorResponse('api:v1:desktop:token', error);
  }
}

export function GET() {
  return desktopJson(
    { error: 'invalid_request', error_description: 'Only POST is allowed.' },
    405,
    { Allow: 'POST' },
  );
}
