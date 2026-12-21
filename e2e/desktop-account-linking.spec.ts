import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import crypto from 'node:crypto';

/**
 * Browser-E2E: vollständiger Verknüpfungsprozess der Desktop-App.
 *
 * Läuft gegen einen lokalen Dev-Server mit eigener Testdatenbank
 * (`DATABASE_URL`), z. B.:
 *
 *   DATABASE_URL=postgresql://postgres@127.0.0.1:5436/webradio_e2e_phase6_test \
 *   NEXTAUTH_URL=http://127.0.0.1:3000 NEXTAUTH_SECRET=... \
 *   npm run dev -- --hostname 127.0.0.1 --port 3000
 *
 * Der Test öffnet den Systembrowser-Ablauf in Chromium, genehmigt die
 * Verknüpfung mit frischer Passwortbestätigung, empfängt den Loopback-Callback
 * und tauscht den Autorisierungscode mit PKCE S256 gegen Tokens. Zusätzlich
 * werden Code-Replay, minimaler Scope, Widerruf und die Ablehnung im Browser
 * geprüft. Die Synchronisierung des Test-Users erfolgt über den bestehenden
 * Bootstrap-CLI-Pfad; es findet keine Produktionsdatenbank Verwendung.
 */

const BASE = process.env['E2E_BASE_URL'] ?? 'http://127.0.0.1:3000';
const USER_EMAIL = process.env['E2E_DESKTOP_EMAIL'] ?? 'e2e-desktop-link@webradio.test';
const USER_PASSWORD =
  process.env['E2E_DESKTOP_PASSWORD'] ?? 'E2eDesktopPassword2026!';
const APP_VERSION = '1.0.8-rc.1';

let context: BrowserContext;
let page: Page;
let callbackServer: http.Server;
let callbackPort = 0;
let callbackWaiter: ((url: URL) => void) | null = null;
const pendingCallbacks: URL[] = [];
const callbackUrls: string[] = [];

function onCallback(url: URL): void {
  callbackUrls.push(url.toString());
  if (callbackWaiter) {
    const resolve = callbackWaiter;
    callbackWaiter = null;
    resolve(url);
  } else {
    pendingCallbacks.push(url);
  }
}

function nextCallback(): Promise<URL> {
  if (pendingCallbacks.length > 0) {
    return Promise.resolve(pendingCallbacks.shift() as URL);
  }
  return new Promise((resolve) => {
    callbackWaiter = resolve;
  });
}

function buildAuthorizeUrl(deviceName: string): {
  url: string;
  state: string;
  verifier: string;
  redirectUri: string;
} {
  const state = crypto.randomBytes(32).toString('base64url');
  const verifier = crypto.randomBytes(48).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier, 'ascii').digest('base64url');
  const redirectUri = `http://127.0.0.1:${callbackPort}/callback`;
  const url = new URL(`${BASE}/de/account/desktop/authorize`);
  url.searchParams.set('client_id', 'webradio-desktop');
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'account:read');
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('device_name', deviceName);
  url.searchParams.set('platform', 'win32');
  url.searchParams.set('app_version', APP_VERSION);
  return { url: url.toString(), state, verifier, redirectUri };
}

async function exchangeCode(input: {
  code: string;
  verifier: string;
  redirectUri: string;
}): Promise<Response> {
  return fetch(`${BASE}/api/v1/desktop/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'X-WebRadio-App-Version': APP_VERSION,
      'X-WebRadio-Platform': 'win32',
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: 'webradio-desktop',
      code: input.code,
      redirect_uri: input.redirectUri,
      code_verifier: input.verifier,
    }).toString(),
  });
}

test.describe.configure({ mode: 'serial' });
test.setTimeout(240_000);

test.beforeAll(async ({ browser }) => {
  callbackServer = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${callbackPort}`);
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end('<!doctype html><html lang="de"><body>WebRadio Callback empfangen</body></html>');
    onCallback(url);
  });
  await new Promise<void>((resolve, reject) => {
    callbackServer.once('error', reject);
    callbackServer.listen(0, '127.0.0.1', () => {
      const address = callbackServer.address();
      if (!address || typeof address === 'string') {
        reject(new Error('loopback address unavailable'));
        return;
      }
      callbackPort = address.port;
      resolve();
    });
  });

  try {
    execFileSync(process.execPath, ['scripts/bootstrap-admin.mts'], {
      stdio: 'ignore',
      env: {
        ...process.env,
        ADMIN_BOOTSTRAP_CONFIRM: '1',
        BOOTSTRAP_ADMIN_EMAIL: USER_EMAIL,
        BOOTSTRAP_ADMIN_PASSWORD: USER_PASSWORD,
      },
    });
  } catch {
    // Benutzer existiert bereits (zweiter Lauf auf derselben Testdatenbank).
  }

  context = await browser.newContext();
  page = await context.newPage();
});

test.afterAll(async () => {
  await context?.close();
  await new Promise<void>((resolve) => {
    if (!callbackServer) {
      resolve();
      return;
    }
    callbackServer.close(() => resolve());
  });
});

