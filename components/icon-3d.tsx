import type { ReactNode } from 'react';
import { cn } from '@/lib/ui';

/** Top, bottom and edge colours of a glossy tile. */
const TONES = {
  critical: ['#f58191', '#c62044', '#7c0f2b'],
  high: ['#eeb66a', '#d26121', '#823811'],
  medium: ['#dccf88', '#ad8832', '#6c531f'],
  low: ['#94c4d7', '#4c7ba7', '#2e4a69'],
  info: ['#c7cadc', '#7e829b', '#4d5065'],
  pass: ['#9ed1b3', '#3d7e61', '#224937'],
  error: ['#e2cba8', '#9f8059', '#59442e'],
  false_positive: ['#d0bbe3', '#8b6db0', '#52406b'],
  pink: ['#dfb1cd', '#aa5e8d', '#633451'],
  violet: ['#c0b1df', '#7f67b4', '#4d3f70'],
  teal: ['#99cdc7', '#397675', '#1f4343'],
  blue: ['#a4bbda', '#6177b4', '#394568'],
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
