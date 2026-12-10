/**
 * @jest-environment node
 *
 * SSRF protection for the stream reachability check. Covers IPv4, IPv6,
 * IPv4-mapped/NAT64 forms, DNS answers that change after validation (rebinding)
 * and redirects to internal targets.
 */
import {
  StreamSecurityService,
  isBlockedAddress,
  isBlockedHostname,
  normalizeHost,
  MAX_REDIRECTS,
} from '../stream-security';

describe('isBlockedAddress', () => {
  it.each([
    '127.0.0.1',
    '127.255.255.254',
    '10.0.0.1',
    '10.255.255.255',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.0.1',
    '169.254.169.254',
    '0.0.0.0',
    '100.64.0.1',
    '192.0.2.10',
    '198.18.0.1',
    '224.0.0.1',
    '255.255.255.255',
  ])('blocks private/reserved IPv4 %s', (address) => {
    expect(isBlockedAddress(address)).toBe(true);
  });

  it.each(['8.8.8.8', '1.1.1.1', '93.184.216.34', '172.32.0.1', '192.169.0.1'])(
    'allows public IPv4 %s',
    (address) => {
      expect(isBlockedAddress(address)).toBe(false);
    },
  );

  it.each([
    '::1',
    '::',
    'fc00::1',
    'fd12:3456::1',
    'fe80::1',
    'ff02::1',
    '::ffff:127.0.0.1',
    '::ffff:10.0.0.1',
    '64:ff9b::7f00:1',
    '2001:db8::1',
  ])('blocks private/reserved IPv6 %s', (address) => {
    expect(isBlockedAddress(address)).toBe(true);
  });

  it.each(['2606:4700:4700::1111', '2a00:1450:4001:80b::200e'])(
    'allows public IPv6 %s',
    (address) => {
      expect(isBlockedAddress(address)).toBe(false);
    },
  );

  it('refuses input it cannot classify', () => {
    expect(isBlockedAddress('not-an-ip')).toBe(true);
  });
});

describe('hostname handling', () => {
  it('normalizes brackets, zones and trailing dots', () => {
    expect(normalizeHost('[::1]')).toBe('::1');
    expect(normalizeHost('Example.COM.')).toBe('example.com');
    expect(normalizeHost('fe80::1%eth0')).toBe('fe80::1');
  });

  it.each(['localhost', 'app.localhost', 'printer.local', 'metadata.internal'])(
    'blocks local hostname %s',
    (host) => {
      expect(isBlockedHostname(host)).toBe(true);
    },
  );
});

describe('validateStreamUrl', () => {
  it('accepts HTTP and HTTPS', () => {
    expect(StreamSecurityService.validateStreamUrl('http://example.com/a.mp3').valid).toBe(true);
    expect(StreamSecurityService.validateStreamUrl('https://example.com/a.mp3').valid).toBe(true);
  });

  it('rejects other protocols and malformed URLs', () => {
    expect(StreamSecurityService.validateStreamUrl('ftp://example.com/a.mp3').valid).toBe(false);
    expect(StreamSecurityService.validateStreamUrl('file:///etc/passwd').valid).toBe(false);
    expect(StreamSecurityService.validateStreamUrl('javascript:alert(1)').valid).toBe(false);
    expect(StreamSecurityService.validateStreamUrl('not a url').valid).toBe(false);
  });

  it('rejects credentials in the URL', () => {
    expect(
      StreamSecurityService.validateStreamUrl('https://user:pass@example.com/a.mp3').valid,
    ).toBe(false);
  });

  it('rejects localhost and private literals', () => {
    expect(StreamSecurityService.validateStreamUrl('http://localhost:8000/a').valid).toBe(false);
    expect(StreamSecurityService.validateStreamUrl('http://127.0.0.1/a').valid).toBe(false);
    expect(StreamSecurityService.validateStreamUrl('http://[::1]/a').valid).toBe(false);
    expect(StreamSecurityService.validateStreamUrl('http://10.1.2.3/a').valid).toBe(false);
    expect(StreamSecurityService.validateStreamUrl('http://169.254.169.254/latest').valid).toBe(
      false,
    );
  });
});

