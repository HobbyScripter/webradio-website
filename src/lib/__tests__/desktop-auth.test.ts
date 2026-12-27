/**
 * @jest-environment node
 */
import {
  buildLoopbackCallbackUrl,
  computePkceChallenge,
  constantTimeHexEqual,
  generateAuthorizationCode,
  generateDesktopToken,
  hashDesktopToken,
  isAllowedDesktopScope,
  isValidAuthorizationCode,
  isValidLoopbackRedirectUri,
  isVersionOlderThan,
  parseDesktopToken,
  sanitizeAppVersion,
  sanitizeDeviceName,
  sanitizePlatform,
  sha256Hex,
  validateAuthorizeQuery,
  verifyPkceS256,
} from '../desktop/validation';
import {
  createReauthToken,
  verifyReauthToken,
} from '../reauth';

describe('desktop PKCE and validation helpers', () => {
  it('computes the RFC 7636 S256 test vector and verifies it', () => {
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    expect(computePkceChallenge(verifier)).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
    expect(verifyPkceS256(verifier, 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')).toBe(true);
    expect(verifyPkceS256(verifier, 'A'.repeat(43))).toBe(false);
    expect(verifyPkceS256('short', 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')).toBe(false);
  });

  it('accepts only exact loopback 127.0.0.1 /callback redirect URIs', () => {
    expect(isValidLoopbackRedirectUri('http://127.0.0.1:51234/callback')).toBe(true);
    expect(isValidLoopbackRedirectUri('http://127.0.0.1:65535/callback')).toBe(true);
    for (const invalid of [
      'http://localhost:51234/callback',
      'http://127.0.0.2:51234/callback',
      'https://127.0.0.1:51234/callback',
      'http://127.0.0.1/callback',
      'http://127.0.0.1:0/callback',
      'http://127.0.0.1:70000/callback',
      'http://127.0.0.1:51234/callback/',
      'http://127.0.0.1:51234/other',
      'http://127.0.0.1:51234/callback?next=x',
      'http://127.0.0.1:51234/callback#frag',
      'http://user:pass@127.0.0.1:51234/callback',
      'javascript:alert(1)',
    ]) {
      expect(isValidLoopbackRedirectUri(invalid)).toBe(false);
    }
  });

  it('validates and normalizes authorization query parameters', () => {
    const state = 's'.repeat(32);
    const challenge = 'A'.repeat(43);
    const valid = validateAuthorizeQuery({
      client_id: 'webradio-desktop',
      response_type: 'code',
      redirect_uri: 'http://127.0.0.1:50123/callback',
      scope: 'account:read',
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      device_name: '  Mein <PC>\u0000  \n',
      platform: 'win32',
      app_version: '1.0.8-rc.1',
    });
    expect(valid).toEqual({
      ok: true,
      clientId: 'webradio-desktop',
      redirectUri: 'http://127.0.0.1:50123/callback',
      scope: 'account:read',
      state,
      codeChallenge: challenge,
      deviceName: 'Mein PC',
      platform: 'win32',
      appVersion: '1.0.8-rc.1',
    });

    expect(validateAuthorizeQuery({
      ...{
        client_id: 'webradio-desktop',
        response_type: 'code',
        redirect_uri: 'http://127.0.0.1:50123/callback',
        scope: 'account:read admin',
        state,
        code_challenge: challenge,
        code_challenge_method: 'S256',
      },
    })).toMatchObject({ ok: false, code: 'invalid_scope' });

    expect(validateAuthorizeQuery({
      client_id: 'webradio-desktop',
      response_type: 'code',
      redirect_uri: 'http://evil.test/callback',
      scope: 'account:read',
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
    })).toMatchObject({ ok: false, code: 'invalid_redirect_uri' });

    expect(validateAuthorizeQuery({
      client_id: 'webradio-desktop',
      response_type: 'code',
      redirect_uri: 'http://127.0.0.1:50123/callback',
      scope: 'account:read',
      state: 'too-short',
      code_challenge: challenge,
      code_challenge_method: 'S256',
    })).toMatchObject({ ok: false, code: 'invalid_state' });

    expect(validateAuthorizeQuery({
      client_id: 'webradio-desktop',
      response_type: 'code',
      redirect_uri: 'http://127.0.0.1:50123/callback',
      scope: 'account:read',
      state,
      code_challenge: challenge,
      code_challenge_method: 'plain',
    })).toMatchObject({ ok: false, code: 'invalid_request' });

    expect(
      validateAuthorizeQuery({
        client_id: ['webradio-desktop', 'other'],
        response_type: 'code',
        redirect_uri: 'http://127.0.0.1:50123/callback',
        scope: 'account:read',
        state,
        code_challenge: challenge,
        code_challenge_method: 'S256',
      }).ok,
    ).toBe(false);
  });

  it('sanitizes untrusted display metadata and validates scope', () => {
    expect(sanitizeDeviceName(null)).toBe('WebRadio Desktop');
    expect(sanitizeDeviceName('<script>\n')).toBe('script');
    expect(sanitizeDeviceName('x'.repeat(100)).length).toBe(64);
    expect(sanitizePlatform('LINUX')).toBe('linux');
    expect(sanitizePlatform('freebsd')).toBeNull();
    expect(sanitizeAppVersion('1.2.3-beta+1')).toBe('1.2.3-beta+1');
    expect(sanitizeAppVersion('bad version <x>')).toBeNull();
    expect(isAllowedDesktopScope('account:read')).toBe(true);
    expect(isAllowedDesktopScope('account:read admin:write')).toBe(false);
    expect(isVersionOlderThan('1.0.7', '1.0.8')).toBe(true);
    expect(isVersionOlderThan('1.0.8', '1.0.8')).toBe(false);
    expect(isVersionOlderThan(null, '1.0.8')).toBe(true);
    expect(isVersionOlderThan('not-a-version', '1.0.8')).toBe(true);
    expect(isVersionOlderThan(null, null)).toBe(false);
  });

  it('creates opaque tokens with session prefix and only compares hashes', () => {
    const access = generateDesktopToken('access', 'session-1');
    const refresh = generateDesktopToken('refresh', 'session-1');
    expect(access.raw.startsWith('wbr_da_session-1.')).toBe(true);
    expect(refresh.raw.startsWith('wbr_dr_session-1.')).toBe(true);
    expect(parseDesktopToken(access.raw)).toMatchObject({
      kind: 'access',
      sessionId: 'session-1',
    });
    expect(parseDesktopToken(refresh.raw)).toMatchObject({
      kind: 'refresh',
      sessionId: 'session-1',
    });
    expect(hashDesktopToken(access.raw)).toBe(sha256Hex(access.raw));
    expect(access.hash).not.toBe(access.raw);
    expect(parseDesktopToken(`${access.raw}x`)).toBeNull();
    expect(parseDesktopToken('wbr_da_bad.token')).toBeNull();
    expect(constantTimeHexEqual(access.hash, hashDesktopToken(access.raw))).toBe(true);
    expect(constantTimeHexEqual(access.hash, refresh.hash)).toBe(false);

    const code = generateAuthorizationCode();
    expect(isValidAuthorizationCode(code)).toBe(true);
    expect(isValidAuthorizationCode('wbr_ac_short')).toBe(false);
    expect(isValidAuthorizationCode('not-a-code')).toBe(false);
  });

  it('builds only loopback callback URLs and never accepts other hosts', () => {
    const url = buildLoopbackCallbackUrl('http://127.0.0.1:41234/callback', {
      code: 'wbr_ac_test',
      state: 'state-value',
    });
    expect(url).toBe(
      'http://127.0.0.1:41234/callback?code=wbr_ac_test&state=state-value',
    );
    const denied = buildLoopbackCallbackUrl('http://127.0.0.1:41234/callback', {
      error: 'access_denied',
      state: 'state-value',
    });
    expect(denied).toContain('error=access_denied');
    expect(denied).toContain('state=state-value');
    expect(() =>
      buildLoopbackCallbackUrl('https://evil.test/callback', { state: 'x' }),
    ).toThrow();
  });
});

describe('reusable reauthentication proof', () => {
  const expected = {
    sessionId: 'session-1',
    userId: 'user-1',
    sessionBinding: 'session-binding-1',
  };

  it('verifies a fresh proof bound to the current session and user', () => {
    const nowMs = 1_800_000_000_000;
    const { token } = createReauthToken(expected, { nowMs, secret: 'test-secret' });
    const result = verifyReauthToken(token, expected, { nowMs, secret: 'test-secret' });
    expect(result.valid).toBe(true);
    if (result.valid) {
              expect(result.payload.lvl).toBe('password');
      expect(result.payload.sid).toBe('session-1');
      expect(result.payload.sb).toBe('session-binding-1');
    }
  });

  it('rejects expired, tampered and session-bound proofs', () => {
    const nowMs = 1_800_000_000_000;
    const { token } = createReauthToken(expected, {
      nowMs,
      secret: 'test-secret',
      ttlSeconds: 600,
    });
    expect(
      verifyReauthToken(token, expected, {
        nowMs: nowMs + 601_000,
        secret: 'test-secret',
      }),
    ).toMatchObject({ valid: false, reason: 'expired' });

    const parts = token.split('.');
    const tampered = `${parts[0]}.${parts[1]}.${parts[2].slice(0, -2)}AA`;
    expect(
      verifyReauthToken(tampered, expected, { nowMs, secret: 'test-secret' }),
    ).toMatchObject({ valid: false, reason: 'bad_signature' });

    expect(
      verifyReauthToken(token, { ...expected, sessionId: 'other-session' }, {
        nowMs,
        secret: 'test-secret',
      }),
    ).toMatchObject({ valid: false, reason: 'session_mismatch' });

    expect(
      verifyReauthToken(token, { ...expected, sessionBinding: 'rotated-binding' }, {
        nowMs,
        secret: 'test-secret',
      }),
    ).toMatchObject({ valid: false, reason: 'session_binding_mismatch' });

    expect(
      verifyReauthToken(token, expected, {
        nowMs,
        secret: 'wrong-secret',
      }),
    ).toMatchObject({ valid: false, reason: 'bad_signature' });

    expect(
      verifyReauthToken(
        token.replace(/^v2\./, 'v1.'),
        expected,
        { nowMs, secret: 'test-secret' },
      ),
    ).toMatchObject({ valid: false, reason: 'malformed' });
  });

  it('enforces the requested auth level for future MFA step-up', () => {
    const nowMs = 1_800_000_000_000;
    const { token } = createReauthToken(expected, { nowMs, secret: 'test-secret' });
    expect(
      verifyReauthToken(token, expected, {
        nowMs,
        secret: 'test-secret',
        requiredAuthLevel: 'mfa',
      }),
    ).toMatchObject({ valid: false, reason: 'auth_level' });

    const mfa = createReauthToken(
      { ...expected, authLevel: 'mfa' },
      { nowMs, secret: 'test-secret' },
    );
    expect(
      verifyReauthToken(mfa.token, expected, {
        nowMs,
        secret: 'test-secret',
        requiredAuthLevel: 'mfa',
      }).valid,
    ).toBe(true);
  });
});
