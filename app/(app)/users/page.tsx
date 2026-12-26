import { requireUser } from '@/lib/auth';
import { listUsers } from '@/lib/data';
import { createUser, setUserDisabled } from '@/lib/actions';
import { MIN_PASSWORD_LENGTH } from '@/lib/password';
import { formatDate } from '@/lib/ui';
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
    <div className="page max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Users</h1>
        <ul className="mt-2 space-y-0.5 text-xs text-muted-foreground">
          {Object.entries(ROLES).map(([r, d]) => <li key={r}><span className="font-medium text-foreground">{r}</span>: {d}</li>)}
        </ul>
      </div>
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
      <section className="card p-5">
        <h2 className="card-title mb-4">Add user</h2>
        <ActionForm action={createUser} resetOnSuccess className="grid gap-3 sm:grid-cols-4 sm:items-end">
          <div>
            <label className="label" htmlFor="username">Username</label>
            <input id="username" name="username" className="input" required pattern="[a-zA-Z0-9._\-]{3,32}" autoComplete="off" />
          </div>
          <div>
            <label className="label" htmlFor="password">Initial password</label>
            <input id="password" name="password" type="password" className="input" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" />
          </div>
          <div>
            <label className="label" htmlFor="role">Role</label>
            <select id="role" name="role" className="input" defaultValue="tester">
              {Object.keys(ROLES).map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
          <SubmitButton>Add</SubmitButton>
        </ActionForm>
      </section>
    </div>
  );
}
