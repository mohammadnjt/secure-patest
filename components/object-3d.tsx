'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/ui';

/** Original artwork: one extruded glass solid per section, plus sign-out. */
type Solid = { shape: string; colors: [string, string, string]; side: [string, string]; glyph: ReactNode };

const SOLIDS = {
  shield: {
    shape: 'M120 20c22 19 50 28 78 29 5 0 8 4 8 8v58c0 52-34 84-82 101-3 1-5 1-8 0-48-17-82-49-82-101V57c0-4 3-8 8-8 28-1 56-10 78-29z',
    colors: ['#c8f2da', '#3fb07d', '#1c6b5b'], side: ['#236f53', '#0c332b'],
    glyph: <path d="M84 118l26 27 50-56" />,
  },
  folder: {
    shape: 'M46 42h46c7 0 12 3 16 8l10 13h76c12 0 20 8 20 20v98c0 12-8 20-20 20H46c-12 0-20-8-20-20V62c0-12 8-20 20-20z',
    colors: ['#bed4eb', '#678dcb', '#56539c'], side: ['#495b8d', '#252a4d'],
    glyph: <><circle cx="120" cy="132" r="33" /><path d="M120 88v18M120 158v18M76 132h18M146 132h18" /></>,
  },
  lens: {
    shape: 'M108 23q12-7 24 0l66 38q12 7 12 21v76q0 14-12 21l-66 38q-12 7-24 0l-66-38q-12-7-12-21V82q0-14 12-21z',
    colors: ['#edc6d2', '#c45d8a', '#6b356d'], side: ['#7c3a5f', '#331836'],
    glyph: <><circle cx="110" cy="110" r="34" /><path d="M136 136l28 28" /></>,
  },
  board: {
    shape: 'M66 34h24c4-12 15-18 30-18s26 6 30 18h24c14 0 22 8 22 22v140c0 14-8 22-22 22H66c-14 0-22-8-22-22V56c0-14 8-22 22-22z',
    colors: ['#bceadf', '#44918b', '#325570'], side: ['#2a605f', '#192d3b'],
    glyph: <><path d="M78 96l11 11 19-22M128 97h36" /><path d="M78 154l11 11 19-22M128 155h36" /></>,
  },
  ledger: {
    shape: 'M64 22h78q8 0 14 6l38 38q6 6 6 14v116q0 20-20 20H64q-20 0-20-20V42q0-20 20-20z',
    colors: ['#e6d4af', '#c0844f', '#7d4439'], side: ['#805135', '#371d16'],
    glyph: <><circle cx="122" cy="124" r="42" /><path d="M122 98v27l18 12" /></>,
  },
  people: {
    shape: 'M120 24c56 0 92 38 92 94s-36 94-92 94-92-38-92-94 36-94 92-94z',
    colors: ['#cdedc6', '#589771', '#25504c'], side: ['#31614a', '#142c28'],
    glyph: <><circle cx="120" cy="92" r="24" /><path d="M76 166c4-26 20-38 44-38s40 12 44 38" /></>,
  },
  lock: {
    shape: 'M74 96V76c0-30 18-50 46-50s46 20 46 50v20h10c14 0 22 8 22 22v76c0 14-8 22-22 22H64c-14 0-22-8-22-22v-76c0-14 8-22 22-22z',
    colors: ['#d0c8ee', '#877dce', '#524485'], side: ['#59518d', '#292248'],
    glyph: <><circle cx="120" cy="144" r="12" /><path d="M120 158v24" /></>,
  },
  exit: {
    shape: 'M78 22h84c14 0 22 8 22 22v156c0 14-8 22-22 22H78c-14 0-22-8-22-22V44c0-14 8-22 22-22z',
    colors: ['#d5d9e8', '#8187a3', '#4a4f6b'], side: ['#555a76', '#262a3c'],
    glyph: <path d="M88 122h62M126 94l28 28-28 28" />,
  },
} satisfies Record<string, Solid>;

export type ObjectName = keyof typeof SOLIDS;

