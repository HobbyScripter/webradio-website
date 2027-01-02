import { z } from 'zod';
import { requireUserSession } from '@/lib/server-auth';
import { enforceRateLimits } from '@/lib/rate-limit-http';
import { getClientIp } from '@/lib/rate-limit';
import { errorResponse, isStrictSameOriginRequest, noStoreJson, readBoundedJsonObject } from '@/lib/api-response';
import { getReauthTokenFromCookies, getReauthVerification } from '@/lib/reauth';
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

    let reauthProof: { sessionId: string; token: string | null } | null = null;
    if (parsed.data.decision === 'approve') {
      const reauth = await getReauthVerification({
        sessionId: user.sessionId,
        userId: user.id,
      });

      // Failed reauth attempts are rejected without consuming the 3/hour link
      // budget; only a fresh confirmation proceeds to the link action. The
      // service re-verifies the raw proof inside its transaction.
      if (reauth.valid) {
        const linkLimit = await enforceRateLimits([
          { scope: 'desktopLink', identifier: user.id },
        ]);
        if (linkLimit) {
          return linkLimit;
        }
      }
      reauthProof = {
        sessionId: user.sessionId,
        token: await getReauthTokenFromCookies(),
      };
    }

    const result = await decideDesktopAuthRequest({
      requestId: parsed.data.requestId,
      state: parsed.data.state,
      decision: parsed.data.decision,
      userId: user.id,
      webSessionId: user.sessionId,
      reauth: reauthProof,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return noStoreJson(result);
  } catch (error) {
    return errorResponse('api:account:desktop:authorize', error);
  }
}
