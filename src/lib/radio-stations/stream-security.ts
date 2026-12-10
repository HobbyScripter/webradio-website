/**
 * Outbound URL security for station streams and websites.
 *
 * A submitted stream URL is fetched by the server (reachability check), which is
 * a textbook SSRF sink. This module therefore:
 *
 *   1. accepts only `http:` and `https:` URLs without credentials,
 *   2. rejects loopback, link-local, private, CGNAT, multicast, reserved and
 *      documentation addresses — for IPv4 and IPv6, including IPv4-mapped and
 *      NAT64 forms,
 *   3. resolves the hostname and validates **every** returned address,
 *   4. pins the connection to the validated address (Host/SNI are preserved), so
 *      a second DNS answer cannot redirect the request into the internal
 *      network (DNS rebinding),
 *   5. follows redirects manually, validating and re-pinning every hop instead
 *      of letting the HTTP client follow them unchecked.
 *
 * The resolvers and the transport are injectable so the security rules can be
 * tested without a network. The default transport never issues a request to an
 * unvalidated host.
 */
import { lookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';

export const MAX_REDIRECTS = 3;
export const STREAM_TIMEOUT_MS = 5_000;

export type ResolvedAddress = { address: string; family: number };

export type StreamCheckDependencies = {
  /** Resolve a hostname to all of its addresses. */
  resolve: (hostname: string) => Promise<ResolvedAddress[]>;
  /** Fetch one validated hop from the pinned address. */
  request: (input: {
    url: URL;
    address: string;
    family: number;
    timeoutMs: number;
  }) => Promise<{ status: number; location?: string | null }>;
};

export type StreamCheckResult = {
  reachable: boolean;
  status?: number;
  responseTime?: number;
  redirects?: number;
  error?: string;
};

export type UrlValidationResult = { valid: boolean; error?: string };

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

const BLOCKED_HOST_SUFFIXES = ['.localhost', '.local', '.internal', '.home.arpa'];

/** Strip a trailing dot, IPv6 brackets and an IPv6 zone id. */
export function normalizeHost(raw: string): string {
  let host = raw.trim().toLowerCase();
  if (host.endsWith('.')) {
    host = host.slice(0, -1);
  }
  if (host.startsWith('[') && host.endsWith(']')) {
    host = host.slice(1, -1);
  }
  const zone = host.indexOf('%');
  if (zone !== -1) {
    host = host.slice(0, zone);
  }
  return host;
}

/** True for loopback-like names that never need a DNS answer to be refused. */
export function isBlockedHostname(hostname: string): boolean {
  const host = normalizeHost(hostname);
  if (host === 'localhost') {
    return true;
  }
  return BLOCKED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

function ipv4ToOctets(address: string): number[] | null {
  const parts = address.split('.');
  if (parts.length !== 4) {
    return null;
  }
  const octets = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : Number.NaN));
  if (octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) {
    return null;
  }
  return octets;
}

function inCidr(octets: number[], network: number[], prefix: number): boolean {
  let remaining = prefix;
  for (let index = 0; index < 4; index += 1) {
    if (remaining <= 0) {
      return true;
    }
    const bits = Math.min(8, remaining);
    const mask = (0xff << (8 - bits)) & 0xff;
    if ((octets[index]! & mask) !== (network[index]! & mask)) {
      return false;
    }
    remaining -= bits;
  }
  return true;
}

const BLOCKED_IPV4_RANGES: Array<{ network: number[]; prefix: number }> = [
  { network: [0, 0, 0, 0], prefix: 8 }, // "this" network
  { network: [10, 0, 0, 0], prefix: 8 }, // private
  { network: [100, 64, 0, 0], prefix: 10 }, // carrier-grade NAT
  { network: [127, 0, 0, 0], prefix: 8 }, // loopback
  { network: [169, 254, 0, 0], prefix: 16 }, // link-local / cloud metadata
  { network: [172, 16, 0, 0], prefix: 12 }, // private
  { network: [192, 0, 0, 0], prefix: 24 }, // IETF protocol assignments
  { network: [192, 0, 2, 0], prefix: 24 }, // documentation
  { network: [192, 88, 99, 0], prefix: 24 }, // deprecated 6to4 relay
  { network: [192, 168, 0, 0], prefix: 16 }, // private
  { network: [198, 18, 0, 0], prefix: 15 }, // benchmarking
  { network: [198, 51, 100, 0], prefix: 24 }, // documentation
  { network: [203, 0, 113, 0], prefix: 24 }, // documentation
  { network: [224, 0, 0, 0], prefix: 4 }, // multicast
  { network: [240, 0, 0, 0], prefix: 4 }, // reserved
];

/** True when an IPv4 address must never be fetched by the server. */
export function isBlockedIPv4(address: string): boolean {
  const octets = ipv4ToOctets(address);
  if (!octets) {
    return true;
  }
  return BLOCKED_IPV4_RANGES.some((range) => inCidr(octets, range.network, range.prefix));
}

