// Built-in checks. Each one is non-destructive: GET/OPTIONS/TRACE requests to the
// target only, signature-based matching to avoid soft-404 false positives, and
// secrets are redacted before they are stored.
import tls from 'node:tls';
import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import type { Severity } from '../scenarios.ts';
import { BudgetError, type HttpClient, type HttpResponse, type RequestOptions, describeError, summarize } from './http.ts';

export type Profile = 'recon' | 'baseline' | 'active';
export type Confidence = 'tentative' | 'firm' | 'certain';

export type CheckResult = {
  scenario: string;
  title: string;
  status: 'pass' | 'finding' | 'error';
  severity: Severity;
  confidence: Confidence;
  evidence: string;
  request?: string;
  response?: string;
};

export type Script = { url: string; inScope: boolean; body: string | null };

export type Ctx = {
  target: URL;
  /** Landing page, with in-scope redirects followed. */
  home: HttpResponse;
  http: HttpClient;
  /** The validated address the target host is pinned to. */
  address: string;
  inScope: (url: URL) => boolean;
  /** True if the response looks like the site's "not found" page (soft-404 aware). */
  isNotFound: (res: HttpResponse) => boolean;
  /** Script tags of the landing page; in-scope ones are fetched (memoized). */
  scripts: () => Promise<Script[]>;
};

export type Check = {
  id: string;
  name: string;
  scenarios: string[];
  profiles: Profile[];
  run: (ctx: Ctx) => Promise<CheckResult[]>;
};

const ALL: Profile[] = ['recon', 'baseline', 'active'];
const PROBING: Profile[] = ['baseline', 'active'];
const ORDER: Severity[] = ['info', 'low', 'medium', 'high', 'critical'];
const worst = (list: Severity[]): Severity => list.reduce((a, b) => (ORDER.indexOf(b) > ORDER.indexOf(a) ? b : a), 'info');

function finding(
  scenario: string,
  title: string,
  severity: Severity,
  evidence: string,
  res?: HttpResponse,
  confidence: Confidence = 'firm',
  bodyChars = 0,
): CheckResult {
  return {
    scenario,
    title,
    status: 'finding',
    severity,
    confidence,
    evidence,
    request: res?.rawRequest,
    response: res ? summarize(res, bodyChars) : undefined,
  };
}

function pass(scenario: string, title: string, evidence: string): CheckResult {
  return { scenario, title, status: 'pass', severity: 'info', confidence: 'firm', evidence };
}

function errorResult(scenario: string, title: string, evidence: string): CheckResult {
  return { scenario, title, status: 'error', severity: 'info', confidence: 'firm', evidence };
}

const REDIRECT = /^30[12378]$/;

const isHtml = (res: HttpResponse) =>
  /html/i.test(res.headers['content-type'] ?? '') || /<html[\s>]/i.test(res.body.slice(0, 4000));

/** Shows enough of a secret to identify it without storing it. */
export function redact(secret: string): string {
  if (secret.length <= 10) return `${secret.slice(0, 2)}…(${secret.length} chars)`;
  return `${secret.slice(0, 4)}…${secret.slice(-4)} (${secret.length} chars)`;
}

const isFatal = (err: unknown) => (err as Error)?.name === 'AbortError' || err instanceof BudgetError;

/**
 * Sends probe requests, tolerating individual network failures, and makes sure a
 * check whose requests failed reports "could not test" instead of "pass".
 */
function prober(ctx: Ctx) {
  const stats = { total: 0, failed: 0, lastError: '' };
  return {
    async get(url: URL, opts: RequestOptions = {}): Promise<HttpResponse | null> {
      stats.total++;
      try {
        return await ctx.http.request(url, opts);
      } catch (err) {
        if (isFatal(err)) throw err;
        stats.failed++;
        stats.lastError = describeError(err);
        return null;
      }
    },
    clean(scenario: string, title: string, evidence: string): CheckResult {
      if (stats.total > 0 && stats.failed === stats.total)
        return errorResult(scenario, `Could not test: ${title.toLowerCase()}`, `All ${stats.total} requests failed (${stats.lastError}).`);
      const note = stats.failed ? `\n${stats.failed} of ${stats.total} requests failed (${stats.lastError}); those were not tested.` : '';
      return pass(scenario, title, evidence + note);
    },
  };
}

// ---------------------------------------------------------------- headers

