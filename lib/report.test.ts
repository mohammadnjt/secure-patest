import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Result, Scan, Scope } from './data.ts';
import { findBrowser, htmlToPdf } from './pdf.ts';
import { renderReport } from './report.ts';

const XSS = '<script>alert(1)</script><img src=x onerror=alert(1)>';
const scan = { id: 7, target_url: `https://example.test/${XSS}`, profile: 'baseline', status: 'completed', project_name: XSS, requester: 'alice', started_at: '2026-01-01T10:00:00.000Z', finished_at: '2026-01-01T10:01:00.000Z', error: null } as Scan;
const scope = { value: 'example.test', kind: 'host', valid_from: '2026-01-01', valid_until: '2026-02-01', consent_ref: XSS, requester: 'alice', status: 'approved', decider: 'bob' } as Scope;
const result = (over: Partial<Result>) => ({ scenario_code: 'SCN-005', title: 'Title', status: 'finding', severity: 'low', confidence: 'firm', source: 'built-in', evidence: null, request: null, response: null, triage_note: null, triager: null, ...over }) as Result;

test('report escapes everything that came from the target or a user', () => {
  const html = renderReport(scan, scope, [
    result({ title: XSS, evidence: XSS, request: XSS, response: XSS, triage_note: XSS }),
    result({ status: 'error', evidence: XSS }),
    result({ status: 'false_positive', triage_note: XSS }),
  ], { company: XSS });
  assert.doesNotMatch(html, /<script|<img/i);
});

test('report lists the most severe finding first and flags partial scans', () => {
  const html = renderReport({ ...scan, status: 'failed', error: 'stopped' }, scope, [result({ title: 'Minor' }), result({ title: 'Major', severity: 'critical' })]);
  assert.ok(html.indexOf('Major') < html.indexOf('Minor'));
  assert.match(html, /did not complete \(failed\)/);
});

const browser = findBrowser();
test('report prints to PDF', { skip: browser ? false : 'no Chrome or Chromium installed' }, async () => {
  const pdf = await htmlToPdf(browser!, renderReport(scan, scope, [result({})]));
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
});
