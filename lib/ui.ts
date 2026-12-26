// Presentation helpers shared by server and client components.

export const SEVERITY_STYLE: Record<string, string> = {
  critical: 'bg-red-500/25 text-red-200 border-red-500/40',
  high: 'bg-orange-500/25 text-orange-200 border-orange-500/40',
  medium: 'bg-yellow-500/25 text-yellow-200 border-yellow-500/40',
  low: 'bg-sky-500/25 text-sky-200 border-sky-500/40',
  info: 'bg-slate-500/25 text-slate-200 border-slate-500/40',
};

export const SEVERITY_BAR: Record<string, string> = {
  critical: 'bg-red-500',
  high: 'bg-orange-500',
  medium: 'bg-yellow-400',
  low: 'bg-sky-400',
  info: 'bg-slate-400',
};

export const STATUS_STYLE: Record<string, string> = {
  // results
  finding: 'bg-red-500/20 text-red-200 border-red-500/30',
  pass: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/30',
  error: 'bg-amber-500/20 text-amber-200 border-amber-500/30',
  false_positive: 'bg-purple-500/20 text-purple-200 border-purple-500/30',
  // scans
  queued: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
  running: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
  completed: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/30',
  failed: 'bg-red-500/20 text-red-200 border-red-500/30',
  cancelled: 'bg-zinc-500/20 text-zinc-200 border-zinc-500/30',
  // scopes and projects
  pending: 'bg-amber-500/20 text-amber-200 border-amber-500/30',
  approved: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/30',
  rejected: 'bg-red-500/20 text-red-200 border-red-500/30',
  revoked: 'bg-zinc-500/20 text-zinc-200 border-zinc-500/30',
  active: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/30',
  archived: 'bg-zinc-500/20 text-zinc-200 border-zinc-500/30',
};

/** Fixed format, UTC: identical on server and client, so no hydration mismatch. */
export function formatDate(iso: string | null | undefined, withTime = true): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const s = d.toISOString();
  return withTime ? `${s.slice(0, 10)} ${s.slice(11, 16)} UTC` : s.slice(0, 10);
}

export function duration(start: string | null, end: string | null): string {
  if (!start) return '—';
  const ms = (end ? Date.parse(end) : Date.now()) - Date.parse(start);
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}