const securityHeaders: Check = {
  id: 'security-headers',
  name: 'Security headers',
  scenarios: ['SCN-005'],
  profiles: ALL,
  async run({ home }) {
    const h = home.headers;
    const html = isHtml(home);
    const https = new URL(home.url).protocol === 'https:';
    const out: CheckResult[] = [];
    // Browser-enforced headers matter far less on API (non-HTML) responses.
    const sev = (s: Severity): Severity => (html ? s : s === 'info' ? 'info' : 'low');
    const note = html ? '' : `\nThe landing response is not HTML (${h['content-type'] ?? 'no content-type'}), so impact is limited.`;
    const add = (title: string, s: Severity, why: string) => out.push(finding('SCN-005', title, sev(s), why + note, home));

    const csp = h['content-security-policy'];
    if (!csp) add('Content-Security-Policy header missing', 'medium', 'No CSP is set. A CSP limits what injected scripts can do.');
    else if (/script-src[^;]*'unsafe-inline'/i.test(csp) && !/'nonce-|'sha(256|384|512)-|'strict-dynamic'/i.test(csp))
      add('CSP allows inline scripts', 'low', `script-src allows 'unsafe-inline' without nonces or hashes, which defeats most XSS protection.\nCSP: ${csp}`);

    if (https) {
      const hsts = h['strict-transport-security'];
      if (!hsts) add('Strict-Transport-Security header missing', 'medium', 'Without HSTS, a network attacker can downgrade the first visit to HTTP.');
      else {
        const age = Number(hsts.match(/max-age\s*=\s*"?(\d+)/i)?.[1] ?? 0);
        if (age < 15_552_000) add('HSTS max-age is shorter than 180 days', 'low', `Strict-Transport-Security: ${hsts}`);
      }
    }
    if (!h['x-frame-options'] && !/frame-ancestors/i.test(csp ?? ''))
      add('Clickjacking protection missing', 'medium', 'Neither X-Frame-Options nor CSP frame-ancestors is set, so any site can frame this page.');
    if ((h['x-content-type-options'] ?? '').toLowerCase() !== 'nosniff')
      add('X-Content-Type-Options: nosniff missing', 'low', 'Browsers may MIME-sniff responses into executable types.');
    if (!h['referrer-policy'])
      add('Referrer-Policy header missing', 'info', 'Modern browsers default to strict-origin-when-cross-origin; set it explicitly if URLs carry sensitive data.');

    return out.length ? out : [pass('SCN-005', 'Recommended security headers are present', summarize(home, 0))];
  },
};

type Cookie = { name: string; value: string; attrs: Map<string, string> };

export function parseSetCookie(line: string): Cookie {
  const [pair, ...rest] = line.split(';');
  const eq = pair.indexOf('=');
  const attrs = new Map<string, string>();
  for (const part of rest) {
    const i = part.indexOf('=');
    const k = (i < 0 ? part : part.slice(0, i)).trim().toLowerCase();
    if (k) attrs.set(k, i < 0 ? '' : part.slice(i + 1).trim());
  }
  return { name: pair.slice(0, eq < 0 ? undefined : eq).trim(), value: eq < 0 ? '' : pair.slice(eq + 1).trim(), attrs };
}

const SESSION_LIKE = /sess|sid|auth|token|jwt|login|remember/i;

const cookieFlags: Check = {
  id: 'cookie-flags',
  name: 'Cookie flags',
  scenarios: ['SCN-004'],
  profiles: ALL,
  async run({ home }) {
    const https = new URL(home.url).protocol === 'https:';
    const out: CheckResult[] = [];
    for (const line of home.setCookies) {
      const c = parseSetCookie(line);
      if (!c.name) continue;
      const issues: Array<[string, Severity]> = [];
      const sessionLike = SESSION_LIKE.test(c.name);
      if (https && !c.attrs.has('secure')) issues.push(['no Secure flag', 'medium']);
      if (!c.attrs.has('httponly')) issues.push(['no HttpOnly flag', sessionLike ? 'medium' : 'low']);
      const sameSite = c.attrs.get('samesite')?.toLowerCase();
      if (!sameSite) issues.push(['no SameSite attribute', 'low']);
      else if (sameSite === 'none' && !c.attrs.has('secure')) issues.push(['SameSite=None without Secure', 'medium']);
      if (issues.length) {
        out.push(
          finding(
            'SCN-004',
            `Cookie "${c.name}": ${issues.map((i) => i[0]).join(', ')}`,
            worst(issues.map((i) => i[1])),
            `Set-Cookie: ${c.name}=${redact(c.value)}; ${[...c.attrs.keys()].join('; ')}`,
            home,
            sessionLike ? 'firm' : 'tentative',
          ),
        );
      }
    }
    if (out.length) return out;
    return [
      pass(
        'SCN-004',
        home.setCookies.length ? 'Cookies carry Secure, HttpOnly and SameSite' : 'No cookies set on the landing page',
        home.setCookies.length
          ? home.setCookies.map((l) => parseSetCookie(l).name).join(', ')
          : 'Only the unauthenticated landing page was checked; cookies set after login were not.',
      ),
    ];
  },
};

const serverDisclosure: Check = {
  id: 'server-disclosure',
  name: 'Server version disclosure',
  scenarios: ['SCN-006'],
  profiles: ALL,
  async run({ home }) {
    const names = ['server', 'x-powered-by', 'x-aspnet-version', 'x-aspnetmvc-version', 'x-generator'];
    const found = names.filter((n) => home.headers[n]).map((n) => `${n}: ${home.headers[n]}`);
    if (!found.length) return [pass('SCN-006', 'No server banner headers', 'None of: ' + names.join(', '))];
    const versioned = found.some((f) => /\d+\.\d+/.test(f));
    return [
      finding(
        'SCN-006',
        versioned ? 'Response headers disclose software versions' : 'Response headers name the server software',
        versioned ? 'low' : 'info',
        found.join('\n'),
        home,
      ),
    ];
  },
};

const fingerprint: Check = {
  id: 'fingerprint',
  name: 'Technology fingerprint',
  scenarios: ['SCN-087'],
  profiles: ALL,
  async run({ home }) {
    const tech = new Set<string>();
    const h = home.headers;
    if (h['server']) tech.add(`Server: ${h['server']}`);
    if (h['x-powered-by']) tech.add(`X-Powered-By: ${h['x-powered-by']}`);
    const cookieTech: Array<[RegExp, string]> = [
      [/^PHPSESSID$/i, 'PHP'],
      [/^JSESSIONID$/i, 'Java servlet container'],
      [/^ASP\.NET_SessionId$/i, 'ASP.NET'],
      [/^laravel_session$/i, 'Laravel'],
      [/^csrftoken$/i, 'Django (likely)'],
      [/^connect\.sid$/i, 'Express'],
      [/^_.*_session$/i, 'Ruby on Rails (likely)'],
      [/^wordpress_|^wp-settings/i, 'WordPress'],
    ];
    for (const line of home.setCookies) {
      const name = parseSetCookie(line).name;
      for (const [re, t] of cookieTech) if (re.test(name)) tech.add(t);
    }
    const body = home.body;
    const generator = body.match(/<meta[^>]+name=["']generator["'][^>]+content=["']([^"']+)/i)?.[1];
    if (generator) tech.add(`Generator: ${generator}`);
    const bodyTech: Array<[RegExp, string]> = [
      [/\/wp-content\/|\/wp-includes\//, 'WordPress'],
      [/\/_next\/static\//, 'Next.js'],
      [/window\.__NUXT__|\/_nuxt\//, 'Nuxt'],
      [/ng-version=/, 'Angular'],
      [/data-reactroot|react-dom/, 'React'],
      [/Drupal\.settings|\/sites\/default\/files\//, 'Drupal'],
      [/\/media\/jui\/|Joomla!/, 'Joomla'],
      [/cdn\.shopify\.com/, 'Shopify'],
      [/__VIEWSTATE/, 'ASP.NET Web Forms'],
    ];
    for (const [re, t] of bodyTech) if (re.test(body)) tech.add(t);
    if (!tech.size) return [pass('SCN-087', 'No technology fingerprint detected', 'Headers, cookies and HTML markers checked.')];
    return [finding('SCN-087', `Technologies identified: ${[...tech].slice(0, 4).join(', ')}`, 'info', [...tech].join('\n'), home)];
  },
};

const robots: Check = {
  id: 'robots',
  name: 'robots.txt',
  scenarios: ['SCN-014'],
  profiles: ALL,
  async run(ctx) {
    const res = await ctx.http.request(new URL('/robots.txt', ctx.home.url), { follow: 2, maxBody: 256 * 1024 });
    if (res.status !== 200 || !/^\s*(user-agent|disallow|allow|sitemap)\s*:/im.test(res.body)) {
      return [pass('SCN-014', 'No robots.txt', `GET /robots.txt returned ${res.status}`)];
    }
    const paths = [...res.body.matchAll(/^\s*disallow\s*:\s*(\S+)/gim)].map((m) => m[1]);
    const interesting = paths.filter((p) =>
      /admin|backup|\.bak|config|private|secret|internal|staging|test|dev|old|\.git|sql|dump|upload|tmp|panel|manage/i.test(p),
    );
    return [
      finding(
        'SCN-014',
        interesting.length ? 'robots.txt reveals sensitive-looking paths' : `robots.txt lists ${paths.length} disallowed paths`,
        interesting.length ? 'low' : 'info',
        interesting.length ? `Paths worth reviewing:\n${interesting.join('\n')}` : paths.slice(0, 50).join('\n') || '(no Disallow rules)',
        res,
        'firm',
        2000,
      ),
    ];
  },
};

// ---------------------------------------------------------------- TLS

type TlsInfo = {
  authorized: boolean;
  authorizationError?: string;
  protocol: string | null;
  cipher: string;
  validTo?: Date;
  issuer?: string;
  subject?: string;
};

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

function tlsProbe(address: string, host: string, port: number, opts: tls.ConnectionOptions = {}): Promise<TlsInfo> {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({
      host: address,
      port,
      servername: isIP(host) ? undefined : host,
      rejectUnauthorized: false,
      timeout: 10_000,
      ...opts,
    });
    socket.once('secureConnect', () => {
      const cert = socket.getPeerCertificate();
      resolve({
        authorized: socket.authorized,
        authorizationError: socket.authorizationError ? String(socket.authorizationError) : undefined,
        protocol: socket.getProtocol(),
        cipher: socket.getCipher()?.name ?? '',
        validTo: cert?.valid_to ? new Date(cert.valid_to) : undefined,
        issuer: first(cert?.issuer?.O) ?? first(cert?.issuer?.CN),
        subject: first(cert?.subject?.CN),
      });
      socket.end();
    });
    socket.once('timeout', () => {
      socket.destroy();
      reject(new Error('TLS handshake timed out'));
    });
    socket.once('error', reject);
  });
}

const tlsCheck: Check = {
  id: 'tls',
  name: 'TLS and HTTPS',
  scenarios: ['SCN-050'],
  profiles: ALL,
  async run(ctx) {
    const host = ctx.target.hostname.replace(/^\[|\]$/g, '');
    const out: CheckResult[] = [];
    if (ctx.target.protocol === 'http:') {
      try {
        await tlsProbe(ctx.address, host, 443);
        return [finding('SCN-050', 'Target scanned over HTTP although HTTPS is available', 'medium', 'Port 443 accepts TLS. Scan and link to the https:// URL, and redirect HTTP to HTTPS.')];
      } catch (err) {
        return [finding('SCN-050', 'Site is not available over HTTPS', 'high', `TLS on port 443 failed: ${describeError(err)}. Traffic, including credentials, travels in clear text.`)];
      }
    }
    const port = Number(ctx.target.port || 443);
    const info = await tlsProbe(ctx.address, host, port);
    const summary = `Protocol ${info.protocol}, cipher ${info.cipher}, certificate for ${info.subject ?? '?'} issued by ${info.issuer ?? '?'}, valid until ${info.validTo?.toISOString().slice(0, 10) ?? '?'}`;
    if (!info.authorized) out.push(finding('SCN-050', `Certificate is not trusted (${info.authorizationError})`, 'high', summary));
    if (info.validTo) {
      const days = Math.floor((info.validTo.getTime() - Date.now()) / 86_400_000);
      if (days < 0) out.push(finding('SCN-050', 'Certificate has expired', 'high', summary));
      else if (days < 14) out.push(finding('SCN-050', `Certificate expires in ${days} days`, 'medium', summary));
      else if (days < 30) out.push(finding('SCN-050', `Certificate expires in ${days} days`, 'low', summary));
    }
    if (info.protocol === 'TLSv1' || info.protocol === 'TLSv1.1')
      out.push(finding('SCN-050', `Server negotiates ${info.protocol} at best`, 'high', summary));
    else {
      try {
        const legacy = await tlsProbe(ctx.address, host, port, { minVersion: 'TLSv1', maxVersion: 'TLSv1.1', ciphers: 'DEFAULT@SECLEVEL=0' });
        out.push(finding('SCN-050', `Server still accepts ${legacy.protocol}`, 'medium', `A handshake limited to TLS 1.0/1.1 succeeded (${legacy.protocol}, ${legacy.cipher}).`));
      } catch (err) {
        // Any other failure means the server refused TLS 1.0/1.1, which is what we want.
        if (/no protocols available/i.test(String((err as Error).message)))
          out.push(errorResult('SCN-050', 'Legacy TLS support could not be tested', "This machine's OpenSSL refuses TLS 1.0/1.1. Install testssl.sh for full protocol coverage."));
      }
    }
    // Plain HTTP on port 80 should redirect to HTTPS.
    if (!ctx.target.port) {
      const http = await prober(ctx).get(new URL(`http://${ctx.target.host}/`));
      if (http && http.status >= 200 && http.status < 300)
        out.push(finding('SCN-050', 'HTTP serves content without redirecting to HTTPS', 'medium', `GET http://${ctx.target.host}/ returned ${http.status} instead of a redirect.`, http));
      else if (http && REDIRECT.test(String(http.status)) && !/^https:/i.test(http.headers['location'] ?? ''))
        out.push(finding('SCN-050', 'HTTP redirects somewhere other than HTTPS', 'low', `Location: ${http.headers['location']}`, http));
    }
    return out.length ? out : [pass('SCN-050', 'TLS configuration looks sound', summary)];
  },
};

// ---------------------------------------------------------------- exposure

const LISTING = /<title>\s*Index of \/|<h1>\s*Index of \/|Directory Listing For \/|\[To Parent Directory\]|<title>Directory listing for /i;

const directoryListing: Check = {
  id: 'directory-listing',
  name: 'Directory listing',
  scenarios: ['SCN-002'],
  profiles: PROBING,
  async run(ctx) {
    const base = new URL(ctx.home.url);
    const dir = base.pathname.replace(/[^/]*$/, '');
    const paths = [...new Set([dir, '/', '/images/', '/img/', '/uploads/', '/upload/', '/files/', '/static/', '/assets/', '/backup/', '/css/', '/js/', '/media/', '/tmp/'])];
    const probe = prober(ctx);
    const hits: HttpResponse[] = [];
    for (const p of paths) {
      const res = await probe.get(new URL(p, base), { maxBody: 64 * 1024 });
      if (res?.status === 200 && LISTING.test(res.body)) hits.push(res);
    }
    if (!hits.length) return [probe.clean('SCN-002', 'No directory listings found', `Checked: ${paths.join(', ')}`)];
    return hits.map((res) => finding('SCN-002', `Directory listing enabled at ${new URL(res.url).pathname}`, 'medium', 'The server lists directory contents, exposing file names that may not be linked anywhere.', res, 'certain', 1500));
  },
};

type Probe = {
  path: string;
  title: string;
  severity: Severity;
  match: (res: HttpResponse) => boolean;
  /** Evidence to store instead of the body (which may hold secrets). */
  describe?: (res: HttpResponse) => string;
  maxBody?: number;
};

const notHtml = (res: HttpResponse) => !isHtml(res);
const startsWith = (res: HttpResponse, magic: number[]) => magic.every((b, i) => res.bytes[i] === b);
const envNames = (res: HttpResponse) =>
  [...res.body.matchAll(/^\s*(?:export\s+)?([A-Z_][A-Z0-9_]*)\s*=/gm)].map((m) => m[1]);

export const PROBES: Probe[] = [
  { path: '/.git/HEAD', title: 'Git repository exposed (/.git/)', severity: 'high', match: (r) => /^ref: refs\//m.test(r.body) && notHtml(r), describe: (r) => r.body.slice(0, 80) },
  { path: '/.git/config', title: 'Git config exposed', severity: 'high', match: (r) => /^\s*\[core\]/m.test(r.body) && notHtml(r), describe: (r) => r.body.replace(/(\/\/)[^@/\s]+@/g, '$1[redacted]@').slice(0, 400) },
  {
    path: '/.env',
    title: 'Environment file exposed (/.env)',
    severity: 'high',
    match: (r) => notHtml(r) && envNames(r).length >= 2,
    describe: (r) => `Variables exposed (values withheld): ${envNames(r).join(', ')}`,
  },
  { path: '/.svn/wc.db', title: 'Subversion metadata exposed', severity: 'medium', match: (r) => r.body.startsWith('SQLite format 3'), describe: () => 'SQLite database header found', maxBody: 512 },
  { path: '/.DS_Store', title: '.DS_Store file exposed', severity: 'low', match: (r) => startsWith(r, [0, 0, 0, 1, 0x42, 0x75, 0x64, 0x31]), describe: () => 'macOS folder metadata; lists file names in the directory', maxBody: 4096 },
  { path: '/.htpasswd', title: '.htpasswd exposed', severity: 'high', match: (r) => notHtml(r) && /^[^:\s<>]+:(\$apr1\$|\$2[aby]\$|\{SHA\}|\$[156]\$)/m.test(r.body), describe: (r) => `Users: ${[...r.body.matchAll(/^([^:\s]+):/gm)].map((m) => m[1]).join(', ')} (hashes withheld)` },
  { path: '/server-status', title: 'Apache server-status exposed', severity: 'medium', match: (r) => /Apache Server Status for/i.test(r.body) },
  { path: '/phpinfo.php', title: 'phpinfo() page exposed', severity: 'medium', match: (r) => /<title>phpinfo\(\)<\/title>|PHP Version \d+\.\d+/i.test(r.body) },
  { path: '/info.php', title: 'phpinfo() page exposed', severity: 'medium', match: (r) => /<title>phpinfo\(\)<\/title>/i.test(r.body) },
  { path: '/backup.zip', title: 'Backup archive exposed', severity: 'high', match: (r) => startsWith(r, [0x50, 0x4b, 0x03, 0x04]), describe: () => 'ZIP archive signature found', maxBody: 512 },
  { path: '/backup.tar.gz', title: 'Backup archive exposed', severity: 'high', match: (r) => startsWith(r, [0x1f, 0x8b]), describe: () => 'gzip signature found', maxBody: 512 },
  { path: '/site.zip', title: 'Site archive exposed', severity: 'high', match: (r) => startsWith(r, [0x50, 0x4b, 0x03, 0x04]), describe: () => 'ZIP archive signature found', maxBody: 512 },
  { path: '/backup.sql', title: 'SQL dump exposed', severity: 'critical', match: (r) => notHtml(r) && /(CREATE TABLE|INSERT INTO|-- MySQL dump|PostgreSQL database dump)/i.test(r.body), describe: () => 'SQL statements found (content withheld)', maxBody: 8192 },
  { path: '/dump.sql', title: 'SQL dump exposed', severity: 'critical', match: (r) => notHtml(r) && /(CREATE TABLE|INSERT INTO|-- MySQL dump|PostgreSQL database dump)/i.test(r.body), describe: () => 'SQL statements found (content withheld)', maxBody: 8192 },
  { path: '/wp-config.php.bak', title: 'WordPress config backup exposed', severity: 'critical', match: (r) => /DB_PASSWORD|DB_NAME/.test(r.body), describe: () => 'wp-config constants found (content withheld)' },
  { path: '/config.php.bak', title: 'PHP config backup exposed', severity: 'high', match: (r) => /<\?php/.test(r.body) && notHtml(r), describe: () => 'PHP source found (content withheld)' },
  { path: '/web.config', title: 'web.config served as a file', severity: 'medium', match: (r) => /<configuration[\s>]/i.test(r.body) && notHtml(r), describe: () => 'IIS configuration XML found (content withheld)' },
  { path: '/docker-compose.yml', title: 'docker-compose.yml exposed', severity: 'medium', match: (r) => notHtml(r) && /^services:\s*$/m.test(r.body), describe: (r) => `Services: ${[...r.body.matchAll(/^ {2}([\w.-]+):\s*$/gm)].map((m) => m[1]).join(', ')}` },
  { path: '/.npmrc', title: '.npmrc exposed', severity: 'high', match: (r) => /_authToken|registry=/i.test(r.body) && notHtml(r), describe: () => 'npm configuration found (content withheld)' },
  { path: '/.aws/credentials', title: 'AWS credentials file exposed', severity: 'critical', match: (r) => /aws_access_key_id/i.test(r.body), describe: () => 'AWS credentials found (content withheld)' },
  { path: '/id_rsa', title: 'Private SSH key exposed', severity: 'critical', match: (r) => /BEGIN (OPENSSH|RSA|EC|DSA) PRIVATE KEY/.test(r.body), describe: () => 'Private key header found (content withheld)' },
  { path: '/actuator/env', title: 'Spring Boot actuator /env exposed', severity: 'high', match: (r) => /"propertySources"/.test(r.body), describe: () => 'Environment properties exposed (content withheld)' },
  { path: '/actuator', title: 'Spring Boot actuator index exposed', severity: 'low', match: (r) => /"_links"\s*:/.test(r.body) && /actuator/.test(r.body) },
  { path: '/swagger.json', title: 'API specification exposed', severity: 'info', match: (r) => /"(swagger|openapi)"\s*:/.test(r.body) },
  { path: '/openapi.json', title: 'API specification exposed', severity: 'info', match: (r) => /"openapi"\s*:/.test(r.body) },
  { path: '/v2/api-docs', title: 'API specification exposed', severity: 'info', match: (r) => /"swagger"\s*:/.test(r.body) },
  { path: '/crossdomain.xml', title: 'crossdomain.xml allows any domain', severity: 'low', match: (r) => /allow-access-from\s+domain=["']\*["']/i.test(r.body) },
];

const sensitiveFiles: Check = {
  id: 'sensitive-files',
  name: 'Sensitive and backup files',
  scenarios: ['SCN-003'],
  profiles: PROBING,
  async run(ctx) {
    const out: CheckResult[] = [];
    const prb = prober(ctx);
    for (const probe of PROBES) {
      const res = await prb.get(new URL(probe.path, ctx.home.url), { maxBody: probe.maxBody ?? 256 * 1024 });
      if (!res || res.status !== 200 || !probe.match(res)) continue;
      out.push({
        scenario: 'SCN-003',
        title: probe.title,
        status: 'finding',
        severity: probe.severity,
        confidence: 'certain',
        evidence: `${probe.path} is publicly readable.\n${probe.describe ? probe.describe(res) : ''}`.trim(),
        request: res.rawRequest,
        // Exposed files can hold secrets: keep headers only when we redact.
        response: summarize(res, probe.describe ? 0 : 1500),
      });
    }
    return out.length ? out : [prb.clean('SCN-003', 'No exposed sensitive files found', `Probed ${PROBES.length} paths: ${PROBES.map((p) => p.path).join(', ')}`)];
  },
};

const ADMIN_PATHS: Array<[string, Severity]> = [
  ['/admin/', 'low'],
  ['/administrator/', 'low'],
  ['/wp-admin/', 'low'],
  ['/wp-login.php', 'low'],
  ['/user/login', 'low'],
  ['/admin/login', 'low'],
  ['/panel', 'low'],
  ['/backend', 'low'],
  ['/cpanel', 'medium'],
  ['/phpmyadmin/', 'medium'],
  ['/pma/', 'medium'],
  ['/adminer.php', 'medium'],
  ['/manager/html', 'medium'],
];

const adminPanels: Check = {
  id: 'admin-panels',
  name: 'Admin panel discovery',
  scenarios: ['SCN-064'],
  profiles: PROBING,
  async run(ctx) {
    const out: CheckResult[] = [];
    const restricted: string[] = [];
    const probe = prober(ctx);
    for (const [path, severity] of ADMIN_PATHS) {
      const res = await probe.get(new URL(path, ctx.home.url), { follow: 2, maxBody: 256 * 1024 });
      if (!res || ctx.isNotFound(res)) continue;
      if (res.status === 401 || res.status === 403) {
        restricted.push(`${path} → ${res.status}`);
      } else if (res.status === 200 && (/type=["']?password/i.test(res.body) || /<title>[^<]*(admin|log ?in|sign ?in|phpmyadmin|adminer|dashboard)/i.test(res.body))) {
        out.push(finding('SCN-064', `Login or admin page reachable at ${new URL(res.url).pathname}`, severity, 'Publicly reachable administrative entry point. Restrict by network or require strong authentication with MFA.', res, 'firm', 800));
      }
    }
    if (restricted.length) out.push(finding('SCN-064', 'Administrative paths exist but deny access', 'info', restricted.join('\n'), undefined, 'tentative'));
    return out.length ? out : [probe.clean('SCN-064', 'No admin panels found at common paths', ADMIN_PATHS.map((p) => p[0]).join(', '))];
  },
};

// ---------------------------------------------------------------- secrets and libraries

type SecretRule = { name: string; re: RegExp; severity: Severity; confidence: Confidence };

export const SECRET_RULES: SecretRule[] = [
  { name: 'AWS access key ID', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, severity: 'high', confidence: 'firm' },
  { name: 'Private key', re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY(?: BLOCK)?-----/g, severity: 'critical', confidence: 'certain' },
  { name: 'Stripe secret key', re: /\b[sr]k_live_[0-9a-zA-Z]{24,}\b/g, severity: 'critical', confidence: 'certain' },
  { name: 'GitHub token', re: /\b(?:gh[pousr]_[0-9A-Za-z]{36}|github_pat_[0-9A-Za-z_]{82})\b/g, severity: 'critical', confidence: 'certain' },
  { name: 'Slack token', re: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g, severity: 'high', confidence: 'firm' },
  { name: 'Slack webhook', re: /https:\/\/hooks\.slack\.com\/services\/T[0-9A-Z]+\/B[0-9A-Z]+\/[0-9A-Za-z]+/g, severity: 'medium', confidence: 'certain' },
  { name: 'SendGrid API key', re: /\bSG\.[\w-]{22}\.[\w-]{43}\b/g, severity: 'high', confidence: 'certain' },
  { name: 'Google API key', re: /\bAIza[0-9A-Za-z_-]{35}\b/g, severity: 'low', confidence: 'tentative' },
  { name: 'Hard-coded JWT', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, severity: 'medium', confidence: 'tentative' },
  {
    name: 'Generic secret assignment',
    re: /\b(?:api[_-]?key|secret[_-]?key|client[_-]?secret|access[_-]?token|auth[_-]?token|password)["']?\s*[:=]\s*["']([A-Za-z0-9_\-/+=]{16,})["']/gi,
    severity: 'low',
    confidence: 'tentative',
  },
];

export function findSecrets(text: string): Array<{ rule: SecretRule; value: string }> {
  const seen = new Set<string>();
  const out: Array<{ rule: SecretRule; value: string }> = [];
  for (const rule of SECRET_RULES) {
    for (const m of text.matchAll(rule.re)) {
      const value = m[1] ?? m[0];
      if (seen.has(value)) continue;
      seen.add(value);
      out.push({ rule, value });
    }
  }
  return out;
}

function secretResults(scenario: string, where: string, text: string): CheckResult[] {
  return findSecrets(text).map(({ rule, value }) => ({
    scenario,
    title: `${rule.name} in ${where}`,
    status: 'finding' as const,
    severity: rule.severity,
    confidence: rule.confidence,
    evidence: `Found in ${where}: ${rule.name === 'Private key' ? value : redact(value)}\nThe full value is not stored. Rotate the credential if it is real.`,
  }));
}

const responseSecrets: Check = {
  id: 'response-secrets',
  name: 'Secrets in the landing page',
  scenarios: ['SCN-052'],
  profiles: ALL,
  async run({ home }) {
    const headerText = Object.entries(home.headers)
      .map(([k, v]) => `${k}: ${v}`)
      .join('\n');
    const out = secretResults('SCN-052', new URL(home.url).pathname || '/', `${headerText}\n${home.body}`);
    return out.length ? out : [pass('SCN-052', 'No secrets in the landing page response', `${home.body.length} bytes scanned with ${SECRET_RULES.length} patterns.`)];
  },
};

const jsSecrets: Check = {
  id: 'js-secrets',
  name: 'Secrets in JavaScript files',
  scenarios: ['SCN-051'],
  profiles: ALL,
  async run(ctx) {
    const scripts = (await ctx.scripts()).filter((s) => s.body);
    const out = scripts.flatMap((s) => secretResults('SCN-051', new URL(s.url).pathname, s.body!));
    if (out.length) return out;
    return [pass('SCN-051', 'No secrets found in same-site JavaScript', scripts.length ? scripts.map((s) => s.url).join('\n') : 'The landing page loads no same-site scripts.')];
  },
};

type Library = {
  name: string;
  patterns: RegExp[];
  vulnerable: (version: string) => boolean;
  advisory: string;
};

export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

const below = (limit: string) => (v: string) => compareVersions(v, limit) < 0;

export const LIBRARIES: Library[] = [
  {
    name: 'jQuery',
    patterns: [
      /jquery[.-](\d+\.\d+\.\d+)(?:\.slim)?(?:\.min)?\.js/i,
      /\/jquery\/(\d+\.\d+\.\d+)\//i,
      /\/jquery(?:\.min)?\.js\?ver=(\d+\.\d+\.\d+)/i,
      /jQuery (?:JavaScript Library )?v(\d+\.\d+\.\d+)/,
    ],
    vulnerable: below('3.5.0'),
    advisory: 'CVE-2020-11022 / CVE-2020-11023: XSS through htmlPrefilter (fixed in 3.5.0)',
  },
  {
    name: 'jQuery UI',
    patterns: [/jquery-ui[.-](\d+\.\d+\.\d+)/i, /\/jqueryui\/(\d+\.\d+\.\d+)\//i, /jQuery UI - v(\d+\.\d+\.\d+)/],
    vulnerable: below('1.13.2'),
    advisory: 'CVE-2021-41182/41183/41184, CVE-2022-31160: XSS (fixed in 1.13.2)',
  },
  {
    name: 'AngularJS',
    patterns: [/angular(?:\.js|js)?[/.@-](1\.\d+\.\d+)/i, /AngularJS v(1\.\d+\.\d+)/],
    vulnerable: () => true,
    advisory: 'AngularJS 1.x reached end of life in January 2022; its known XSS and sandbox-escape issues will not be fixed',
  },
  {
    name: 'Bootstrap',
    patterns: [/bootstrap[/.@-](\d+\.\d+\.\d+)/i, /Bootstrap v(\d+\.\d+\.\d+)/],
    vulnerable: (v) => compareVersions(v, '3.4.1') < 0 || (v.startsWith('4.') && compareVersions(v, '4.3.1') < 0),
    advisory: 'CVE-2019-8331, CVE-2018-14040/14041/14042: XSS in data attributes (fixed in 3.4.1 and 4.3.1)',
  },
  {
    name: 'Lodash',
    patterns: [/lodash(?:\.js)?[/.@-](\d+\.\d+\.\d+)/i, /lodash\.com[\s\S]{0,3000}?VERSION = '(\d+\.\d+\.\d+)'/],
    vulnerable: below('4.17.21'),
    advisory: 'CVE-2021-23337 (command injection in template) and CVE-2020-8203 (prototype pollution), fixed in 4.17.21',
  },
  {
    name: 'Moment.js',
    patterns: [/moment(?:\.js)?[/.@-](\d+\.\d+\.\d+)/i, /moment\.js[\s\S]{0,60}?version\s*:\s*(\d+\.\d+\.\d+)/],
    vulnerable: below('2.29.4'),
    advisory: 'CVE-2022-24785 (path traversal) and CVE-2022-31129 (ReDoS), fixed in 2.29.4',
  },
];

export function detectLibraries(scripts: Script[]): Array<{ lib: Library; version: string; where: string }> {
  const found = new Map<string, { lib: Library; version: string; where: string }>();
  for (const s of scripts) {
    const haystacks = [s.url, s.body?.slice(0, 20_000) ?? ''];
    for (const lib of LIBRARIES) {
      for (const hay of haystacks) {
        const version = lib.patterns.map((re) => hay.match(re)?.[1]).find(Boolean);
        if (version) found.set(`${lib.name}@${version}`, { lib, version, where: s.url });
      }
    }
  }
  return [...found.values()];
}

const vulnerableJs: Check = {
  id: 'vulnerable-js',
  name: 'Outdated JavaScript libraries',
  scenarios: ['SCN-007'],
  profiles: ALL,
  async run(ctx) {
    const libs = detectLibraries(await ctx.scripts());
    const bad = libs.filter((l) => l.lib.vulnerable(l.version));
    if (bad.length) {
      return bad.map(({ lib, version, where }) =>
        finding('SCN-007', `${lib.name} ${version} has known vulnerabilities`, 'medium', `${lib.advisory}\nLoaded from: ${where}`),
      );
    }
    return [pass('SCN-007', libs.length ? 'Detected libraries have no known issues in our list' : 'No tracked libraries detected', libs.map((l) => `${l.lib.name} ${l.version}`).join(', ') || 'Tracked: ' + LIBRARIES.map((l) => l.name).join(', '))];
  },
};

// ---------------------------------------------------------------- behaviour

const cacheControl: Check = {
  id: 'cache-control',
  name: 'Browser caching',
  scenarios: ['SCN-068'],
  profiles: ALL,
  async run({ home }) {
    const cc = home.headers['cache-control'] ?? '';
    if (home.setCookies.length && !/no-store|private/i.test(cc)) {
      return [finding('SCN-068', 'Response sets cookies but may be cached by shared caches', 'low', `Cache-Control: ${cc || '(missing)'}\nThe response sets ${home.setCookies.length} cookie(s). Use Cache-Control: no-store (or private) on personalised responses.`, home)];
    }
    return [pass('SCN-068', 'Caching headers are appropriate for the landing page', `Cache-Control: ${cc || '(missing)'}; cookies set: ${home.setCookies.length}. Authenticated pages were not checked.`)];
  },
};

const httpMethods: Check = {
  id: 'http-methods',
  name: 'HTTP methods',
  scenarios: ['SCN-015'],
  profiles: PROBING,
  async run(ctx) {
    const out: CheckResult[] = [];
    const url = new URL(ctx.home.url);
    const probe = prober(ctx);
    const options = await probe.get(url, { method: 'OPTIONS', maxBody: 16 * 1024 });
    const allow = (options?.headers['allow'] ?? '').toUpperCase();
    const risky = ['PUT', 'DELETE', 'CONNECT', 'TRACE'].filter((m) => allow.split(/\s*,\s*/).includes(m));
    if (risky.length) out.push(finding('SCN-015', `Server advertises ${risky.join(', ')}`, 'low', `Allow: ${allow}\nConfirm these methods require authorization.`, options!, 'tentative'));
    const marker = randomUUID();
    const trace = await probe.get(url, { method: 'TRACE', headers: { 'x-secscan-trace': marker }, maxBody: 16 * 1024 });
    if (trace?.status === 200 && trace.body.includes(marker))
      out.push(finding('SCN-015', 'TRACE method is enabled', 'low', 'The server echoes TRACE requests, including headers (cross-site tracing).', trace, 'certain', 600));
    return out.length ? out : [probe.clean('SCN-015', 'No risky HTTP methods enabled', `OPTIONS Allow: ${allow || '(not provided)'}; TRACE ${trace ? `returned ${trace.status}` : 'failed'}`)];
  },
};

const cors: Check = {
  id: 'cors',
  name: 'CORS policy',
  scenarios: ['SCN-102'],
  profiles: ALL,
  async run(ctx) {
    const url = new URL(ctx.home.url);
    const origin = 'https://secscan-origin-check.example';
    const res = await ctx.http.request(url, { headers: { origin } });
    const acao = res.headers['access-control-allow-origin'];
    const creds = (res.headers['access-control-allow-credentials'] ?? '').toLowerCase() === 'true';
    if (acao === origin) {
      return [
        creds
          ? finding('SCN-102', 'CORS trusts any origin, with credentials', 'high', `Access-Control-Allow-Origin reflects ${origin} and Access-Control-Allow-Credentials is true: any website can read authenticated responses.`, res, 'certain')
          : finding('SCN-102', 'CORS reflects any origin', 'low', `Access-Control-Allow-Origin reflects ${origin} (without credentials).`, res, 'certain'),
      ];
    }
    const nullRes = await ctx.http.request(url, { headers: { origin: 'null' } });
    if (nullRes.headers['access-control-allow-origin'] === 'null' && (nullRes.headers['access-control-allow-credentials'] ?? '').toLowerCase() === 'true') {
      return [finding('SCN-102', 'CORS trusts the null origin, with credentials', 'medium', 'Sandboxed iframes and local files send Origin: null and can read authenticated responses.', nullRes, 'certain')];
    }
    return [pass('SCN-102', 'CORS does not trust arbitrary origins', `Access-Control-Allow-Origin for a foreign origin: ${acao ?? '(none)'}`)];
  },
};

const REDIRECT_PARAMS = ['next', 'url', 'redirect', 'redirect_uri', 'redirect_url', 'return', 'returnTo', 'return_url', 'continue', 'dest', 'destination', 'goto', 'r'];

const openRedirect: Check = {
  id: 'open-redirect',
  name: 'Open redirect',
  scenarios: ['SCN-058'],
  profiles: PROBING,
  async run(ctx) {
    const hits: string[] = [];
    let sample: HttpResponse | undefined;
    const probe = prober(ctx);
    for (const param of REDIRECT_PARAMS) {
      const url = new URL(ctx.home.url);
      url.searchParams.set(param, 'https://example.org/secscan-redirect');
      const res = await probe.get(url, { maxBody: 16 * 1024 });
      const location = res?.headers['location'];
      if (!res || !location) continue;
      try {
        if (new URL(location, url).hostname === 'example.org') {
          hits.push(`?${param}= → Location: ${location}`);
          sample ??= res;
        }
      } catch {
        /* unparsable Location */
      }
    }
    if (hits.length) return [finding('SCN-058', 'Open redirect', 'medium', `The site redirects to an attacker-chosen domain:\n${hits.join('\n')}`, sample, 'certain')];
    return [probe.clean('SCN-058', 'No open redirect on the landing page', `Parameters tried: ${REDIRECT_PARAMS.join(', ')}`)];
  },
};

const DEBUG_SIGNS: Array<[RegExp, string]> = [
  [/Traceback \(most recent call last\)/, 'Python traceback'],
  [/at [\w$.]+\([\w]+\.java:\d+\)/, 'Java stack trace'],
  [/Exception in thread "/, 'Java exception'],
  [/<b>(?:Fatal error|Warning|Parse error)<\/b>:.* on line <b>\d+<\/b>/, 'PHP error'],
  [/Server Error in '\/' Application/, 'ASP.NET error page'],
  [/System\.[A-Za-z.]+Exception/, '.NET exception'],
  [/Werkzeug Debugger|<title>.*Django.*Debug/i, 'Debug mode page'],
  [/Whoops! There was an error|vendor\/laravel\/framework/i, 'Laravel debug page'],
  [/at (?:Object\.<anonymous>|Module\._compile) \(|node_modules\/[\w@/-]+\.js:\d+/, 'Node.js stack trace'],
  [/ActionController::|ActiveRecord::\w+Error/, 'Rails error'],
];

const DB_ERRORS: Array<[RegExp, string]> = [
  [/You have an error in your SQL syntax|mysql_fetch|mysqli_/i, 'MySQL'],
  [/PG::SyntaxError|pg_query\(\)|unterminated quoted string at or near/i, 'PostgreSQL'],
  [/ORA-\d{5}/, 'Oracle'],
  [/Unclosed quotation mark after the character string|Microsoft OLE DB Provider for SQL Server|SqlException/i, 'SQL Server'],
  [/SQLiteException|SQLITE_ERROR|sqlite3\.OperationalError/i, 'SQLite'],
  [/SQLSTATE\[\w+\]/, 'PDO'],
];

const errorDisclosure: Check = {
  id: 'error-disclosure',
  name: 'Error handling',
  scenarios: ['SCN-095', 'SCN-010'],
  profiles: PROBING,
  async run(ctx) {
    const base = new URL(ctx.home.url);
    const quote = new URL(base);
    quote.searchParams.set('id', `1'"`);
    const array = new URL(base);
    array.search = `${array.search ? array.search + '&' : '?'}secscan[]=1&secscan[x]=`;
    const probes = [new URL(`/secscan-${randomUUID()}%27%22`, base), quote, array];
    const out: CheckResult[] = [];
    const already = (re: RegExp) => re.test(ctx.home.body);
    const probe = prober(ctx);
    for (const url of probes) {
      const res = await probe.get(url, { maxBody: 512 * 1024 });
      if (!res) continue;
      const debug = DEBUG_SIGNS.find(([re]) => re.test(res.body) && !already(re));
      if (debug) out.push(finding('SCN-095', `${debug[1]} disclosed in error response`, 'medium', `Requesting ${url.pathname}${url.search} produced a ${debug[1].toLowerCase()} (HTTP ${res.status}).`, res, 'firm', 3000));
      const db = DB_ERRORS.find(([re]) => re.test(res.body) && !already(re));
      if (db && url === quote)
        out.push(finding('SCN-010', `${db[1]} error on quote input: possible SQL injection`, 'high', `A quote in the id parameter produced a ${db[1]} error. Confirm manually (e.g. with sqlmap) before reporting.`, res, 'tentative', 3000));
      else if (db) out.push(finding('SCN-095', `${db[1]} error message disclosed`, 'medium', `Requesting ${url.pathname}${url.search} returned a database error.`, res, 'firm', 3000));
    }
    const unique = [...new Map(out.map((r) => [r.title, r])).values()];
    return unique.length ? unique : [probe.clean('SCN-095', 'Error responses do not leak stack traces or database errors', probes.map((u) => `${u.pathname}${u.search}`).join('\n'))];
  },
};

function decodeJson(part: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

const AUTHZ_CLAIMS = /^(role|roles|admin|is_?admin|scope|permissions|groups|privileges)$/i;

const cookieContents: Check = {
  id: 'cookie-contents',
  name: 'Readable cookie contents',
  scenarios: ['SCN-038'],
  profiles: ALL,
  async run({ home }) {
    const out: CheckResult[] = [];
    for (const line of home.setCookies) {
      const { name, value: raw } = parseSetCookie(line);
      let value = raw;
      try {
        value = decodeURIComponent(raw);
      } catch {
        /* keep raw */
      }
      const parts = value.split('.');
      const header = parts.length === 3 ? decodeJson(parts[0]) : null;
      if (header && typeof header.alg === 'string') {
        const claims = decodeJson(parts[1]) ?? {};
        const keys = Object.keys(claims);
        const authz = keys.filter((k) => AUTHZ_CLAIMS.test(k));
        if (header.alg.toLowerCase() === 'none') out.push(finding('SCN-038', `Cookie "${name}" holds an unsigned JWT (alg: none)`, 'high', `Claims: ${keys.join(', ')}`, undefined, 'certain'));
        else
          out.push(
            finding(
              'SCN-038',
              `Cookie "${name}" is a JWT (${header.alg})${authz.length ? ' carrying authorization claims' : ''}`,
              authz.length ? 'low' : 'info',
              `Claims (values withheld): ${keys.join(', ')}\nVerify the signature is enforced and the key is strong (SCN-041 to SCN-046).`,
              undefined,
              'certain',
            ),
          );
        continue;
      }
      if (/^[aOs]:\d+:[{"]/.test(value)) {
        out.push(finding('SCN-038', `Cookie "${name}" holds PHP-serialized data`, 'medium', 'Unserializing client-controlled data can allow object injection.', undefined, 'firm'));
        continue;
      }
      const json = /^[A-Za-z0-9+/_-]{16,}={0,2}$/.test(value) ? decodeJson(value.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')) : null;
      if (json) out.push(finding('SCN-038', `Cookie "${name}" holds readable JSON`, 'low', `Keys: ${Object.keys(json).join(', ')}\nCheck the server does not trust these values without a signature.`, undefined, 'firm'));
    }
    return out.length ? out : [pass('SCN-038', 'No readable tokens in landing-page cookies', `${home.setCookies.length} cookie(s) inspected.`)];
  },
};

// ---------------------------------------------------------------- server-software CVEs

type ServerCve = {
  id: string;
  severity: Severity;
  affects: (version: string) => boolean;
  summary: string;
  /** A precondition a banner cannot confirm (loaded module, OS, directive). */
  condition?: string;
};

type ServerProduct = {
  name: string;
  /** Pulls a version out of a banner, e.g. "1.24.0" from "nginx/1.24.0 (Ubuntu)". */
  re: RegExp;
  cves: ServerCve[];
  /** Releases older than this are end of life (no security fixes). */
  eol?: string;
};

const lt = (v: string, limit: string) => compareVersions(v, limit) < 0;
const eq = (v: string, other: string) => compareVersions(v, other) === 0;
/** Inclusive on both ends. */
const between = (v: string, lo: string, hi: string) => compareVersions(v, lo) >= 0 && compareVersions(v, hi) <= 0;

// A deliberately small, hand-checked list. The point is to turn a version banner
// into named CVEs to confirm by hand, not to replace nuclei/nmap -sV.
export const SERVER_PRODUCTS: ServerProduct[] = [
  {
    name: 'nginx',
    re: /\bnginx\/(\d+\.\d+\.\d+)/i,
    cves: [
      { id: 'CVE-2013-2028', severity: 'critical', affects: (v) => between(v, '1.3.9', '1.4.0'), summary: 'Stack buffer overflow in chunked-request handling (remote DoS, potential code execution).' },
      { id: 'CVE-2017-7529', severity: 'medium', affects: (v) => between(v, '0.5.6', '1.13.2'), summary: 'Integer overflow in the range filter can leak adjacent cached memory.' },
      { id: 'CVE-2019-20372', severity: 'medium', affects: (v) => lt(v, '1.17.7'), summary: 'HTTP request smuggling via error_page.', condition: 'certain error_page configurations' },
      { id: 'CVE-2021-23017', severity: 'high', affects: (v) => lt(v, '1.21.0'), summary: 'Off-by-one heap write in the DNS resolver (potential remote code execution).', condition: 'only if the resolver directive is used' },
      { id: 'CVE-2024-7347', severity: 'medium', affects: (v) => between(v, '1.5.13', '1.27.0'), summary: 'Out-of-bounds read in ngx_http_mp4_module (worker crash).', condition: 'only if the mp4 module is enabled' },
    ],
  },
  {
    name: 'Apache httpd',
    re: /\bApache\/(\d+\.\d+\.\d+)/i,
    cves: [
      { id: 'CVE-2021-41773', severity: 'critical', affects: (v) => eq(v, '2.4.49'), summary: 'Path traversal and file disclosure; remote code execution when mod_cgi is enabled.' },
      { id: 'CVE-2021-42013', severity: 'critical', affects: (v) => between(v, '2.4.49', '2.4.50'), summary: 'Path traversal / RCE (incomplete fix of CVE-2021-41773).' },
      { id: 'CVE-2021-44790', severity: 'high', affects: (v) => lt(v, '2.4.52'), summary: 'Buffer overflow in mod_lua multipart parsing (potential RCE).', condition: 'only if mod_lua handles requests' },
      { id: 'CVE-2023-25690', severity: 'high', affects: (v) => lt(v, '2.4.56'), summary: 'HTTP request smuggling via mod_proxy.', condition: 'certain mod_rewrite/mod_proxy rules' },
      { id: 'CVE-2024-38475', severity: 'high', affects: (v) => lt(v, '2.4.60'), summary: 'mod_rewrite can map requests to unintended filesystem locations (disclosure, possible code execution).', condition: 'certain mod_rewrite rules' },
    ],
  },
  {
    name: 'PHP',
    re: /\bPHP\/(\d+\.\d+\.\d+)/i,
    eol: '8.1.0',
    cves: [
      {
        id: 'CVE-2024-4577',
        severity: 'critical',
        affects: (v) => (v.startsWith('8.1.') && lt(v, '8.1.29')) || (v.startsWith('8.2.') && lt(v, '8.2.20')) || (v.startsWith('8.3.') && lt(v, '8.3.8')),
        summary: 'CGI argument injection leading to remote code execution.',
        condition: 'Windows hosts running PHP-CGI',
      },
    ],
  },
];

const BANNER_CAVEAT =
  'This match comes from the version banner alone. Banners can be stale or spoofed, and distributions back-port fixes without changing the version number, so confirm the build and configuration before reporting. A disclosed version does not by itself grant code execution or root — local privilege-escalation issues need existing access to the host.';

const serverVersionVulns: Check = {
  id: 'server-version-vulns',
  name: 'Known server-software vulnerabilities',
  scenarios: ['SCN-103'],
  profiles: ALL,
  async run({ home }) {
    const banners = [home.headers['server'], home.headers['x-powered-by']].filter(Boolean).join('  ·  ');
    if (!banners)
      return [pass('SCN-103', 'No server version banner to match against CVEs', 'The response carries no Server or X-Powered-By version. Matching known CVEs needs a version; use nmap -sV or nuclei for active fingerprinting.')];
    const out: CheckResult[] = [];
    const matched: string[] = [];
    for (const product of SERVER_PRODUCTS) {
      const version = banners.match(product.re)?.[1];
      if (!version) continue;
      matched.push(`${product.name} ${version}`);
      if (product.eol && lt(version, product.eol))
        out.push(finding('SCN-103', `${product.name} ${version} is end of life`, 'medium', `${product.name} ${version} is older than ${product.eol} and no longer receives security fixes. Upgrade to a supported release.\n\n${BANNER_CAVEAT}`, home, 'tentative'));
      for (const cve of product.cves) {
        if (!cve.affects(version)) continue;
        out.push(finding('SCN-103', `${product.name} ${version}: ${cve.id}`, cve.severity, `${cve.summary}${cve.condition ? `\nApplies only to: ${cve.condition}.` : ''}\n\n${BANNER_CAVEAT}`, home, 'tentative'));
      }
    }
    if (out.length) return out;
    const tracked = SERVER_PRODUCTS.reduce((n, p) => n + p.cves.length, 0);
    if (matched.length) return [pass('SCN-103', `No known CVEs for ${matched.join(', ')} in our list`, `Matched against ${tracked} tracked CVEs. Run nuclei or nmap -sV for fuller coverage.`)];
    return [pass('SCN-103', 'Server banner did not match a tracked product', `Banner: ${banners}\nTracked: ${SERVER_PRODUCTS.map((p) => p.name).join(', ')}.`)];
  },
};

// ---------------------------------------------------------------- debug / dev mode

const DEV_SERVERS: Array<[RegExp, string]> = [
  [/Werkzeug\//i, 'Werkzeug (Flask) development server'],
  [/\bWSGIServer\//i, 'Django runserver development server'],
  [/\bSimpleHTTP\//i, 'Python http.server (not a production server)'],
  [/WEBrick\//i, 'Ruby WEBrick development server'],
];

// Finding a production app running with debug on is a real entry point: it leaks
// source, configuration and environment, and several of these mean RCE.
const debugMode: Check = {
  id: 'debug-mode',
  name: 'Debug / development mode',
  scenarios: ['SCN-104'],
  profiles: PROBING,
  async run(ctx) {
    const { home } = ctx;
    const out: CheckResult[] = [];
    const probe = prober(ctx);

    // Passive: a development server named in the Server banner.
    const server = home.headers['server'] ?? '';
    for (const [re, label] of DEV_SERVERS)
      if (re.test(server))
        out.push(finding('SCN-104', `${label} exposed in production`, 'medium', `Server: ${server}\nThese servers are single-threaded, unhardened and usually run with framework debug on. Serve the app with a production server (gunicorn/uwsgi/puma) behind a reverse proxy.`, home, 'firm'));

    // Passive: Symfony web profiler / debug toolbar.
    const debugToken = home.headers['x-debug-token-link'] ?? home.headers['x-debug-token'];
    if (debugToken)
      out.push(finding('SCN-104', 'Symfony profiler (debug toolbar) is enabled', 'high', `X-Debug-Token: ${debugToken}\nThe profiler at /_profiler exposes requests, configuration and database queries. Set APP_ENV=prod and APP_DEBUG=0.`, home, 'firm'));

    // Passive: front-end dev servers referenced by the page.
    if (/\/_next\/static\/development\/|__nextjs_original-stack-frame/.test(home.body))
      out.push(finding('SCN-104', 'Next.js is running in development mode', 'medium', 'The page references /_next/static/development/. Build and serve with `next build && next start` (NODE_ENV=production).', home, 'firm'));
    if (/sockjs-node|webpack-dev-server|__webpack_hmr|@vite\/client/.test(home.body))
      out.push(finding('SCN-104', 'A front-end development server is in use', 'medium', 'The page loads a dev-server hot-reload client (webpack-dev-server/Vite), which ships source maps and unminified code and is not meant for production.', home, 'firm'));

    // Active: Werkzeug interactive debugger (safe GET of a static resource).
    const wz = await probe.get(new URL('/?__debugger__=yes&cmd=resource&f=debugger.js', home.url), { maxBody: 64 * 1024 });
    if (wz?.status === 200 && /javascript/i.test(wz.headers['content-type'] ?? '') && /CONSOLE_MODE|werkzeug|TRACEBACK/i.test(wz.body))
      out.push(finding('SCN-104', 'Werkzeug interactive debugger is enabled', 'high', 'Flask is running with debug=True: on any 500 the Werkzeug debugger exposes source and an interactive Python console. The console PIN is derivable from server details, so this is a path to remote code execution. Set debug=False in production.', wz, 'firm', 400));

    // Active: Django technical error page (DEBUG = True) on a nonexistent path.
    const dj = await probe.get(new URL(`/secscan-debug-${randomUUID()}`, home.url), { maxBody: 128 * 1024 });
    if (dj && (/you're seeing this error because you have[\s\S]{0,40}DEBUG\s*=\s*True/i.test(dj.body) || /Using the URLconf defined in/i.test(dj.body)))
      out.push(finding('SCN-104', 'Django is running with DEBUG = True', 'high', 'The technical error page exposes settings, installed apps, URL patterns and environment variables. Set DEBUG = False and configure ALLOWED_HOSTS.', dj, 'firm', 600));

    // Active: Laravel Ignition debug handler.
    const ig = await probe.get(new URL('/_ignition/health-check', home.url), { maxBody: 16 * 1024 });
    if (ig?.status === 200 && /"can_execute_commands"|"foundSolutions"/i.test(ig.body))
      out.push(finding('SCN-104', 'Laravel Ignition debug handler is exposed', 'high', 'The /_ignition endpoints are reachable, so the app runs with APP_DEBUG=true. Ignition before 2.5.2 is remotely exploitable (CVE-2021-3129, RCE); even when patched it leaks source and environment. Set APP_DEBUG=false.', ig, 'firm', 400));

    if (out.length) return out;
    return [probe.clean('SCN-104', 'No debug or development mode detected', 'Checked the Server banner, Symfony/Next/webpack markers, the Werkzeug debugger, Django DEBUG and Laravel Ignition.')];
  },
};

export const CHECKS: Check[] = [
  securityHeaders,
  cookieFlags,
  serverDisclosure,
  serverVersionVulns,
  fingerprint,
  robots,
  tlsCheck,
  cors,
  cacheControl,
  cookieContents,
  responseSecrets,
  jsSecrets,
  vulnerableJs,
  directoryListing,
  sensitiveFiles,
  adminPanels,
  httpMethods,
  openRedirect,
  errorDisclosure,
  debugMode,
];

/** Script tags of a page, resolved against its URL. */
export function extractScripts(html: string, base: string): string[] {
  const urls = new Set<string>();
  for (const m of html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) {
    try {
      urls.add(new URL(m[1].replace(/&amp;/g, '&'), base).href);
    } catch {
      /* ignore */
    }
  }
  return [...urls];
}
