import { Bot, Hand } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { SCENARIOS } from '@/lib/scenarios';
import { CHECKS } from '@/lib/scanner/checks';
import { TOOLS } from '@/lib/scanner/tools';
import { SeverityBadge } from '@/components/badges';

export default async function ScenariosPage() {
  await requireUser();
  // Which scenarios are automated comes from the scanner itself, so this page cannot drift.
  const automated = new Map<string, string[]>();
  for (const c of CHECKS) for (const s of c.scenarios) automated.set(s, [...(automated.get(s) ?? []), `${c.name} (${c.profiles.join('/')})`]);
  for (const t of TOOLS) automated.set(t.scenario, [...(automated.get(t.scenario) ?? []), `${t.name}, if installed (${t.profiles.join('/')})`]);
  const byCategory = Map.groupBy(SCENARIOS, (s) => s.category);
  const autoCount = SCENARIOS.filter((s) => automated.has(s.code)).length;

  return (
    <div className="page">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Scenario catalog</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {SCENARIOS.length} scenarios in {byCategory.size} categories. {autoCount} are checked automatically (at least partly); the rest are the manual checklist on every scan.
        </p>
      </div>
      {[...byCategory].map(([category, items]) => (
        <section key={category} className="card overflow-hidden">
          <h2 className="card-title border-b border-border px-5 py-3">{category}</h2>
          <ul className="divide-y divide-border">
            {items.map((s) => {
              const by = automated.get(s.code);
              return (
                <li key={s.code} className="flex items-start gap-4 px-5 py-3">
                  <span className="mono w-16 shrink-0 pt-0.5 text-muted-foreground">{s.code}</span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">{s.title}</div>
                    <div className="text-xs text-muted-foreground">{s.description}</div>
                    <div className="mt-1 flex items-center gap-1.5 text-[11px]">
                      {by ? (
                        <><Bot className="h-3 w-3 text-primary" /><span className="text-primary">Automated: {by.join('; ')}</span></>
                      ) : (
                        <><Hand className="h-3 w-3 text-muted-foreground" /><span className="text-muted-foreground">Manual: {s.tool}</span></>
                      )}
                    </div>
                  </div>
                  <SeverityBadge severity={s.severity} />
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
