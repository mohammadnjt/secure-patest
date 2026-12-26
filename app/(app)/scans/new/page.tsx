import Link from 'next/link';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { PROFILES, listUsableScopes, type Profile } from '@/lib/data';
import { startScan } from '@/lib/actions';
import { ActionForm, SubmitButton } from '@/components/forms';

export default async function NewScanPage({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  await requireUser('tester');
  const { project } = await searchParams;
  const all = listUsableScopes();
  const scopes = project ? all.filter((s) => String(s.project_id) === project) : all;

  return (
    <div className="page max-w-3xl">
      <Link href="/scans" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-3.5 w-3.5" /> Scans
      </Link>
      <div>
        <h1 className="text-2xl font-bold tracking-tight">New scan</h1>
        <p className="mt-1 text-sm text-muted-foreground">Only approved scopes inside their date window are listed. The target is checked against the scope on the server, again when the scan starts, and before every request.</p>
      </div>

      {scopes.length === 0 ? (
        <div className="card flex items-start gap-3 p-6">
          <ShieldAlert className="mt-0.5 h-5 w-5 text-warning" />
          <div className="text-sm">
            <p className="font-medium">No usable scope{project ? ' in this project' : ''}.</p>
            <p className="mt-1 text-muted-foreground">Request a scope on a <Link href="/projects" className="link">project</Link> and have an admin approve it.</p>
          </div>
        </div>
      ) : (
        <ActionForm action={startScan} className="card space-y-5 p-6">
          <div>
            <label className="label" htmlFor="scope_id">Scope</label>
            <select id="scope_id" name="scope_id" className="input" required>
              {scopes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.project_name} — {s.value} (until {s.valid_until}{s.allow_active ? ', active allowed' : ''})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="target_url">Target URL</label>
            <input id="target_url" name="target_url" className="input mono" required placeholder="https://app.example.com/" defaultValue={scopes[0].kind === 'host' ? `https://${scopes[0].value}/` : ''} />
            <p className="mt-1.5 text-[11px] text-muted-foreground">Its host must be covered by the selected scope. A wildcard covers subdomains only.</p>
          </div>
          <fieldset>
            <legend className="label">Profile</legend>
            <div className="space-y-2">
              {(Object.keys(PROFILES) as Profile[]).map((p, i) => (
                <label key={p} className="flex cursor-pointer items-start gap-3 rounded-md border border-border p-3 has-[:checked]:border-primary/50 has-[:checked]:bg-primary/5">
                  <input type="radio" name="profile" value={p} defaultChecked={i === 1} className="mt-1 accent-[hsl(var(--primary))]" />
                  <span>
                    <span className="block text-sm font-medium">{PROFILES[p].label}</span>
                    <span className="block text-xs text-muted-foreground">{PROFILES[p].description}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex justify-end gap-3">
            <Link href="/scans" className="btn-outline">Cancel</Link>
            <SubmitButton>Start scan</SubmitButton>
          </div>
        </ActionForm>
      )}
    </div>
  );
}
