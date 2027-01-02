/**
 * @jest-environment node
 *
 * Active web-session counting must ignore expired rows, which remain in the
 * Session table until revoked or cleaned up.
 */
import 'temporal-polyfill/global';
import * as dbModule from '@/lib/db';
import {
  countActiveWebSessions,
  countAllActiveWebSessions,
  isWebSessionActive,
  listActiveWebSessions,
} from '../account-sessions';

jest.mock('@/lib/db', () => {
  const state: { rows: Record<string, unknown>[] } = { rows: [] };
  return {
    __sessionState: state,
    db: {
      orm: {
        public: {
          Session: {
            all: async () => state.rows,
            where: () => ({
              all: async () => state.rows,
            }),
          },
        },
      },
    },
  };
});

const state = (
  dbModule as unknown as { __sessionState: { rows: Record<string, unknown>[] } }
).__sessionState;

const NOW = Temporal.Instant.from('2026-12-29T12:00:00Z');

function row(id: string, expiresAt: Temporal.Instant) {
  return {
    id,
    userId: 'user-1',
    expiresAt,
    createdAt: NOW.subtract({ hours: 1 }),
    ipAddress: null,
    userAgent: null,
  };
}

beforeEach(() => {
  state.rows = [];
});

describe('active web sessions', () => {
  it('treats a session as active only while it expires in the future', () => {
    expect(isWebSessionActive(row('future', NOW.add({ seconds: 1 })), NOW)).toBe(true);
    expect(isWebSessionActive(row('equal', NOW), NOW)).toBe(false);
    expect(isWebSessionActive(row('past', NOW.subtract({ seconds: 1 })), NOW)).toBe(false);
  });

  it('lists and counts only non-expired sessions', async () => {
    state.rows = [
      row('active-1', NOW.add({ hours: 1 })),
      row('expired-1', NOW.subtract({ minutes: 1 })),
      row('boundary', NOW),
      row('active-2', NOW.add({ hours: 48 })),
    ];

    const active = await listActiveWebSessions('user-1', NOW);
    expect(active.map((session) => session.id)).toEqual(['active-1', 'active-2']);
    await expect(countActiveWebSessions('user-1', NOW)).resolves.toBe(2);
  });

  it('returns zero when only expired sessions exist', async () => {
    state.rows = [row('expired', NOW.subtract({ hours: 24 }))];

    await expect(listActiveWebSessions('user-1', NOW)).resolves.toEqual([]);
    await expect(countActiveWebSessions('user-1', NOW)).resolves.toBe(0);
  });

  it('counts only non-expired sessions across all users for system-admin counters', async () => {
    state.rows = [
      row('active-1', NOW.add({ hours: 1 })),
      { ...row('active-other', NOW.add({ hours: 2 })), userId: 'user-2' },
      row('expired-1', NOW.subtract({ minutes: 1 })),
      row('boundary', NOW),
    ];

    await expect(countAllActiveWebSessions(NOW)).resolves.toBe(2);
  });
});
