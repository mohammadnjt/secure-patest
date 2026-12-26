'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CalendarClock, FileCheck2, Fingerprint, Hand, History, KeyRound, ListChecks, Radar, ScanSearch, ShieldCheck, Target, UserCog, UserPlus, UserX, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/ui';
import { HeroSnap } from './hero-snap';
import { Icon3D } from './icon-3d';
import { ObjectStage, type ObjectName } from './object-3d';

type Section = { object: ObjectName; tone: string; title: string; text: string; features: Array<[LucideIcon, string]>; scan?: boolean };

const SECTIONS: Record<string, Section> = {
  '/': { object: 'shield', tone: 'pass', title: 'Security Overview', text: 'See where your targets stand and what needs fixing first.', features: [[ScanSearch, 'Real, non-destructive checks'], [ShieldCheck, 'Only authorized targets'], [FileCheck2, 'Reports with evidence']], scan: true },
  '/projects': { object: 'folder', tone: 'blue', title: 'Projects & Scopes', text: 'One project per client. Scopes say what may be tested, when, and under which authorization.', features: [[Target, 'Exact targets'], [CalendarClock, 'Date windows'], [FileCheck2, 'Authorization on record']] },
  '/scans': { object: 'lens', tone: 'pink', title: 'Scans', text: 'Look for exposed files, weak configuration and known vulnerabilities.', features: [[Fingerprint, 'Recon'], [ScanSearch, 'Baseline'], [Radar, 'Active, when the scope allows it']], scan: true },
  '/scenarios': { object: 'board', tone: 'teal', title: 'Scenario Catalog', text: 'The full test methodology, automated and manual.', features: [[ScanSearch, 'Automated checks'], [Hand, 'Manual checklist'], [ListChecks, 'Coverage on every scan']] },
  '/audit': { object: 'ledger', tone: 'error', title: 'Audit Log', text: 'Append-only: the database rejects updates and deletes. Latest 300 entries.', features: [[History, 'Every action'], [UserCog, 'Who did it'], [ShieldCheck, 'Cannot be altered']] },
  '/users': { object: 'people', tone: 'pass', title: 'Users', text: 'Decide who can view, test and approve.', features: [[UserPlus, 'Add accounts'], [UserCog, 'Three roles'], [UserX, 'Disable access at once']] },
  '/account': { object: 'lock', tone: 'violet', title: 'Your Account', text: 'Keep your sign-in safe.', features: [[KeyRound, 'Change your password'], [ShieldCheck, 'Other sessions are signed out']] },
};

/** Lives in the layout, so it stays mounted and animates between sections. */
export function SectionHero({ canScan }: { canScan: boolean }) {
  const pathname = usePathname();
  // The new-scan form opens beside the lens, in the place of the section text.
  const compose = pathname === '/scans/new';
  const s = SECTIONS[compose ? '/scans' : pathname];
  if (!s) return null;
  const button = s.scan && !compose;
  return (
    <header className={cn('section-hero', compose && 'is-compose')}>
      <div className="grid w-full max-w-5xl items-center gap-6 md:grid-cols-2 md:gap-12">
        <ObjectStage active={s.object} className="mx-auto h-52 w-52 md:h-72 md:w-72" />
        {!compose && <div key={pathname} className="hero-copy text-center md:text-left">
          <h1 className="text-3xl font-light tracking-tight md:text-[2.6rem] md:leading-tight">{s.title}</h1>
          <p className="mx-auto mt-3 max-w-sm text-muted-foreground md:mx-0">{s.text}</p>
          <ul className="mt-6 inline-flex flex-col gap-3.5 text-left">
            {s.features.map(([Icon, label]) => (
              <li key={label} className="flex items-center gap-3 text-sm font-semibold"><Icon3D tone={s.tone} size="sm"><Icon /></Icon3D>{label}</li>
            ))}
          </ul>
        </div>}
      </div>
      {canScan && <Link href="/scans/new" className={cn('scan-button', pathname === '/' && 'is-green', !button && 'is-hidden')} tabIndex={button ? undefined : -1} aria-hidden={!button}>Scan</Link>}
      {!compose && <HeroSnap section={pathname} />}
    </header>
  );
}
