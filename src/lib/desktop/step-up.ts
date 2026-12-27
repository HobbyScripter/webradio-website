/**
 * Central step-up / MFA policy hook for desktop account linking.
 *
 * Phase 6 has no active MFA requirement, so the default policy returns
 * `required: false`. Phase 7 replaces `getDesktopMfaRequirement` with the real
 * MFA policy; consent approval, code exchange and refresh already call this
 * hook and return the stable `mfa_required` error when it demands a second
 * factor that the proof does not carry.
 */
import type { ReauthAuthLevel } from '@/lib/reauth';

export type DesktopMfaRequirement = {
  required: boolean;
  acceptedAuthLevels: readonly ReauthAuthLevel[];
};

const PHASE6_POLICY: DesktopMfaRequirement = {
  required: false,
  acceptedAuthLevels: ['password'],
};

export async function getDesktopMfaRequirement(userId: string): Promise<DesktopMfaRequirement> {
  void userId;
  return PHASE6_POLICY;
}

export async function evaluateDesktopStepUp(input: {
  userId: string;
  hasFreshReauth: boolean;
  authLevel?: ReauthAuthLevel;
}): Promise<
  | { ok: true; authLevel: ReauthAuthLevel }
  | { ok: false; code: 'reauth_required' | 'mfa_required' }
> {
  const policy = await getDesktopMfaRequirement(input.userId);
  const level = input.authLevel ?? 'password';

  if (policy.required) {
    if (!input.hasFreshReauth || !policy.acceptedAuthLevels.includes(level)) {
      return { ok: false, code: 'mfa_required' };
    }
    return { ok: true, authLevel: level };
  }

  if (!input.hasFreshReauth) {
    return { ok: false, code: 'reauth_required' };
  }
  if (!policy.acceptedAuthLevels.includes(level)) {
    return { ok: false, code: 'reauth_required' };
  }
  return { ok: true, authLevel: level };
}
