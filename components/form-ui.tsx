import type { ReactNode } from 'react';
import { cn } from '@/lib/ui';
import { Icon3D } from './icon-3d';

/** Card around a form: what it does at the top, then the form itself. */
export function FormCard({ icon, tone, title, text, children }: { icon: ReactNode; tone: string; title: string; text: string; children: ReactNode }) {
  return (
    <section className="card form-card">
      <header className="flex items-center gap-4 p-5 md:px-6">
        <Icon3D tone={tone}>{icon}</Icon3D>
        <div className="min-w-0">
          <h2 className="text-base font-semibold">{title}</h2>
          <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{text}</p>
        </div>
      </header>
      {children}
    </section>
  );
}

/** Label, control and hint. The control's id must equal `id`. */
export function Field({ id, label, hint, optional, className, children }: { id: string; label: string; hint?: string; optional?: boolean; className?: string; children: ReactNode }) {
  return (
    <div className={cn('min-w-0', className)}>
      <label className="label" htmlFor={id}>
        {label}{optional && <span className="font-normal opacity-70"> · optional</span>}
      </label>
      {children}
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

export function FormFooter({ note, children }: { note?: string; children: ReactNode }) {
  return (
    <div className="form-footer">
      <p className="text-xs leading-5 text-muted-foreground">{note}</p>
      {children}
    </div>
  );
}
