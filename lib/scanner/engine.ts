// Runs scans in this server process: a small queue, one AbortController per scan,
// and the consent gate re-checked before the scan starts and between checks.
import { randomUUID } from 'node:crypto';
import { get, run } from '../db.ts';
import { audit, getScope, scopeProblem, type Profile } from '../data.ts';
import { CHECKS, extractScripts, type CheckResult, type Ctx, type Script } from './checks.ts';
import { createHttp, describeError, type HttpResponse } from './http.ts';
import { hostInScope, parseTarget, urlHost } from './scope.ts';
import { TOOLS, findBinary } from './tools.ts';

const MAX_PARALLEL = 2;
const USER_AGENT = 'SecScan/0.2 (authorized security assessment)';

type State = { queue: number[]; running: Map<number, AbortController> };
const g = globalThis as typeof globalThis & { __secscanEngine?: State };
const state: State = (g.__secscanEngine ??= { queue: [], running: new Map() });

export function enqueueScan(id: number): void {
  state.queue.push(id);
  pump();
}

/** Returns false if the scan is neither queued nor running in this process. */
export function cancelScan(id: number): boolean {
  const i = state.queue.indexOf(id);
  if (i >= 0) {
    state.queue.splice(i, 1);
    finish(id, 'cancelled', null);
    appendLog(id, 'Cancelled before start');
    return true;
  }
  const ac = state.running.get(id);
  if (!ac) return false;
  ac.abort();
  return true;
}

function pump() {
  while (state.running.size < MAX_PARALLEL && state.queue.length) {
    const id = state.queue.shift()!;
    const ac = new AbortController();
    state.running.set(id, ac);
    execute(id, ac.signal)
      .catch((err) => console.error(`scan ${id} crashed`, err))
      .finally(() => {
        state.running.delete(id);
        pump();
      });
  }
}

function appendLog(id: number, line: string) {
  run('UPDATE scans SET log = log || ? WHERE id = ?', `${new Date().toISOString().slice(11, 19)}  ${line}\n`, id);
}

function finish(id: number, status: 'completed' | 'failed' | 'cancelled', error: string | null) {
  run('UPDATE scans SET status = ?, error = ?, finished_at = ? WHERE id = ?', status, error, new Date().toISOString(), id);
}

const MAX_FIELD = 12_000;
const cut = (s: string | undefined) => (s && s.length > MAX_FIELD ? `${s.slice(0, MAX_FIELD)}\n[…truncated]` : s ?? null);

