import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addressAllowed, classifyAddress, hostInScope, parseScopeValue, parseTarget } from './scope.ts';

test('scope values are validated and normalised', () => {
  assert.deepEqual(parseScopeValue('host', 'App.Example.COM.'), { value: 'app.example.com' });
  assert.ok('error' in parseScopeValue('host', 'https://app.example.com/'));
  assert.ok('error' in parseScopeValue('host', 'localhost'));
  assert.ok('error' in parseScopeValue('host', '10.0.0.1'));
  assert.deepEqual(parseScopeValue('wildcard', '*.Example.com'), { value: '*.example.com' });
  assert.ok('error' in parseScopeValue('wildcard', '*.com'));
  assert.ok('error' in parseScopeValue('wildcard', 'example.com'));
  assert.deepEqual(parseScopeValue('ip', ' 203.0.113.7 '), { value: '203.0.113.7' });
  assert.deepEqual(parseScopeValue('cidr', '203.0.113.0/24'), { value: '203.0.113.0/24' });
  assert.ok('error' in parseScopeValue('cidr', '0.0.0.0/0'), 'huge ranges are refused');
  assert.ok('error' in parseScopeValue('cidr', '203.0.113.0/24/1'));
});

test('host matching is exact', () => {
  const wild = { kind: 'wildcard' as const, value: '*.example.com' };
  assert.ok(hostInScope('a.example.com', wild));
  assert.ok(hostInScope('a.b.example.com', wild));
  assert.ok(!hostInScope('example.com', wild), 'wildcard does not cover the apex');
  assert.ok(!hostInScope('evilexample.com', wild));
  assert.ok(!hostInScope('example.com.evil.net', wild));
  assert.ok(hostInScope('APP.example.com', { kind: 'host', value: 'app.example.com' }));
  assert.ok(!hostInScope('app.example.com.evil.net', { kind: 'host', value: 'app.example.com' }));
  assert.ok(hostInScope('203.0.113.9', { kind: 'cidr', value: '203.0.113.0/24' }));
  assert.ok(!hostInScope('203.0.114.9', { kind: 'cidr', value: '203.0.113.0/24' }));
  assert.ok(!hostInScope('app.example.com', { kind: 'ip', value: '203.0.113.7' }), 'ip scopes need a literal ip');
});

test('targets must be http(s), credential-free and in scope', () => {
  const scope = { kind: 'host' as const, value: 'app.example.com' };
  assert.ok('url' in parseTarget('https://app.example.com/login?x=1', scope));
  assert.ok('error' in parseTarget('https://other.example.com/', scope));
  assert.ok('error' in parseTarget('ftp://app.example.com/', scope));
  assert.ok('error' in parseTarget('https://user:pw@app.example.com/', scope));
  assert.ok('error' in parseTarget('https://app.example.com@evil.net/', scope));
  assert.ok('error' in parseTarget('not a url', scope));
});

test('address policy blocks metadata and, by default, internal ranges', () => {
  assert.equal(classifyAddress('169.254.169.254'), 'link-local');
  assert.equal(classifyAddress('::ffff:127.0.0.1'), 'loopback');
  assert.equal(classifyAddress('10.1.2.3'), 'private');
  assert.equal(classifyAddress('fd00::1'), 'private');
  assert.equal(classifyAddress('0.0.0.0'), 'reserved');
  assert.equal(classifyAddress('93.184.216.34'), 'public');
  assert.equal(addressAllowed('93.184.216.34', false).ok, true);
  assert.equal(addressAllowed('10.1.2.3', false).ok, false);
  assert.equal(addressAllowed('10.1.2.3', true).ok, true);
  assert.equal(addressAllowed('169.254.169.254', true).ok, false, 'metadata stays blocked even when private is allowed');
  assert.equal(addressAllowed('::ffff:169.254.169.254', true).ok, false);
});
