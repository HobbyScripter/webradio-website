/**
 * GET /api/account/notifications
 *
 * Lists only the signed-in user's notifications. The user id always comes from
 * the live database session; no caller-supplied user id is accepted.
 */
import { errorResponse, noStoreJson } from '@/lib/api-response';
import { requireUserSession } from '@/lib/server-auth';
import { listNotifications } from '@/lib/notifications/service';

export async function GET(request: Request) {
  try {
    const user = await requireUserSession();
    const url = new URL(request.url);
    const limitRaw = Number.parseInt(url.searchParams.get('limit') ?? '', 10);
    const result = await listNotifications({
      userId: user.id,
      locale: url.searchParams.get('locale') ?? undefined,
      category: url.searchParams.get('category'),
      status: url.searchParams.get('status'),
      cursor: url.searchParams.get('cursor'),
      limit: Number.isFinite(limitRaw) ? limitRaw : undefined,
    });

    return noStoreJson({
      notifications: result.items,
      nextCursor: result.nextCursor,
      unreadCount: result.unreadCount,
      total: result.total,
    });
  } catch (error) {
    return errorResponse('api:account:notifications:list', error);
  }
}
