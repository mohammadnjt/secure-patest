import { Check } from 'lucide-react';
import type { Scan, Result } from '@/lib/data';
import { CHECKS } from '@/lib/scanner/checks';
import { TOOLS } from '@/lib/scanner/tools';
import { cn } from '@/lib/ui';
import { FollowStep } from './follow-step';
import { HeroShield, Icon3D } from './icon-3d';
import { ScenarioIcon } from './scenario-icon';

/** Live view of a running scan. Progress is read from the scan log, not estimated. */
export function ScanProgress({ scan, results }: { scan: Scan; results: Result[] }) {
  const steps = [
    ...CHECKS.filter((c) => c.profiles.includes(scan.profile)).map((c) => ({ name: c.name, code: c.scenarios[0], codes: c.scenarios, source: 'built-in', mark: `  Check: ${c.name}\n` })),
    ...TOOLS.filter((t) => t.profiles.includes(scan.profile)).map((t) => ({ name: t.name, code: t.scenario, codes: [t.scenario], source: t.id as string, mark: `  Tool: ${t.name} (` })),
  ];
  const skipped = (name: string) => scan.log.includes(`  ${name} is not installed;`);
  const current = steps.findLastIndex((s) => scan.log.includes(s.mark) || skipped(s.name));
  const percent = Math.round((Math.max(0, current) / steps.length) * 100);
  const step = steps[current];

  return (
    <section className="card grid items-center gap-8 p-6 md:grid-cols-[17rem_1fr] md:p-8">
      <div className="text-center">
        <div className="scan-orbit mx-auto"><HeroShield scanning className="w-36" /></div>
        <div className="mt-4 text-4xl font-bold tabular-nums">{percent}%</div>
        <p className="mt-1 text-sm text-muted-foreground" role="status">{step ? step.name : scan.status === 'queued' ? 'Waiting in queue…' : 'Connecting to the target…'}</p>
      </div>
      <div className="min-w-0">
      <FollowStep index={current} />
      <ol className="relative max-h-[25rem] space-y-1 overflow-y-auto pr-2">
        {steps.map((s, i) => {
          const state = i < current ? 'done' : i === current ? 'now' : 'todo';
          const found = results.filter((r) => r.status === 'finding' && r.source === s.source && s.codes.includes(r.scenario_code)).length;
          return (
            <li key={s.name} className={cn('flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-all duration-500', state === 'now' && 'bg-white/15 font-semibold', state === 'todo' && 'opacity-40')}>
              <Icon3D size="sm" tone={state === 'todo' ? 'info' : state === 'now' ? 'pink' : found ? 'high' : 'pass'}><ScenarioIcon code={s.code} /></Icon3D>
              <span className="flex-1">{s.name}</span>
              {state === 'now' && <span className="scan-dots" aria-label="running"><i /><i /><i /></span>}
              {state === 'done' && (skipped(s.name) ? <span className="text-xs text-muted-foreground">not installed</span> : found ? <span className="text-xs font-semibold text-orange-200">{found} found</span> : <Check className="h-4 w-4 text-success" />)}
            </li>
          );
        })}
      </ol>
      </div>
    </section>
  );
}
