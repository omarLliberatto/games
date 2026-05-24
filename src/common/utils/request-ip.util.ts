import { isIP } from 'node:net';
import { Request } from 'express';

type HeaderValue = string | string[] | undefined;
type RequestLike = Pick<Request, 'headers' | 'ip' | 'ips'> & {
  socket?: {
    remoteAddress?: string;
  };
};

export function getPublicClientIp(req: RequestLike): string | null {
  const candidates = [
    ...getForwardedHeaderCandidates(req.headers.forwarded),
    ...getHeaderIpCandidates(req.headers['cf-connecting-ip']),
    ...getHeaderIpCandidates(req.headers['true-client-ip']),
    ...getHeaderIpCandidates(req.headers['x-forwarded-for']),
    ...getHeaderIpCandidates(req.headers['x-real-ip']),
    ...getIpCandidates(req.ips ?? []),
    ...getIpCandidates([req.ip, req.socket?.remoteAddress]),
  ];

  return candidates.find(isPublicIp) ?? null;
}

function getHeaderIpCandidates(header: HeaderValue): string[] {
  return getHeaderValues(header).flatMap((value) =>
    getIpCandidates(value.split(',')),
  );
}

function getForwardedHeaderCandidates(header: HeaderValue): string[] {
  return getHeaderValues(header).flatMap((value) => {
    const segments = value
      .split(',')
      .flatMap((entry) => entry.split(';'))
      .map((segment) => segment.trim());

    const forwardedForValues = segments
      .filter((segment) => segment.toLowerCase().startsWith('for='))
      .map((segment) => segment.slice(4));

    return getIpCandidates(forwardedForValues);
  });
}

function getHeaderValues(header: HeaderValue): string[] {
  const values = Array.isArray(header) ? header : [header];

  return values
    .filter((value): value is string => typeof value === 'string')
    .map((value) => value.trim())
    .filter(Boolean);
}

function getIpCandidates(values: Array<string | undefined>): string[] {
  return values
    .map(normalizeIp)
    .filter((value): value is string => Boolean(value));
}

function normalizeIp(value: string | undefined): string | null {
  const normalized = value?.trim().replace(/^"|"$/g, '');
  if (
    !normalized ||
    normalized.toLowerCase() === 'unknown' ||
    normalized.startsWith('_')
  ) {
    return null;
  }

  const bracketedIp = normalized.match(/^\[([^\]]+)\](?::\d+)?$/);
  if (bracketedIp) {
    return normalizeIpv6Zone(bracketedIp[1]);
  }

  const ipv4MappedIp = normalized.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (ipv4MappedIp) {
    return ipv4MappedIp[1];
  }

  const ipv4WithPort = normalized.match(/^(\d+\.\d+\.\d+\.\d+):\d+$/);
  if (ipv4WithPort) {
    return ipv4WithPort[1];
  }

  return normalizeIpv6Zone(normalized);
}

function normalizeIpv6Zone(ip: string): string | null {
  const [withoutZone] = ip.split('%');
  return isIP(withoutZone) ? withoutZone : null;
}

function isPublicIp(ip: string): boolean {
  return isIP(ip) !== 0 && !isLocalIp(ip) && !isPrivateIp(ip);
}

function isLocalIp(ip: string): boolean {
  if (ip === '::1') {
    return true;
  }

  const parts = getIpv4Parts(ip);
  return Boolean(parts && parts[0] === 127);
}

function isPrivateIp(ip: string): boolean {
  const ipv4Parts = getIpv4Parts(ip);
  if (ipv4Parts) {
    const [first, second] = ipv4Parts;

    return (
      first === 10 ||
      (first === 100 && second >= 64 && second <= 127) ||
      (first === 169 && second === 254) ||
      (first === 172 && second >= 16 && second <= 31) ||
      (first === 192 && second === 168)
    );
  }

  const lowercaseIp = ip.toLowerCase();
  return (
    lowercaseIp.startsWith('fc') ||
    lowercaseIp.startsWith('fd') ||
    lowercaseIp.startsWith('fe80:')
  );
}

function getIpv4Parts(ip: string): [number, number, number, number] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) {
    return null;
  }

  const octets = parts.map((part) => Number(part));
  if (
    octets.some(
      (octet, index) =>
        !Number.isInteger(octet) ||
        octet < 0 ||
        octet > 255 ||
        parts[index] !== String(octet),
    )
  ) {
    return null;
  }

  return octets as [number, number, number, number];
}
