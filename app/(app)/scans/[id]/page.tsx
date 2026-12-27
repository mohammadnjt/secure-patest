import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Download, FileText } from 'lucide-react';
import { hasRole, requireUser } from '@/lib/auth';
import { getScan, getScope, listResults, PROFILES } from '@/lib/data';
import { recordManualResult } from '@/lib/actions';
import { findBrowser } from '@/lib/pdf';
import { SCENARIOS, SEVERITIES, getScenario, remediationFor } from '@/lib/scenarios';
import { duration, formatDate } from '@/lib/ui';
import { AutoRefresh } from '@/components/auto-refresh';
import { SeverityBadge, StatusBadge } from '@/components/badges';
import { ActionForm, SubmitButton } from '@/components/forms';
import { Results } from '@/components/results';
import { ScanProgress } from '@/components/scan-progress';
import { ScenarioIcon } from '@/components/scenario-icon';

export default async function ScanPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const id = Number((await params).id);
  const scan = Number.isInteger(id) ? getScan(id) : undefined;
  if (!scan) notFound();
  const scope = getScope(scan.scope_id);
  const results = listResults(scan.id).map((r) => ({
    ...r,
    remediation: remediationFor(r.scenario_code),
    scenario_title: getScenario(r.scenario_code)?.title ?? r.scenario_code,
  }));
  const live = scan.status === 'queued' || scan.status === 'running';
  const isTester = hasRole(user, 'tester');
  const pdf = findBrowser() !== null;

  const findings = results.filter((r) => r.status === 'finding');
  const counts = Object.fromEntries(SEVERITIES.map((s) => [s, findings.filter((f) => f.severity === s).length]));
  const covered = new Set(results.map((r) => r.scenario_code));
  const manual = SCENARIOS.filter((s) => !covered.has(s.code));
  const byCategory = Map.groupBy(manual, (s) => s.category);

  return (
    <div className="page">
      {live && <AutoRefresh ms={1200} />}
      <Link href="/scans" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-3.5 w-3.5" /> Scans
      </Link>

      {live ? <ScanProgress scan={scan} results={results} canStop={isTester} /> : (
      <section className="card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="mono break-all text-lg font-bold">{scan.target_url}</h1>
              <StatusBadge status={scan.status} />
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              Scan #{scan.id} · <Link href={`/projects/${scan.project_id}`} className="link">{scan.project_name}</Link> · {PROFILES[scan.profile].label} profile ·
              scope <span className="mono">{scope?.value}</span> ({scope?.consent_ref}) · started by {scan.requester} {formatDate(scan.created_at)} · {duration(scan.started_at, scan.finished_at)}
            </p>
          </div>
          <div className="flex gap-2">
                <a href={`/reports/${scan.id}`} target="_blank" rel="noopener" className="btn-outline"><FileText className="h-4 w-4" /> View report</a>
                <a href={`/reports/${scan.id}?download=${pdf ? 'pdf' : 'html'}`} className="btn-outline"><Download className="h-4 w-4" /> Download {pdf ? 'PDF' : 'HTML'}</a>
          </div>
        </div>

        {scan.error && <p className="mt-4 rounded-md border border-error/30 bg-error/5 px-3 py-2 text-sm text-error">{scan.error}</p>}

        <div className="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-7">
          {SEVERITIES.map((s) => (
            <div key={s} className="rounded-2xl border border-white/10 bg-black/20 p-3">
              <div className="text-xl font-bold tabular-nums">{counts[s]}</div>
              <SeverityBadge severity={s} />
            </div>
          ))}
          <div className="rounded-2xl border border-white/10 bg-black/20 p-3">
            <div className="text-xl font-bold tabular-nums">{results.filter((r) => r.status === 'pass').length}</div>
            <div className="text-[10px] uppercase tracking-wide text-muted-foreground">passed</div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-black/20 p-3">
            <div className="text-xl font-bold tabular-nums">{covered.size}<span className="text-sm text-muted-foreground">/{SCENARIOS.length}</span></div>
            <div className="text-[10px] uppercase tracking-wide text-muted-foreground">scenarios covered</div>
          </div>
        </div>
      </section>
      )}

      <Results results={results} canTriage={isTester} />

      <section className="card">
        <div className="p-5 pb-3">
          <h2 className="card-title">Manual checklist <span className="font-normal text-muted-foreground">({manual.length} scenarios not covered by this scan)</span></h2>
          <p className="mt-1 text-xs text-muted-foreground">Test these by hand with the suggested tool and record the outcome; recorded results appear above and in the report.</p>
        </div>
        <div className="divide-y divide-border border-t border-border">
          {[...byCategory].map(([category, items]) => (
            <details key={category} className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-3 text-sm hover:bg-secondary/20">
                <span>{category}</span>
                <span className="text-xs text-muted-foreground">{items.length}</span>
              </summary>
              <ul className="space-y-2 px-5 pb-4">
                {items.map((s) => (
                  <li key={s.code}>
                    <details className="rounded-md border border-border">
                      <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-2 text-sm">
                        <ScenarioIcon code={s.code} className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <span className="mono w-16 shrink-0 text-muted-foreground">{s.code}</span>
                        <span className="flex-1">{s.title}</span>
                        <SeverityBadge severity={s.severity} />
                      </summary>
                      <div className="space-y-3 border-t border-border p-3 text-xs">
                        <p className="text-muted-foreground">{s.description} <span className="text-foreground">Tool: {s.tool}.</span></p>
                        {isTester && (
                          <ActionForm action={recordManualResult} resetOnSuccess className="grid gap-3 sm:grid-cols-4">
                            <input type="hidden" name="scan_id" value={scan.id} />
                            <input type="hidden" name="scenario_code" value={s.code} />
                            <label className="min-w-0"><span className="label">Outcome</span>
                              <select name="status" className="input h-9 py-0 text-xs">
                                <option value="finding">Vulnerable</option>
                                <option value="pass">Not vulnerable</option>
                              </select>
                            </label>
                            <label className="min-w-0"><span className="label">Severity</span>
                              <select name="severity" defaultValue={s.severity} className="input h-9 py-0 text-xs capitalize">
                                {SEVERITIES.map((sev) => <option key={sev} value={sev}>{sev}</option>)}
                              </select>
                            </label>
                            <label className="min-w-0 sm:col-span-2"><span className="label">Title · optional</span>
                              <input name="title" placeholder={s.title} className="input h-9 text-xs" maxLength={300} />
                            </label>
                            <label className="min-w-0 sm:col-span-4"><span className="label">Evidence (required for a finding)</span>
                              <textarea name="evidence" rows={3} maxLength={10000} placeholder="Steps, requests, responses" className="input text-xs" />
                            </label>
                            <div className="flex justify-end sm:col-span-4"><SubmitButton className="btn-sm">Record result</SubmitButton></div>
                          </ActionForm>
                        )}
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      </section>

      <details className="card">
        <summary className="cursor-pointer p-5 text-sm font-semibold">Scan log</summary>
        <pre className="max-h-96 overflow-auto border-t border-border p-5 font-mono text-[11px] text-muted-foreground">{scan.log || '(empty)'}</pre>
      </details>
    </div>
  );
}
