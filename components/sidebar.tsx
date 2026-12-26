'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  FolderKanban, LayoutDashboard, ListChecks, LogOut, ScanLine, ScrollText, ShieldCheck, UserRound, Users,
} from 'lucide-react';
import type { User } from '@/lib/auth';
import { logout } from '@/lib/actions';
import { cn } from '@/lib/ui';

const NAV = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/projects', label: 'Projects & scopes', icon: FolderKanban },
  { href: '/scans', label: 'Scans', icon: ScanLine },
  { href: '/scenarios', label: 'Scenario catalog', icon: ListChecks },
  { href: '/audit', label: 'Audit log', icon: ScrollText },
];

export function Sidebar({ user }: { user: User }) {
  const pathname = usePathname();
  const items = user.role === 'admin' ? [...NAV, { href: '/users', label: 'Users', icon: Users }] : NAV;
  return (
    <aside className="sticky top-0 flex h-screen w-14 shrink-0 flex-col border-r border-border bg-card/60 md:w-60">
      <div className="flex h-16 items-center gap-2.5 border-b border-border px-3 md:px-5">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10">
          <ShieldCheck className="h-4 w-4 text-primary" />
        </div>
        <div className="hidden md:block">
          <div className="text-sm font-semibold">SecScan</div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Pentest workbench</div>
        </div>
      </div>
      <nav className="flex-1 space-y-1 px-2 py-4 md:px-3">
        {items.map(({ href, label, icon: Icon }) => {
          const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              title={label}
              className={cn(
                'flex items-center gap-3 rounded-md border px-2.5 py-2 text-sm font-medium transition-colors',
                active ? 'border-primary/20 bg-primary/10 text-primary' : 'border-transparent text-muted-foreground hover:bg-secondary/60 hover:text-foreground',
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="hidden md:inline">{label}</span>
            </Link>
          );
        })}
      </nav>
      <div className="space-y-1 border-t border-border px-2 py-3 md:px-3">
        <Link href="/account" title="Account" className="flex items-center gap-3 rounded-md px-2.5 py-2 text-sm text-muted-foreground hover:bg-secondary/60 hover:text-foreground">
          <UserRound className="h-4 w-4 shrink-0" />
          <span className="hidden min-w-0 md:block">
            <span className="block truncate text-foreground">{user.username}</span>
            <span className="block text-[10px] uppercase tracking-wider">{user.role}</span>
          </span>
        </Link>
        <form action={logout}>
          <button title="Sign out" className="flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-sm text-muted-foreground hover:bg-secondary/60 hover:text-foreground">
            <LogOut className="h-4 w-4 shrink-0" />
            <span className="hidden md:inline">Sign out</span>
          </button>
        </form>
      </div>
    </aside>
  );
}
