'use server';
// Every mutation in the app. Each action authorizes the caller itself, validates
// its input on the server and writes an audit entry. Next.js rejects
// cross-origin server-action posts, and the session cookie is SameSite=Strict.
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createSession, destroySession, getUser, requireUser } from './auth.ts';
import { all, get, run, transaction } from './db.ts';
import { audit, getProject, getScan, getScope, scopeProblem, today, type Profile, type ScopeKind } from './data.ts';
import { MIN_PASSWORD_LENGTH, dummyPasswordHash, hashPassword, verifyPassword } from './password.ts';
import { getScenario, SEVERITIES, type Severity } from './scenarios.ts';
import { cancelScan, enqueueScan } from './scanner/engine.ts';
import { parseScopeValue, parseTarget } from './scanner/scope.ts';

export type FormState = { error?: string; ok?: string } | undefined;

class InputError extends Error {}

function text(fd: FormData, name: string, { max = 500, required = true } = {}): string {
  const v = fd.get(name);
  const s = typeof v === 'string' ? v.trim() : '';
  if (required && !s) throw new InputError(`${name.replace(/_/g, ' ')} is required.`);
  if (s.length > max) throw new InputError(`${name.replace(/_/g, ' ')} is too long (max ${max} characters).`);
  return s;
}

function id(fd: FormData, name = 'id'): number {
  const v = fd.get(name);
  if (typeof v !== 'string' || !/^\d{1,12}$/.test(v)) throw new InputError(`Invalid ${name}.`);
  return Number(v);
}

function oneOf<T extends string>(fd: FormData, name: string, allowed: readonly T[]): T {
  const v = fd.get(name);
  if (typeof v !== 'string' || !(allowed as readonly string[]).includes(v)) throw new InputError(`Invalid ${name}.`);
  return v as T;
}

