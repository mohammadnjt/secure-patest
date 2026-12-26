// End-to-end: real scans against local servers, one deliberately vulnerable and
// one hardened, through the engine, consent gate and database.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

process.env.SECSCAN_DB = ':memory:';
// Keep external tools out of this test.
process.env.PATH = '';
process.env.SECSCAN_TOOLS = '/nonexistent';

const { get, all, run } = await import('../db.ts');
const { enqueueScan, cancelScan } = await import('./engine.ts');

type Handler = (req: http.IncomingMessage, res: http.ServerResponse) => void;

function serve(handler: Handler): Promise<http.Server> {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

const vulnerable: Handler = (req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  if (req.method === 'OPTIONS') {
    res.writeHead(200, { allow: 'GET, POST, PUT, DELETE, TRACE' }).end();
    return;
  }
  if (req.method === 'TRACE') {
    res.writeHead(200, { 'content-type': 'message/http' }).end(JSON.stringify(req.headers));
    return;
  }
  const html = (body: string, headers: http.OutgoingHttpHeaders = {}) =>
    res.writeHead(200, { 'content-type': 'text/html', ...headers }).end(`<html><body>${body}</body></html>`);
  switch (url.pathname) {
    case '/': {
      const next = url.searchParams.get('next');
      if (next) return void res.writeHead(302, { location: next }).end();
      if (url.searchParams.get('id')?.includes("'")) {
        return void res.writeHead(500, { 'content-type': 'text/html' }).end('You have an error in your SQL syntax near \'"');
      }
      const origin = req.headers.origin;
      return html(
        '<meta name="generator" content="WordPress 5.0"><script src="/static/app.js"></script>' +
          '<script src="https://code.jquery.com/jquery-1.12.4.min.js"></script>',
        {
          server: 'Apache/2.4.29 (Ubuntu)',
          'x-powered-by': 'PHP/7.2.1',
          'set-cookie': 'PHPSESSID=abc123def456; Path=/',
          ...(origin ? { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true' } : {}),
        },
      );
    }
    case '/static/app.js':
      return void res.writeHead(200, { 'content-type': 'application/javascript' }).end('const k = "AKIAABCDEFGHIJKLMNOP";');
    case '/robots.txt':
      return void res.writeHead(200, { 'content-type': 'text/plain' }).end('User-agent: *\nDisallow: /admin/\nDisallow: /backup/\n');
    case '/.git/HEAD':
      return void res.writeHead(200, { 'content-type': 'text/plain' }).end('ref: refs/heads/main\n');
    case '/.env':
      return void res.writeHead(200, { 'content-type': 'text/plain' }).end('DB_HOST=db\nDB_PASSWORD=hunter2hunter2\n');
    case '/uploads/':
      return html('<title>Index of /uploads</title><h1>Index of /uploads</h1>');
    case '/admin/':
      return html('<title>Admin Login</title><form><input type="password" name="p"></form>');
  }
  const body = url.pathname.includes('%27') ? 'Traceback (most recent call last):\n  File "app.py"' : 'Not found';
  res.writeHead(404, { 'content-type': 'text/plain' }).end(body);
};

const hardened: Handler = (req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  if (req.method === 'OPTIONS') return void res.writeHead(204, { allow: 'GET, HEAD' }).end();
  if (req.method !== 'GET') return void res.writeHead(405).end();
  if (url.pathname === '/' && url.search === '') {
    res
      .writeHead(200, {
        'content-type': 'text/html',
        'content-security-policy': "default-src 'self'; frame-ancestors 'none'",
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer',
      })
      .end('<html><body>hello</body></html>');
    return;
  }
  if (url.pathname === '/') return void res.writeHead(200, { 'content-type': 'text/html' }).end('<html><body>hello</body></html>');
  res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
};

let vulnServer: http.Server;
let cleanServer: http.Server;
let projectId: number;
let userId: number;

before(async () => {
  vulnServer = await serve(vulnerable);
  cleanServer = await serve(hardened);
  userId = run(`INSERT INTO users (username, password_hash, role) VALUES ('t', 'x', 'admin')`);
  projectId = run(`INSERT INTO projects (name, created_by) VALUES ('Test', ?)`, userId);
});

after(() => {
  vulnServer.close();
  cleanServer.close();
});

const port = (s: http.Server) => (s.address() as AddressInfo).port;

function scope(value: string, opts: { status?: string; allowActive?: number } = {}) {
  return run(
    `INSERT INTO scopes (project_id, kind, value, allow_active, valid_from, valid_until, consent_ref, status, requested_by)
     VALUES (?, 'ip', ?, ?, '2000-01-01', '2999-12-31', 'TEST-1', ?, ?)`,
    projectId,
    value,
    opts.allowActive ?? 0,
    opts.status ?? 'approved',
    userId,
  );
}

async function scan(scopeId: number, target: string, profile = 'baseline') {
  const id = run(
    `INSERT INTO scans (project_id, scope_id, target_url, profile, requested_by) VALUES (?, ?, ?, ?, ?)`,
    projectId,
    scopeId,
    target,
    profile,
    userId,
  );
  enqueueScan(id);
  for (let i = 0; i < 600; i++) {
    const row = get<{ status: string }>('SELECT status FROM scans WHERE id = ?', id)!;
    if (row.status !== 'queued' && row.status !== 'running') break;
    await new Promise((r) => setTimeout(r, 100));
  }
  return {
    scan: get<{ status: string; error: string | null; log: string }>('SELECT status, error, log FROM scans WHERE id = ?', id)!,
    results: all<{ scenario_code: string; title: string; status: string; severity: string; evidence: string; response: string | null }>(
      'SELECT * FROM results WHERE scan_id = ?',
      id,
    ),
  };
}

test('loopback targets are refused unless private targets are allowed', async () => {
  delete process.env.SECSCAN_ALLOW_PRIVATE_TARGETS;
  const { scan: s, results } = await scan(scope('127.0.0.1'), `http://127.0.0.1:${port(vulnServer)}/`);
  assert.equal(s.status, 'failed');
  assert.match(s.error ?? '', /loopback/);
  assert.equal(results.length, 0);
});

test('the consent gate blocks revoked scopes, out-of-scope targets and active scans without permission', async () => {
  process.env.SECSCAN_ALLOW_PRIVATE_TARGETS = '1';
  const revoked = await scan(scope('127.0.0.1', { status: 'revoked' }), `http://127.0.0.1:${port(vulnServer)}/`);
  assert.equal(revoked.scan.status, 'failed');
  assert.match(revoked.scan.error ?? '', /Consent gate/);

  const outside = await scan(scope('127.0.0.2'), `http://127.0.0.1:${port(vulnServer)}/`);
  assert.equal(outside.scan.status, 'failed');
  assert.match(outside.scan.error ?? '', /not covered/);

  const active = await scan(scope('127.0.0.1'), `http://127.0.0.1:${port(vulnServer)}/`, 'active');
  assert.equal(active.scan.status, 'failed');
  assert.match(active.scan.error ?? '', /does not allow active/);
});

test('a vulnerable server produces real findings', async () => {
  process.env.SECSCAN_ALLOW_PRIVATE_TARGETS = '1';
  const { scan: s, results } = await scan(scope('127.0.0.1'), `http://127.0.0.1:${port(vulnServer)}/`);
  assert.equal(s.status, 'completed', s.log);
  const findings = results.filter((r) => r.status === 'finding');
  const has = (code: string, re: RegExp) =>
    assert.ok(
      findings.some((f) => f.scenario_code === code && re.test(f.title)),
      `expected ${code} ${re}; got:\n${findings.map((f) => `${f.scenario_code} ${f.title}`).join('\n')}`,
    );
  has('SCN-005', /Content-Security-Policy/);
  has('SCN-005', /Clickjacking/);
  has('SCN-004', /PHPSESSID/);
  has('SCN-006', /versions/);
  has('SCN-087', /WordPress/);
  has('SCN-014', /sensitive-looking/);
  has('SCN-102', /with credentials/);
  has('SCN-051', /AWS access key/);
  has('SCN-007', /jQuery 1\.12\.4/);
  has('SCN-002', /\/uploads\//);
  has('SCN-003', /Git repository/);
  has('SCN-003', /\.env/);
  has('SCN-064', /\/admin\//);
  has('SCN-015', /TRACE method/);
  has('SCN-058', /Open redirect/);
  has('SCN-095', /Python traceback/);
  has('SCN-010', /possible SQL injection/);
  has('SCN-103', /Apache httpd 2\.4\.29: CVE-2023-25690/);
  has('SCN-103', /PHP 7\.2\.1 is end of life/);

  // Secrets are never stored in full.
  const stored = JSON.stringify(results);
  assert.ok(!stored.includes('AKIAABCDEFGHIJKLMNOP'), 'AWS key stored unredacted');
  assert.ok(!stored.includes('hunter2hunter2'), '.env value stored');
  assert.ok(!results.some((r) => r.status === 'error'), results.filter((r) => r.status === 'error').map((r) => r.evidence).join('\n'));
  assert.match(s.log, /nuclei is not installed/);
});

test('a hardened server produces no false positives', async () => {
  process.env.SECSCAN_ALLOW_PRIVATE_TARGETS = '1';
  const { scan: s, results } = await scan(scope('127.0.0.1'), `http://127.0.0.1:${port(cleanServer)}/`);
  assert.equal(s.status, 'completed', s.log);
  const findings = results.filter((r) => r.status === 'finding' && r.severity !== 'info');
  // The only expected finding: it is plain HTTP with nothing on 443.
  assert.deepEqual(
    findings.map((f) => `${f.scenario_code} ${f.title}`),
    ['SCN-050 Site is not available over HTTPS'],
  );
  assert.ok(results.filter((r) => r.status === 'pass').length >= 10);
});

test('requests that fail are reported as errors, not passes', async () => {
  process.env.SECSCAN_ALLOW_PRIVATE_TARGETS = '1';
  const dying = await serve((req, res) => {
    if (req.url === '/') return void res.writeHead(200, { 'content-type': 'text/html' }).end('<html>ok</html>');
    req.socket.destroy();
  });
  const { scan: s, results } = await scan(scope('127.0.0.1'), `http://127.0.0.1:${port(dying)}/`);
  dying.close();
  assert.equal(s.status, 'completed', s.log);
  const sensitive = results.find((r) => r.scenario_code === 'SCN-003');
  assert.equal(sensitive?.status, 'error', JSON.stringify(sensitive));
});

test('debug and development mode are detected (SCN-104)', async () => {
  process.env.SECSCAN_ALLOW_PRIVATE_TARGETS = '1';
  // One synthetic server that emits every indicator, to exercise each branch.
  const debuggy = await serve((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname === '/' && url.searchParams.get('__debugger__'))
      return void res.writeHead(200, { 'content-type': 'text/javascript' }).end('var CONSOLE_MODE = false; // werkzeug debugger resource');
    if (url.pathname === '/')
      return void res
        .writeHead(200, { 'content-type': 'text/html', server: 'Werkzeug/2.0.3 Python/3.9.7', 'x-debug-token-link': '/_profiler/abc123' })
        .end('<html><body>app<script src="/@vite/client"></script><link href="/_next/static/development/x.css"></body></html>');
    if (url.pathname === '/_ignition/health-check')
      return void res.writeHead(200, { 'content-type': 'application/json' }).end('{"can_execute_commands":false}');
    res
      .writeHead(404, { 'content-type': 'text/html' })
      .end("<h1>Page not found (404)</h1><p>Using the URLconf defined in app.urls, Django tried these patterns.</p><p>You're seeing this error because you have <code>DEBUG = True</code> in your settings.</p>");
  });
  const { scan: s, results } = await scan(scope('127.0.0.1'), `http://127.0.0.1:${port(debuggy)}/`);
  debuggy.close();
  assert.equal(s.status, 'completed', s.log);
  const dbg = results.filter((r) => r.scenario_code === 'SCN-104' && r.status === 'finding').map((r) => r.title);
  const hasTitle = (re: RegExp) => assert.ok(dbg.some((t) => re.test(t)), `expected SCN-104 ${re}; got:\n${dbg.join('\n')}`);
  hasTitle(/Werkzeug \(Flask\) development server/);
  hasTitle(/Symfony profiler/);
  hasTitle(/Next\.js is running in development/);
  hasTitle(/front-end development server/);
  hasTitle(/Werkzeug interactive debugger/);
  hasTitle(/Django is running with DEBUG = True/);
  hasTitle(/Laravel Ignition/);
});

test('a running scan can be cancelled', async () => {
  process.env.SECSCAN_ALLOW_PRIVATE_TARGETS = '1';
  const id = run(
    `INSERT INTO scans (project_id, scope_id, target_url, profile, requested_by) VALUES (?, ?, ?, 'baseline', ?)`,
    projectId,
    scope('127.0.0.1'),
    `http://127.0.0.1:${port(vulnServer)}/`,
    userId,
  );
  enqueueScan(id);
  await new Promise((r) => setTimeout(r, 1500));
  assert.ok(cancelScan(id));
  for (let i = 0; i < 100; i++) {
    if (get<{ status: string }>('SELECT status FROM scans WHERE id = ?', id)!.status === 'cancelled') break;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.equal(get<{ status: string }>('SELECT status FROM scans WHERE id = ?', id)!.status, 'cancelled');
});
