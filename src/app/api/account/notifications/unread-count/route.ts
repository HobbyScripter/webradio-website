/** GET /api/account/notifications/unread-count — badge counter for the bell. */
import { errorResponse, noStoreJson } from '@/lib/api-response';
import { requireUserSession } from '@/lib/server-auth';
import { getUnreadNotificationCount } from '@/lib/notifications/service';

export async function GET() {
  try {
    const user = await requireUserSession();
    const unreadCount = await getUnreadNotificationCount(user.id);
    return noStoreJson({ unreadCount });
  } catch (error) {
    return errorResponse('api:account:notifications:unread', error);
  }
}
