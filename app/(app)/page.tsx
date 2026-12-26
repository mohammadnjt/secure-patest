import Link from 'next/link';
import { CircleAlert, FolderKanban, ScanLine, ShieldAlert, Wrench } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { all } from '@/lib/db';
import { listScans, severityTotals } from '@/lib/data';
import { SEVERITIES } from '@/lib/scenarios';
import { TOOLS, findBinary } from '@/lib/scanner/tools';
import { SEVERITY_BAR, formatDate } from '@/lib/ui';
import { SeverityBadge, StatusBadge } from '@/components/badges';

export default async function Dashboard() {
  const user = await requireUser();
  const totals = Object.fromEntries(severityTotals().map((t) => [t.severity, t.n]));
  const maxCount = Math.max(1, ...SEVERITIES.map((s) => totals[s] ?? 0));
  const scans = listScans(8);
  const [{ projects, running, pending }] = all<{ projects: number; running: number; pending: number }>(`
    SELECT (SELECT COUNT(*) FROM projects WHERE status = 'active') AS projects,
           (SELECT COUNT(*) FROM scans WHERE status IN ('queued','running')) AS running,
           (SELECT COUNT(*) FROM scopes WHERE status = 'pending') AS pending`);
  const openFindings = SEVERITIES.filter((s) => s !== 'info').reduce((n, s) => n + (totals[s] ?? 0), 0);
  const tools = TOOLS.map((t) => ({ name: t.name, path: findBinary(t.binaries) }));

  const stats = [
    { label: 'Active projects', value: projects, icon: FolderKanban, href: '/projects' },
    { label: 'Scans running', value: running, icon: ScanLine, href: '/scans' },
    { label: 'Open findings', value: openFindings, icon: CircleAlert, href: '/scans' },
    { label: 'Scopes awaiting approval', value: pending, icon: ShieldAlert, href: '/projects' },
  ];

  return (
    <div className="page">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
        <p className="mt-1 text-sm text-muted-foreground">Signed in as {user.username} ({user.role})</p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map(({ label, value, icon: Icon, href }) => (
          <Link key={label} href={href} className="card p-5 transition-colors hover:border-primary/30">
            <Icon className="mb-3 h-4 w-4 text-primary" />
            <div className="text-2xl font-bold tabular-nums">{value}</div>
            <div className="text-xs text-muted-foreground">{label}</div>
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card p-5 lg:col-span-2">
          <h2 className="card-title mb-4">Open findings by severity</h2>
          <div className="space-y-2.5">
            {SEVERITIES.map((s) => (
              <div key={s} className="flex items-center gap-3">
                <span className="w-16 text-xs capitalize text-muted-foreground">{s}</span>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-secondary">
                  <div className={`h-full rounded-full ${SEVERITY_BAR[s]}`} style={{ width: `${((totals[s] ?? 0) / maxCount) * 100}%` }} />
                </div>
                <span className="w-10 text-right text-xs tabular-nums">{totals[s] ?? 0}</span>
              </div>
            ))}
          </div>
          <p className="mt-4 text-[11px] text-muted-foreground">Across all scans; false positives excluded.</p>
        </section>

        <section className="card p-5">
          <h2 className="card-title mb-4 flex items-center gap-2"><Wrench className="h-4 w-4 text-muted-foreground" /> External tools</h2>
          <ul className="space-y-2.5 text-sm">
            {tools.map((t) => (
              <li key={t.name} className="flex items-center justify-between gap-2">
                <span className="mono">{t.name}</span>
                {t.path ? <span className="badge border-emerald-500/30 text-emerald-400">installed</span> : <span className="badge border-border text-muted-foreground">not found</span>}
              </li>
            ))}
          </ul>
          <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">
            Found on the server&apos;s PATH. Missing tools are skipped and their scenarios stay on the manual checklist.
          </p>
        </section>
      </div>

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between p-5 pb-3">
          <h2 className="card-title">Recent scans</h2>
          <Link href="/scans" className="link text-xs">All scans</Link>
        </div>
        {scans.length ? (
          <table className="table">
            <thead><tr><th>Target</th><th>Project</th><th>Profile</th><th>Status</th><th>Findings</th><th>Started</th></tr></thead>
            <tbody>
              {scans.map((s) => (
                <tr key={s.id}>
                  <td><Link href={`/scans/${s.id}`} className="link mono">{s.target_url}</Link></td>
                  <td>{s.project_name}</td>
                  <td className="capitalize">{s.profile}</td>
                  <td><StatusBadge status={s.status} /></td>
                  <td className="tabular-nums">{s.findings} {s.worst && s.worst !== 'info' && <SeverityBadge severity={s.worst} />}</td>
                  <td className="text-xs text-muted-foreground">{formatDate(s.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="px-5 pb-5 text-sm text-muted-foreground">No scans yet. Create a project, get a scope approved, then start a scan.</p>
        )}
      </section>
    </div>
  );
}
