'use client';

import { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { Result } from '@/lib/data';
import { triageResult } from '@/lib/actions';
import { cn } from '@/lib/ui';
import { SeverityBadge, StatusBadge } from './badges';
import { ActionForm, SubmitButton } from './forms';
import { Icon3D } from './icon-3d';
import { ScenarioIcon } from './scenario-icon';

export type ResultView = Result & { remediation: string; scenario_title: string };

const STATUSES = ['finding', 'error', 'false_positive', 'pass'] as const;

export function Results({ results, canTriage }: { results: ResultView[]; canTriage: boolean }) {
  const [status, setStatus] = useState<string>('open');
  const [severity, setSeverity] = useState('all');
  const [open, setOpen] = useState<Set<number>>(new Set());

  const shown = useMemo(
    () =>
      results.filter(
        (r) =>
          (status === 'all' || (status === 'open' ? r.status === 'finding' || r.status === 'error' : r.status === status)) &&
          (severity === 'all' || r.severity === severity),
      ),
    [results, status, severity],
  );

  const toggle = (id: number) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
        <h2 className="card-title">Results <span className="font-normal text-muted-foreground">({shown.length})</span></h2>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="input h-8 w-auto py-0 text-xs" aria-label="Status filter">
            <option value="open">Findings and errors</option>
            <option value="all">All results</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
          </select>
          <select value={severity} onChange={(e) => setSeverity(e.target.value)} className="input h-8 w-auto py-0 text-xs" aria-label="Severity filter">
            <option value="all">All severities</option>
            {['critical', 'high', 'medium', 'low', 'info'].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>
      {shown.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted-foreground">Nothing matches these filters.</p>
      ) : (
        <ul className="space-y-2.5 p-2.5 sm:p-4">
          {shown.map((r, i) => {
            const expanded = open.has(r.id);
            const badge = r.status === 'finding' ? <SeverityBadge severity={r.severity} /> : <StatusBadge status={r.status} />;
            return (
              <li
                key={r.id}
                className={cn('result-row relative overflow-hidden rounded-2xl border bg-black/15 transition-colors', expanded ? 'border-white/30' : 'border-white/10 hover:bg-white/[0.06]')}
                style={{ animationDelay: `${Math.min(i, 12) * 40}ms` }}
              >
                <button onClick={() => toggle(r.id)} className="flex w-full items-center gap-3 px-3 py-3.5 sm:gap-4 sm:px-4 text-left" aria-expanded={expanded}>
                  <Icon3D tone={r.status === 'finding' ? r.severity : r.status}><ScenarioIcon code={r.scenario_code} /></Icon3D>
                  <span className="min-w-0 flex-1">
                    <span className={cn('block break-words text-sm', r.status === 'pass' ? 'text-muted-foreground' : 'font-semibold')}>{r.title}</span>
                    <span className="mt-1 block sm:hidden">{badge}</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      <span className="font-mono">{r.scenario_code}</span> · {r.scenario_title} · {r.source}{r.confidence !== 'firm' ? ` · ${r.confidence}` : ''}
                    </span>
                  </span>
                  <span className="hidden sm:block">{badge}</span>
                  <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', expanded && 'rotate-180')} />
                </button>
                {expanded && (
                  <div className="space-y-3 border-t border-white/10 p-4">
                    {r.evidence && <Block title="Evidence">{r.evidence}</Block>}
                    {(r.status === 'finding' || r.status === 'false_positive') && (
                      <div className="rounded-md border border-primary/20 bg-primary/5 p-3 text-xs">
                        <div className="mb-1 font-semibold text-primary">Remediation</div>
                        <p className="text-muted-foreground">{r.remediation}</p>
                      </div>
                    )}
                    {r.request && <Block title="Request" mono>{r.request}</Block>}
                    {r.response && <Block title="Response" mono>{r.response}</Block>}
                    {r.triage_note && (
                      <p className="text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">Triage note{r.triager ? ` (${r.triager})` : ''}:</span> {r.triage_note}
                      </p>
                    )}
                    {canTriage && r.status === 'finding' && (
                      <ActionForm action={triageResult} className="flex flex-wrap items-end gap-2">
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="status" value="false_positive" />
                        <input name="note" required maxLength={1000} placeholder="Why is this a false positive?" className="input h-8 max-w-md flex-1 text-xs" />
                        <SubmitButton className="btn-sm">Mark false positive</SubmitButton>
                      </ActionForm>
                    )}
                    {canTriage && r.status === 'false_positive' && (
                      <ActionForm action={triageResult}>
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="status" value="finding" />
                        <button className="btn-outline btn-sm">Reopen as finding</button>
                      </ActionForm>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Block({ title, children, mono }: { title: string; children: string; mono?: boolean }) {
  return (
    <div className="rounded-md border border-white/10 bg-black/25 p-3">
      <div className="mb-1.5 text-xs font-semibold">{title}</div>
      <pre className={cn('max-h-80 overflow-auto whitespace-pre-wrap break-all text-xs text-muted-foreground', mono && 'font-mono text-[11px]')}>{children}</pre>
    </div>
  );
}
