// Self-contained HTML report. Every interpolated value goes through esc(); the
// route serves it with a CSP that forbids scripts entirely.
import type { Result, Scan, Scope } from './data.ts';
import { PROFILES } from './data.ts';
import { SCENARIOS, SEVERITIES, getScenario, remediationFor } from './scenarios.ts';

export function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const clip = (s: string | null, n = 3000) => (s && s.length > n ? `${s.slice(0, n)}\n[…truncated]` : s ?? '');
const day = (iso: string | null) => (iso ? iso.slice(0, 16).replace('T', ' ') + ' UTC' : '—');

const COLORS: Record<string, string> = { critical: '#b91c1c', high: '#c2410c', medium: '#a16207', low: '#0369a1', info: '#475569' };
const badge = (sev: string) => `<span class="sev" style="background:${COLORS[sev] ?? '#475569'}">${esc(sev)}</span>`;

export function renderReport(scan: Scan, scope: Scope | undefined, results: Result[]): string {
  const findings = results.filter((r) => r.status === 'finding');
  const fps = results.filter((r) => r.status === 'false_positive');
  const errors = results.filter((r) => r.status === 'error');
  const passes = results.filter((r) => r.status === 'pass');
  const counts = SEVERITIES.map((s) => [s, findings.filter((f) => f.severity === s).length] as const);
  const covered = new Set(results.map((r) => r.scenario_code));
  const notCovered = SCENARIOS.filter((s) => !covered.has(s.code));
  const worst = counts.find(([s, n]) => n > 0 && s !== 'info')?.[0];

  const findingHtml = findings
    .map(
      (f, i) => `
    <article class="finding">
      <h3>${i + 1}. ${esc(f.title)} ${badge(f.severity)}</h3>
      <p class="meta">${esc(f.scenario_code)} ${esc(getScenario(f.scenario_code)?.title ?? '')} · source: ${esc(f.source)} · confidence: ${esc(f.confidence)}</p>
      ${f.evidence ? `<h4>Evidence</h4><pre>${esc(clip(f.evidence))}</pre>` : ''}
      <h4>Remediation</h4><p>${esc(remediationFor(f.scenario_code))}</p>
      ${f.request ? `<h4>Request</h4><pre>${esc(clip(f.request))}</pre>` : ''}
      ${f.response ? `<h4>Response</h4><pre>${esc(clip(f.response))}</pre>` : ''}
      ${f.triage_note ? `<p class="meta">Note${f.triager ? ` (${esc(f.triager)})` : ''}: ${esc(f.triage_note)}</p>` : ''}
    </article>`,
    )
    .join('');

  const rows = (list: Result[], extra: (r: Result) => string) =>
    list.map((r) => `<tr><td class="mono">${esc(r.scenario_code)}</td><td>${esc(r.title)}</td><td>${extra(r)}</td></tr>`).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Security assessment: ${esc(scan.target_url)} (scan #${scan.id})</title>
<style>
  body { font: 14px/1.55 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #0f172a; background: #fff; max-width: 960px; margin: 0 auto; padding: 32px 24px; }
  h1 { font-size: 24px; margin: 0 0 4px; } h2 { font-size: 17px; margin: 36px 0 12px; padding-bottom: 6px; border-bottom: 2px solid #e2e8f0; }
  h3 { font-size: 15px; margin: 0 0 4px; } h4 { font-size: 12px; text-transform: uppercase; letter-spacing: .04em; color: #475569; margin: 14px 0 4px; }
  .meta { color: #64748b; font-size: 12px; margin: 0; }
  .sev { display: inline-block; color: #fff; font-size: 10px; font-weight: 700; text-transform: uppercase; padding: 2px 7px; border-radius: 4px; vertical-align: middle; }
  .finding { border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px 18px; margin: 0 0 16px; break-inside: avoid; }
  pre { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px; white-space: pre-wrap; word-break: break-all; font-size: 11.5px; margin: 0; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; } th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
  th { font-size: 11px; text-transform: uppercase; color: #64748b; } .mono { font-family: ui-monospace, monospace; font-size: 12px; white-space: nowrap; }
  .grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; } .cell { border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px; text-align: center; }
  .cell b { display: block; font-size: 22px; } dl { display: grid; grid-template-columns: max-content 1fr; gap: 4px 16px; margin: 0; } dt { color: #64748b; }
  dd { margin: 0; } .muted { color: #64748b; }
  @media print { body { padding: 0; } a { color: inherit; } }
</style>
</head>
<body>
<h1>Security assessment report</h1>
<p class="meta">Generated ${esc(day(new Date().toISOString()))} by SecScan · Confidential</p>

<h2>Engagement</h2>
<dl>
  <dt>Project</dt><dd>${esc(scan.project_name)}</dd>
  <dt>Target</dt><dd class="mono">${esc(scan.target_url)}</dd>
  <dt>Scan</dt><dd>#${scan.id}, ${esc(PROFILES[scan.profile].label)} profile, status ${esc(scan.status)}</dd>
  <dt>Run</dt><dd>${esc(day(scan.started_at))} → ${esc(day(scan.finished_at))}, started by ${esc(scan.requester)}</dd>
  <dt>Authorized scope</dt><dd><span class="mono">${esc(scope?.value)}</span> (${esc(scope?.kind)}), ${esc(scope?.valid_from)} to ${esc(scope?.valid_until)}</dd>
  <dt>Authorization</dt><dd>${esc(scope?.consent_ref)}; requested by ${esc(scope?.requester)}, ${esc(scope?.status)} by ${esc(scope?.decider ?? '—')}</dd>
</dl>

<h2>Summary</h2>
<div class="grid">${counts.map(([s, n]) => `<div class="cell"><b>${n}</b>${badge(s)}</div>`).join('')}</div>
<p>${
    worst
      ? `${findings.filter((f) => f.severity !== 'info').length} issue(s) found; the most severe is rated <strong>${esc(worst)}</strong>.`
      : 'No issues rated low or above were found by the checks that ran.'
  } ${passes.length} check(s) passed, ${errors.length} could not run, ${fps.length} finding(s) were triaged as false positives.
  The scan covered ${covered.size} of ${SCENARIOS.length} methodology scenarios; the remaining ${notCovered.length} require manual testing and are listed at the end.</p>
${scan.error ? `<p><strong>The scan did not complete:</strong> ${esc(scan.error)}</p>` : ''}

<h2>Findings</h2>
${findingHtml || '<p class="muted">None.</p>'}

${errors.length ? `<h2>Checks that could not run</h2><table><tr><th>Scenario</th><th>Check</th><th>Reason</th></tr>${rows(errors, (r) => esc(clip(r.evidence, 300)))}</table>` : ''}
${fps.length ? `<h2>False positives</h2><table><tr><th>Scenario</th><th>Finding</th><th>Reason</th></tr>${rows(fps, (r) => esc(r.triage_note ?? ''))}</table>` : ''}
${passes.length ? `<h2>Passed checks</h2><table><tr><th>Scenario</th><th>Check</th><th>Notes</th></tr>${rows(passes, (r) => `<span class="muted">${esc(clip(r.evidence, 200))}</span>`)}</table>` : ''}

<h2>Not covered (manual testing required)</h2>
<table><tr><th>Scenario</th><th>Title</th><th>Suggested approach</th></tr>
${notCovered.map((s) => `<tr><td class="mono">${esc(s.code)}</td><td>${esc(s.title)}</td><td class="muted">${esc(s.tool)}</td></tr>`).join('')}
</table>

<h2>Method and limits</h2>
<p class="muted">Automated checks request only hosts covered by the authorized scope, at a limited rate, from the scanner host. They test the unauthenticated surface reachable from the target URL; authenticated functionality, business logic and most injection classes need manual testing. "Passed" means the specific check found nothing, not that the scenario is free of issues. Secrets found during testing are stored redacted.</p>
</body>
</html>`;
}
