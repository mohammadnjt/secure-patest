// Typed reads and the audit trail. Writes that need validation live in actions.ts.
import { all, get, run } from './db.ts';
import type { Severity } from './scenarios.ts';

export type ScopeKind = 'host' | 'wildcard' | 'ip' | 'cidr';
export type ScopeStatus = 'pending' | 'approved' | 'rejected' | 'revoked';
export type Profile = 'recon' | 'baseline' | 'active';
export type ScanStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
export type ResultStatus = 'pass' | 'finding' | 'error' | 'false_positive';
export type Confidence = 'tentative' | 'firm' | 'certain';

export type Project = {
  id: number;
  name: string;
  description: string | null;
  status: 'active' | 'archived';
  created_at: string;
  creator: string;
};

export type Scope = {
  id: number;
  project_id: number;
  kind: ScopeKind;
  value: string;
  allow_active: number;
  valid_from: string;
  valid_until: string;
  consent_ref: string;
  notes: string | null;
  status: ScopeStatus;
  requested_by: number;
  decided_at: string | null;
  created_at: string;
  requester: string;
  decider: string | null;
};

export type Scan = {
  id: number;
  project_id: number;
  scope_id: number;
  target_url: string;
  profile: Profile;
  status: ScanStatus;
  log: string;
  error: string | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
  project_name: string;
  requester: string;
  findings: number;
  worst: Severity | null;
};

export type Result = {
  id: number;
  scan_id: number;
  scenario_code: string;
  title: string;
  status: ResultStatus;
  severity: Severity;
  confidence: Confidence;
  source: string;
  evidence: string | null;
  request: string | null;
  response: string | null;
  triage_note: string | null;
  triager: string | null;
  created_at: string;
};

export type AuditEntry = {
  id: number;
  username: string;
  action: string;
  target: string | null;
  detail: string | null;
  created_at: string;
};

export type UserRow = { id: number; username: string; role: string; disabled: number; created_at: string };

export const PROFILES: Record<Profile, { label: string; description: string }> = {
  recon: {
    label: 'Recon',
    description: 'Reads the site as a browser would: headers, cookies, TLS, CORS, scripts, robots.txt. No probing.',
  },
  baseline: {
    label: 'Baseline',
    description:
      'Recon plus non-destructive probing: exposed files, admin panels, directory listing, open redirect, error leaks, HTTP methods, and nuclei (safe templates), nmap top 100 ports and testssl.sh when installed.',
  },
  active: {
    label: 'Active',
    description:
      'Baseline plus nuclei vulnerability templates (DoS templates excluded) and nmap top 1000 ports. Sends attack payloads, so the scope must explicitly allow active testing.',
  },
};

const SCAN_SELECT = `
  SELECT s.*, p.name AS project_name, u.username AS requester,
    (SELECT COUNT(*) FROM results r WHERE r.scan_id = s.id AND r.status = 'finding' AND r.severity != 'info') AS findings,
    (SELECT r.severity FROM results r WHERE r.scan_id = s.id AND r.status = 'finding'
      ORDER BY CASE r.severity WHEN 'critical' THEN 5 WHEN 'high' THEN 4 WHEN 'medium' THEN 3 WHEN 'low' THEN 2 ELSE 1 END DESC
      LIMIT 1) AS worst
  FROM scans s JOIN projects p ON p.id = s.project_id JOIN users u ON u.id = s.requested_by`;

const SCOPE_SELECT = `
  SELECT sc.*, ru.username AS requester, du.username AS decider
  FROM scopes sc JOIN users ru ON ru.id = sc.requested_by LEFT JOIN users du ON du.id = sc.decided_by`;

export const listProjects = () =>
  all<Project & { scans: number; findings: number }>(`
    SELECT p.*, u.username AS creator,
      (SELECT COUNT(*) FROM scans s WHERE s.project_id = p.id) AS scans,
      (SELECT COUNT(*) FROM results r JOIN scans s ON s.id = r.scan_id
        WHERE s.project_id = p.id AND r.status = 'finding' AND r.severity != 'info') AS findings
    FROM projects p JOIN users u ON u.id = p.created_by
    ORDER BY p.status, p.created_at DESC`);

