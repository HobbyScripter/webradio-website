/**
 * @jest-environment node
 */
import { errorResponse, isSameOriginRequest, isStrictSameOriginRequest } from '../api-response';

function request(headers: Record<string, string>): Request {
  return new Request('http://127.0.0.1:3000/api/admin/users/role', {
    method: 'POST',
    headers,
  });
}

describe('isSameOriginRequest', () => {
  const originalUrl = process.env['NEXTAUTH_URL'];

  afterEach(() => {
    if (originalUrl === undefined) {
      delete process.env['NEXTAUTH_URL'];
    } else {
      process.env['NEXTAUTH_URL'] = originalUrl;
    }
  });

  it('allows non-browser requests without an Origin header', () => {
    expect(isSameOriginRequest(request({ host: '127.0.0.1:3000' }))).toBe(true);
  });

  it('allows an Origin that matches the request host', () => {
    expect(
      isSameOriginRequest(
        request({ host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' }),
      ),
    ).toBe(true);
  });

  it('rejects a foreign Origin', () => {
    delete process.env['NEXTAUTH_URL'];
    expect(
      isSameOriginRequest(request({ host: '127.0.0.1:3000', origin: 'https://evil.example' })),
    ).toBe(false);
  });

  it('accepts the configured NEXTAUTH_URL origin behind a proxy', () => {
    process.env['NEXTAUTH_URL'] = 'https://webradio.example';
    expect(
      isSameOriginRequest(
        request({ host: 'internal:3000', origin: 'https://webradio.example' }),
      ),
    ).toBe(true);
  });

  it('rejects an unparsable Origin', () => {
    expect(isSameOriginRequest(request({ host: '127.0.0.1:3000', origin: 'not a url' }))).toBe(
      false,
    );
  });
});

describe('errorResponse', () => {
  it('returns a generic body for internal errors', async () => {
    const response = errorResponse('test', new Error('relation "User" does not exist'));
    expect(response.status).toBe(500);

    const body = (await response.json()) as { error: string; message: string };
    expect(body.error).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(body)).not.toMatch(/relation|User/);
  });
});

describe('isStrictSameOriginRequest', () => {
  const env = process.env as Record<string, string | undefined>;
  const originalUrl = env['NEXTAUTH_URL'];
  const originalNodeEnv = env['NODE_ENV'];
  afterEach(() => {
    if (originalUrl === undefined) delete env['NEXTAUTH_URL'];
    else env['NEXTAUTH_URL'] = originalUrl;
    if (originalNodeEnv === undefined) delete env['NODE_ENV'];
    else env['NODE_ENV'] = originalNodeEnv;
  });
  it('rejects a missing Origin header (no blanket fallback)', () => {
    delete env['NEXTAUTH_URL'];
    expect(isStrictSameOriginRequest(request({ host: '127.0.0.1:3000' }))).toBe(false);
  });
  it('rejects a foreign, malformed or opaque Origin', () => {
    delete env['NEXTAUTH_URL'];
    expect(isStrictSameOriginRequest(request({ host: '127.0.0.1:3000', origin: 'https://evil.example' }))).toBe(false);
    expect(isStrictSameOriginRequest(request({ host: '127.0.0.1:3000', origin: 'not a url' }))).toBe(false);
    expect(isStrictSameOriginRequest(request({ host: '127.0.0.1:3000', origin: 'null' }))).toBe(false);
    expect(isStrictSameOriginRequest(request({ host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000/path' }))).toBe(false);
  });
  it('accepts a loopback Host fallback outside production', () => {
    delete env['NEXTAUTH_URL'];
    env['NODE_ENV'] = 'test';
    expect(isStrictSameOriginRequest(request({ host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' }))).toBe(true);
    expect(isStrictSameOriginRequest(request({ host: 'localhost:3000', origin: 'http://localhost:3000' }))).toBe(true);
    expect(isStrictSameOriginRequest(request({ host: 'localhost:3001', origin: 'http://localhost:3000' }))).toBe(false);
  });
  it('does not trust X-Forwarded-Host or arbitrary non-loopback Host headers', () => {
    delete env['NEXTAUTH_URL'];
    env['NODE_ENV'] = 'test';
    expect(isStrictSameOriginRequest(request({ host: 'internal:3000', 'x-forwarded-host': 'evil.example', origin: 'https://evil.example' }))).toBe(false);
    expect(isStrictSameOriginRequest(request({ host: 'evil.example', 'x-forwarded-host': 'evil.example', origin: 'https://evil.example' }))).toBe(false);
  });
  it('prefers NEXTAUTH_URL as the only trusted origin', () => {
    env['NEXTAUTH_URL'] = 'https://webradio.example';
    expect(isStrictSameOriginRequest(request({ host: 'internal:3000', origin: 'https://webradio.example' }))).toBe(true);
    expect(isStrictSameOriginRequest(request({ host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' }))).toBe(false);
    expect(isStrictSameOriginRequest(request({ host: 'internal:3000', origin: 'https://evil.example' }))).toBe(false);
  });
  it('fails closed in production when NEXTAUTH_URL is missing', () => {
    delete env['NEXTAUTH_URL'];
    env['NODE_ENV'] = 'production';
    expect(isStrictSameOriginRequest(request({ host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' }))).toBe(false);
  });
});
