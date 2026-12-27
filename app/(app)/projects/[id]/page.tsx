import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, FileCheck, Play } from 'lucide-react';
import { hasRole, requireUser } from '@/lib/auth';
import { getProject, listProjectScans, listScopes, scopeProblem, today } from '@/lib/data';
import { decideScope, setProjectStatus } from '@/lib/actions';
import { formatDate } from '@/lib/ui';
import { SeverityBadge, StatusBadge } from '@/components/badges';
import { ActionForm } from '@/components/forms';
import { ScopeForm } from '@/components/scope-form';

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const id = Number((await params).id);
  const project = Number.isInteger(id) ? getProject(id) : undefined;
  if (!project) notFound();
  const scopes = listScopes(project.id);
  const scans = listProjectScans(project.id);
  const isTester = hasRole(user, 'tester');
  const isAdmin = hasRole(user, 'admin');
  const selfApproval = process.env.SECSCAN_ALLOW_SELF_APPROVAL === '1';
  const in90 = new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10);

  return (
    <div className="page">
      <Link href="/projects" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-3.5 w-3.5" /> Projects
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight">{project.name}</h1>
            <StatusBadge status={project.status} />
          </div>
          {project.description && <p className="mt-1 text-sm text-muted-foreground">{project.description}</p>}
          <p className="mt-1 text-xs text-muted-foreground">Created {formatDate(project.created_at, false)} by {project.creator}</p>
        </div>
        <div className="flex gap-2">
          {isTester && project.status === 'active' && (
            <Link href={`/scans/new?project=${project.id}`} className="btn-primary"><Play className="h-4 w-4" /> New scan</Link>
          )}
          {isTester && (
            <ActionForm action={setProjectStatus}>
              <input type="hidden" name="id" value={project.id} />
              <input type="hidden" name="status" value={project.status === 'active' ? 'archived' : 'active'} />
              <button className="btn-outline">{project.status === 'active' ? 'Archive' : 'Reactivate'}</button>
            </ActionForm>
          )}
        </div>
      </div>

      <section className="card overflow-hidden">
        <div className="p-5 pb-3">
          <h2 className="card-title">Authorized scopes</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            A scan can only target a host covered by an approved scope, inside its date window. Active (payload-sending) scans need a scope that allows them.
            {!selfApproval && ' An admin other than the requester approves each scope.'}
          </p>
        </div>
        {scopes.length ? (
          <table className="table">
            <thead><tr><th>Scope</th><th>Window</th><th>Authorization</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {scopes.map((s) => {
                const usable = !scopeProblem(s, 'recon');
                const expired = s.valid_until < today();
                return (
                  <tr key={s.id}>
                    <td>
                      <div className="mono">{s.value}</div>
                      <div className="mt-0.5 text-[11px] text-muted-foreground">
                        {s.kind}
                        {s.allow_active ? ' · active testing allowed' : ' · passive/baseline only'}
                      </div>
                      {s.notes && <div className="mt-1 text-xs text-muted-foreground">{s.notes}</div>}
                    </td>
                    <td className="text-xs">
                      {s.valid_from} → {s.valid_until}
                      {expired && <div className="text-error">expired</div>}
                    </td>
                    <td className="text-xs">
                      <div className="flex items-center gap-1.5"><FileCheck className="h-3 w-3 text-muted-foreground" />{s.consent_ref}</div>
                      <div className="mt-0.5 text-muted-foreground">requested by {s.requester}</div>
                      {s.decider && <div className="text-muted-foreground">{s.status} by {s.decider} {formatDate(s.decided_at, false)}</div>}
                    </td>
                    <td><StatusBadge status={s.status} />{usable && <div className="mt-1 text-[10px] text-success">usable now</div>}</td>
                    <td className="text-right">
                      {isAdmin && s.status === 'pending' && (
                        <div className="flex justify-end gap-2">
                          <ActionForm action={decideScope}>
                            <input type="hidden" name="id" value={s.id} />
                            <input type="hidden" name="decision" value="approved" />
                            <button className="btn-outline btn-sm text-primary">Approve</button>
                          </ActionForm>
                          <ActionForm action={decideScope}>
                            <input type="hidden" name="id" value={s.id} />
                            <input type="hidden" name="decision" value="rejected" />
                            <button className="btn-danger btn-sm">Reject</button>
                          </ActionForm>
                        </div>
                      )}
                      {isAdmin && s.status === 'approved' && (
                        <ActionForm action={decideScope} confirm={`Revoke ${s.value}? Running scans on it will be stopped.`}>
                          <input type="hidden" name="id" value={s.id} />
                          <input type="hidden" name="decision" value="revoked" />
                          <button className="btn-danger btn-sm">Revoke</button>
                        </ActionForm>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="px-5 pb-5 text-sm text-muted-foreground">No scopes yet.</p>
        )}

      </section>

      {isTester && project.status === 'active' && (
        <ScopeForm projectId={project.id} from={today()} until={in90} selfApproval={selfApproval} />
      )}

      <section className="card overflow-hidden">
        <h2 className="card-title p-5 pb-3">Scans</h2>
        {scans.length ? (
          <table className="table">
            <thead><tr><th>#</th><th>Target</th><th>Profile</th><th>Status</th><th>Findings</th><th>Started</th></tr></thead>
            <tbody>
              {scans.map((s) => (
                <tr key={s.id}>
                  <td className="text-muted-foreground">{s.id}</td>
                  <td><Link href={`/scans/${s.id}`} className="link mono">{s.target_url}</Link></td>
                  <td className="capitalize">{s.profile}</td>
                  <td><StatusBadge status={s.status} /></td>
                  <td className="tabular-nums">{s.findings} {s.worst && s.worst !== 'info' && <SeverityBadge severity={s.worst} />}</td>
                  <td className="text-xs text-muted-foreground">{formatDate(s.created_at)} by {s.requester}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="px-5 pb-5 text-sm text-muted-foreground">No scans yet.</p>
        )}
      </section>
    </div>
  );
}
