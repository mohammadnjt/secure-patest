'use client';

import { createContext, startTransition, useActionState, useContext, useEffect, useRef, type ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import type { FormState } from '@/lib/actions';
import { cn } from '@/lib/ui';

type Action = (state: FormState, fd: FormData) => Promise<FormState>;

const Pending = createContext(false);

/**
 * A form bound to a server action that shows its error or success message.
 * It submits through a transition instead of the form `action` prop, because
 * React resets action-bound forms after every submission, which would wipe the
 * user's input whenever the server answers with a validation error.
 */
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess = false,
  confirm,
}: {
  action: Action;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  confirm?: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (resetOnSuccess && state?.ok) ref.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <form
      ref={ref}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        if (pending || (confirm && !window.confirm(confirm))) return;
        const fd = new FormData(e.currentTarget);
        startTransition(() => formAction(fd));
      }}
    >
      <Pending.Provider value={pending}>{children}</Pending.Provider>
      {state?.error && <p className="col-span-full mt-2 basis-full text-xs text-error" role="alert">{state.error}</p>}
      {state?.ok && <p className="col-span-full mt-2 basis-full text-xs text-success" role="status">{state.ok}</p>}
    </form>
  );
}

export function SubmitButton({ children, className, round = false }: { children: ReactNode; className?: string; round?: boolean }) {
  const pending = useContext(Pending);
  return (
    <button type="submit" disabled={pending} className={cn(round ? 'scan-button' : 'btn-primary', className)}>
      {pending && <LoaderCircle className={round ? 'h-8 w-8 animate-spin' : 'h-4 w-4 animate-spin'} />}
      {!(round && pending) && children}
    </button>
  );
}
