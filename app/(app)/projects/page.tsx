import Link from 'next/link';
import { FolderPlus } from 'lucide-react';
import { hasRole, requireUser } from '@/lib/auth';
import { listProjects } from '@/lib/data';
import { createProject } from '@/lib/actions';
import { formatDate } from '@/lib/ui';
import { StatusBadge } from '@/components/badges';
import { Field, FormCard, FormFooter } from '@/components/form-ui';
import { ActionForm, SubmitButton } from '@/components/forms';

export default async function ProjectsPage() {
  const user = await requireUser();
  const projects = listProjects();
  return (
    <div className="page">

      {hasRole(user, 'tester') && (
        <FormCard icon={<FolderPlus />} tone="blue" title="New project" text="One project per client or engagement. You add its scopes next.">
          <ActionForm action={createProject} className="form-grid">
            <Field id="name" label="Client or engagement name">
              <input id="name" name="name" className="input" maxLength={120} required placeholder="Example Corp, Q1 web assessment" />
            </Field>
            <Field id="description" label="Description" optional>
              <input id="description" name="description" className="input" maxLength={2000} placeholder="What the engagement covers" />
            </Field>
            <FormFooter><SubmitButton>Create project</SubmitButton></FormFooter>
          </ActionForm>
        </FormCard>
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
