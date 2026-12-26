import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { listScans } from '@/lib/data';
import { duration, formatDate } from '@/lib/ui';
import { SeverityBadge, StatusBadge } from '@/components/badges';

export default async function ScansPage() {
  await requireUser();
  const scans = listScans();
  return (
    <div className="page">
      <section className="card overflow-hidden">
        {scans.length ? (
          <table className="table">
            <thead><tr><th>#</th><th>Target</th><th>Project</th><th>Profile</th><th>Status</th><th>Findings</th><th>Started</th><th>Duration</th></tr></thead>
            <tbody>
              {scans.map((s) => (
                <tr key={s.id}>
                  <td className="text-muted-foreground">{s.id}</td>
                  <td><Link href={`/scans/${s.id}`} className="link mono">{s.target_url}</Link></td>
                  <td>{s.project_name}</td>
                  <td className="capitalize">{s.profile}</td>
                  <td><StatusBadge status={s.status} /></td>
                  <td className="tabular-nums">{s.findings} {s.worst && s.worst !== 'info' && <SeverityBadge severity={s.worst} />}</td>
                  <td className="text-xs text-muted-foreground">{formatDate(s.created_at)}<br />by {s.requester}</td>
                  <td className="text-xs text-muted-foreground">{duration(s.started_at, s.finished_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="p-5 text-sm text-muted-foreground">No scans yet.</p>
        )}
      </section>
    </div>
  );
}