/** Expand an IPv6 address (optionally with an embedded IPv4) to eight hextets. */
function expandIPv6(address: string): number[] | null {
  let value = normalizeHost(address);
  if (isIP(value) !== 6) {
    return null;
  }

  let embedded: number[] | null = null;
  const v4 = /(\d{1,3}(?:\.\d{1,3}){3})$/.exec(value);
  if (v4) {
    const octets = ipv4ToOctets(v4[1]!);
    if (!octets) {
      return null;
    }
    embedded = [(octets[0]! << 8) | octets[1]!, (octets[2]! << 8) | octets[3]!];
    value = value.slice(0, -v4[1]!.length).replace(/:$/, '');
  }

  const halves = value.split('::');
  if (halves.length > 2) {
    return null;
  }

  const parse = (part: string): number[] | null => {
    if (!part) {
      return [];
    }
    const hextets: number[] = [];
    for (const chunk of part.split(':')) {
      if (!/^[0-9a-f]{1,4}$/.test(chunk)) {
        return null;
      }
      hextets.push(Number.parseInt(chunk, 16));
    }
    return hextets;
  };

  const head = parse(halves[0] ?? '');
  const tail = halves.length === 2 ? parse(halves[1] ?? '') : [];
  if (!head || !tail) {
    return null;
  }

  const target = 8 - (embedded ? 2 : 0);
  const missing = target - head.length - tail.length;
  if (missing < 0 || (halves.length === 1 && missing !== 0)) {
    return null;
  }

  const hextets = [...head, ...Array.from({ length: missing }, () => 0), ...tail];
  return embedded ? [...hextets, ...embedded] : hextets;
}

/** True when an IPv6 address must never be fetched by the server. */
export function isBlockedIPv6(address: string): boolean {
  const hextets = expandIPv6(address);
  if (!hextets) {
    return true;
  }

  const allZeroExceptLast = hextets.slice(0, 7).every((part) => part === 0);
  if (allZeroExceptLast && (hextets[7] === 0 || hextets[7] === 1)) {
    return true; // :: and ::1
  }

  const first = hextets[0]!;
  if ((first & 0xfe00) === 0xfc00) {
    return true; // fc00::/7 unique local
  }
  if ((first & 0xffc0) === 0xfe80) {
    return true; // fe80::/10 link local
  }
  if ((first & 0xff00) === 0xff00) {
    return true; // ff00::/8 multicast
  }
  if (first === 0x2001 && hextets[1] === 0x0db8) {
    return true; // documentation
  }

  // IPv4-mapped (::ffff:0:0/96) and NAT64 (64:ff9b::/96).
  const mapped =
    hextets.slice(0, 5).every((part) => part === 0) && hextets[5] === 0xffff;
  const nat64 =
    hextets[0] === 0x0064 && hextets[1] === 0xff9b && hextets.slice(2, 6).every((part) => part === 0);
  if (mapped || nat64) {
    const v4 = `${hextets[6]! >> 8}.${hextets[6]! & 0xff}.${hextets[7]! >> 8}.${hextets[7]! & 0xff}`;
    return isBlockedIPv4(v4);
  }

  return false;
}

/** True for any address the server must not connect to. */
export function isBlockedAddress(address: string): boolean {
  const value = normalizeHost(address);
  const family = isIP(value);
  if (family === 4) {
    return isBlockedIPv4(value);
  }
  if (family === 6) {
    return isBlockedIPv6(value);
  }
  // Unknown input is refused: never fail open on an address we cannot classify.
  return true;
}

export class StreamSecurityService {
  /**
   * Synchronous validation of the URL itself. No DNS lookup happens here, so it
   * is safe to call while saving a submission; the reachability check performs
   * the address validation.
   */
  static validateStreamUrl(raw: string): UrlValidationResult {
    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      return { valid: false, error: 'Ungültige URL' };
    }

