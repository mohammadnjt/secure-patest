import type { ReactNode } from 'react';
import { cn } from '@/lib/ui';

/** Top, bottom and edge colours of a glossy tile. */
const TONES = {
  critical: ['#ff8a9b', '#e0123f', '#8d0628'],
  high: ['#ffc06b', '#f4600c', '#983603'],
  medium: ['#ffe978', '#eba400', '#936200'],
  low: ['#7fdcff', '#1583ea', '#0a4c94'],
  info: ['#cfd3ea', '#7d83ab', '#494e72'],
  pass: ['#8df5b8', '#12b36b', '#07693d'],
  error: ['#ffd9a0', '#c98a3c', '#74491a'],
  false_positive: ['#dcb5ff', '#8f4be0', '#512391'],
  pink: ['#ffa6dc', '#e0359f', '#8a145f'],
  violet: ['#c3a6ff', '#7440ea', '#421f99'],
  teal: ['#86f3e6', '#0fa9a5', '#07615f'],
  blue: ['#93c1ff', '#3566ee', '#1a388f'],
} as const;

export type Tone = keyof typeof TONES;

const SIZES = {
  sm: 'h-7 w-7 rounded-[9px] [&_svg]:h-4 [&_svg]:w-4',
  md: 'h-11 w-11 rounded-[14px] [&_svg]:h-6 [&_svg]:w-6',
  lg: 'h-14 w-14 rounded-[18px] [&_svg]:h-7 [&_svg]:w-7',
};

/** A glossy, extruded tile around a glyph. */
export function Icon3D({ tone, size = 'md', children, className }: { tone: string; size?: keyof typeof SIZES; children: ReactNode; className?: string }) {
  const [top, bottom, edge] = TONES[tone as Tone] ?? TONES.info;
  return (
    <span
      className={cn('icon-3d', SIZES[size], className)}
      style={{ '--i-top': top, '--i-bottom': bottom, '--i-edge': edge } as React.CSSProperties}
      aria-hidden
    >
      {children}
    </span>
  );
}

/** The app's own hero illustration: an extruded glass shield with a scan lens. */
export function HeroShield({ className, scanning = false }: { className?: string; scanning?: boolean }) {
  const shape = 'M120 22c22 19 50 28 78 29 5 0 8 4 8 8v58c0 52-34 84-82 101-3 1-5 1-8 0-48-17-82-49-82-101V59c0-4 3-8 8-8 28-1 56-10 78-29z';
  return (
    <svg viewBox="0 0 240 250" className={cn('hero-shield', scanning && 'is-scanning', className)} aria-hidden>
      <defs>
        <linearGradient id="hs-face" x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0" stopColor="#ffc4ee" /><stop offset="0.45" stopColor="#ee4fb8" /><stop offset="1" stopColor="#7126d9" />
        </linearGradient>
        <linearGradient id="hs-side" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#a82a94" /><stop offset="1" stopColor="#32106f" /></linearGradient>
        <linearGradient id="hs-inner" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stopColor="#7a2bd6" /><stop offset="1" stopColor="#f472c4" /></linearGradient>
        <linearGradient id="hs-gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0.75" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
        <linearGradient id="hs-tick" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="#ffd3f0" /></linearGradient>
        <radialGradient id="hs-shadow"><stop offset="0" stopColor="#14032e" stopOpacity="0.6" /><stop offset="1" stopColor="#14032e" stopOpacity="0" /></radialGradient>
        <clipPath id="hs-clip"><path d={shape} /></clipPath>
      </defs>
      <ellipse cx="120" cy="236" rx="78" ry="12" fill="url(#hs-shadow)" />
      <path d={shape} transform="translate(0 11)" fill="url(#hs-side)" />
      <path d={shape} fill="url(#hs-face)" />
      <path d={shape} transform="translate(21.6 21) scale(0.82)" fill="url(#hs-inner)" />
      <g clipPath="url(#hs-clip)">
        <path d="M20 10h200v70c-60 40-130 42-200 22z" fill="url(#hs-gloss)" opacity="0.6" />
        <rect className="hero-beam" x="20" y="20" width="200" height="34" fill="url(#hs-gloss)" />
      </g>
      <path d={shape} fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="2" />
      <path d="M84 124l26 27 50-56" transform="translate(0 6)" fill="none" stroke="#3d1180" strokeOpacity="0.55" strokeWidth="19" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M84 124l26 27 50-56" fill="none" stroke="url(#hs-tick)" strokeWidth="19" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
