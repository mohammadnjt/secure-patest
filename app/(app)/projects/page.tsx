import Link from 'next/link';
import { hasRole, requireUser } from '@/lib/auth';
import { listProjects } from '@/lib/data';
import { createProject } from '@/lib/actions';
import { formatDate } from '@/lib/ui';
import { StatusBadge } from '@/components/badges';
import { ActionForm, SubmitButton } from '@/components/forms';

export default async function ProjectsPage() {
  const user = await requireUser();
  const projects = listProjects();
  return (
    <div className="page">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Projects & scopes</h1>
        <p className="mt-1 text-sm text-muted-foreground">An engagement per client. Scopes inside a project say what may be tested, when, and under which authorization.</p>
      </div>

      {hasRole(user, 'tester') && (
        <section className="card p-5">
          <h2 className="card-title mb-4">New project</h2>
          <ActionForm action={createProject} className="grid gap-3 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
            <div>
              <label className="label" htmlFor="name">Client / engagement name</label>
              <input id="name" name="name" className="input" maxLength={120} required placeholder="Example Corp, Q1 web assessment" />
            </div>
            <div>
              <label className="label" htmlFor="description">Description (optional)</label>
              <input id="description" name="description" className="input" maxLength={2000} />
            </div>
            <SubmitButton>Create</SubmitButton>
          </ActionForm>
        </section>
      )}

      <section className="card overflow-hidden">
        {projects.length ? (
          <table className="table">
            <thead><tr><th>Project</th><th>Status</th><th>Scans</th><th>Open findings</th><th>Created</th></tr></thead>
            <tbody>
              {projects.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link href={`/projects/${p.id}`} className="link font-medium">{p.name}</Link>
                    {p.description && <div className="mt-0.5 text-xs text-muted-foreground">{p.description}</div>}
                  </td>
                  <td><StatusBadge status={p.status} /></td>
                  <td className="tabular-nums">{p.scans}</td>
                  <td className="tabular-nums">{p.findings}</td>
                  <td className="text-xs text-muted-foreground">{formatDate(p.created_at, false)} by {p.creator}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="p-5 text-sm text-muted-foreground">No projects yet.</p>
        )}
      </section>
    </div>
  );
}
