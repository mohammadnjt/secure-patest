import { UserPlus } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { listUsers } from '@/lib/data';
import { createUser, setUserDisabled } from '@/lib/actions';
import { MIN_PASSWORD_LENGTH } from '@/lib/password';
import { formatDate } from '@/lib/ui';
import { Field, FormCard, FormFooter } from '@/components/form-ui';
import { ActionForm, SubmitButton } from '@/components/forms';

const ROLES = {
  viewer: 'Reads projects, scans and reports',
  tester: 'Also creates projects, requests scopes, runs scans, triages findings',
  admin: 'Also approves scopes and manages users',
};

export default async function UsersPage() {
  const me = await requireUser('admin');
  const users = listUsers();
  return (
    <div className="page">
      <section className="card overflow-hidden">
        <table className="table">
          <thead><tr><th>User</th><th>Role</th><th>Created</th><th></th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className={u.disabled ? 'opacity-50' : ''}>
                <td>{u.username}{u.disabled ? ' (disabled)' : ''}</td>
                <td className="capitalize">{u.role}</td>
                <td className="text-xs text-muted-foreground">{formatDate(u.created_at, false)}</td>
                <td className="text-right">
                  {u.id !== me.id && (
                    <ActionForm action={setUserDisabled}>
                      <input type="hidden" name="id" value={u.id} />
                      <input type="hidden" name="disabled" value={u.disabled ? '0' : '1'} />
                      <button className={u.disabled ? 'btn-outline btn-sm' : 'btn-danger btn-sm'}>{u.disabled ? 'Enable' : 'Disable'}</button>
                    </ActionForm>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <FormCard icon={<UserPlus />} tone="pass" title="Add user" text="Give them the first password in person or over a secure channel.">
        <ActionForm action={createUser} resetOnSuccess className="form-grid">
          <Field id="username" label="Username" hint="3 to 32 letters, digits, dots, dashes or underscores.">
            <input id="username" name="username" className="input" required pattern="[a-zA-Z0-9._\-]{3,32}" autoComplete="off" />
          </Field>
          <Field id="password" label="Initial password" hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}>
            <input id="password" name="password" type="password" className="input" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" />
          </Field>
          <fieldset className="col-span-full min-w-0">
            <legend className="label">Role</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              {Object.entries(ROLES).map(([role, text]) => (
                <label key={role} className="choice">
                  <input type="radio" name="role" value={role} defaultChecked={role === 'tester'} className="sr-only" />
                  <span className="block text-sm font-medium capitalize">{role}</span>
                  <span className="mt-1 block text-xs leading-5 text-muted-foreground">{text}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <FormFooter><SubmitButton>Add user</SubmitButton></FormFooter>
        </ActionForm>
      </FormCard>
    </div>
  );
}