export const getProject = (id: number) =>
  get<Project>('SELECT p.*, u.username AS creator FROM projects p JOIN users u ON u.id = p.created_by WHERE p.id = ?', id);

export const listScopes = (projectId: number) =>
  all<Scope>(`${SCOPE_SELECT} WHERE sc.project_id = ? ORDER BY sc.created_at DESC`, projectId);

export const getScope = (id: number) => get<Scope>(`${SCOPE_SELECT} WHERE sc.id = ?`, id);

/** Scopes a scan may use today: approved, inside their window, in an active project. */
export const listUsableScopes = () =>
  all<Scope & { project_name: string }>(
    `SELECT sc.*, p.name AS project_name, ru.username AS requester, du.username AS decider
     FROM scopes sc JOIN projects p ON p.id = sc.project_id
     JOIN users ru ON ru.id = sc.requested_by LEFT JOIN users du ON du.id = sc.decided_by
     WHERE sc.status = 'approved' AND p.status = 'active' AND sc.valid_from <= ? AND sc.valid_until >= ?
     ORDER BY p.name, sc.value`,
    today(),
    today(),
  );

export const listScans = (limit = 200) => all<Scan>(`${SCAN_SELECT} ORDER BY s.id DESC LIMIT ?`, limit);

export const listProjectScans = (projectId: number) =>
  all<Scan>(`${SCAN_SELECT} WHERE s.project_id = ? ORDER BY s.id DESC`, projectId);

export const getScan = (id: number) => get<Scan>(`${SCAN_SELECT} WHERE s.id = ?`, id);

export const listResults = (scanId: number) =>
  all<Result>(
    `SELECT r.*, u.username AS triager FROM results r LEFT JOIN users u ON u.id = r.triaged_by
     WHERE r.scan_id = ?
     ORDER BY CASE r.status WHEN 'finding' THEN 0 WHEN 'error' THEN 1 WHEN 'false_positive' THEN 2 ELSE 3 END,
       CASE r.severity WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 ELSE 4 END,
       r.scenario_code, r.id`,
    scanId,
  );

export const severityTotals = () =>
  all<{ severity: Severity; n: number }>(
    `SELECT severity, COUNT(*) AS n FROM results WHERE status = 'finding' GROUP BY severity`,
  );

export const listAudit = (limit = 300) =>
  all<AuditEntry>('SELECT * FROM audit_log ORDER BY id DESC LIMIT ?', limit);

export const listUsers = () =>
  all<UserRow>('SELECT id, username, role, disabled, created_at FROM users ORDER BY username');

export function audit(
  actor: { id: number; username: string } | null,
  action: string,
  target?: string | null,
  detail?: string | null,
): void {
  run(
    'INSERT INTO audit_log (user_id, username, action, target, detail) VALUES (?, ?, ?, ?, ?)',
    actor?.id ?? null,
    actor?.username ?? 'system',
    action,
    target ?? null,
    detail ?? null,
  );
}

/** Why a scan may not use this scope right now, or null if it may. */
export function scopeProblem(scope: Scope | undefined, profile: Profile): string | null {
  if (!scope) return 'scope not found.';
  if (scope.status !== 'approved') return `scope ${scope.value} is ${scope.status}.`;
  const d = today();
  if (d < scope.valid_from) return `scope ${scope.value} is not valid before ${scope.valid_from}.`;
  if (d > scope.valid_until) return `scope ${scope.value} expired on ${scope.valid_until}.`;
  if (profile === 'active' && !scope.allow_active) return `scope ${scope.value} does not allow active testing.`;
  if (getProject(scope.project_id)?.status !== 'active') return 'the project is archived.';
  return null;
}

/** Today's date (UTC) as YYYY-MM-DD, the format scope windows are stored in. */
export function today(): string {
  return new Date().toISOString().slice(0, 10);
}
