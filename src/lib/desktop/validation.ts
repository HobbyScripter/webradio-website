/**
 * Pure validation, crypto and formatting helpers for desktop account linking.
 *
 * No database or request imports live here, so the rules can be unit-tested
 * directly and reused by route handlers, services and the consent UI.
 */
import crypto from 'crypto';

export const DESKTOP_CLIENT_ID = 'webradio-desktop';
export const DESKTOP_SCOPE = 'account:read';
export const DESKTOP_ALLOWED_SCOPES = [DESKTOP_SCOPE] as const;

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_IDLE_DAYS = 30;
export const REFRESH_ABSOLUTE_DAYS = 90;
export const AUTH_REQUEST_TTL_MINUTES = 10;
export const AUTH_CODE_TTL_SECONDS = 60;
export { MAX_ACTIVE_DEVICES } from './limits';

export const ACCESS_TOKEN_PREFIX = 'wbr_da_';
export const REFRESH_TOKEN_PREFIX = 'wbr_dr_';
export const AUTHORIZATION_CODE_PREFIX = 'wbr_ac_';

const BASE64URL_43 = /^[A-Za-z0-9_-]{43}$/;
const STATE_PATTERN = /^[A-Za-z0-9_-]{22,512}$/;
const PKCE_VERIFIER_PATTERN = /^[A-Za-z0-9\-._~]{43,128}$/;
const DEVICE_PLATFORMS = new Set(['win32', 'linux', 'darwin']);

export type DesktopTokenKind = 'access' | 'refresh';

export type ParsedDesktopToken = {
  kind: DesktopTokenKind;
  sessionId: string;
  raw: string;
};

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function constantTimeStringEqual(a: string, b: string): boolean {
  const left = crypto.createHash('sha256').update(a, 'utf8').digest();
  const right = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(left, right);
}

export function constantTimeHexEqual(a: string, b: string): boolean {
  if (!/^[0-9a-f]{64}$/i.test(a) || !/^[0-9a-f]{64}$/i.test(b)) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

/** 32 bytes CSPRNG, base64url without padding. */
export function generateOpaqueSecret(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function generateAuthorizationCode(): string {
  return `${AUTHORIZATION_CODE_PREFIX}${generateOpaqueSecret()}`;
}

export function generateDesktopToken(
  kind: DesktopTokenKind,
  sessionId: string,
): { raw: string; hash: string; expiresPrefix: string } {
  const prefix = kind === 'access' ? ACCESS_TOKEN_PREFIX : REFRESH_TOKEN_PREFIX;
  const raw = `${prefix}${sessionId}.${generateOpaqueSecret()}`;
  return { raw, hash: sha256Hex(raw), expiresPrefix: prefix };
}

export function hashDesktopToken(rawToken: string): string {
  return sha256Hex(rawToken);
}

export function parseDesktopToken(rawToken: string): ParsedDesktopToken | null {
  if (typeof rawToken !== 'string' || rawToken.length > 256) {
    return null;
  }
  const match = /^wbr_(da|dr)_([A-Za-z0-9_-]{1,80})\.([A-Za-z0-9_-]{43})$/.exec(rawToken);
  if (!match) {
    return null;
  }
  return {
    kind: match[1] === 'da' ? 'access' : 'refresh',
    sessionId: match[2],
    raw: rawToken,
  };
}

export function isWellFormedPkceChallenge(challenge: unknown): challenge is string {
  return typeof challenge === 'string' && BASE64URL_43.test(challenge);
}

export function isWellFormedPkceVerifier(verifier: unknown): verifier is string {
  return typeof verifier === 'string' && PKCE_VERIFIER_PATTERN.test(verifier);
}

export function computePkceChallenge(verifier: string): string {
  return crypto.createHash('sha256').update(verifier, 'ascii').digest('base64url');
}

export function verifyPkceS256(verifier: unknown, challenge: unknown): boolean {
  if (!isWellFormedPkceVerifier(verifier) || !isWellFormedPkceChallenge(challenge)) {
    return false;
  }
  return constantTimeStringEqual(computePkceChallenge(verifier), challenge);
}

export function isValidState(state: unknown): state is string {
  return typeof state === 'string' && STATE_PATTERN.test(state);
}

export function isValidAuthorizationCode(code: unknown): code is string {
  return (
    typeof code === 'string' &&
    code.startsWith(AUTHORIZATION_CODE_PREFIX) &&
    BASE64URL_43.test(code.slice(AUTHORIZATION_CODE_PREFIX.length))
  );
}

export function isAllowedDesktopScope(scope: unknown): scope is string {
  return typeof scope === 'string' && scope === DESKTOP_SCOPE;
}

/**
 * Only an explicit loopback IPv4 callback with an ephemeral/high port and the
 * exact `/callback` path is accepted. `localhost` is rejected to rule out DNS
 * rebinding and all query/fragment/userinfo parts are forbidden.
 */
export function isValidLoopbackRedirectUri(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 256) {
    return false;
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }

  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1') {
    return false;
  }
  if (url.username !== '' || url.password !== '' || url.search !== '' || url.hash !== '') {
    return false;
  }
  if (url.pathname !== '/callback') {
    return false;
  }
  if (!url.port) {
    return false;
  }
  const port = Number(url.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return false;
  }
  // Reject non-canonical spellings such as a trailing slash or encoded path.
  return url.toString() === `http://127.0.0.1:${port}/callback`;
}

