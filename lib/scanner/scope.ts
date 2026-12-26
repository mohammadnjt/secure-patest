// Scope matching and target-address policy. Pure functions: no I/O.
import { BlockList, isIP } from 'node:net';

export type ScopeKind = 'host' | 'wildcard' | 'ip' | 'cidr';
export type ScopeRule = { kind: ScopeKind; value: string };

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

/** Lowercased ASCII (punycode) hostname, or null if `raw` is not a plain hostname. */
export function normalizeHostname(raw: string): string | null {
  const input = raw.trim().toLowerCase().replace(/\.$/, '');
  if (!input || /[\s/:@?#[\]\\]/.test(input)) return null;
  let host: string;
  try {
    host = new URL(`http://${input}`).hostname;
  } catch {
    return null;
  }
  if (isIP(host) || host.length > 253) return null;
  const labels = host.split('.');
  if (labels.length < 2 || !labels.every((l) => LABEL.test(l))) return null;
  if (/^[0-9]+$/.test(labels[labels.length - 1])) return null; // e.g. 1.2.3 or 10.0.0.999
  return host;
}

function normalizeIp(raw: string): string | null {
  const ip = raw.trim().toLowerCase().replace(/^\[|\]$/g, '');
  return isIP(ip) ? ip : null;
}

/** Validates what an operator typed for a scope entry and returns its canonical form. */
export function parseScopeValue(kind: ScopeKind, raw: string): { value: string } | { error: string } {
  switch (kind) {
    case 'host': {
      const host = normalizeHostname(raw);
      return host ? { value: host } : { error: 'Enter a hostname such as app.example.com (no scheme, port or path).' };
    }
    case 'wildcard': {
      const m = raw.trim().toLowerCase().match(/^\*\.(.+)$/);
      const base = m ? normalizeHostname(m[1]) : null;
      return base
        ? { value: `*.${base}` }
        : { error: 'Enter a wildcard such as *.example.com. It covers subdomains, not the apex itself.' };
    }
    case 'ip': {
      const ip = normalizeIp(raw);
      return ip ? { value: ip } : { error: 'Enter a single IPv4 or IPv6 address.' };
    }
    case 'cidr': {
      const [addr, bits, extra] = raw.trim().split('/');
      const ip = addr ? normalizeIp(addr) : null;
      const prefix = Number(bits);
      if (!ip || extra !== undefined || !/^\d+$/.test(bits ?? '')) return { error: 'Enter a range such as 203.0.113.0/24.' };
      const v = isIP(ip);
      const min = v === 4 ? 16 : 64;
      const max = v === 4 ? 32 : 128;
      if (prefix < min || prefix > max) return { error: `Prefix must be between /${min} and /${max}.` };
      return { value: `${ip}/${prefix}` };
    }
  }
}

/** Hostname of a URL without IPv6 brackets or trailing dot. */
export function urlHost(url: URL): string {
  return url.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
}

export function hostInScope(host: string, scope: ScopeRule): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  switch (scope.kind) {
    case 'host':
      return h === scope.value;
    case 'wildcard':
      return h.endsWith(scope.value.slice(1)) && h.length > scope.value.length - 1;
    case 'ip': {
      const v = isIP(h);
      if (!v) return false;
      const list = new BlockList();
      list.addAddress(scope.value, isIP(scope.value) === 6 ? 'ipv6' : 'ipv4');
      return list.check(h, v === 6 ? 'ipv6' : 'ipv4');
    }
    case 'cidr': {
      const v = isIP(h);
      if (!v) return false;
      const [net, bits] = scope.value.split('/');
      const type = isIP(net) === 6 ? 'ipv6' : 'ipv4';
      const list = new BlockList();
      list.addSubnet(net, Number(bits), type);
      return list.check(h, v === 6 ? 'ipv6' : 'ipv4');
    }
  }
}

/** A scan target must be an http(s) URL with no credentials whose host the scope covers. */
export function parseTarget(raw: string, scope: ScopeRule): { url: URL } | { error: string } {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { error: 'Target must be a full URL, e.g. https://app.example.com/' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { error: 'Only http and https targets are supported.' };
  if (url.username || url.password) return { error: 'Do not put credentials in the target URL.' };
  url.hash = '';
  if (!hostInScope(urlHost(url), scope)) {
    return { error: `${urlHost(url)} is not covered by the selected scope (${scope.value}).` };
  }
  return { url };
}

// ---- Address policy (SSRF guard) ----

export type AddressClass = 'public' | 'private' | 'loopback' | 'link-local' | 'reserved';

const ranges: Array<[AddressClass, string, number, 'ipv4' | 'ipv6']> = [
  ['loopback', '127.0.0.0', 8, 'ipv4'],
  ['loopback', '::1', 128, 'ipv6'],
  ['private', '10.0.0.0', 8, 'ipv4'],
  ['private', '172.16.0.0', 12, 'ipv4'],
  ['private', '192.168.0.0', 16, 'ipv4'],
  ['private', '100.64.0.0', 10, 'ipv4'],
  ['private', 'fc00::', 7, 'ipv6'],
  ['link-local', '169.254.0.0', 16, 'ipv4'],
  ['link-local', 'fe80::', 10, 'ipv6'],
  ['reserved', '0.0.0.0', 8, 'ipv4'],
  ['reserved', '192.0.0.0', 24, 'ipv4'],
  ['reserved', '198.18.0.0', 15, 'ipv4'],
  ['reserved', '224.0.0.0', 4, 'ipv4'],
  ['reserved', '240.0.0.0', 4, 'ipv4'],
  ['reserved', '::', 128, 'ipv6'],
  ['reserved', '64:ff9b::', 96, 'ipv6'],
  ['reserved', '2002::', 16, 'ipv6'],
  ['reserved', 'ff00::', 8, 'ipv6'],
];

const lists = new Map<AddressClass, BlockList>();
for (const [cls, net, bits, type] of ranges) {
  if (!lists.has(cls)) lists.set(cls, new BlockList());
  lists.get(cls)!.addSubnet(net, bits, type);
}

export function classifyAddress(address: string): AddressClass {
  let ip = address.toLowerCase();
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) ip = mapped[1];
  const v = isIP(ip);
  if (!v) return 'reserved';
  const type = v === 6 ? 'ipv6' : 'ipv4';
  for (const cls of ['loopback', 'link-local', 'reserved', 'private'] as const) {
    if (lists.get(cls)!.check(ip, type)) return cls;
  }
  return 'public';
}

/**
 * Whether the scanner may connect to `address`. Link-local (cloud metadata) and
 * reserved ranges are never allowed; loopback and private ranges only when the
 * operator opted in for internal engagements.
 */
export function addressAllowed(address: string, allowPrivate: boolean): { ok: true } | { ok: false; reason: string } {
  const cls = classifyAddress(address);
  if (cls === 'public') return { ok: true };
  if ((cls === 'private' || cls === 'loopback') && allowPrivate) return { ok: true };
  const hint = cls === 'private' || cls === 'loopback' ? ' Set SECSCAN_ALLOW_PRIVATE_TARGETS=1 for internal engagements.' : '';
  return { ok: false, reason: `${address} is a ${cls} address; the scanner will not connect to it.${hint}` };
}