function save(scanId: number, source: string, results: CheckResult[]) {
  for (const r of results) {
    run(
      `INSERT INTO results (scan_id, scenario_code, title, status, severity, confidence, source, evidence, request, response)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      scanId,
      r.scenario,
      r.title.slice(0, 300),
      r.status,
      r.severity,
      r.confidence,
      source,
      cut(r.evidence),
      cut(r.request),
      cut(r.response),
    );
  }
}

/** Similar status and body length: how we recognise a site's own "not found" page. */
function similar(a: HttpResponse, b: HttpResponse) {
  return a.status === b.status && Math.abs(a.body.length - b.body.length) <= Math.max(100, b.body.length * 0.05);
}

type ScanRow = { id: number; scope_id: number; target_url: string; profile: Profile; status: string; requested_by: number };

async function execute(id: number, signal: AbortSignal) {
  const scan = get<ScanRow>('SELECT id, scope_id, target_url, profile, status, requested_by FROM scans WHERE id = ?', id);
  if (!scan || scan.status !== 'queued') return;
  run(`UPDATE scans SET status = 'running', started_at = ? WHERE id = ?`, new Date().toISOString(), id);
  const log = (line: string) => appendLog(id, line);

  // Consent gate, checked again now that the scan actually starts.
  const gate = () => {
    const scope = getScope(scan.scope_id);
    const problem = scopeProblem(scope, scan.profile);
    if (problem) throw new Error(`Consent gate: ${problem}`);
    return scope!;
  };

  let requests = () => 0;
  try {
    const scope = gate();
    const parsed = parseTarget(scan.target_url, scope);
    if ('error' in parsed) throw new Error(parsed.error);
    const target = parsed.url;
    const inScope = (u: URL) => (u.protocol === 'http:' || u.protocol === 'https:') && hostInScope(urlHost(u), scope);
    const http = createHttp({
      inScope,
      allowPrivate: process.env.SECSCAN_ALLOW_PRIVATE_TARGETS === '1',
      signal,
      requestsPerSecond: 5,
      maxRequests: 500,
      userAgent: USER_AGENT,
    });
    requests = http.requestCount;

    log(`Profile ${scan.profile}, scope ${scope.value} (${scope.consent_ref})`);
    const address = await http.resolve(urlHost(target));
    log(`${urlHost(target)} → ${address}`);

    let home: HttpResponse;
    try {
      home = await http.request(target, { follow: 5 });
    } catch (err) {
      if (signal.aborted) throw err;
      throw new Error(`Target unreachable: ${describeError(err)}`);
    }
    log(`Landing page: HTTP ${home.status} ${home.url}${home.chain.length > 1 ? ` (after ${home.chain.length - 1} redirect(s))` : ''}`);

    const notFound = await http.request(new URL(`/secscan-${randomUUID()}`, home.url), { follow: 2 }).catch(() => null);
    let scripts: Promise<Script[]> | undefined;
    const ctx: Ctx = {
      target,
      home,
      http,
      address,
      inScope,
      isNotFound: (res) =>
        res.status === 404 ||
        res.status === 410 ||
        (notFound !== null && similar(res, notFound)) ||
        (res.chain.length > 1 && res.url === home.url),
      scripts: () =>
        (scripts ??= (async () => {
          const urls = extractScripts(home.body, home.url).slice(0, 25);
          const out: Script[] = [];
          for (const url of urls) {
            const ok = inScope(new URL(url));
            let body: string | null = null;
            if (ok && out.filter((s) => s.body !== null).length < 15) {
              body = await http.request(url, { maxBody: 4 * 1024 * 1024 }).then((r) => (r.status === 200 ? r.body : null), () => null);
            }
            out.push({ url, inScope: ok, body });
          }
          return out;
        })()),
    };

    for (const check of CHECKS.filter((c) => c.profiles.includes(scan.profile))) {
      signal.throwIfAborted();
      gate();
      log(`Check: ${check.name}`);
      try {
        save(id, 'built-in', await check.run(ctx));
      } catch (err) {
        if (signal.aborted) throw err;
        log(`  failed: ${describeError(err)}`);
        save(id, 'built-in', [
          { scenario: check.scenarios[0], title: `Could not run: ${check.name}`, status: 'error', severity: 'info', confidence: 'firm', evidence: describeError(err) },
        ]);
      }
    }

    for (const tool of TOOLS.filter((t) => t.profiles.includes(scan.profile))) {
      signal.throwIfAborted();
      gate();
      const bin = findBinary(tool.binaries);
      if (!bin) {
        log(`${tool.name} is not installed; ${tool.scenario} is left for manual testing`);
        continue;
      }
      log(`Tool: ${tool.name} (${bin})`);
      try {
        save(id, tool.id, await tool.run(bin, { target, address, profile: scan.profile, signal, log }));
      } catch (err) {
        if (signal.aborted) throw err;
        log(`  failed: ${describeError(err)}`);
        save(id, tool.id, [
          { scenario: tool.scenario, title: `${tool.name} failed`, status: 'error', severity: 'info', confidence: 'firm', evidence: describeError(err) },
        ]);
      }
    }

    finish(id, 'completed', null);
    log(`Completed. ${requests()} HTTP requests sent by built-in checks.`);
    audit(null, 'scan_completed', scan.target_url, `Scan #${id}`);
  } catch (err) {
    if (signal.aborted) {
      finish(id, 'cancelled', null);
      log(`Cancelled after ${requests()} requests`);
      audit(null, 'scan_cancelled', scan.target_url, `Scan #${id}`);
    } else {
      const message = describeError(err);
      finish(id, 'failed', message);
      log(`Failed: ${message}`);
      audit(null, 'scan_failed', scan.target_url, `Scan #${id}: ${message}`);
    }
  }
}