export function Object3D({ name, className }: { name: ObjectName; className?: string }) {
  const { shape, colors, side, glyph } = SOLIDS[name] as Solid;
  const id = (part: string) => `o3d-${name}-${part}`;
  const url = (part: string) => `url(#${id(part)})`;
  return (
    <svg viewBox="0 0 240 262" className={className} aria-hidden>
      <defs>
        <linearGradient id={id('face')} x1="0.1" y1="0" x2="0.9" y2="1">{colors.map((c, i) => <stop key={c} offset={i / 2} stopColor={c} />)}</linearGradient>
        <linearGradient id={id('inner')} x1="0.9" y1="0" x2="0.2" y2="1"><stop offset="0" stopColor={colors[2]} /><stop offset="1" stopColor={colors[1]} /></linearGradient>
        <linearGradient id={id('side')} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={side[0]} /><stop offset="1" stopColor={side[1]} /></linearGradient>
        <linearGradient id={id('gloss')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0.7" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
        <radialGradient id={id('floor')}><stop offset="0" stopColor="#0a0220" stopOpacity="0.65" /><stop offset="1" stopColor="#0a0220" stopOpacity="0" /></radialGradient>
        <clipPath id={id('clip')}><path d={shape} /></clipPath>
      </defs>
      <ellipse cx="120" cy="246" rx="88" ry="13" fill={url('floor')} />
      {[20, 16, 12, 8, 4].map((y) => <path key={y} d={shape} transform={`translate(0 ${y})`} fill={url('side')} />)}
      <path d={shape} fill={url('face')} />
      <path d={shape} transform="translate(14.4 14.2) scale(0.88)" fill={url('inner')} opacity="0.75" />
      <g clipPath={url('clip')}>
        <path d="M0 0h240v84c-74 38-160 34-240 6z" fill={url('gloss')} opacity="0.55" />
        <rect className="object-beam" x="0" y="0" width="240" height="40" fill={url('gloss')} />
      </g>
      <path d={shape} fill="none" stroke="#fff" strokeOpacity="0.5" strokeWidth="2" />
      <g className="object-glyph" fill="none" strokeWidth="17" strokeLinecap="round" strokeLinejoin="round">
        <g stroke={side[1]} strokeOpacity="0.6" transform="translate(0 6)">{glyph}</g>
        <g stroke="#fff">{glyph}</g>
      </g>
    </svg>
  );
}

/** Every object stacked in one place; changing `active` melts one into the next. */
export function ObjectStage({ active, className }: { active: ObjectName; className?: string }) {
  return (
    <div className={cn('object-stage', className)}>
      {(Object.keys(SOLIDS) as ObjectName[]).map((name) => (
        <div key={name} className="object-layer" data-active={name === active}><Object3D name={name} className="h-full w-full" /></div>
      ))}
    </div>
  );
}

/** The lens searches in the middle of a ring and leans towards the object being checked. */
export function ScanOrbit({ stops, className }: { stops: Array<{ object: ObjectName; state: 'now' | 'done' | 'todo' }>; className?: string }) {
  const point = (i: number, radius: number) => {
    const angle = (i / stops.length) * 2 * Math.PI - Math.PI / 2;
    return { x: (Math.cos(angle) * radius).toFixed(2), y: (Math.sin(angle) * radius).toFixed(2) };
  };
  const now = stops.findIndex((s) => s.state === 'now');
  const lean = now < 0 ? { x: 0, y: 0 } : point(now, 10);
  return (
    <div className={cn('scan-orbit', className)} aria-hidden>
      {stops.map(({ object, state }, i) => {
        const { x, y } = point(i, 45);
        return (
          <span key={object} className="orbit-stop" style={{ left: `calc(50% + ${x}%)`, top: `calc(50% + ${y}%)`, animationDelay: `${0.15 + i * 0.09}s` }}>
            <span data-state={state}><Object3D name={object} className="h-full w-full" /></span>
          </span>
        );
      })}
      <span className="orbit-lens" style={{ transform: `translate(${lean.x}%, ${lean.y}%)` }}><Object3D name="lens" className="h-full w-full" /></span>
    </div>
  );
}
