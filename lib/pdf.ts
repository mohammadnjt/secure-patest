// Prints the report with a locally installed Chrome or Chromium. The page has no
// scripts, and the browser is started offline with its sandbox on.
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Brand } from './report.ts';
import { findBinary, runProcess } from './scanner/tools.ts';

export function findBrowser(): string | null {
  return findBinary(['google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser']);
}

let queue: Promise<unknown> = Promise.resolve();

/** One browser at a time, so a burst of downloads cannot exhaust the server. */
export function htmlToPdf(browser: string, html: string): Promise<Buffer> {
  const job = queue.then(() => print(browser, html));
  queue = job.catch(() => {});
  return job;
}

async function print(browser: string, html: string): Promise<Buffer> {
  const dir = await mkdtemp(path.join(tmpdir(), 'secscan-pdf-')); // readable by this user only
  try {
    const source = path.join(dir, 'report.html');
    const output = path.join(dir, 'report.pdf');
    await writeFile(source, html, { mode: 0o600 });
    const { code, stderr } = await runProcess(browser, [
      '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
      '--disable-extensions', '--disable-background-networking', '--disable-sync',
      '--host-resolver-rules=MAP * ~NOTFOUND',
      `--user-data-dir=${path.join(dir, 'profile')}`,
      '--no-pdf-header-footer', `--print-to-pdf=${output}`, pathToFileURL(source).href,
    ], new AbortController().signal, 60_000);
    const pdf = await readFile(output).catch(() => null);
    if (!pdf?.length) throw new Error(`The browser made no PDF (exit code ${code}): ${stderr.trim().slice(-400)}`);
    return pdf;
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

const LOGO_TYPES: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml' };

/** Branding comes from the environment. A bad logo is logged and left out. */
export function reportBrand(): Brand {
  const company = process.env.SECSCAN_REPORT_COMPANY?.trim() || undefined;
  const file = process.env.SECSCAN_REPORT_LOGO;
  if (!file) return { company };
  try {
    const type = LOGO_TYPES[path.extname(file).toLowerCase()];
    if (!type) throw new Error('use a PNG, JPEG or SVG file');
    if (statSync(/*turbopackIgnore: true*/ file).size > 1024 * 1024) throw new Error('the file is larger than 1 MB');
    return { company, logo: `data:${type};base64,${readFileSync(/*turbopackIgnore: true*/ file).toString('base64')}` };
  } catch (e) {
    console.error(`SECSCAN_REPORT_LOGO ignored: ${e instanceof Error ? e.message : e}`);
    return { company };
  }
}
