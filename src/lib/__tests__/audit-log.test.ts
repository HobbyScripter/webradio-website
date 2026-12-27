/**
 * @jest-environment node
 */
const mockCreate = jest.fn();

jest.mock('@/lib/db', () => ({
  db: {
    orm: {
      public: {
        AuditLog: { create: (...args: unknown[]) => mockCreate(...args) },
      },
    },
  },
}));

import { recordAuditEvent, recordPrivilegedActionDenied } from '../audit-log';

beforeEach(() => {
  mockCreate.mockReset();
  mockCreate.mockResolvedValue(undefined);
});

describe('recordPrivilegedActionDenied', () => {
  it('keeps fixed fields authoritative when extra tries to overwrite them', async () => {
    await recordPrivilegedActionDenied({
      actorId: 'actor-1',
      action: 'ROLE_ACCESS_DENIED',
      resourceType: 'dashboard',
      requestedAction: 'dashboard:admin',
      reason: 'role_not_allowed',
      extra: {
        result: 'allowed',
        reason: 'spoofed',
        resourceType: 'other',
        actorRole: 'USER',
      },
    });

    expect(mockCreate).toHaveBeenCalledTimes(1);
    const row = mockCreate.mock.calls[0][0] as { details: string; action: string; userId: string };
    expect(row.action).toBe('ROLE_ACCESS_DENIED');
    expect(row.userId).toBe('actor-1');
    const details = JSON.parse(row.details);
    expect(details.result).toBe('denied');
    expect(details.reason).toBe('role_not_allowed');
    expect(details.resourceType).toBe('dashboard');
    expect(details.requestedAction).toBe('dashboard:admin');
    expect(details.actorRole).toBe('USER');
  });

  it('swallows persistence failures without throwing', async () => {
    mockCreate.mockRejectedValue(new Error('db down'));
    await expect(
      recordAuditEvent({ actorId: 'actor-2', action: 'ROLE_ACCESS_DENIED' }),
    ).resolves.toBeUndefined();
  });

  it('omits undefined detail values', async () => {
    await recordAuditEvent({
      actorId: null,
      action: 'TEST',
      details: { present: 'yes', missing: undefined },
    });
    const row = mockCreate.mock.calls[0][0] as { details: string };
    expect(JSON.parse(row.details)).toEqual({ present: 'yes' });
  });
});
