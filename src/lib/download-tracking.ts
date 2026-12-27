/**
 * Download event tracking (privacy-preserving).
 *
 * One row per call to the website download endpoint. The visitor's user agent
 * is reduced on the server to coarse values (OS, browser, browser version,
 * device class) and is never stored. No IP address, cookie, user id or
 * fingerprint is stored. Missing or unrecognised information is stored as
 * `unknown` instead of being guessed.
 *
 * The website can only observe the download *request* and the redirect. GitHub
 * serves the file itself, so a completed transfer can not be confirmed here.
 */
import 'temporal-polyfill/global';
import type * as DbModule from './db';
import { referrerHost } from './analytics/website';

async function getDb(): Promise<typeof DbModule.db> {
  const mod = await import('./db');
  return mod.db;
}

export const UNKNOWN = 'unknown';

export type ClientInfo = {
  os: string;
  browser: string;
  browserVersion: string;
  deviceClass: string;
};

/** Entry points the download page may pass as `?src=`. Anything else is unknown. */
export const DOWNLOAD_ENTRY_POINTS = [
  'releases',
  'home',
  'download-button',
  'release-card',
] as const;

export type DownloadEntryPoint = (typeof DOWNLOAD_ENTRY_POINTS)[number];

export function sanitizeEntryPoint(raw: string | null | undefined): DownloadEntryPoint | 'unknown' {
  if (!raw) return UNKNOWN;
  const value = raw.trim().toLowerCase().slice(0, 40);
  return (DOWNLOAD_ENTRY_POINTS as readonly string[]).includes(value)
    ? (value as DownloadEntryPoint)
    : UNKNOWN;
}

const MAX_FIELD_LENGTH = 60;

function clean(value: string | null | undefined): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed.slice(0, MAX_FIELD_LENGTH) : UNKNOWN;
}

function platformHintToOs(raw: string | null): string | null {
  if (!raw) return null;
  const value = raw.replace(/^"+|"+$/g, '').trim().toLowerCase();
  if (!value) return null;
  if (value === 'windows') return 'windows';
  if (value === 'macos' || value === 'mac os x') return 'macos';
  if (value === 'linux') return 'linux';
  if (value === 'android') return 'android';
  if (value === 'ios') return 'ios';
  if (value === 'chrome os' || value === 'chromeos') return 'chromeos';
  return null;
}

/** Coarse operating system from the user agent. Never returns `desktop`. */
export function parseOs(userAgent: string | null | undefined): string {
  if (!userAgent) return UNKNOWN;
  if (/windows phone/i.test(userAgent)) return 'windows';
  if (/android/i.test(userAgent)) return 'android';
  if (/iphone|ipad|ipod/i.test(userAgent)) return 'ios';
  if (/windows nt|win64|win32|wow64/i.test(userAgent)) return 'windows';
  if (/cros/i.test(userAgent)) return 'chromeos';
  if (/mac os x|macintosh/i.test(userAgent)) return 'macos';
  if (/linux|x11|bsd/i.test(userAgent)) return 'linux';
  return UNKNOWN;
}

/** Coarse device class: desktop, mobile, tablet or unknown. */
export function parseDeviceClass(userAgent: string | null | undefined): string {
  if (!userAgent) return UNKNOWN;
  if (/ipad|tablet|kindle|silk|playbook/i.test(userAgent)) return 'tablet';
  if (/android/i.test(userAgent) && !/mobile/i.test(userAgent)) return 'tablet';
  if (/mobi|iphone|ipod|windows phone/i.test(userAgent)) return 'mobile';
  if (/windows nt|macintosh|mac os x|linux|x11|cros/i.test(userAgent)) return 'desktop';
  return UNKNOWN;
}

const BROWSER_PATTERNS: { name: string; pattern: RegExp }[] = [
  // Order matters: derivative browsers identify themselves after the base token.
  { name: 'Edge', pattern: /(?:Edg|EdgA|EdgiOS)\/([\d.]+)/ },
  { name: 'Opera', pattern: /OPR\/([\d.]+)/ },
  { name: 'Samsung Internet', pattern: /SamsungBrowser\/([\d.]+)/ },
  { name: 'Firefox', pattern: /(?:Firefox|FxiOS)\/([\d.]+)/ },
  { name: 'Chrome', pattern: /(?:HeadlessChrome|Chrome|CriOS)\/([\d.]+)/ },
  { name: 'Safari', pattern: /Version\/([\d.]+).*Safari\// },
  { name: 'Internet Explorer', pattern: /(?:MSIE |rv:)([\d.]+).*Trident|MSIE ([\d.]+)/ },
];

export function parseBrowser(userAgent: string | null | undefined): {
  browser: string;
  browserVersion: string;
} {
  if (!userAgent) {
    return { browser: UNKNOWN, browserVersion: UNKNOWN };
  }
  for (const candidate of BROWSER_PATTERNS) {
    const match = candidate.pattern.exec(userAgent);
    if (match) {
      const version = match[1] ?? match[2] ?? '';
      return {
        browser: candidate.name,
        browserVersion: /^\d+(?:\.\d+)*$/.test(version) ? clean(version) : UNKNOWN,
      };
    }
  }
  return { browser: UNKNOWN, browserVersion: UNKNOWN };
}

/**
 * Combines the user agent with optional Client Hints. Client Hints are only
 * used for the OS platform because Chromium freezes the UA in some browsers.
 * The browser name always comes from the user agent.
 */
export function detectClient(headers: Headers): ClientInfo {
  const userAgent = headers.get('user-agent');
  const os =
    platformHintToOs(headers.get('sec-ch-ua-platform')) ??
    parseOs(userAgent);
  const { browser, browserVersion } = parseBrowser(userAgent);
  const deviceClass = parseDeviceClass(userAgent);
  return { os, browser, browserVersion, deviceClass };
}

export type DownloadEventInput = {
  assetRecordId: string | null;
  githubAssetId: bigint | number;
  releaseTag: string;
  releaseChannel: string;
  fileName: string;
  platform: string | null;
  format: string | null;
  headers: Headers;
  entryPoint?: string | null;
  countryCode?: string | null;
  now?: Date;
};

/**
 * Persists one download event. Throws on database failure; the caller must
 * treat tracking as best effort so the download itself is never blocked.
 */
export async function recordDownloadEvent(input: DownloadEventInput): Promise<void> {
  const db = await getDb();
  const client = detectClient(input.headers);
  const country =
    input.countryCode && /^[A-Za-z]{2}$/.test(input.countryCode) ? input.countryCode.toUpperCase() : 'XX';

  await db.orm.public.DownloadEvent.create({
    occurredAt: Temporal.Instant.from((input.now ?? new Date()).toISOString()),
    releaseTag: clean(input.releaseTag),
    releaseChannel: clean(input.releaseChannel),
    githubAssetId: BigInt(input.githubAssetId),
    assetId: (input.assetRecordId ?? '').slice(0, 100),
    fileName: clean(input.fileName),
    platform: clean(input.platform ?? undefined),
    format: clean(input.format ?? undefined),
    os: client.os,
    browser: client.browser,
    browserVersion: client.browserVersion,
    deviceClass: client.deviceClass,
    referrerHost: referrerHost(input.headers.get('referer')),
    countryCode: country,
    entrySource: 'website',
    entryPoint: sanitizeEntryPoint(input.entryPoint),
  });
}
