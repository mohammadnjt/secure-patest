'use client';

import { useState } from 'react';
import { Target } from 'lucide-react';
import { requestScope } from '@/lib/actions';
import { Field, FormCard, FormFooter } from './form-ui';
import { ActionForm, SubmitButton } from './forms';

const KINDS = {
  host: { label: 'Host', example: 'app.example.com', hint: 'One hostname, without https:// or a path.' },
  wildcard: { label: 'Wildcard', example: '*.example.com', hint: 'Every subdomain, but not example.com itself.' },
  ip: { label: 'IP address', example: '203.0.113.10', hint: 'One IPv4 or IPv6 address.' },
  cidr: { label: 'IP range', example: '203.0.113.0/24', hint: 'A CIDR range, /16 or smaller for IPv4.' },
};
type Kind = keyof typeof KINDS;

export function ScopeForm({ projectId, from, until, selfApproval }: { projectId: number; from: string; until: string; selfApproval: boolean }) {
  const [kind, setKind] = useState<Kind>('host');
  return (
    // The radios are uncontrolled, so a form reset puts them back to Host; follow it.
    <div onReset={() => setKind('host')}>
      <FormCard icon={<Target />} tone="blue" title="Request a scope" text="Say what may be tested, when, and who authorized it.">
        <ActionForm action={requestScope} resetOnSuccess className="form-grid">
          <input type="hidden" name="project_id" value={projectId} />
          <fieldset className="col-span-full min-w-0">
            <legend className="label">Target type</legend>
            <div className="segments segments-4">
              {Object.entries(KINDS).map(([k, v]) => (
                <label key={k}>
                  <input type="radio" name="kind" value={k} defaultChecked={k === 'host'} onChange={() => setKind(k as Kind)} className="sr-only" />
                  {v.label}
                </label>
              ))}
            </div>
          </fieldset>
          <Field id="value" label="Target" hint={KINDS[kind].hint}>
            <input id="value" name="value" className="input mono" required maxLength={260} placeholder={KINDS[kind].example} autoComplete="off" spellCheck={false} />
          </Field>
          <Field id="consent_ref" label="Authorization reference" hint="The document that permits this test.">
            <input id="consent_ref" name="consent_ref" className="input" required maxLength={200} placeholder="Contract or letter number" />
          </Field>
          <Field id="valid_from" label="Valid from">
            <input id="valid_from" name="valid_from" type="date" className="input" defaultValue={from} required />
          </Field>
          <Field id="valid_until" label="Valid until">
            <input id="valid_until" name="valid_until" type="date" className="input" defaultValue={until} required />
          </Field>
          <Field id="notes" label="Notes" optional className="col-span-full">
            <textarea id="notes" name="notes" rows={2} className="input" maxLength={1000} placeholder="Rules of engagement, contacts, exclusions…" />
          </Field>
          <label className="switch-row col-span-full">
            <span>
              <span className="block text-sm font-medium">Allow active testing</span>
              <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">Sends attack payloads to the target. Turn on only if the authorization covers it.</span>
            </span>
            <input type="checkbox" role="switch" name="allow_active" className="switch" />
          </label>
          <FormFooter note={selfApproval ? 'An admin approves the scope before it can be scanned.' : 'An admin other than you approves the scope before it can be scanned.'}>
            <SubmitButton>Submit for approval</SubmitButton>
          </FormFooter>
        </ActionForm>
      </FormCard>
    </div>
  );
}
