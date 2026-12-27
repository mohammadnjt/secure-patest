import { KeyRound } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { changePassword } from '@/lib/actions';
import { MIN_PASSWORD_LENGTH } from '@/lib/password';
import { Field, FormCard, FormFooter } from '@/components/form-ui';
import { ActionForm, SubmitButton } from '@/components/forms';

export default async function AccountPage() {
  const user = await requireUser();
  return (
    <div className="page mx-auto w-full max-w-lg">
      <FormCard icon={<KeyRound />} tone="violet" title="Change password" text="Your other sessions are signed out.">
        <ActionForm action={changePassword} resetOnSuccess className="form-grid">
          <Field id="current" label="Current password" className="col-span-full">
            <input id="current" name="current" type="password" className="input" required autoComplete="current-password" />
          </Field>
          <Field id="next" label="New password" hint={`At least ${MIN_PASSWORD_LENGTH} characters.`} className="col-span-full">
            <input id="next" name="next" type="password" className="input" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" />
          </Field>
          <FormFooter><SubmitButton>Change password</SubmitButton></FormFooter>
        </ActionForm>
      </FormCard>
    </div>
  );
}
