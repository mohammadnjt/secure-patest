// Wrappers for external scanners. They run only when installed (found on PATH),
// are spawned without a shell, get the already-validated address where the tool
// supports it, and are rate limited and time boxed.
import { spawn } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { isIP } from 'node:net';
import type { Severity } from '../scenarios.ts';
import type { CheckResult, Profile } from './checks.ts';

export type ToolCtx = {
  target: URL;
  /** Validated address the target host is pinned to. */
  address: string;
  profile: Profile;
  signal: AbortSignal;
  log: (line: string) => void;
};

export type Tool = {
  id: 'nuclei' | 'nmap' | 'testssl';
  name: string;
  scenario: string;
  binaries: string[];
  profiles: Profile[];
  run: (bin: string, ctx: ToolCtx) => Promise<CheckResult[]>;
};

export function findBinary(names: string[]): string | null {
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    if (!dir) continue;
    for (const name of names) {
      const file = path.join(dir, name);
      try {
        accessSync(file, constants.X_OK);
        return file;
      } catch {
        /* not here */
      }
    }
  }
  return null;
}

type ProcResult = { code: number | null; stdout: string; stderr: string };

export function runProcess(bin: string, args: string[], signal: AbortSignal, timeoutMs: number): Promise<ProcResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      signal,
      timeout: timeoutMs,
      killSignal: 'SIGTERM',
    });
    const limit = 32 * 1024 * 1024;
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d: Buffer) => {
      if (stdout.length < limit) stdout += d.toString('utf8');
    });
    child.stderr.on('data', (d: Buffer) => {
      stderr = (stderr + d.toString('utf8')).slice(-8000);
    });
    child.on('error', reject);
    child.on('close', (code, sig) => {
      if (signal.aborted) return reject(signal.reason);
      if (sig) return reject(new Error(`${path.basename(bin)} stopped by ${sig} (time limit ${Math.round(timeoutMs / 60000)} min)`));
      resolve({ code, stdout, stderr });
    });
  });
}

const clip = (s: unknown, n = 6000) => (typeof s === 'string' ? (s.length > n ? `${s.slice(0, n)}\n[…truncated]` : s) : undefined);

function toSeverity(raw: unknown): Severity {
  const s = String(raw ?? '').toLowerCase();
  return s === 'critical' || s === 'high' || s === 'medium' || s === 'low' ? s : 'info';
}

// ---------------------------------------------------------------- nuclei

type NucleiHit = {
  'template-id'?: string;
  'matched-at'?: string;
  'extracted-results'?: string[];
  request?: string;
  response?: string;
  info?: { name?: string; severity?: string; description?: string; reference?: string[] | string; classification?: { 'cve-id'?: string[] | null } };
};

export function parseNuclei(jsonl: string): CheckResult[] {
  const seen = new Set<string>();
  const out: CheckResult[] = [];
  for (const line of jsonl.split('\n')) {
    if (!line.trim().startsWith('{')) continue;
    let hit: NucleiHit;
    try {
      hit = JSON.parse(line);
    } catch {
      continue;
    }
    const key = `${hit['template-id']}|${hit['matched-at']}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const cves = hit.info?.classification?.['cve-id']?.filter(Boolean) ?? [];
    const refs = Array.isArray(hit.info?.reference) ? hit.info!.reference : hit.info?.reference ? [hit.info.reference] : [];
    out.push({
      scenario: 'SCN-016',
      title: `${hit.info?.name ?? hit['template-id']}${cves.length ? ` (${cves.join(', ').toUpperCase()})` : ''}`,
      status: 'finding',
      severity: toSeverity(hit.info?.severity),
      confidence: 'firm',
      evidence: [
        `Template: ${hit['template-id']}`,
        `Matched at: ${hit['matched-at']}`,
        hit.info?.description?.trim(),
        hit['extracted-results']?.length ? `Extracted: ${hit['extracted-results'].slice(0, 10).join(', ')}` : '',
        refs.length ? `References:\n${refs.slice(0, 5).join('\n')}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      request: clip(hit.request),
      response: clip(hit.response),
    });
  }
  return out;
}

const nuclei: Tool = {
  id: 'nuclei',
  name: 'nuclei',
  scenario: 'SCN-016',
  binaries: ['nuclei'],
  profiles: ['baseline', 'active'],
  async run(bin, ctx) {
    const scope =
      ctx.profile === 'active'
        ? ['-etags', 'dos,fuzz,brute-force,bruteforce']
        : ['-tags', 'exposure,misconfig,tech,takeover,ssl', '-etags', 'dos,fuzz,intrusive,brute-force,bruteforce'];
    const args = [
      '-u', ctx.target.href,
      ...scope,
      '-jsonl', '-silent', '-nc',
      '-duc', // no update check
      '-ni', // no interactsh: never send target data to third-party OOB servers
      '-rl', '10', '-c', '5', '-timeout', '10', '-retries', '0',
    ];
    const res = await runProcess(bin, args, ctx.signal, 45 * 60_000);
    const hits = parseNuclei(res.stdout);
    if (res.code !== 0 && hits.length === 0) {
      return [{ scenario: 'SCN-016', title: 'nuclei failed', status: 'error', severity: 'info', confidence: 'firm', evidence: res.stderr.trim().slice(-2000) || `exit code ${res.code}` }];
    }
    if (hits.length) return hits;
    return [{ scenario: 'SCN-016', title: 'nuclei found no matches', status: 'pass', severity: 'info', confidence: 'firm', evidence: `nuclei ${args.slice(2, 6).join(' ')}` }];
  },
};

