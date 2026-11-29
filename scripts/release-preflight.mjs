#!/usr/bin/env node
/**
 * Release preflight for a deployed origin.
 *
 * Read-only: issues plain GET requests and never writes, authenticates or
 * changes anything. Run it after a deployment against the preview URL (or the
 * production URL once that is explicitly approved):
 *
 *   node scripts/release-preflight.mjs https://<deployment>
 *   node scripts/release-preflight.mjs https://<deployment> --expect-origin https://webradio.example
 *
 * Checks:
 *   1. `/api/auth/providers` answers with JSON and reports the auth origin
 *      (from `signinUrl`/`callbackUrl`), which must match the expected origin.
 *   2. `/api/health` is live (`status: "ok"`) and `/api/ready` reports readiness
 *      including a reachable database (`status: "ready"`, `checks.database`)
 *      and a `Cache-Control: no-store` response.
 *   3. `Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`,
 *      `Referrer-Policy` and `Permissions-Policy` are set on both the HTML
 *      document and the API response.
 *
 * Exit code: 0 when every check passes, 1 on any failure, 2 on usage errors.
 */

const REQUEST_TIMEOUT_MS = 15_000;
const EXPECTED_HEADERS = {
  'x-content-type-options': { label: 'X-Content-Type-Options', value: 'nosniff' },
  'x-frame-options': { label: 'X-Frame-Options', value: 'DENY' },
  'referrer-policy': { label: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
};

const results = [];

function record(scope, name, ok, detail) {
  results.push({ scope, name, ok, detail });
  const mark = ok ? 'PASS' : 'FAIL';
  console.log(`  [${mark}] ${name}${detail ? ` — ${detail}` : ''}`);
}

function fail(message) {
  console.error(`\nError: ${message}`);
  process.exit(2);
}

function usage() {
  console.log(`Usage: node scripts/release-preflight.mjs <deployment-url> [options]

Options:
  --expect-origin <url>  Auth origin the deployment must report.
                         Defaults to the origin of <deployment-url>.
  -h, --help             Show this help.
`);
}

function parseTarget(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    fail(`"${value}" is not a valid URL.`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    fail(`"${value}" must use http or https.`);
  }
  if (url.username || url.password) {
    fail('The deployment URL must not contain credentials.');
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

function parseOrigin(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    fail(`--expect-origin "${value}" is not a valid URL.`);
    return undefined;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    fail(`--expect-origin "${value}" must use http or https.`);
  }
  if (url.username || url.password) {
    fail('--expect-origin must not contain credentials.');
  }
  if (url.pathname !== '/' || url.search || url.hash) {
    fail(`--expect-origin "${value}" must be a bare origin, e.g. https://webradio.example.`);
  }
  return url.origin;
}

function parseArgs(argv) {
  let target;
  let expectedOrigin;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      usage();
      process.exit(0);
    }
    if (arg === '--expect-origin') {
      const value = argv[i + 1];
      if (!value) fail('--expect-origin requires a value.');
      expectedOrigin = parseOrigin(value);
      i += 1;
      continue;
    }
    if (arg.startsWith('-')) fail(`Unknown option: ${arg}`);
    if (target) fail('Only one deployment URL may be given.');
    target = arg;
  }

  if (!target) {
    usage();
    process.exit(2);
  }

  const base = parseTarget(target);
  return {
    base,
    expectedOrigin: expectedOrigin ?? new URL(base).origin,
  };
}

