/**
 * @jest-environment node
 */
jest.mock('../auth-service', () => ({
  authenticateUser: jest.fn(),
  createDatabaseSession: jest.fn(),
  revokeDatabaseSessionById: jest.fn(),
  logServerError: jest.fn(),
}));

jest.mock('../reauth', () => ({
  clearReauthCookie: jest.fn(),
}));

import { authOptions } from '../auth';
import { logServerError, revokeDatabaseSessionById } from '../auth-service';
import { clearReauthCookie } from '../reauth';

const mockRevoke = jest.mocked(revokeDatabaseSessionById);
const mockLogError = jest.mocked(logServerError);
const mockClearReauth = jest.mocked(clearReauthCookie);
const signOut = authOptions.events?.signOut;

describe('NextAuth signOut event', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRevoke.mockResolvedValue(true);
    mockClearReauth.mockResolvedValue(undefined);
  });

  it('revokes the database session and clears the reauth cookie', async () => {
    await signOut?.({ token: { sessionId: 'session-1' } } as never);

    expect(mockRevoke).toHaveBeenCalledWith('session-1');
    expect(mockClearReauth).toHaveBeenCalledTimes(1);
    expect(mockLogError).not.toHaveBeenCalled();
  });

  it('still clears the reauth cookie when session revocation fails', async () => {
    mockRevoke.mockRejectedValue(new Error('database unavailable'));

    await signOut?.({ token: { sessionId: 'session-1' } } as never);

    expect(mockClearReauth).toHaveBeenCalledTimes(1);
    expect(mockLogError).toHaveBeenCalledWith('next-auth:signOut', expect.any(Error));
  });

  it('never blocks logout when the cookie store is unavailable', async () => {
    mockClearReauth.mockRejectedValue(new Error('no request context'));

    await expect(
      signOut?.({ token: { sessionId: 'session-1' } } as never),
    ).resolves.toBeUndefined();

    expect(mockLogError).toHaveBeenCalledWith('next-auth:signOut:reauth', expect.any(Error));
  });

  it('clears the reauth cookie even without a session token', async () => {
    await signOut?.({ session: undefined } as never);

    expect(mockRevoke).not.toHaveBeenCalled();
    expect(mockClearReauth).toHaveBeenCalledTimes(1);
  });
});
