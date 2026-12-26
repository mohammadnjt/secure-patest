'use client';

import { useState } from 'react';
import { startScan } from '@/lib/actions';
import type { Profile } from '@/lib/data';
import { ActionForm, SubmitButton } from './forms';

export type ScopeOption = { id: number; label: string; url: string; active: boolean };
export type ProfileOption = { id: Profile; label: string; description: string };

/** Opens beside the lens. The server checks the target against the approved scope again. */
export function ScanForm({ scopes, profiles }: { scopes: ScopeOption[]; profiles: ProfileOption[] }) {
  const [scopeId, setScopeId] = useState(scopes[0].id);
  const [url, setUrl] = useState(scopes[0].url);
  const [profile, setProfile] = useState<Profile>('baseline');
  const scope = scopes.find((s) => s.id === scopeId)!;
  return (
    <ActionForm action={startScan} className="compose">
      <div className="compose-grid">
        <div className="compose-fields">
          <h1 className="text-3xl font-light tracking-tight md:text-[2.6rem] md:leading-tight">New scan</h1>
          <div>
            <label className="label" htmlFor="target_url">Website address</label>
            <input id="target_url" name="target_url" className="input mono h-12 text-base" required placeholder="https://app.example.com/" autoComplete="off" spellCheck={false} value={url} onChange={(e) => setUrl(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="scope_id">Approved scope</label>
            <select
              id="scope_id" name="scope_id" className="input" required value={scopeId}
              onChange={(e) => {
                const next = scopes.find((s) => s.id === Number(e.target.value))!;
                if (!url || url === scope.url) setUrl(next.url); // keep an address the user typed
                setScopeId(next.id);
              }}
            >
              {scopes.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </div>
          <fieldset>
            <legend className="label">Depth</legend>
            <div className="segments">
              {profiles.map((p) => (
                <label key={p.id}>
                  <input type="radio" name="profile" value={p.id} checked={profile === p.id} onChange={() => setProfile(p.id)} className="sr-only" />
                  {p.label}
                </label>
              ))}
            </div>
            <p key={profile} className="hero-copy mt-3 min-h-[3.75rem] text-xs leading-5 text-muted-foreground">
              {profile === 'active' && !scope.active
                ? <span className="text-warning">This scope does not allow active testing. Choose another depth or request a scope that allows it.</span>
                : profiles.find((p) => p.id === profile)!.description}
            </p>
          </fieldset>
        </div>
      </div>
      <SubmitButton round className="compose-start">Start</SubmitButton>
    </ActionForm>
  );
}
