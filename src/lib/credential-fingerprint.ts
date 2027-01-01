import crypto from 'crypto';

/**
 * Fingerprint of the credential state (current e-mail address and password
 * hash) that a successful password check or an authenticated account action
 * was based on. It is compared against the locked user row inside the same
 * write transaction, so a stale authentication decision can never overwrite a
 * concurrent e-mail or password change.
 */
export function credentialFingerprintFor(email: string, passwordHash: string): string {
  return crypto.createHash('sha256').update(`${email}\n${passwordHash}`).digest('hex');
}
