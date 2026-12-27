/** POST /api/account/notifications/[id]/read — mark one own notification as read. */
import { errorResponse, isStrictSameOriginRequest, noStoreJson } from '@/lib/api-response';
import { requireUserSession } from '@/lib/server-auth';
import { enforceRateLimits } from '@/lib/rate-limit-http';
import { markNotificationRead } from '@/lib/notifications/service';

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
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
    const { id } = await context.params;
    const url = new URL(request.url);
    const notification = await markNotificationRead({
      userId: user.id,
      notificationId: id,
      locale: url.searchParams.get('locale') ?? undefined,
    });
    return noStoreJson({ notification });
  } catch (error) {
    return errorResponse('api:account:notifications:read', error);
  }
}
