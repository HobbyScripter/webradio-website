/**
 * Notification channel registry (Phase 4).
 *
 * Phase 4 ships in-app deliveries. Email, desktop, Discord and push are
 * prepared behind the same interface: a future module registers an adapter
 * here and the central worker will dispatch queued deliveries with retry and
 * backoff. Unregistered / unavailable channels are recorded as SKIPPED and
 * are never treated as delivered.
 */
import type {
  NotificationCategory,
  NotificationChannel,
  NotificationPriority,
  NotificationTemplateKey,
} from './catalog';

export type RenderedNotification = {
  title: string;
  body: string;
  linkPath: string | null;
};

export type NotificationDeliveryPayload = {
  deliveryId: string;
  notificationId: string;
  userId: string;
  recipient: { email: string; name: string | null; locale: string };
  channel: NotificationChannel;
  category: NotificationCategory;
  priority: NotificationPriority;
  templateKey: NotificationTemplateKey;
  params: Record<string, string>;
  rendered: RenderedNotification;
  createdAt: string;
};

export type NotificationChannelResult =
  | { status: 'SENT' }
  | { status: 'RETRY'; errorCode: string }
  | { status: 'FAILED'; errorCode: string }
  | { status: 'SKIPPED'; errorCode: string };

export interface NotificationChannelAdapter {
  channel: NotificationChannel;
  /** False for prepared adapters that are not configured yet. */
  available: boolean;
  external: boolean;
  send(payload: NotificationDeliveryPayload): Promise<NotificationChannelResult>;
}

const unavailable = (channel: NotificationChannel): NotificationChannelAdapter => ({
  channel,
  available: false,
  external: true,
  async send() {
    return { status: 'SKIPPED', errorCode: 'CHANNEL_NOT_AVAILABLE' };
  },
});

const registry = new Map<NotificationChannel, NotificationChannelAdapter>();
const defaultAdapters: NotificationChannelAdapter[] = [
  {
    channel: 'IN_APP',
    available: true,
    external: false,
    async send() {
      return { status: 'SENT' };
    },
  },
  unavailable('EMAIL'),
  unavailable('DESKTOP'),
  unavailable('DISCORD'),
  unavailable('PUSH'),
];

for (const adapter of defaultAdapters) {
  registry.set(adapter.channel, adapter);
}

export function getNotificationChannelAdapter(
  channel: NotificationChannel,
): NotificationChannelAdapter | null {
  return registry.get(channel) ?? null;
}

export function isNotificationChannelAvailable(channel: NotificationChannel): boolean {
  return registry.get(channel)?.available === true;
}

/** Lists every known channel and its current availability for settings UI. */
export function listNotificationChannelAvailability(): {
  channel: NotificationChannel;
  available: boolean;
  external: boolean;
}[] {
  return (['IN_APP', 'EMAIL', 'DESKTOP', 'DISCORD', 'PUSH'] as const).map((channel) => {
    const adapter = registry.get(channel);
    return {
      channel,
      available: adapter?.available === true,
      external: adapter?.external ?? channel !== 'IN_APP',
    };
  });
}

/**
 * Register or replace an adapter. Used by future channel modules and by tests
 * to exercise retry/backoff with a failing provider without adding real
 * outbound traffic.
 */
export function registerNotificationChannel(adapter: NotificationChannelAdapter): void {
  registry.set(adapter.channel, adapter);
}

/** Restore built-in adapters (in-app available, external stubs unavailable). */
export function resetNotificationChannels(): void {
  registry.clear();
  for (const adapter of defaultAdapters) {
    registry.set(adapter.channel, adapter);
  }
}
