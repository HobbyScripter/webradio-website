import { z } from 'zod';
import { requireUserSession } from '@/lib/server-auth';
import { enforceRateLimits } from '@/lib/rate-limit-http';
import { getClientIp } from '@/lib/rate-limit';
import { errorResponse, isStrictSameOriginRequest, noStoreJson, readBoundedJsonObject } from '@/lib/api-response';
import { getReauthVerification } from '@/lib/reauth';
import { decideDesktopAuthRequest } from '@/lib/desktop/service';
import { desktopRequestMeta } from '@/lib/desktop/http';

const authorizeDecisionSchema = z.object({
  requestId: z.string().min(1).max(80),
  state: z.string().min(1).max(512),
  decision: z.enum(['approve', 'deny']),
});

export async function POST(request: Request) {
  try {
    if (!isStrictSameOriginRequest(request)) {
      return noStoreJson({ error: 'FORBIDDEN', message: 'Cross-origin request rejected.' }, 403);
    }

    const user = await requireUserSession();
    const meta = desktopRequestMeta(request);
    const ip = getClientIp(request.headers);
    const checks = [
      { scope: 'desktopAuthorizeAccount' as const, identifier: user.id },
      { scope: 'desktopAuthorize' as const, identifier: ip ?? `user:${user.id}` },
    ];
    const limited = await enforceRateLimits(checks);
    if (limited) {
      return limited;
    }

    const body = await readBoundedJsonObject(request);
    if (!body.ok) {
      return body.response;
    }
    const parsed = authorizeDecisionSchema.safeParse(body.body);
    if (!parsed.success) {
      return noStoreJson(
        { error: 'VALIDATION_ERROR', message: 'Bitte prüfe die Anfrage.' },
        400,
      );
    }

    let hasFreshReauth = false;
    let authLevel: 'password' | 'mfa' | undefined;
    if (parsed.data.decision === 'approve') {
      const reauth = await getReauthVerification({
        sessionId: user.sessionId,
        userId: user.id,
      });
      hasFreshReauth = reauth.valid;
      authLevel = reauth.valid ? reauth.payload.lvl : undefined;

      // Failed reauth attempts are rejected without consuming the 3/hour link
      // budget; only a fresh confirmation proceeds to the link action.
      if (hasFreshReauth) {
        const linkLimit = await enforceRateLimits([
          { scope: 'desktopLink', identifier: user.id },
        ]);
        if (linkLimit) {
          return linkLimit;
        }
      }
    }

    const result = await decideDesktopAuthRequest({
      requestId: parsed.data.requestId,
      state: parsed.data.state,
      decision: parsed.data.decision,
      userId: user.id,
      webSessionId: user.sessionId,
      hasFreshReauth,
      authLevel,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return noStoreJson(result);
  } catch (error) {
    return errorResponse('api:account:desktop:authorize', error);
  }
}
