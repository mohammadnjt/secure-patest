'use client';

import { usePathname } from 'next/navigation';

/** Full-window gradient; each section of the app has its own colour. */
const THEMES: Array<[string, string]> = [
  ['/projects', 'blue'],
  ['/scans', 'magenta'],
  ['/scenarios', 'teal'],
  ['/audit', 'indigo'],
  ['/users', 'indigo'],
  ['/account', 'indigo'],
];

export function Backdrop() {
  const pathname = usePathname();
  return <div className="backdrop" data-theme={THEMES.find(([p]) => pathname.startsWith(p))?.[1] ?? 'violet'} aria-hidden />;
}
