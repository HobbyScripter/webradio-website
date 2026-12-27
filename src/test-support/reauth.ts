/**
 * Integration-test helper: creates a real database session for the given user
 * and a matching reauthentication proof bound to that session's token hash.
 * The proof passes the same verification path as a browser-issued reauth cookie.
 */
import { createDatabaseSession, hashSessionToken } from '../lib/auth-service';
import {
  computeReauthSessionBinding,
  createReauthToken,
  type ReauthProof,
} from '../lib/reauth';

export type TestReauth = {
  sessionId: string;
  token: string;
  proof: ReauthProof;
  sessionToken: string;
};

export async function createTestReauthProof(userId: string): Promise<TestReauth> {
  const session = await createDatabaseSession(userId);
  const sessionBinding = computeReauthSessionBinding(hashSessionToken(session.token));
  const reauth = createReauthToken({
    sessionId: session.id,
    userId,
    sessionBinding,
  });
  return {
    sessionId: session.id,
    token: reauth.token,
    proof: { sessionId: session.id, token: reauth.token },
    sessionToken: session.token,
  };
}
