// HTTP client for scans. Every request is checked against the scope, connects only
// to a validated, pinned address (no DNS rebinding), is rate limited and counted
// against a budget, and never follows a redirect out of scope.
import http from 'node:http';
import https from 'node:https';
import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP, type LookupFunction } from 'node:net';
import type { Readable } from 'node:stream';
import { setTimeout as sleep } from 'node:timers/promises';
import zlib from 'node:zlib';
import { addressAllowed, urlHost } from './scope.ts';

export type HttpResponse = {
  url: string;
  status: number;
  headers: Record<string, string>;
  /** Set-Cookie lines from every hop of the redirect chain. */
  setCookies: string[];
  body: string;
  bytes: Buffer;
  truncated: boolean;
  chain: string[];
  rawRequest: string;
};

export type RequestOptions = {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  /** Follow up to this many in-scope redirects (default 0). */
  follow?: number;
  /** Stop reading the body after this many bytes (default 2 MiB). */
  maxBody?: number;
};

export type HttpClient = {
  request(url: URL | string, opts?: RequestOptions): Promise<HttpResponse>;
  /** Resolves and validates a host, then pins it for the rest of the scan. */
  resolve(host: string): Promise<string>;
  requestCount(): number;
};

export class ScopeError extends Error {}
export class BudgetError extends Error {}

export type HttpConfig = {
  inScope: (url: URL) => boolean;
  allowPrivate: boolean;
  signal: AbortSignal;
  requestsPerSecond: number;
  maxRequests: number;
  timeoutMs?: number;
  userAgent: string;
};

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

