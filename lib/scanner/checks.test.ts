import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SERVER_PRODUCTS, compareVersions } from './checks.ts';

test('compareVersions orders release numbers', () => {
  assert.ok(compareVersions('1.24.0', '1.27.1') < 0);
  assert.ok(compareVersions('2.4.60', '2.4.59') > 0);
  assert.equal(compareVersions('2.4.49', '2.4.49'), 0);
  assert.ok(compareVersions('1.4.0', '1.3.9') > 0);
});

test('server CVE predicates match the right version ranges', () => {
  const product = (name: string) => SERVER_PRODUCTS.find((p) => p.name === name)!;
  const cves = (name: string, v: string) =>
    product(name)
      .cves.filter((c) => c.affects(v))
      .map((c) => c.id)
      .sort();

  // Apache 2.4.29 (the Ubuntu 18.04 build the test target advertises).
  assert.deepEqual(cves('Apache httpd', '2.4.29'), ['CVE-2021-44790', 'CVE-2023-25690', 'CVE-2024-38475']);
  // 2.4.49 is the path-traversal RCE build; 2.4.50 is the incomplete fix.
  assert.ok(cves('Apache httpd', '2.4.49').includes('CVE-2021-41773'));
  assert.ok(cves('Apache httpd', '2.4.50').includes('CVE-2021-42013'));
  assert.ok(!cves('Apache httpd', '2.4.51').includes('CVE-2021-42013'));
  // A current Apache matches none of our tracked CVEs.
  assert.deepEqual(cves('Apache httpd', '2.4.62'), []);

  // nginx 1.24.0 is only in range for the mp4 CVE in our list.
  assert.deepEqual(cves('nginx', '1.24.0'), ['CVE-2024-7347']);
  assert.ok(cves('nginx', '1.20.0').includes('CVE-2021-23017'));
  assert.deepEqual(cves('nginx', '1.27.2'), []);

  // PHP CGI argument-injection range.
  assert.ok(cves('PHP', '8.1.0').includes('CVE-2024-4577'));
  assert.ok(cves('PHP', '8.3.7').includes('CVE-2024-4577'));
  assert.deepEqual(cves('PHP', '8.3.8'), []);
});

test('end-of-life thresholds are set where expected', () => {
  const php = SERVER_PRODUCTS.find((p) => p.name === 'PHP')!;
  assert.equal(php.eol, '8.1.0');
  assert.ok(compareVersions('7.2.1', php.eol) < 0); // flagged EOL
  assert.ok(compareVersions('8.2.0', php.eol) > 0); // not EOL
});
