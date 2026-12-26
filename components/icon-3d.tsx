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
