import { hasRole, requireUser } from '@/lib/auth';
import { Backdrop } from '@/components/backdrop';
import { SectionHero } from '@/components/section-hero';
import { Sidebar } from '@/components/sidebar';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div className="flex min-h-screen">
      <Backdrop />
      <Sidebar user={user} />
      <main className="relative min-w-0 flex-1">
        <SectionHero canScan={hasRole(user, 'tester')} />
        {children}
      </main>
    </div>
  );
}