// ---------------------------------------------------------------- nmap

const RISKY_PORTS: Record<number, [string, Severity]> = {
  21: ['FTP', 'medium'],
  23: ['Telnet', 'high'],
  135: ['MS RPC', 'medium'],
  139: ['NetBIOS', 'high'],
  445: ['SMB', 'high'],
  1433: ['SQL Server', 'high'],
  1521: ['Oracle DB', 'high'],
  2375: ['Docker API (unencrypted)', 'critical'],
  3306: ['MySQL', 'high'],
  3389: ['RDP', 'medium'],
  5432: ['PostgreSQL', 'high'],
  5601: ['Kibana', 'medium'],
  5900: ['VNC', 'high'],
  6379: ['Redis', 'high'],
  9200: ['Elasticsearch', 'high'],
  11211: ['Memcached', 'high'],
  27017: ['MongoDB', 'high'],
};

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];

export function parseNmapXml(xml: string, host: string): CheckResult[] {
  const out: CheckResult[] = [];
  for (const m of xml.matchAll(/<port protocol="(\w+)" portid="(\d+)">([\s\S]*?)<\/port>/g)) {
    const [, proto, portStr, inner] = m;
    if (attr(inner.match(/<state [^>]*>/)?.[0] ?? '', 'state') !== 'open') continue;
    const svcTag = inner.match(/<service [^>]*>/)?.[0] ?? '';
    const service = [attr(svcTag, 'name'), attr(svcTag, 'product'), attr(svcTag, 'version')].filter(Boolean).join(' ');
    const port = Number(portStr);
    const risky = RISKY_PORTS[port];
    out.push({
      scenario: 'SCN-017',
      title: risky ? `${risky[0]} exposed on ${port}/${proto}` : `Open port ${port}/${proto}${service ? ` (${service})` : ''}`,
      status: 'finding',
      severity: risky ? risky[1] : 'info',
      confidence: 'certain',
      evidence: `${host} ${port}/${proto} open${service ? `: ${service}` : ''}${risky ? `\n${risky[0]} should not be reachable from the internet; restrict it by firewall.` : ''}`,
    });
  }
  return out;
}

const nmap: Tool = {
  id: 'nmap',
  name: 'nmap',
  scenario: 'SCN-017',
  binaries: ['nmap'],
  profiles: ['baseline', 'active'],
  async run(bin, ctx) {
    // Scan the validated address, not the name, so nmap cannot resolve somewhere else.
    const args = [
      ...(isIP(ctx.address) === 6 ? ['-6'] : []),
      '-Pn', '-sT', '-sV', '--version-light',
      '--top-ports', ctx.profile === 'active' ? '1000' : '100',
      '-T3', '--max-retries', '1', '--host-timeout', '15m',
      '-oX', '-',
      ctx.address,
    ];
    const res = await runProcess(bin, args, ctx.signal, 20 * 60_000);
    if (res.code !== 0) throw new Error(res.stderr.trim().slice(-1000) || `nmap exited with ${res.code}`);
    const ports = parseNmapXml(res.stdout, ctx.address);
    return ports.length
      ? ports
      : [{ scenario: 'SCN-017', title: 'No open ports among those scanned', status: 'pass', severity: 'info', confidence: 'firm', evidence: `nmap ${args.join(' ')}` }];
  },
};

// ---------------------------------------------------------------- testssl.sh

type TestsslEntry = { id?: string; severity?: string; finding?: string; cve?: string };

export function parseTestssl(entries: TestsslEntry[]): CheckResult[] {
  const map: Record<string, Severity> = { LOW: 'low', MEDIUM: 'medium', HIGH: 'high', CRITICAL: 'critical' };
  return entries
    .filter((e) => e.severity && map[e.severity])
    .map((e) => ({
      scenario: 'SCN-050',
      title: `${e.id}: ${(e.finding ?? '').slice(0, 120)}`,
      status: 'finding' as const,
      severity: map[e.severity!],
      confidence: 'firm' as const,
      evidence: `${e.finding ?? ''}${e.cve ? `\n${e.cve}` : ''}`,
    }));
}

const testssl: Tool = {
  id: 'testssl',
  name: 'testssl.sh',
  scenario: 'SCN-050',
  binaries: ['testssl.sh', 'testssl'],
  profiles: ['baseline', 'active'],
  async run(bin, ctx) {
    if (ctx.target.protocol !== 'https:') return [];
    const dir = await mkdtemp(path.join(tmpdir(), 'secscan-'));
    const file = path.join(dir, 'out.json');
    try {
      const host = ctx.target.hostname.replace(/^\[|\]$/g, '');
      const port = ctx.target.port || '443';
      const args = [
        '--quiet', '--color', '0', '--warnings', 'off', '--severity', 'LOW',
        '--jsonfile', file,
        '--ip', ctx.address,
        '-p', '-S', '-U',
        `${host}:${port}`,
      ];
      const res = await runProcess(bin, args, ctx.signal, 20 * 60_000);
      let entries: TestsslEntry[];
      try {
        entries = JSON.parse(await readFile(file, 'utf8'));
      } catch {
        throw new Error(res.stderr.trim().slice(-1000) || `testssl.sh exited with ${res.code} and wrote no report`);
      }
      const issues = parseTestssl(entries);
      return issues.length
        ? issues
        : [{ scenario: 'SCN-050', title: 'testssl.sh found no issues rated LOW or above', status: 'pass', severity: 'info', confidence: 'firm', evidence: `${entries.length} tests ran.` }];
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
};

export const TOOLS: Tool[] = [nmap, testssl, nuclei];
