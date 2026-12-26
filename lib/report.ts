// Self-contained report, laid out for A4 so the same HTML also makes the PDF.
// Every interpolated value goes through esc(); the route and the document's own
// CSP forbid scripts and network access entirely.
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

const COLORS: Record<string, string> = { critical: '#b4233c', high: '#c2571a', medium: '#94700f', low: '#2f6f94', info: '#5b6275' };
const badge = (sev: string) => `<span class="sev" style="background:${COLORS[sev] ?? COLORS.info}">${esc(sev)}</span>`;

export const REPORT_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";

/** Optional branding: who wrote the report, and their logo as a data: URI. */
export type Brand = { company?: string; logo?: string };

const ADVICE: Record<string, string> = {
  critical: 'Act now: at least one issue could lead directly to a serious compromise.',
  high: 'Fix soon: at least one issue gives an attacker a significant advantage.',
  medium: 'Plan fixes: the issues weaken the application and may help a larger attack.',
  low: 'Fix as part of normal maintenance: the issues have limited impact on their own.',
  none: 'The checks that ran found nothing rated low or above. This does not prove the target is secure.',
};

const SHIELD = '<svg class="shield" viewBox="0 0 240 250" aria-hidden="true"><path d="M120 20c22 19 50 28 78 29 5 0 8 4 8 8v58c0 52-34 84-82 101-3 1-5 1-8 0-48-17-82-49-82-101V57c0-4 3-8 8-8 28-1 56-10 78-29z" fill="#3fb07d"/><path d="M84 118l26 27 50-56" fill="none" stroke="#fff" stroke-width="17" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function renderReport(scan: Scan, scope: Scope | undefined, results: Result[], brand: Brand = {}): string {
  const findings = results
    .filter((r) => r.status === 'finding')
    .sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity));
  const fps = results.filter((r) => r.status === 'false_positive');
  const errors = results.filter((r) => r.status === 'error');
  const passes = results.filter((r) => r.status === 'pass');
  const counts = SEVERITIES.map((s) => [s, findings.filter((f) => f.severity === s).length] as const);
  const most = Math.max(1, ...counts.map(([, n]) => n));
  const covered = new Set(results.map((r) => r.scenario_code));
  const notCovered = SCENARIOS.filter((s) => !covered.has(s.code));
  const issues = findings.filter((f) => f.severity !== 'info');
  const tentative = issues.filter((f) => f.confidence === 'tentative').length;
  const worst = issues[0]?.severity;
  const complete = scan.status === 'completed';
  const author = brand.company || 'SecScan';

  const findingHtml = findings
    .map(
      (f, i) => `
    <article class="finding" style="border-left-color:${COLORS[f.severity]}">
      <div class="lead">
        <h3><span class="num">${i + 1}</span> ${esc(f.title)} ${badge(f.severity)}</h3>
        <p class="meta">${esc(f.scenario_code)} ${esc(getScenario(f.scenario_code)?.title ?? '')} · Source: ${esc(f.source)} · Confidence: ${esc(f.confidence)}${f.confidence === 'tentative' ? ' (confirm by hand)' : ''}</p>
      </div>
      ${f.evidence ? `<h4>Evidence</h4><pre class="evidence">${esc(clip(f.evidence))}</pre>` : ''}
      <h4>Recommendation</h4><p>${esc(remediationFor(f.scenario_code))}</p>
      ${f.request ? `<h4>Request</h4><pre>${esc(clip(f.request))}</pre>` : ''}
      ${f.response ? `<h4>Response</h4><pre>${esc(clip(f.response))}</pre>` : ''}
      ${f.triage_note ? `<h4>Tester note</h4><p>${esc(f.triage_note)}${f.triager ? ` (${esc(f.triager)})` : ''}</p>` : ''}
    </article>`,
    )
    .join('');

  const table = (heads: [string, string, string], rows: string) =>
    `<table><thead><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
  const rows = (list: Result[], extra: (r: Result) => string) =>
    list.map((r) => `<tr><td class="mono">${esc(r.scenario_code)}</td><td>${esc(r.title)}</td><td>${extra(r)}</td></tr>`).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${REPORT_CSP}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Security assessment: ${esc(scan.target_url)} (scan #${scan.id})</title>
<style>
  @page { size: A4; margin: 18mm 17mm 20mm; @bottom-left { content: "Confidential"; font: 8pt sans-serif; color: #7a8194; } @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 8pt sans-serif; color: #7a8194; } }
  @page cover { margin: 0; @bottom-left { content: none; } @bottom-right { content: none; } }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { font: 13.5px/1.6 "Inter", "Segoe UI", system-ui, -apple-system, Roboto, "Noto Sans", sans-serif; color: #1c2130; background: #fff; margin: 0; }
  h1, h2, h3, h4, p { margin: 0; }
  .cover { page: cover; min-height: 100vh; display: flex; flex-direction: column; padding: 22mm 20mm; color: #e8eaf2; background: radial-gradient(130mm 100mm at 95% 0, #28493f, transparent), radial-gradient(120mm 100mm at 0 100%, #26364a, transparent), #14161f; }
  .brand { display: flex; align-items: center; gap: 12px; font-size: 16px; font-weight: 600; }
  .brand img { max-height: 56px; max-width: 220px; } .shield { width: 38px; }
  .cover h1 { margin-top: auto; font-size: 46px; font-weight: 300; line-height: 1.12; letter-spacing: -.02em; }
  .cover .target { margin-top: 14px; font: 16px/1.4 ui-monospace, monospace; color: #9ed8bb; word-break: break-all; }
  .cover dl { margin-top: 18mm; margin-bottom: auto; } .cover dt { color: #9aa1b5; }
  .cover .foot { color: #9aa1b5; font-size: 12px; }
  main { max-width: 860px; margin: 0 auto; padding: 32px 24px; }
  section { margin-bottom: 34px; } .new-page { break-before: page; }
  h2 { font-size: 23px; font-weight: 500; letter-spacing: -.01em; margin-bottom: 14px; break-after: avoid; }
  h3 { font-size: 15.5px; line-height: 1.4; } h4 { font-size: 11.5px; font-weight: 600; color: #5b6275; margin: 14px 0 4px; break-after: avoid; }
  .meta { color: #6a7185; font-size: 11.5px; margin-top: 3px; } .muted { color: #6a7185; }
  .sev { display: inline-block; color: #fff; font-size: 10px; font-weight: 700; line-height: 1; text-transform: capitalize; padding: 4px 8px; border-radius: 99px; vertical-align: 2px; }
  .rating { display: grid; grid-template-columns: 170px 1fr; gap: 22px; align-items: center; border-radius: 14px; background: #f4f5f9; padding: 20px; margin-bottom: 18px; break-inside: avoid; }
  .rating .level { border-radius: 10px; color: #fff; padding: 18px 10px; text-align: center; font-size: 12px; } .rating b { display: block; font-size: 25px; font-weight: 600; text-transform: capitalize; line-height: 1.25; }
  .bars { display: grid; grid-template-columns: 70px 1fr 30px; gap: 9px 12px; align-items: center; margin: 20px 0; break-inside: avoid; text-transform: capitalize; }
  .bars i { display: block; height: 10px; border-radius: 9px; min-width: 2px; } .bars span:nth-child(3n) { text-align: right; font-weight: 600; } .track { background: #eceef4; border-radius: 9px; }
  .finding { border: 1px solid #dfe2ea; border-left-width: 4px; border-radius: 8px; padding: 16px 18px; margin-bottom: 16px; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
  .lead { break-inside: avoid; break-after: avoid; } .num { color: #7a8194; font-weight: 500; }
  pre { background: #f4f5f9; border-radius: 6px; padding: 10px 12px; white-space: pre-wrap; overflow-wrap: anywhere; font: 11px/1.5 ui-monospace, "Noto Sans Mono", monospace; margin: 0; orphans: 4; widows: 4; }
  .evidence { break-inside: avoid; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; } thead { display: table-header-group; } tr { break-inside: avoid; }
  th, td { text-align: left; padding: 7px 10px 7px 0; border-bottom: 1px solid #e3e6ed; vertical-align: top; overflow-wrap: anywhere; }
  th { white-space: nowrap; font-size: 11px; font-weight: 600; color: #5b6275; } .mono { font-family: ui-monospace, "Noto Sans Mono", monospace; font-size: 11.5px; white-space: nowrap; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 6px 22px; margin: 0; } dt { color: #6a7185; } dd { margin: 0; overflow-wrap: anywhere; }
  .warn { border-radius: 10px; background: #fdf1e7; color: #7d3a10; padding: 12px 16px; margin-bottom: 18px; }
  @media print { main { max-width: none; padding: 0; } .cover { height: 297mm; min-height: 0; break-after: page; } }
  @media (max-width: 640px) { .cover { padding: 32px 24px; } .cover h1 { font-size: 34px; } .rating { grid-template-columns: 1fr; } }
</style>
</head>
<body>
<header class="cover">
  <div class="brand">${brand.logo ? `<img src="${esc(brand.logo)}" alt="">` : SHIELD}<span>${esc(author)}</span></div>
  <h1>Security Assessment Report</h1>
  <p class="target">${esc(scan.target_url)}</p>
  <dl>
    <dt>Project</dt><dd>${esc(scan.project_name)}</dd>
    <dt>Tested</dt><dd>${esc(day(scan.started_at))}</dd>
    <dt>Report date</dt><dd>${esc(day(new Date().toISOString()))}</dd>
    <dt>Reference</dt><dd>Scan #${scan.id}</dd>
  </dl>
  <p class="foot">Confidential. Contains security findings; share only with people who need them.</p>
</header>
<main>
<section>
  <h2>Executive summary</h2>
  ${complete ? '' : `<p class="warn"><strong>This scan did not complete (${esc(scan.status)}).</strong> ${esc(scan.error ?? '')} The results below are partial.</p>`}
  <div class="rating">
    <div class="level" style="background:${worst ? COLORS[worst] : '#3d7e61'}">Highest severity<b>${worst ?? 'None'}</b></div>
    <p>${ADVICE[worst ?? 'none']}</p>
  </div>
  <p>The assessment of <strong>${esc(scan.target_url)}</strong> found ${plural(issues.length, 'issue')} rated low or above${tentative ? `, of which ${tentative} ${tentative === 1 ? 'needs' : 'need'} manual confirmation` : ''}. ${plural(passes.length, 'check')} passed and ${errors.length} could not run. The scan covered ${covered.size} of the ${SCENARIOS.length} scenarios in the test methodology; the other ${notCovered.length} need manual testing.</p>
  <div class="bars">${counts.map(([s, n]) => `<span>${s}</span><span class="track">${n ? `<i style="width:${Math.round((n / most) * 100)}%;background:${COLORS[s]}"></i>` : '&nbsp;'}</span><span>${n}</span>`).join('')}</div>
</section>
${issues.length ? `<section><h2>What to fix first</h2>${table(['Severity', 'Issue', 'Confidence'], issues.slice(0, 5).map((f) => `<tr><td>${badge(f.severity)}</td><td>${findings.indexOf(f) + 1}. ${esc(f.title)}</td><td>${esc(f.confidence)}</td></tr>`).join(''))}</section>` : ''}

<section>
  <h2>Scope and authorization</h2>
  <dl>
    <dt>Target</dt><dd class="mono" style="white-space:normal">${esc(scan.target_url)}</dd>
    <dt>Authorized scope</dt><dd>${esc(scope?.value)} (${esc(scope?.kind)}), ${esc(scope?.valid_from)} to ${esc(scope?.valid_until)}</dd>
    <dt>Authorization</dt><dd>${esc(scope?.consent_ref)}; requested by ${esc(scope?.requester)}, ${esc(scope?.status)} by ${esc(scope?.decider ?? '—')}</dd>
    <dt>Scan profile</dt><dd>${esc(PROFILES[scan.profile].label)}</dd>
    <dt>Run</dt><dd>${esc(day(scan.started_at))} to ${esc(day(scan.finished_at))}, started by ${esc(scan.requester)}</dd>
  </dl>
</section>

<section class="new-page"><h2>Findings</h2>
${findingHtml || '<p class="muted">None.</p>'}
</section>

${errors.length ? `<section><h2>Checks that could not run</h2>${table(['Scenario', 'Check', 'Reason'], rows(errors, (r) => esc(clip(r.evidence, 300))))}</section>` : ''}
${passes.length ? `<section><h2>Passed checks</h2>${table(['Scenario', 'Check', 'Notes'], rows(passes, (r) => `<span class="muted">${esc(clip(r.evidence, 200))}</span>`))}</section>` : ''}
${fps.length ? `<section><h2>False positives</h2>${table(['Scenario', 'Finding', 'Reason'], rows(fps, (r) => esc(r.triage_note ?? '')))}</section>` : ''}

<section>
  <h2>Method and limits</h2>
  <p>Automated checks contact only hosts covered by the authorized scope, at a limited rate. They test what is reachable from the target URL without signing in. Signed-in features, business logic and most injection classes need manual testing.</p>
  <p style="margin-top:8px">"Passed" means that one check found nothing, not that the area is free of issues. Secrets found by the built-in checks are stored redacted.</p>
</section>

<section class="new-page"><h2>Appendix: not covered by this scan</h2>
${table(['Scenario', 'Title', 'Suggested approach'], notCovered.map((s) => `<tr><td class="mono">${esc(s.code)}</td><td>${esc(s.title)}</td><td class="muted">${esc(s.tool)}</td></tr>`).join(''))}
</section>
</main>
</body>
</html>`;
}
