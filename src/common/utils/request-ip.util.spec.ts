import { getPublicClientIp } from './request-ip.util';

describe('getPublicClientIp', () => {
  it('returns the public IP from x-forwarded-for when proxy IPs are present first', () => {
    const ip = getPublicClientIp({
      headers: {
        'x-forwarded-for': '10.1.25.47, 198.51.100.10',
      },
      ip: '10.1.11.253',
      ips: [],
      socket: { remoteAddress: '10.1.11.253' },
    } as any);

    expect(ip).toBe('198.51.100.10');
  });

  it('reads RFC Forwarded headers and normalizes ports', () => {
    const ip = getPublicClientIp({
      headers: {
        forwarded: 'for=10.1.25.47;proto=https, for="198.51.100.12:443"',
      },
      ip: '10.1.11.253',
      ips: [],
      socket: { remoteAddress: '10.1.11.253' },
    } as any);

    expect(ip).toBe('198.51.100.12');
  });

  it('returns null when only private/internal IPs are available', () => {
    const ip = getPublicClientIp({
      headers: {
        'x-forwarded-for': '10.1.25.47, 172.16.0.10',
        'x-real-ip': '192.168.1.10',
      },
      ip: '10.1.11.253',
      ips: [],
      socket: { remoteAddress: '10.1.11.253' },
    } as any);

    expect(ip).toBeNull();
  });
});
