import { requireUser } from '@/lib/auth';
import { listAudit } from '@/lib/data';
import { formatDate } from '@/lib/ui';

export default async function AuditPage() {
  await requireUser();
  const entries = listAudit();
  return (
    <div className="page">
      <section className="card overflow-hidden">
        {entries.length ? (
          <table className="table">
            <thead><tr><th>Time</th><th>Who</th><th>Action</th><th>Target</th><th>Detail</th></tr></thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id}>
                  <td className="whitespace-nowrap text-xs text-muted-foreground">{formatDate(e.created_at)}</td>
                  <td className="text-xs">{e.username}</td>
                  <td className="mono">{e.action}</td>
                  <td className="mono break-all text-muted-foreground">{e.target}</td>
                  <td className="text-xs text-muted-foreground">{e.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="p-5 text-sm text-muted-foreground">No entries yet.</p>
        )}
      </section>
    </div>
  );
}