async function get(base, path) {
  const response = await fetch(`${base}${path}`, {
    redirect: 'follow',
    headers: { accept: '*/*', 'cache-control': 'no-cache' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const body = await response.text();
  return { response, body };
}

async function getJson(base, path) {
  const { response, body } = await get(base, path);
  let json = null;
  if ((response.headers.get('content-type') ?? '').includes('application/json')) {
    try {
      json = JSON.parse(body);
    } catch {
      json = null;
    }
  }
  return { response, json };
}

function checkHeaders(scope, headers) {
  const csp = headers.get('content-security-policy');

  if (!csp) {
    record(scope, 'Content-Security-Policy', false, 'header missing');
  } else {
    const directives = new Map();
    for (const part of csp.split(';')) {
      const tokens = part.trim().split(/\s+/).filter(Boolean);
      if (tokens.length > 0) directives.set(tokens[0].toLowerCase(), tokens.slice(1));
    }

    const problems = [];
    const expectDirective = (name, value) => {
      if (!directives.has(name)) problems.push(`${name} missing`);
      else if (value && !directives.get(name).includes(value)) {
        problems.push(`${name} lacks ${value}`);
      }
    };

    expectDirective('default-src', "'self'");
    expectDirective('object-src', "'none'");
    expectDirective('frame-ancestors', "'none'");
    expectDirective('script-src', "'self'");
    if (!directives.has('script-src') || !directives.get('script-src').includes("'unsafe-inline'")) {
      problems.push("script-src lacks 'unsafe-inline' (Next.js inline scripts)");
    }
    if (directives.get('script-src')?.includes("'unsafe-eval'")) {
      problems.push("script-src allows 'unsafe-eval' (development build?)");
    }
    if (directives.get('connect-src')?.includes('*')) {
      problems.push('connect-src is a wildcard');
    }

    record(
      scope,
      'Content-Security-Policy',
      problems.length === 0,
      problems.length === 0 ? undefined : problems.join(', '),
    );
  }

  for (const [name, { label, value: expected }] of Object.entries(EXPECTED_HEADERS)) {
    const actual = headers.get(name);
    if (!actual) record(scope, label, false, 'header missing');
    else record(scope, label, actual.trim().toLowerCase() === expected.toLowerCase(), actual);
  }

  const permissions = headers.get('permissions-policy');
  if (!permissions) {
    record(scope, 'Permissions-Policy', false, 'header missing');
  } else {
    const missing = ['camera', 'microphone', 'geolocation', 'payment', 'usb'].filter(
      (feature) => !new RegExp(`(^|[,\\s])${feature}\\s*=\\s*\\(`).test(permissions),
    );
    record(
      scope,
      'Permissions-Policy',
      missing.length === 0,
      missing.length === 0 ? permissions : `missing ${missing.join(', ')}`,
    );
  }
}

function readAuthOrigin(providers) {
  const entries = Object.values(providers ?? {}).filter(
    (provider) => provider && typeof provider === 'object',
  );
  for (const provider of entries) {
    for (const field of ['signinUrl', 'callbackUrl']) {
      if (typeof provider[field] === 'string') {
        try {
          return new URL(provider[field]).origin;
        } catch {
          // Ignore malformed values and try the next field.
        }
      }
    }
  }
  return null;
}

const { base, expectedOrigin } = parseArgs(process.argv.slice(2));

console.log(`\nRelease preflight for ${base}`);
console.log(`Expected auth origin: ${expectedOrigin}`);
console.log('='.repeat(60));

console.log('\nAuth origin (/api/auth/providers)');
let providersBody = null;
let providersHeaders = null;
try {
  const { response, body } = await get(base, '/api/auth/providers');
  providersHeaders = response.headers;
  if (!response.ok) {
    record('api', 'HTTP status', false, `${response.status} ${response.statusText} (protected deployment?)`);
  } else if (!(response.headers.get('content-type') ?? '').includes('application/json')) {
    record('api', 'JSON response', false, `content-type ${response.headers.get('content-type')}`);
  } else {
    providersBody = JSON.parse(body);
    record('api', 'JSON response', true);
  }
} catch (error) {
  record('api', 'Request', false, error instanceof Error ? error.message : String(error));
}

if (providersBody) {
  const authOrigin = readAuthOrigin(providersBody);
  if (!authOrigin) {
    record('api', 'Auth origin reported', false, 'no signinUrl/callbackUrl in response');
  } else {
    record(
      'api',
      'Auth origin matches',
      authOrigin.toLowerCase() === expectedOrigin.toLowerCase(),
      `reported ${authOrigin}`,
    );
    for (const [id, provider] of Object.entries(providersBody)) {
      if (provider && typeof provider === 'object' && provider.type === 'credentials') {
        record('api', `Credentials provider "${id}"`, true);
      }
    }
  }

  checkHeaders('api', providersHeaders);
}

console.log('\nLiveness (/api/health)');
try {
  const { response, json } = await getJson(base, '/api/health');
  record('health', 'HTTP status', response.status === 200, String(response.status));
  record('health', 'status "ok"', json?.status === 'ok', json?.status ?? 'no JSON body');
  if (typeof json?.version === 'string' && json.version.trim() !== '') {
    record('health', 'version reported', true, json.version);
  }
} catch (error) {
  record('health', 'Request', false, error instanceof Error ? error.message : String(error));
}

console.log('\nReadiness (/api/ready)');
try {
  const { response, json } = await getJson(base, '/api/ready');
  const databaseOk = json?.checks?.database === 'ok';
  record(
    'ready',
    'HTTP status',
    response.status === 200,
    response.status === 503 ? '503 (database unavailable)' : String(response.status),
  );
  record(
    'ready',
    'status "ready"',
    response.status === 200 && json?.status === 'ready',
    json?.status ?? 'no JSON body',
  );
  record('ready', 'database check', databaseOk, json?.checks?.database ?? 'missing');

  // The route promises `Cache-Control: no-store` on both 200 and 503 answers.
  const cacheControl = response.headers.get('cache-control') ?? '';
  const noStore = cacheControl
    .toLowerCase()
    .split(',')
    .some((directive) => directive.trim() === 'no-store');
  record('ready', 'Cache-Control no-store', noStore, cacheControl || 'header missing');
} catch (error) {
  record('ready', 'Request', false, error instanceof Error ? error.message : String(error));
}

console.log('\nSecurity headers (API response)');
if (providersHeaders) {
  checkHeaders('api', providersHeaders);
} else {
  record('api', 'Response headers', false, 'no headers from /api/auth/providers');
}

console.log('\nSecurity headers (HTML document)');
try {
  const { response } = await get(base, '/');
  record('page', 'HTTP status', response.ok, `${response.status} ${response.url}`);
  checkHeaders('page', response.headers);
} catch (error) {
  record('page', 'Request', false, error instanceof Error ? error.message : String(error));
}

const failed = results.filter((entry) => !entry.ok);
console.log('\n' + '='.repeat(60));
console.log(`Result: ${results.length - failed.length}/${results.length} checks passed`);

if (failed.length > 0) {
  console.error('\nPreflight FAILED:');
  for (const entry of failed) {
    console.error(`  - [${entry.scope}] ${entry.name}${entry.detail ? `: ${entry.detail}` : ''}`);
  }
  process.exit(1);
}

console.log('\nPreflight passed.');
process.exit(0);
