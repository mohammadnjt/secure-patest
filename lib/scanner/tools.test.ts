import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nucleiProblem, parseNmapXml, parseNuclei, parseTestssl, runProcess } from './tools.ts';
import { compareVersions, detectLibraries, findSecrets, parseSetCookie } from './checks.ts';

test('nuclei JSONL becomes findings, deduplicated', () => {
  const hit = {
    'template-id': 'git-config',
    'matched-at': 'https://app.example.com/.git/config',
    info: { name: 'Git Config Disclosure', severity: 'medium', description: 'Git config exposed', classification: { 'cve-id': null } },
    request: 'GET /.git/config HTTP/1.1',
    response: 'HTTP/1.1 200 OK',
  };
  const cve = { ...hit, 'template-id': 'CVE-2021-41773', info: { name: 'Apache Path Traversal', severity: 'critical', classification: { 'cve-id': ['cve-2021-41773'] } } };
  const out = parseNuclei([JSON.stringify(hit), JSON.stringify(hit), 'garbage', JSON.stringify(cve), ''].join('\n'));
  assert.equal(out.length, 2);
  assert.equal(out[0].severity, 'medium');
  assert.equal(out[1].title, 'Apache Path Traversal (CVE-2021-41773)');
  assert.equal(out[1].severity, 'critical');
  assert.ok(out.every((r) => r.scenario === 'SCN-016'));
});

test('nmap XML: open ports only, risky services flagged', () => {
  const xml = `<nmaprun><host><ports>
    <port protocol="tcp" portid="22"><state state="open" reason="syn-ack"/><service name="ssh" product="OpenSSH" version="8.9p1"/></port>
    <port protocol="tcp" portid="6379"><state state="open"/><service name="redis"/></port>
    <port protocol="tcp" portid="25"><state state="filtered"/><service name="smtp"/></port>
  </ports></host></nmaprun>`;
  const out = parseNmapXml(xml, '203.0.113.7');
  assert.deepEqual(out.map((r) => [r.title, r.severity]), [
    ['Open port 22/tcp (ssh OpenSSH 8.9p1)', 'info'],
    ['Redis exposed on 6379/tcp', 'high'],
  ]);
});

test('testssl JSON: LOW and above only', () => {
  const out = parseTestssl([
    { id: 'TLS1', severity: 'LOW', finding: 'offered (deprecated)' },
    { id: 'SSLv3', severity: 'OK', finding: 'not offered' },
    { id: 'BREACH', severity: 'MEDIUM', finding: 'potentially VULNERABLE', cve: 'CVE-2013-3587' },
    { id: 'scanTime', severity: 'INFO', finding: '42' },
  ]);
  assert.deepEqual(out.map((r) => r.severity), ['low', 'medium']);
});

test('external processes run without a shell', async () => {
  const res = await runProcess('/bin/echo', ['$(whoami)', ';', 'id'], new AbortController().signal, 5000);
  assert.equal(res.stdout.trim(), '$(whoami) ; id');
});

test('library detection and version comparison', () => {
  assert.equal(compareVersions('3.4.1', '3.5.0'), -1);
  assert.equal(compareVersions('3.10.0', '3.5.0'), 1);
  const libs = detectLibraries([
    { url: 'https://cdnjs.cloudflare.com/ajax/libs/angular.js/1.8.2/angular.min.js', inScope: false, body: null },
    { url: 'https://app.example.com/wp-includes/js/jquery/jquery.min.js?ver=3.7.1', inScope: true, body: '/*! jQuery v3.7.1 | (c) OpenJS */' },
    { url: 'https://app.example.com/js/vendor.js', inScope: true, body: '/*!\n * Bootstrap v3.3.7 (http://getbootstrap.com)\n */' },
  ]);
  const found = libs.map((l) => `${l.lib.name} ${l.version} ${l.lib.vulnerable(l.version)}`).sort();
  assert.deepEqual(found, ['AngularJS 1.8.2 true', 'Bootstrap 3.3.7 true', 'jQuery 3.7.1 false']);
});

test('secret patterns', () => {
  const text = 'a="AKIAIOSFODNN7EXAMPLE"; s="sk_live_' + 'a'.repeat(24) + '"; apiKey: "abcdefghijklmnop1234"; x = AKIAIOSFODNN7EXAMPLE';
  const names = findSecrets(text).map((f) => f.rule.name);
  assert.deepEqual(names, ['AWS access key ID', 'Stripe secret key', 'Generic secret assignment']);
  assert.deepEqual(findSecrets('<html>nothing to see</html>'), []);
});

test('set-cookie parsing', () => {
  const c = parseSetCookie('sid=abc=def; Path=/; Secure; HttpOnly; SameSite=Lax');
  assert.equal(c.name, 'sid');
  assert.equal(c.value, 'abc=def');
  assert.equal(c.attrs.get('samesite'), 'Lax');
  assert.ok(c.attrs.has('secure') && c.attrs.has('httponly'));
});

test('testssl certificate entries get readable titles and one expiry finding', () => {
  const out = parseTestssl([
    { id: 'cert_expirationStatus <cert#1>', severity: 'HIGH', finding: 'expires < 30 days (29)' },
    { id: 'cert_notAfter <cert#1>', severity: 'HIGH', finding: '2027-01-25 13:12' },
    { id: 'DNS_CAArecord', severity: 'LOW', finding: '--' },
  ]);
  assert.deepEqual(out.map((r) => r.title), ['Certificate has expired or expires soon', 'No CAA DNS record limits who may issue certificates']);
  assert.match(out[0].evidence ?? '', /expires < 30 days/);
});

test('nuclei giving up on the target is a problem, not a pass', () => {
  const target = new URL('http://127.0.0.1:4555/');
  const skipped = (address: string) => `[INF] Skipped ${address} from target list as found unresponsive 30 times`;
  assert.match(nucleiProblem(0, skipped('127.0.0.1:4555'), target) ?? '', /stopped early/);
  assert.match(nucleiProblem(0, skipped('app.example.com:443'), new URL('https://app.example.com/')) ?? '', /stopped early/);
  assert.equal(nucleiProblem(0, skipped('127.0.0.1:5814'), target), null, 'another port of the host');
  assert.equal(nucleiProblem(2, '', target), 'nuclei failed');
  assert.equal(nucleiProblem(0, '[INF] Scan completed in 45s. 0 matches found.', target), null);
});
