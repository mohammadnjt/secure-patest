'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  FolderKanban, LayoutDashboard, ListChecks, LogOut, ScanLine, ScrollText, UserRound, Users,
} from 'lucide-react';
import type { User } from '@/lib/auth';
import { logout } from '@/lib/actions';
import { cn } from '@/lib/ui';
import { Icon3D } from './icon-3d';
import { Object3D } from './object-3d';

const NAV = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard, tone: 'pass' },
  { href: '/projects', label: 'Projects & scopes', icon: FolderKanban, tone: 'blue' },
  { href: '/scans', label: 'Scans', icon: ScanLine, tone: 'pink' },
  { href: '/scenarios', label: 'Scenario catalog', icon: ListChecks, tone: 'teal' },
  { href: '/audit', label: 'Audit log', icon: ScrollText, tone: 'error' },
];

export function Sidebar({ user }: { user: User }) {
  const pathname = usePathname();
  const items = user.role === 'admin' ? [...NAV, { href: '/users', label: 'Users', icon: Users, tone: 'pass' }] : NAV;
  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));
  const activeIndex = items.findIndex((i) => isActive(i.href));
  // A scan gets the whole window: the sidebar folds to its icons.
  const label = /^\/scans\/\d+/.test(pathname) ? 'nav-label is-folded' : 'nav-label';
  return (
    <aside className={`sticky top-0 flex h-screen w-14 shrink-0 flex-col overflow-hidden bg-black/15 transition-[width] duration-500 ease-out ${label.includes('is-folded') ? '' : 'md:w-60'}`}>
      <div className="flex h-16 items-center gap-2.5 px-3">
        <Object3D name="shield" className="w-8 shrink-0" />
        <div className={label}>
          <div className="text-sm font-semibold">SecScan</div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Pentest workbench</div>
        </div>
      </div>
      <nav className="relative mt-3 flex-1 px-1.5">
        {activeIndex >= 0 && <span className="nav-pill" style={{ transform: `translateY(${activeIndex * 46}px)` }} />}
        {items.map(({ href, label: name, icon: Icon, tone }) => {
          const active = isActive(href);
          return (
            <Link
              key={href}
              href={href}
              title={name}
              scroll={false}
              onClick={() => pathname === href && window.scrollTo({ top: 0, behavior: 'smooth' })}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'relative mb-0.5 flex h-11 items-center gap-3 rounded-xl px-2 text-sm font-medium transition-colors',
                active ? 'text-foreground' : 'text-muted-foreground hover:bg-white/5 hover:text-foreground',
              )}
            >
              <Icon3D tone={active ? tone : 'info'} size="sm"><Icon /></Icon3D>
              <span className={label}>{name}</span>
            </Link>
          );
        })}
      </nav>
      <div className="space-y-1 px-1.5 py-3">
        <Link href="/account" scroll={false} title="Account" className="flex items-center gap-3 rounded-xl px-3.5 py-2 text-sm text-muted-foreground hover:bg-white/10 hover:text-foreground">
          <UserRound className="h-4 w-4 shrink-0" />
          <span className={label}>
            <span className="block truncate text-foreground">{user.username}</span>
            <span className="block text-[10px] uppercase tracking-wider">{user.role}</span>
          </span>
        </Link>
        <form action={logout}>
          <button title="Sign out" className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2 text-sm text-muted-foreground hover:bg-white/10 hover:text-foreground">
            <LogOut className="h-4 w-4 shrink-0" />
            <span className={label}>Sign out</span>
          </button>
        </form>
      </div>
    </aside>
  );
}
