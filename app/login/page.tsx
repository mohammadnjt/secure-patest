import { redirect } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import { getUser } from '@/lib/auth';
import { login } from '@/lib/actions';
import { ActionForm, SubmitButton } from '@/components/forms';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  if (await getUser()) redirect('/');
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="card w-full max-w-sm p-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-primary/30 bg-primary/10">
            <ShieldCheck className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h1 className="text-lg font-semibold">SecScan</h1>
            <p className="text-xs text-muted-foreground">Sign in to continue</p>
          </div>
        </div>
        <ActionForm action={login} className="space-y-4">
          <div>
            <label className="label" htmlFor="username">Username</label>
            <input id="username" name="username" className="input" autoComplete="username" required autoFocus />
          </div>
          <div>
            <label className="label" htmlFor="password">Password</label>
            <input id="password" name="password" type="password" className="input" autoComplete="current-password" required />
          </div>
          <SubmitButton className="w-full">Sign in</SubmitButton>
        </ActionForm>
        <p className="mt-6 text-[11px] leading-relaxed text-muted-foreground">
          No account yet? Create the first admin on the server with <code className="mono">npm run user:create -- --admin &lt;name&gt;</code>.
        </p>
      </div>
    </main>
  );
}
