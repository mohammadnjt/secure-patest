import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { PROFILES, listUsableScopes, type Profile } from '@/lib/data';
import { ScanForm } from '@/components/scan-form';

const PROFILE_OPTIONS = (Object.keys(PROFILES) as Profile[]).map((id) => ({ id, ...PROFILES[id] }));

export default async function NewScanPage({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  await requireUser('tester');
  const { project } = await searchParams;
  const all = listUsableScopes();
  const scopes = project ? all.filter((s) => String(s.project_id) === project) : all;

  return (
    <div className="compose-page">
      <Link href="/scans" className="compose-back"><ArrowLeft className="h-3.5 w-3.5" /> Scans</Link>
      {scopes.length === 0 ? (
        <div className="compose">
          <div className="compose-grid">
            <div className="compose-fields">
              <h1 className="text-3xl font-light tracking-tight md:text-[2.6rem] md:leading-tight">No approved scope yet</h1>
              <p className="max-w-sm text-muted-foreground">A scan needs a scope that says what may be tested. Request one on a project and have an admin approve it.</p>
              <div><Link href={project ? `/projects/${encodeURIComponent(project)}` : '/projects'} className="btn-primary">{project ? 'Open the project' : 'Open projects'}</Link></div>
            </div>
          </div>
        </div>
      ) : (
        <ScanForm
          profiles={PROFILE_OPTIONS}
          scopes={scopes.map((s) => ({
            id: s.id,
            label: `${s.project_name}: ${s.value} (until ${s.valid_until}${s.allow_active ? ', active allowed' : ''})`,
            url: s.kind === 'host' ? `https://${s.value}/` : '',
            active: Boolean(s.allow_active),
          }))}
        />
      )}
    </div>
  );
}