describe('checkStreamReachability', () => {
  const publicAddress = { address: '93.184.216.34', family: 4 };

  it('pins the validated address and never re-resolves (DNS rebinding)', async () => {
    const resolve = jest
      .fn()
      .mockResolvedValueOnce([publicAddress])
      // A second answer would be internal; it must never be consulted.
      .mockResolvedValue([{ address: '127.0.0.1', family: 4 }]);
    const request = jest.fn().mockResolvedValue({ status: 200 });

    const result = await StreamSecurityService.checkStreamReachability(
      'https://stream.example.com/live.mp3',
      { resolve, request },
    );

    expect(result.reachable).toBe(true);
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0].address).toBe('93.184.216.34');
  });

  it('refuses a hostname that resolves to an internal address before connecting', async () => {
    const resolve = jest.fn().mockResolvedValue([{ address: '10.0.0.5', family: 4 }]);
    const request = jest.fn();

    const result = await StreamSecurityService.checkStreamReachability(
      'https://internal.example.com/stream',
      { resolve, request },
    );

    expect(result.reachable).toBe(false);
    expect(result.error).toContain('Private IP');
    expect(request).not.toHaveBeenCalled();
  });

  it('refuses when any DNS answer is internal, even if another is public', async () => {
    const resolve = jest.fn().mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
      { address: '192.168.1.10', family: 4 },
    ]);
    const request = jest.fn();

    const result = await StreamSecurityService.checkStreamReachability(
      'https://mixed.example.com/stream',
      { resolve, request },
    );

    expect(result.reachable).toBe(false);
    expect(request).not.toHaveBeenCalled();
  });

  it('revalidates every redirect hop and refuses a redirect to localhost', async () => {
    const resolve = jest.fn().mockResolvedValue([publicAddress]);
    const request = jest
      .fn()
      .mockResolvedValueOnce({ status: 302, location: 'http://127.0.0.1/admin' });

    const result = await StreamSecurityService.checkStreamReachability(
      'https://stream.example.com/live',
      { resolve, request },
    );

    expect(result.reachable).toBe(false);
    expect(result.error).toMatch(/Localhost|Private IP/);
    // The second hop never reaches the transport.
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('follows a public redirect and reports the hop count', async () => {
    const resolve = jest.fn().mockResolvedValue([publicAddress]);
    const request = jest
      .fn()
      .mockResolvedValueOnce({ status: 301, location: 'https://cdn.example.net/live' })
      .mockResolvedValueOnce({ status: 200 });

    const result = await StreamSecurityService.checkStreamReachability(
      'https://stream.example.com/live',
      { resolve, request },
    );

    expect(result.reachable).toBe(true);
    expect(result.status).toBe(200);
    expect(result.redirects).toBe(1);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('stops after the redirect limit', async () => {
    const resolve = jest.fn().mockResolvedValue([publicAddress]);
    // A different target on every hop, so this is a chain and not a loop.
    const request = jest.fn().mockImplementation(async ({ url }: { url: URL }) => ({
      status: 302,
      location: `${url.pathname}/next`,
    }));

    const result = await StreamSecurityService.checkStreamReachability(
      'https://stream.example.com/live',
      { resolve, request },
    );

    expect(result.reachable).toBe(false);
    expect(result.error).toBe('Zu viele Weiterleitungen');
    expect(request).toHaveBeenCalledTimes(MAX_REDIRECTS + 1);
  });

  it('detects a redirect loop', async () => {
    const resolve = jest.fn().mockResolvedValue([publicAddress]);
    const request = jest
      .fn()
      .mockResolvedValueOnce({ status: 302, location: 'https://stream.example.com/live' });

    const result = await StreamSecurityService.checkStreamReachability(
      'https://stream.example.com/live',
      { resolve, request },
    );

    expect(result.reachable).toBe(false);
    expect(result.error).toBe('Weiterleitungsschleife erkannt');
  });

  it('reports an unreachable stream without leaking the transport error', async () => {
    const resolve = jest.fn().mockResolvedValue([publicAddress]);
    const request = jest.fn().mockRejectedValue(new Error('connect ECONNREFUSED 10.0.0.1'));

    const result = await StreamSecurityService.checkStreamReachability(
      'https://stream.example.com/live',
      { resolve, request },
    );

    expect(result.reachable).toBe(false);
    expect(result.error).toBe('Stream nicht erreichbar');
    expect(result.error).not.toContain('10.0.0.1');
  });

  it('treats a failed DNS lookup as unreachable', async () => {
    const resolve = jest.fn().mockRejectedValue(new Error('ENOTFOUND'));
    const request = jest.fn();

    const result = await StreamSecurityService.checkStreamReachability(
      'https://does-not-exist.example/live',
      { resolve, request },
    );

    expect(result.reachable).toBe(false);
    expect(request).not.toHaveBeenCalled();
  });
});
