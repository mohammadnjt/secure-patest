import { redirect } from 'next/navigation';
import { getUser } from '@/lib/auth';
import { login } from '@/lib/actions';
import { Backdrop } from '@/components/backdrop';
import { Object3D } from '@/components/object-3d';
import { ActionForm, SubmitButton } from '@/components/forms';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  if (await getUser()) redirect('/');
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Backdrop />
      <div className="card w-full max-w-sm p-8">
        <div className="mb-6 text-center">
          <Object3D name="shield" className="object-float mx-auto mb-3 w-32" />
            <h1 className="text-lg font-semibold">SecScan</h1>
            <p className="text-xs text-muted-foreground">Sign in to continue</p>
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