function date(fd: FormData, name: string): string {
  const v = text(fd, name, { max: 10 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw new InputError(`${name.replace(/_/g, ' ')} must be a date.`);
  return v;
}

/** Turns expected input problems into a form message; anything else is a real error. */
async function handle(fn: () => Promise<FormState | void>): Promise<FormState> {
  try {
    return (await fn()) ?? undefined;
  } catch (err) {
    if (err instanceof InputError) return { error: err.message };
    throw err;
  }
}

const refresh = () => revalidatePath('/', 'layout');

// ---------------------------------------------------------------- sessions

type Global = typeof globalThis & { __secscanLogin?: Map<string, { failures: number; until: number }> };
const attempts = ((globalThis as Global).__secscanLogin ??= new Map());
const MAX_FAILURES = 5;
const LOCKOUT_MS = 15 * 60_000;

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const username = String(fd.get('username') ?? '').trim().toLowerCase().slice(0, 64);
  const password = String(fd.get('password') ?? '').slice(0, 1024);
  const key = username;
  if (attempts.size > 10_000) attempts.clear(); // bound memory against username spraying
  const entry = attempts.get(key);
  if (entry && entry.until > Date.now()) return { error: 'Too many failed attempts. Try again in 15 minutes.' };

  const user = get<{ id: number; username: string; password_hash: string; disabled: number }>(
    'SELECT id, username, password_hash, disabled FROM users WHERE username = ?',
    username,
  );
  const ok = await verifyPassword(password, user?.password_hash ?? (await dummyPasswordHash()));
  if (!user || !ok || user.disabled) {
    const failures = (entry?.failures ?? 0) + 1;
    attempts.set(key, { failures, until: failures >= MAX_FAILURES ? Date.now() + LOCKOUT_MS : 0 });
    if (failures >= MAX_FAILURES) audit(null, 'login_locked', username, `${failures} failed attempts`);
    return { error: 'Invalid username or password.' };
  }
  attempts.delete(key);
  await createSession(user.id);
  audit(user, 'login');
  redirect('/');
}

export async function logout(): Promise<void> {
  const user = await getUser();
  await destroySession();
  if (user) audit(user, 'logout');
  redirect('/login');
}

export async function changePassword(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  return handle(async () => {
    const current = String(fd.get('current') ?? '');
    const next = String(fd.get('next') ?? '');
    if (next.length < MIN_PASSWORD_LENGTH) throw new InputError(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
    const row = get<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', user.id)!;
    if (!(await verifyPassword(current, row.password_hash))) throw new InputError('Current password is wrong.');
    run('UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(next), user.id);
    // Sign out every other session, then give this browser a fresh one.
    run('DELETE FROM sessions WHERE user_id = ?', user.id);
    await createSession(user.id);
    audit(user, 'password_changed', user.username);
    return { ok: 'Password changed. Other sessions were signed out.' };
  });
}

// ---------------------------------------------------------------- users

export async function createUser(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireUser('admin');
  return handle(async () => {
    const username = text(fd, 'username', { max: 32 }).toLowerCase();
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) throw new InputError('Username: 3-32 characters, letters, digits, . _ -');
    const role = oneOf(fd, 'role', ['viewer', 'tester', 'admin'] as const);
    const password = String(fd.get('password') ?? '');
    if (password.length < MIN_PASSWORD_LENGTH) throw new InputError(`Password needs at least ${MIN_PASSWORD_LENGTH} characters.`);
    if (get('SELECT 1 FROM users WHERE username = ?', username)) throw new InputError('That username is taken.');
    run('INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)', username, await hashPassword(password), role);
    audit(admin, 'user_created', username, `role ${role}`);
    refresh();
    return { ok: `User ${username} created.` };
  });
}

export async function setUserDisabled(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireUser('admin');
  return handle(async () => {
    const userId = id(fd);
    const disabled = oneOf(fd, 'disabled', ['0', '1'] as const) === '1';
    if (userId === admin.id) throw new InputError('You cannot disable your own account.');
    const target = get<{ username: string }>('SELECT username FROM users WHERE id = ?', userId);
    if (!target) throw new InputError('User not found.');
    transaction(() => {
      run('UPDATE users SET disabled = ? WHERE id = ?', disabled ? 1 : 0, userId);
      if (disabled) run('DELETE FROM sessions WHERE user_id = ?', userId);
    });
    audit(admin, disabled ? 'user_disabled' : 'user_enabled', target.username);
    refresh();
  });
}

// ---------------------------------------------------------------- projects and scopes

export async function createProject(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser('tester');
  let projectId = 0;
  const state = await handle(async () => {
    const name = text(fd, 'name', { max: 120 });
    const description = text(fd, 'description', { max: 2000, required: false });
    projectId = run('INSERT INTO projects (name, description, created_by) VALUES (?, ?, ?)', name, description || null, user.id);
    audit(user, 'project_created', name);
  });
  if (state) return state;
  refresh();
  redirect(`/projects/${projectId}`);
}

export async function setProjectStatus(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser('tester');
  return handle(async () => {
    const project = getProject(id(fd));
    if (!project) throw new InputError('Project not found.');
    const status = oneOf(fd, 'status', ['active', 'archived'] as const);
    run('UPDATE projects SET status = ? WHERE id = ?', status, project.id);
    audit(user, status === 'archived' ? 'project_archived' : 'project_reactivated', project.name);
    refresh();
  });
}

export async function requestScope(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser('tester');
  return handle(async () => {
    const project = getProject(id(fd, 'project_id'));
    if (!project || project.status !== 'active') throw new InputError('Project not found or archived.');
    const kind = oneOf(fd, 'kind', ['host', 'wildcard', 'ip', 'cidr'] as const satisfies readonly ScopeKind[]);
    const parsed = parseScopeValue(kind, text(fd, 'value', { max: 260 }));
    if ('error' in parsed) throw new InputError(parsed.error);
    const from = date(fd, 'valid_from');
    const until = date(fd, 'valid_until');
    if (until < from) throw new InputError('The window ends before it starts.');
    if (until < today()) throw new InputError('The window is already over.');
    const consent = text(fd, 'consent_ref', { max: 200 });
    const notes = text(fd, 'notes', { max: 1000, required: false });
    const allowActive = fd.get('allow_active') === 'on' ? 1 : 0;
    run(
      `INSERT INTO scopes (project_id, kind, value, allow_active, valid_from, valid_until, consent_ref, notes, requested_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      project.id,
      kind,
      parsed.value,
      allowActive,
      from,
      until,
      consent,
      notes || null,
      user.id,
    );
    audit(user, 'scope_requested', parsed.value, `${project.name}; ${from}..${until}; consent ${consent}${allowActive ? '; active testing' : ''}`);
    refresh();
    return { ok: 'Scope submitted for approval.' };
  });
}

export async function decideScope(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireUser('admin');
  return handle(async () => {
    const scope = getScope(id(fd));
    if (!scope) throw new InputError('Scope not found.');
    const decision = oneOf(fd, 'decision', ['approved', 'rejected', 'revoked'] as const);
    const from = decision === 'revoked' ? 'approved' : 'pending';
    if (scope.status !== from) throw new InputError(`Only a ${from} scope can be ${decision}.`);
    // Separation of duties: the person asking to test is not the one authorizing it.
    if (decision === 'approved' && scope.requested_by === admin.id && process.env.SECSCAN_ALLOW_SELF_APPROVAL !== '1') {
      throw new InputError('Another admin must approve a scope you requested (or set SECSCAN_ALLOW_SELF_APPROVAL=1).');
    }
    run(
      'UPDATE scopes SET status = ?, decided_by = ?, decided_at = ? WHERE id = ? AND status = ?',
      decision,
      admin.id,
      new Date().toISOString(),
      scope.id,
      from,
    );
    audit(admin, `scope_${decision}`, scope.value, `consent ${scope.consent_ref}`);
    if (decision === 'revoked') {
      // Stop work already under way; checks between steps would catch it, but a
      // long-running external tool would not.
      for (const s of all<{ id: number }>(`SELECT id FROM scans WHERE scope_id = ? AND status IN ('queued','running')`, scope.id)) {
        cancelScan(s.id);
      }
    }
    refresh();
  });
}

// ---------------------------------------------------------------- scans

export async function startScan(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser('tester');
  let scanId = 0;
  const state = await handle(async () => {
    const scope = getScope(id(fd, 'scope_id'));
    const profile = oneOf(fd, 'profile', ['recon', 'baseline', 'active'] as const satisfies readonly Profile[]);
    const problem = scopeProblem(scope, profile);
    if (problem) throw new InputError(`Cannot scan: ${problem}`);
    const target = parseTarget(text(fd, 'target_url', { max: 2000 }), scope!);
    if ('error' in target) throw new InputError(target.error);
    scanId = run(
      'INSERT INTO scans (project_id, scope_id, target_url, profile, requested_by) VALUES (?, ?, ?, ?, ?)',
      scope!.project_id,
      scope!.id,
      target.url.href,
      profile,
      user.id,
    );
    audit(user, 'scan_started', target.url.href, `Scan #${scanId}, ${profile} profile, scope ${scope!.value}`);
    enqueueScan(scanId);
  });
  if (state) return state;
  refresh();
  redirect(`/scans/${scanId}`);
}

export async function stopScan(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser('tester');
  return handle(async () => {
    const scan = getScan(id(fd));
    if (!scan) throw new InputError('Scan not found.');
    if (!cancelScan(scan.id)) throw new InputError('This scan is not running.');
    audit(user, 'scan_stop_requested', scan.target_url, `Scan #${scan.id}`);
    refresh();
  });
}

export async function triageResult(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser('tester');
  return handle(async () => {
    const resultId = id(fd);
    const status = oneOf(fd, 'status', ['finding', 'false_positive'] as const);
    const note = text(fd, 'note', { max: 1000, required: status === 'false_positive' });
    const row = get<{ title: string; scan_id: number; status: string }>('SELECT title, scan_id, status FROM results WHERE id = ?', resultId);
    if (!row || (row.status !== 'finding' && row.status !== 'false_positive')) throw new InputError('Only findings can be triaged.');
    run('UPDATE results SET status = ?, triage_note = ?, triaged_by = ? WHERE id = ?', status, note || null, user.id, resultId);
    audit(user, status === 'false_positive' ? 'finding_false_positive' : 'finding_reopened', row.title, `Scan #${row.scan_id}${note ? `: ${note}` : ''}`);
    refresh();
  });
}

export async function recordManualResult(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser('tester');
  return handle(async () => {
    const scan = getScan(id(fd, 'scan_id'));
    if (!scan) throw new InputError('Scan not found.');
    const scenario = getScenario(text(fd, 'scenario_code', { max: 10 }));
    if (!scenario) throw new InputError('Unknown scenario.');
    const status = oneOf(fd, 'status', ['finding', 'pass'] as const);
    const severity: Severity = status === 'pass' ? 'info' : oneOf(fd, 'severity', SEVERITIES);
    const title = text(fd, 'title', { max: 300, required: false }) || scenario.title;
    const evidence = text(fd, 'evidence', { max: 10_000, required: status === 'finding' });
    run(
      `INSERT INTO results (scan_id, scenario_code, title, status, severity, confidence, source, evidence, triaged_by)
       VALUES (?, ?, ?, ?, ?, 'certain', 'manual', ?, ?)`,
      scan.id,
      scenario.code,
      title,
      status,
      severity,
      evidence || null,
      user.id,
    );
    audit(user, 'manual_result_recorded', `${scenario.code} ${title}`, `Scan #${scan.id}: ${status}${status === 'finding' ? ` (${severity})` : ''}`);
    refresh();
    return { ok: 'Result recorded.' };
  });
}
