import { requireUserSession } from '@/lib/server-auth';
import { enforceRateLimits } from '@/lib/rate-limit-http';
import { errorResponse, isSameOriginRequest, noStoreJson } from '@/lib/api-response';
import {
  listDesktopDevices,
  revokeAllDesktopDevices,
} from '@/lib/desktop/service';
import { desktopRequestMeta } from '@/lib/desktop/http';
import { MAX_ACTIVE_DEVICES } from '@/lib/desktop/limits';

export async function GET() {
  try {
    const user = await requireUserSession();
    const limited = await enforceRateLimits([
      { scope: 'desktopDevicesRead', identifier: user.id },
    ]);
    if (limited) {
      return limited;
    }
    const devices = await listDesktopDevices(user.id);
    return noStoreJson({ devices, maxActiveDevices: MAX_ACTIVE_DEVICES });
  } catch (error) {
    return errorResponse('api:account:desktop:devices:get', error);
  }
}

export async function DELETE(request: Request) {
  try {
    if (!isSameOriginRequest(request)) {
      return noStoreJson({ error: 'FORBIDDEN', message: 'Cross-origin request rejected.' }, 403);
    }
    const user = await requireUserSession();
    const limited = await enforceRateLimits([
      { scope: 'desktopDevicesWrite', identifier: user.id },
    ]);
    if (limited) {
      return limited;
    }
    const meta = desktopRequestMeta(request);
    const result = await revokeAllDesktopDevices({
      userId: user.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    return noStoreJson(result);
  } catch (error) {
    return errorResponse('api:account:desktop:devices:delete-all', error);
  }
}