export function createHttp(cfg: HttpConfig): HttpClient {
  const pins = new Map<string, Promise<{ address: string; family: number }>>();
  let count = 0;
  let nextSlot = 0;

  function pin(host: string) {
    let p = pins.get(host);
    if (!p) {
      p = (async () => {
        if (isIP(host)) {
          const verdict = addressAllowed(host, cfg.allowPrivate);
          if (!verdict.ok) throw new ScopeError(verdict.reason);
          return { address: host, family: isIP(host) };
        }
        const addrs = await dnsLookup(host, { all: true, verbatim: true });
        if (addrs.length === 0) throw new Error(`${host} did not resolve`);
        // Refuse the host if any answer is forbidden, not just the first one.
        for (const a of addrs) {
          const verdict = addressAllowed(a.address, cfg.allowPrivate);
          if (!verdict.ok) throw new ScopeError(`${host} resolves to ${verdict.reason}`);
        }
        return addrs[0];
      })();
      pins.set(host, p);
    }
    return p;
  }

  async function throttle() {
    if (++count > cfg.maxRequests) throw new BudgetError(`Request budget of ${cfg.maxRequests} requests used up`);
    const now = Date.now();
    const wait = Math.max(0, nextSlot - now);
    nextSlot = Math.max(now, nextSlot) + 1000 / cfg.requestsPerSecond;
    if (wait > 0) await sleep(wait, undefined, { signal: cfg.signal });
  }

  async function once(url: URL, opts: RequestOptions): Promise<HttpResponse> {
    if (!cfg.inScope(url)) throw new ScopeError(`${url.href} is outside the approved scope`);
    cfg.signal.throwIfAborted();
    await throttle();
    const host = urlHost(url);
    const target = await pin(host);
    const lookup: LookupFunction = (_hostname, options, cb) => {
      if (options?.all) (cb as (e: null, a: { address: string; family: number }[]) => void)(null, [target]);
      else cb(null, target.address, target.family);
    };
    const method = opts.method ?? 'GET';
    const headers: Record<string, string> = {
      'user-agent': cfg.userAgent,
      accept: '*/*',
      'accept-encoding': 'gzip, deflate, br',
    };
    for (const [k, v] of Object.entries(opts.headers ?? {})) headers[k.toLowerCase()] = v;
    const rawRequest =
      `${method} ${url.pathname}${url.search} HTTP/1.1\nHost: ${url.host}\n` +
      Object.entries(headers)
        .map(([k, v]) => `${k}: ${v}`)
        .join('\n') +
      (opts.body ? `\n\n${opts.body}` : '');
    const maxBody = opts.maxBody ?? 2 * 1024 * 1024;
    const lib = url.protocol === 'https:' ? https : http;

    return new Promise<HttpResponse>((resolve, reject) => {
      const req = lib.request(
        url,
        {
          method,
          headers,
          lookup,
          agent: false,
          // Certificate problems are reported by the TLS check; they must not stop the scan.
          rejectUnauthorized: false,
          servername: isIP(host) ? undefined : host,
          signal: AbortSignal.any([cfg.signal, AbortSignal.timeout(cfg.timeoutMs ?? 15_000)]),
        },
        (res) => {
          const encoding = String(res.headers['content-encoding'] ?? '').toLowerCase();
          let stream: Readable = res;
          if (method !== 'HEAD') {
            if (encoding === 'gzip' || encoding === 'x-gzip') stream = res.pipe(zlib.createGunzip());
            else if (encoding === 'deflate') stream = res.pipe(zlib.createInflate());
            else if (encoding === 'br') stream = res.pipe(zlib.createBrotliDecompress());
          }
          const chunks: Buffer[] = [];
          let size = 0;
          let truncated = false;
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            const bytes = Buffer.concat(chunks);
            const flat: Record<string, string> = {};
            for (const [k, v] of Object.entries(res.headers)) {
              if (k !== 'set-cookie' && v !== undefined) flat[k] = Array.isArray(v) ? v.join(', ') : v;
            }
            resolve({
              url: url.href,
              status: res.statusCode ?? 0,
              headers: flat,
              setCookies: res.headers['set-cookie'] ?? [],
              body: bytes.toString('utf8'),
              bytes,
              truncated,
              chain: [url.href],
              rawRequest,
            });
          };
          stream.on('data', (chunk: Buffer) => {
            if (done) return;
            const room = maxBody - size;
            if (chunk.length >= room) {
              chunks.push(chunk.subarray(0, room));
              size = maxBody;
              truncated = true;
              finish();
              res.destroy();
              return;
            }
            chunks.push(chunk);
            size += chunk.length;
          });
          stream.on('end', finish);
          stream.on('error', (err) => (size > 0 ? finish() : done || reject(err)));
          res.on('aborted', finish);
        },
      );
      req.on('error', (err) => {
        if (cfg.signal.aborted) reject(cfg.signal.reason ?? err);
        else reject(err);
      });
      if (opts.body) req.write(opts.body);
      req.end();
    });
  }

  async function request(input: URL | string, opts: RequestOptions = {}): Promise<HttpResponse> {
    let url = typeof input === 'string' ? new URL(input) : input;
    let method = opts.method ?? 'GET';
    let body = opts.body;
    const chain: string[] = [];
    const cookies: string[] = [];
    for (let hop = 0; ; hop++) {
      const res = await once(url, { ...opts, method, body });
      chain.push(url.href);
      cookies.push(...res.setCookies);
      const location = res.headers['location'];
      if (hop >= (opts.follow ?? 0) || !REDIRECTS.has(res.status) || !location) {
        return { ...res, chain, setCookies: cookies };
      }
      let next: URL;
      try {
        next = new URL(location, url);
      } catch {
        return { ...res, chain, setCookies: cookies };
      }
      // Stop at the edge of the scope instead of following.
      if (!cfg.inScope(next)) return { ...res, chain, setCookies: cookies };
      if (res.status === 303 || ((res.status === 301 || res.status === 302) && method === 'POST')) {
        method = 'GET';
        body = undefined;
      }
      url = next;
    }
  }

  return {
    request,
    resolve: async (host) => (await pin(host)).address,
    requestCount: () => count,
  };
}

/** Status line, headers and the start of the body, for evidence. */
export function summarize(res: HttpResponse, bodyChars = 1200): string {
  const head = Object.entries(res.headers)
    .map(([k, v]) => `${k}: ${v}`)
    .concat(res.setCookies.map((c) => `set-cookie: ${c}`))
    .join('\n');
  const body = bodyChars > 0 ? res.body.slice(0, bodyChars) : '';
  const more = res.body.length > bodyChars && bodyChars > 0 ? '\n[…truncated]' : '';
  return `HTTP ${res.status}  (${res.url})\n${head}${body ? `\n\n${body}${more}` : ''}`;
}

export function describeError(err: unknown): string {
  if (err instanceof Error) {
    const code = (err as NodeJS.ErrnoException).code;
    if (err.name === 'TimeoutError') return 'Request timed out';
    if (code === 'ECONNREFUSED') return 'Connection refused';
    if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'Host did not resolve';
    if (code === 'ECONNRESET') return 'Connection reset by the server';
    return code ? `${code}: ${err.message}` : err.message;
  }
  return String(err);
}
