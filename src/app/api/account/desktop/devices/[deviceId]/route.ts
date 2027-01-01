import { requireUserSession } from '@/lib/server-auth';
import { enforceRateLimits } from '@/lib/rate-limit-http';
import { errorResponse, isStrictSameOriginRequest, noStoreJson } from '@/lib/api-response';
import { revokeDesktopDevice } from '@/lib/desktop/service';
import { desktopRequestMeta } from '@/lib/desktop/http';

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ deviceId: string }> },
) {
  try {
    if (!isStrictSameOriginRequest(request)) {
      return noStoreJson({ error: 'FORBIDDEN', message: 'Cross-origin request rejected.' }, 403);
    }
    const user = await requireUserSession();
    const limited = await enforceRateLimits([
      { scope: 'desktopDevicesWrite', identifier: user.id },
    ]);
    if (limited) {
      return limited;
    }
    const { deviceId } = await params;
    if (!deviceId || deviceId.length > 80) {
      return noStoreJson({ error: 'not_found', message: 'Gerät nicht gefunden.' }, 404);
    }
    const meta = desktopRequestMeta(request);
    const result = await revokeDesktopDevice({
      userId: user.id,
      deviceId,
      webSession: { userId: user.id, sessionId: user.sessionId },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    return noStoreJson(result);
  } catch (error) {
    return errorResponse('api:account:desktop:devices:delete', error);
  }
}
