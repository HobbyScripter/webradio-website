/** POST /api/account/notifications/read-all — mark every active entry as read. */
import { errorResponse, isStrictSameOriginRequest, noStoreJson } from '@/lib/api-response';
import { requireUserSession } from '@/lib/server-auth';
import { enforceRateLimits } from '@/lib/rate-limit-http';
import { markAllNotificationsRead } from '@/lib/notifications/service';

export async function POST(request: Request) {
  try {
    if (!isStrictSameOriginRequest(request)) {
      return noStoreJson({ error: 'FORBIDDEN', message: 'Cross-origin request rejected.' }, 403);
    }
    const user = await requireUserSession();
    const limited = await enforceRateLimits([
      { scope: 'notificationRead', identifier: user.id },
    ]);
    if (limited) {
      return limited;
    }
    const result = await markAllNotificationsRead({ userId: user.id });
    return noStoreJson({ updated: result.updated });
  } catch (error) {
    return errorResponse('api:account:notifications:read-all', error);
  }
}
