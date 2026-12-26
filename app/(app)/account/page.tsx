import { requireUser } from '@/lib/auth';
import { changePassword } from '@/lib/actions';
import { MIN_PASSWORD_LENGTH } from '@/lib/password';
import { ActionForm, SubmitButton } from '@/components/forms';

export default async function AccountPage() {
  const user = await requireUser();
  return (
    <div className="page mx-auto w-full max-w-md">
      <section className="card p-5">
        <h2 className="card-title mb-4">Change password</h2>
        <ActionForm action={changePassword} resetOnSuccess className="space-y-3">
          <div>
            <label className="label" htmlFor="current">Current password</label>
            <input id="current" name="current" type="password" className="input" required autoComplete="current-password" />
          </div>
          <div>
            <label className="label" htmlFor="next">New password (at least {MIN_PASSWORD_LENGTH} characters)</label>
            <input id="next" name="next" type="password" className="input" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" />
          </div>
          <SubmitButton>Change password</SubmitButton>
        </ActionForm>
      </section>
    </div>
  );
}