    if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
      return { valid: false, error: 'Nur HTTP und HTTPS sind erlaubt' };
    }
    if (parsed.username || parsed.password) {
      return { valid: false, error: 'URLs mit Zugangsdaten sind nicht erlaubt' };
    }

    const hostname = normalizeHost(parsed.hostname);
    if (!hostname) {
      return { valid: false, error: 'Ungültige URL' };
    }
    if (isBlockedHostname(hostname)) {
      return { valid: false, error: 'Localhost ist nicht erlaubt' };
    }
    if (isIP(hostname) !== 0 && isBlockedAddress(hostname)) {
      return { valid: false, error: 'Private IP-Adressen sind nicht erlaubt' };
    }

    return { valid: true };
  }

  /** Same rules as a stream URL; used for websites and source URLs. */
  static validateOutboundUrl(raw: string): UrlValidationResult {
    return this.validateStreamUrl(raw);
  }

  /**
   * Resolve and pin a URL. Every address is validated; the first acceptable one
   * is used for the connection, so a later DNS answer cannot change the target.
   */
  static async resolvePinned(
    url: URL,
    resolve: StreamCheckDependencies['resolve'],
  ): Promise<{ address: string; family: number } | { error: string }> {
    const hostname = normalizeHost(url.hostname);
    if (isIP(hostname) !== 0) {
      if (isBlockedAddress(hostname)) {
        return { error: 'Private IP-Adressen sind nicht erlaubt' };
      }
      return { address: hostname, family: isIP(hostname) };
    }

    let addresses: ResolvedAddress[];
    try {
      addresses = await resolve(hostname);
    } catch {
      return { error: 'Host konnte nicht aufgelöst werden' };
    }

    if (!addresses.length) {
      return { error: 'Host konnte nicht aufgelöst werden' };
    }
    if (addresses.some((entry) => isBlockedAddress(entry.address))) {
      return { error: 'Private IP-Adressen sind nicht erlaubt' };
    }

    const first = addresses[0]!;
    return { address: first.address, family: first.family };
  }

  /**
   * Check whether a stream answers. Redirects are followed manually and each hop
   * is validated and pinned; a redirect to a private address is refused exactly
   * like a direct request to one.
   */
  static async checkStreamReachability(
    raw: string,
    dependencies?: Partial<StreamCheckDependencies>,
  ): Promise<StreamCheckResult> {
    const resolve = dependencies?.resolve ?? defaultResolve;
    const request = dependencies?.request ?? defaultRequest;
    const started = Date.now();

    let current: URL;
    try {
      current = new URL(raw);
    } catch {
      return { reachable: false, error: 'Ungültige URL' };
    }

    const visited = new Set<string>();

    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const validation = this.validateStreamUrl(current.toString());
      if (!validation.valid) {
        return { reachable: false, error: validation.error };
      }

      if (visited.has(current.toString())) {
        return { reachable: false, error: 'Weiterleitungsschleife erkannt' };
      }
      visited.add(current.toString());

      const pinned = await this.resolvePinned(current, resolve);
      if ('error' in pinned) {
        return { reachable: false, error: pinned.error };
      }

      let response: { status: number; location?: string | null };
      try {
        response = await request({
          url: current,
          address: pinned.address,
          family: pinned.family,
          timeoutMs: STREAM_TIMEOUT_MS,
        });
      } catch {
        return { reachable: false, error: 'Stream nicht erreichbar' };
      }

      const isRedirect = [301, 302, 303, 307, 308].includes(response.status);
      if (isRedirect && response.location) {
        if (hop === MAX_REDIRECTS) {
          return { reachable: false, error: 'Zu viele Weiterleitungen' };
        }
        let next: URL;
        try {
          next = new URL(response.location, current);
        } catch {
          return { reachable: false, error: 'Ungültiges Weiterleitungsziel' };
        }
        if (!ALLOWED_PROTOCOLS.has(next.protocol)) {
          return { reachable: false, error: 'Nur HTTP und HTTPS sind erlaubt' };
        }
        current = next;
        continue;
      }

      return {
        reachable: response.status >= 200 && response.status < 400,
        status: response.status,
        responseTime: Date.now() - started,
        redirects: hop,
        ...(response.status >= 400 ? { error: `HTTP ${response.status}` } : {}),
      };
    }

    return { reachable: false, error: 'Zu viele Weiterleitungen' };
  }
}

async function defaultResolve(hostname: string): Promise<ResolvedAddress[]> {
  const rows = await lookup(hostname, { all: true, verbatim: true });
  return rows.map((row) => ({ address: row.address, family: row.family }));
}

function requestOnce(
  input: { url: URL; address: string; family: number; timeoutMs: number },
  method: 'HEAD' | 'GET',
): Promise<{ status: number; location?: string | null }> {
  return new Promise((resolvePromise, rejectPromise) => {
    const isHttps = input.url.protocol === 'https:';
    const transport = isHttps ? https : http;
    const hostname = normalizeHost(input.url.hostname);

    const request = transport.request(
      {
        protocol: input.url.protocol,
        host: input.address,
        port: input.url.port || (isHttps ? 443 : 80),
        path: `${input.url.pathname}${input.url.search}`,
        method,
        // SNI and certificate validation still use the requested hostname.
        ...(isHttps ? { servername: hostname } : {}),
        headers: {
          Host: input.url.host,
          'User-Agent': 'WebRadio-StreamChecker/1.0',
          Accept: '*/*',
        },
        timeout: input.timeoutMs,
      },
      (response) => {
        response.resume();
        resolvePromise({
          status: response.statusCode ?? 0,
          location: response.headers.location ?? null,
        });
      },
    );

    request.on('timeout', () => request.destroy(new Error('Timeout')));
    request.on('error', rejectPromise);
    request.end();
  });
}

async function defaultRequest(input: {
  url: URL;
  address: string;
  family: number;
  timeoutMs: number;
}): Promise<{ status: number; location?: string | null }> {
  const head = await requestOnce(input, 'HEAD');
  // Some stream servers reject HEAD; retry with GET before declaring failure.
  if (head.status === 405 || head.status === 501) {
    return requestOnce(input, 'GET');
  }
  return head;
}
