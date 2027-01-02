import { hashRateLimitKey, normalizeRateLimitIdentifier } from '@/lib/rate-limit';

describe('hashRateLimitKey', () => {
  const saved = process.env['NEXTAUTH_SECRET'];

  afterEach(() => {
    if (saved === undefined) {
      delete process.env['NEXTAUTH_SECRET'];
    } else {
      process.env['NEXTAUTH_SECRET'] = saved;
    }
  });

  it('uses a keyed HMAC-SHA-256 and normalizes the identifier', () => {
    process.env['NEXTAUTH_SECRET'] = 'secret-a';
    const first = hashRateLimitKey('loginIp', ' 203.0.113.9 ', 1000);
    const normalized = hashRateLimitKey('loginIp', '203.0.113.9', 1000);

    process.env['NEXTAUTH_SECRET'] = 'secret-b';
    const otherSecret = hashRateLimitKey('loginIp', '203.0.113.9', 1000);

    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(first).toBe(normalized);
    expect(otherSecret).not.toBe(first);
    expect(normalizeRateLimitIdentifier('  A@B.EXAMPLE ')).toBe('a@b.example');
  });

  it('fails closed in production when NEXTAUTH_SECRET is missing', () => {
    const env = process.env as Record<string, string | undefined>;
    const previousNodeEnv = env['NODE_ENV'];
    env['NEXTAUTH_SECRET'] = '';
    env['NODE_ENV'] = 'production';
    try {
      expect(() => hashRateLimitKey('loginIp', '203.0.113.9', 1000)).toThrow(
        /NEXTAUTH_SECRET/,
      );
    } finally {
      env['NODE_ENV'] = previousNodeEnv;
    }
  });
});
