import { Check, Square } from 'lucide-react';
import { stopScan } from '@/lib/actions';
import type { Scan, Result } from '@/lib/data';
import { CHECKS } from '@/lib/scanner/checks';
import { TOOLS } from '@/lib/scanner/tools';
import { cn } from '@/lib/ui';
import { ActionForm } from './forms';
import { Icon3D } from './icon-3d';
import { ScanOrbit, type ObjectName } from './object-3d';
import { ScenarioIcon } from './scenario-icon';

type Phase = { name: string; object: ObjectName; icon: string; codes: string[] };

const BEHAVIOUR: Phase = { name: 'Server behaviour', object: 'ledger', icon: 'SCN-104', codes: [] };
const EXTERNAL: Phase = { name: 'External tools', object: 'board', icon: 'SCN-016', codes: [] };
const PHASES: Phase[] = [
  { name: 'Configuration', object: 'shield', icon: 'SCN-005', codes: ['SCN-004', 'SCN-005', 'SCN-006', 'SCN-050', 'SCN-068', 'SCN-102', 'SCN-103'] },
  { name: 'Exposed content', object: 'folder', icon: 'SCN-003', codes: ['SCN-002', 'SCN-003', 'SCN-014', 'SCN-064', 'SCN-087'] },
  { name: 'Secrets and libraries', object: 'lock', icon: 'SCN-051', codes: ['SCN-007', 'SCN-038', 'SCN-051', 'SCN-052'] },
  BEHAVIOUR,
  EXTERNAL,
];

/** Live view of a running scan. Progress is read from the scan log, not estimated. */
export function ScanProgress({ scan, results, canStop }: { scan: Scan; results: Result[]; canStop: boolean }) {
  const skipped = (name: string) => scan.log.includes(`  ${name} is not installed;`);
  const steps = [
    ...CHECKS.filter((c) => c.profiles.includes(scan.profile)).map((c) => ({
      name: c.name, codes: c.scenarios, source: 'built-in',
      phase: PHASES.find((p) => p.codes.includes(c.scenarios[0])) ?? BEHAVIOUR,
      started: scan.log.includes(`  Check: ${c.name}\n`),
    })),
    ...TOOLS.filter((t) => t.profiles.includes(scan.profile)).map((t) => ({
      name: t.name, codes: [t.scenario], source: t.id as string, phase: EXTERNAL,
      started: scan.log.includes(`  Tool: ${t.name} (`) || skipped(t.name),
    })),
  ];
  const current = steps.findLastIndex((s) => s.started);
  const step = steps[current];
  const percent = Math.round((Math.max(0, current) / steps.length) * 100);
  const found = (list: typeof steps) =>
    results.filter((r) => r.status === 'finding' && r.severity !== 'info' && list.some((s) => s.source === r.source && s.codes.includes(r.scenario_code))).length;

  const phases = PHASES.flatMap((p) => {
    const own = steps.filter((s) => s.phase === p);
    if (!own.length) return [];
    const done = steps.filter((s, i) => s.phase === p && i < current).length;
    const state = step?.phase === p ? ('now' as const) : done === own.length ? ('done' as const) : ('todo' as const);
    return [{ ...p, total: own.length, done, state, found: found(own) }];
  });

  return (
    <section className="scan-live" aria-label="Scan progress">
      <div className="mx-auto grid w-full max-w-5xl items-center gap-8 md:grid-cols-2 md:gap-12">
        <ScanOrbit stops={phases} className="mx-auto aspect-square w-full max-w-[min(18rem,40svh)] md:max-w-[min(28rem,52svh)]" />
        <div>
          <h1 className="text-center text-3xl font-light tracking-tight md:text-left md:text-[2.6rem] md:leading-tight">Scanning…</h1>
          <p className="mono mt-1 truncate text-center text-sm text-muted-foreground md:text-left" title={scan.target_url}>{scan.target_url}</p>
          <p key={step?.name} className="hero-copy mt-1 text-center md:text-left" role="status">
            {step?.name ?? (scan.status === 'queued' ? 'Waiting in queue' : 'Connecting to the target')}
          </p>
          <ul className="mt-4 space-y-1">
            {phases.map((p) => {
              const { state, found: n } = p;
              return (
                <li key={p.name} className={cn('phase', state === 'now' && 'is-now')}>
                  <Icon3D tone={state === 'now' ? 'violet' : n ? 'high' : state === 'done' ? 'pass' : 'info'}><ScenarioIcon code={p.icon} /></Icon3D>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{p.name}</span>
                    <span className="block text-xs text-muted-foreground">{p.done} of {p.total} checks{n ? ` · ${n} found` : ''}</span>
                  </span>
                  {state === 'now' && <span className="scan-dots" aria-hidden><i /><i /><i /></span>}
                  {state === 'done' && <Check className="h-5 w-5 text-success" aria-label="done" />}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <div className="progress-ring" style={{ '--p': percent } as React.CSSProperties}>
        {canStop ? (
          <ActionForm action={stopScan} confirm="Stop this scan?" className="flex flex-col items-center">
            <input type="hidden" name="id" value={scan.id} />
            <button className="scan-button is-inline" aria-label={`Stop scan, ${percent}% done`}><span className="flex flex-col items-center gap-1">{percent}%<span className="flex items-center gap-1 text-xs"><Square className="h-3 w-3 fill-current" />Stop</span></span></button>
          </ActionForm>
        ) : <span className="scan-button is-inline">{percent}%</span>}
      </div>
    </section>
  );
}