test('verknüpft die Desktop-App über Browser, Reauth, PKCE und Loopback-Callback', async () => {
  const deviceName = 'E2E-Testgerät';
  const link = buildAuthorizeUrl(deviceName);

  // Ohne Anmeldung leitet die Consent-Seite zum Login mit Rücksprungziel um.
  await page.goto(link.url);
  await expect(page).toHaveURL(/\/de\/auth\/login/);

  const loginSubmit = page.locator('button[type="submit"]');
  await expect(loginSubmit).toBeEnabled({ timeout: 60_000 });
  await page.fill('#login-email', USER_EMAIL);
  await page.fill('#login-password', USER_PASSWORD);
  await loginSubmit.click();

  const passwordInput = page.locator('#desktop-authorize-password');
  await expect(passwordInput).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(deviceName).first()).toBeVisible();
  await expect(page.locator('code', { hasText: 'account:read' })).toBeVisible();
  await expect(page.getByText(`127.0.0.1:${callbackPort}`)).toBeVisible();

  const approveButton = page.getByRole('button', { name: 'Verknüpfung erlauben' });
  await expect(approveButton).toBeVisible();

  // Falsches Passwort: frische Reauth schlägt fehl, kein Callback.
  await passwordInput.fill('FalschesPasswort2026!');
  await approveButton.click();
  await expect(page.locator('[role="alert"]')).toBeVisible();
  expect(pendingCallbacks.length).toBe(0);
  expect(callbackWaiter).toBeNull();

  // Korrektes Passwort: Freigabe führt zum Loopback-Callback.
  await passwordInput.fill(USER_PASSWORD);
  const callbackPromise = nextCallback();
  await approveButton.click();
  const callback = await callbackPromise;

  expect(callback.pathname).toBe('/callback');
  expect(callback.searchParams.get('state')).toBe(link.state);
  const code = callback.searchParams.get('code');
  expect(code).toBeTruthy();
  expect(code).toMatch(/^wbr_ac_[A-Za-z0-9_-]+$/);
  await expect(page).toHaveURL(
    new RegExp(`^http://127\\.0\\.0\\.1:${callbackPort}/callback`)
  );

  // PKCE-Code-Tausch: kurzlebige Tokens, minimaler Scope, kein Client-Secret.
  const tokenResponse = await exchangeCode({
    code: code as string,
    verifier: link.verifier,
    redirectUri: link.redirectUri,
  });
  expect(tokenResponse.status).toBe(200);
  expect(tokenResponse.headers.get('cache-control')).toContain('no-store');
  const tokens = (await tokenResponse.json()) as {
    access_token: string;
    refresh_token: string;
    expires_in: number;
    scope: string;
    token_type: string;
  };
  expect(tokens.token_type).toBe('Bearer');
  expect(tokens.expires_in).toBe(900);
  expect(tokens.scope).toBe('account:read');
  expect(tokens.access_token).toMatch(/^wbr_da_/);
  expect(tokens.refresh_token).toMatch(/^wbr_dr_/);
  expect(tokens.access_token).not.toBe(tokens.refresh_token);

  // Replay desselben Codes wird abgelehnt und liefert keine Tokens.
  const replay = await exchangeCode({
    code: code as string,
    verifier: link.verifier,
    redirectUri: link.redirectUri,
  });
  expect(replay.status).toBe(400);
  const replayBody = (await replay.json()) as Record<string, unknown>;
  expect(replayBody).toMatchObject({ error: 'invalid_grant' });
  expect(replayBody['access_token']).toBeUndefined();
  expect(replayBody['refresh_token']).toBeUndefined();

  // /me mit Access-Token: Profil und ausschließlich account:read.
  const meResponse = await fetch(`${BASE}/api/v1/desktop/me`, {
    headers: {
      Authorization: `Bearer ${tokens.access_token}`,
      'X-WebRadio-App-Version': APP_VERSION,
      'X-WebRadio-Platform': 'win32',
    },
  });
  expect(meResponse.status).toBe(200);
  const me = (await meResponse.json()) as {
    displayName: string;
    device: { name: string; platform: string; appVersion: string };
    scopes: string[];
  };
  expect(me.displayName.length).toBeGreaterThan(0);
  expect(me.device.name).toBe(deviceName);
  expect(me.device.platform).toBe('win32');
  expect(me.device.appVersion).toBe(APP_VERSION);
  expect(me.scopes).toEqual(['account:read']);
  expect(JSON.stringify(me.scopes).toLowerCase()).not.toContain('admin');

  // Widerruf des Refresh-Tokens beendet die Sitzung; danach kein Refresh.
  const revokeResponse = await fetch(`${BASE}/api/v1/desktop/revoke`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: tokens.refresh_token }),
  });
  expect(revokeResponse.status).toBe(200);

  const meAfterRevoke = await fetch(`${BASE}/api/v1/desktop/me`, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  expect([401, 403]).toContain(meAfterRevoke.status);

  const refreshAfterRevoke = await fetch(`${BASE}/api/v1/desktop/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'X-WebRadio-App-Version': APP_VERSION,
      'X-WebRadio-Platform': 'win32',
    },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: 'webradio-desktop',
      refresh_token: tokens.refresh_token,
    }).toString(),
  });
  expect(refreshAfterRevoke.status).toBe(400);
  const refreshBody = (await refreshAfterRevoke.json()) as Record<string, unknown>;
  expect(refreshBody['access_token']).toBeUndefined();
});

test('Ablehnung im Browser leitet mit access_denied zum Loopback zurück', async () => {
  const link = buildAuthorizeUrl('E2E-Ablehnungsgerät');
  await page.goto(link.url);

  const passwordInput = page.locator('#desktop-authorize-password');
  await expect(passwordInput).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('E2E-Ablehnungsgerät').first()).toBeVisible();

  const callbackPromise = nextCallback();
  await page.getByRole('button', { name: 'Ablehnen' }).click();
  const callback = await callbackPromise;

  expect(callback.pathname).toBe('/callback');
  expect(callback.searchParams.get('error')).toBe('access_denied');
  expect(callback.searchParams.get('state')).toBe(link.state);
  expect(callback.searchParams.get('code')).toBeNull();
  await expect(page).toHaveURL(
    new RegExp(`^http://127\\.0\\.0\\.1:${callbackPort}/callback`)
  );
});