export function sanitizeDeviceName(raw: unknown): string {
  if (typeof raw !== 'string') {
    return 'WebRadio Desktop';
  }
  const cleaned = raw
    .normalize('NFKC')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64)
    .trim();
  return cleaned.length > 0 ? cleaned : 'WebRadio Desktop';
}

export function sanitizePlatform(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const normalized = raw.trim().toLowerCase();
  return DEVICE_PLATFORMS.has(normalized) ? normalized : null;
}

export function sanitizeAppVersion(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  return /^[0-9A-Za-z][0-9A-Za-z.+-]{0,31}$/.test(trimmed) ? trimmed : null;
}

export function sanitizeClientId(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  return /^[A-Za-z0-9._-]{1,128}$/.test(trimmed) ? trimmed : null;
}

/** Simple numeric semver comparison; prerelease suffixes compare by base core. */
export function isVersionOlderThan(appVersion: string | null, minVersion: string | null): boolean {
  if (!minVersion) {
    return false;
  }
  if (!appVersion) {
    return true;
  }
  const parse = (value: string) => {
    const match = /^(\d+)\.(\d+)\.(\d+)/.exec(value.trim());
    return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
  };
  const current = parse(appVersion);
  const minimum = parse(minVersion);
  if (!current || !minimum) {
    return true;
  }
  for (let i = 0; i < 3; i += 1) {
    if (current[i] < minimum[i]) return true;
    if (current[i] > minimum[i]) return false;
  }
  return false;
}

export type AuthorizeQueryValidation =
  | {
      ok: true;
      clientId: string;
      redirectUri: string;
      scope: string;
      state: string;
      codeChallenge: string;
      deviceName: string;
      platform: string | null;
      appVersion: string | null;
    }
  | { ok: false; code: string; message: string };

export function validateAuthorizeQuery(params: Record<string, string | string[] | undefined>): AuthorizeQueryValidation {
  const take = (key: string): string | null => {
    const value = params[key];
    if (typeof value === 'string') return value;
    return null;
  };

  const clientId = sanitizeClientId(take('client_id'));
  if (!clientId) {
    return { ok: false, code: 'invalid_client', message: 'Unbekannte Desktop-Anwendung.' };
  }
  if (take('response_type') !== 'code') {
    return { ok: false, code: 'unsupported_response_type', message: 'Nicht unterstützter Antworttyp.' };
  }
  const redirectUri = take('redirect_uri');
  if (!isValidLoopbackRedirectUri(redirectUri)) {
    return { ok: false, code: 'invalid_redirect_uri', message: 'Die Rückleitungsadresse ist ungültig.' };
  }
  const scope = take('scope');
  if (!isAllowedDesktopScope(scope)) {
    return { ok: false, code: 'invalid_scope', message: 'Der angeforderte Berechtigungsumfang ist ungültig.' };
  }
  if (scope.split(/\s+/).length !== 1) {
    return { ok: false, code: 'invalid_scope', message: 'Der angeforderte Berechtigungsumfang ist ungültig.' };
  }
  const state = take('state');
  if (!isValidState(state)) {
    return { ok: false, code: 'invalid_state', message: 'Der Sicherheitszustand ist ungültig.' };
  }
  if (take('code_challenge_method') !== 'S256') {
    return { ok: false, code: 'invalid_request', message: 'PKCE S256 ist erforderlich.' };
  }
  const codeChallenge = take('code_challenge');
  if (!isWellFormedPkceChallenge(codeChallenge)) {
    return { ok: false, code: 'invalid_request', message: 'Die PKCE-Challenge ist ungültig.' };
  }

  return {
    ok: true,
    clientId,
    redirectUri,
    scope,
    state,
    codeChallenge,
    deviceName: sanitizeDeviceName(take('device_name')),
    platform: sanitizePlatform(take('platform')),
    appVersion: sanitizeAppVersion(take('app_version')),
  };
}

export function buildLoopbackCallbackUrl(
  redirectUri: string,
  params: { code?: string; error?: string; state: string },
): string {
  if (!isValidLoopbackRedirectUri(redirectUri)) {
    throw new Error('Invalid loopback redirect URI');
  }
  const url = new URL(redirectUri);
  if (params.code) {
    url.searchParams.set('code', params.code);
  }
  if (params.error) {
    url.searchParams.set('error', params.error);
  }
  url.searchParams.set('state', params.state);
  return url.toString();
}

export function toIso(value: Temporal.Instant | null | undefined): string | null {
  return value ? value.toString() : null;
}
