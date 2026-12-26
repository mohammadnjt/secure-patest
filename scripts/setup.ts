// Installs everything SecScan can use: npm packages, nmap, testssl.sh, nuclei
// with its templates, and a browser for PDF reports. Safe to run again.
// Usage: npm run setup
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { findBrowser } from '../lib/pdf.ts';
import { LOCAL_TOOLS, NUCLEI_TEMPLATES, TOOLS, findBinary } from '../lib/scanner/tools.ts';

const tool = (id: string) => findBinary(TOOLS.find((t) => t.id === id)!.binaries);

function run(cmd: string, args: string[]): boolean {
  console.log(`\n$ ${cmd} ${args.join(' ')}`);
  return spawnSync(cmd, args, { stdio: 'inherit' }).status === 0;
}

type Manager = { bin: string; before?: string[]; install: string[]; sudo: boolean; names: Record<'nmap' | 'testssl' | 'browser', string | null> };

// The package manager still asks before it installs anything.
const MANAGERS: Manager[] = [
  { bin: 'pacman', install: ['-S', '--needed'], sudo: true, names: { nmap: 'nmap', testssl: 'testssl.sh', browser: 'chromium' } },
  { bin: 'apt-get', before: ['update'], install: ['install'], sudo: true, names: { nmap: 'nmap', testssl: 'testssl.sh', browser: 'chromium' } },
  { bin: 'dnf', install: ['install'], sudo: true, names: { nmap: 'nmap', testssl: 'testssl', browser: 'chromium' } },
  { bin: 'brew', install: ['install'], sudo: false, names: { nmap: 'nmap', testssl: 'testssl', browser: null } },
];

function installPackages(): void {
  const missing = [
    ...(['nmap', 'testssl'] as const).filter((id) => !tool(id)),
    ...(findBrowser() ? [] : (['browser'] as const)),
  ];
  if (!missing.length) return;
  const manager = MANAGERS.find((m) => findBinary([m.bin]));
  if (!manager) return console.log(`\nNo supported package manager found. Install these yourself: ${missing.join(', ')}`);
  const packages = missing.map((m) => manager.names[m]).filter((n) => n !== null);
  if (!packages.length) return;
  const call = (args: string[]) =>
    manager.sudo && process.getuid?.() !== 0 ? run('sudo', [manager.bin, ...args]) : run(manager.bin, args);
  if (manager.before) call(manager.before);
  call([...manager.install, ...packages]);
}

async function download(url: string): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(300_000) });
  if (!res.ok) throw new Error(`${url} answered HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

async function latestVersion(repo: string): Promise<string> {
  const res = await fetch(`${repo}/releases/latest`, { signal: AbortSignal.timeout(30_000) });
  const version = /\/tag\/v(\d+\.\d+\.\d+)$/.exec(res.url)?.[1];
  if (!version) throw new Error(`could not find the latest release of ${repo}`);
  return version;
}

/** Unpacks a zip in a temporary folder on the same disk, then hands it to `use`. */
function unpack(zip: Buffer, use: (dir: string) => void): void {
  const bin = findBinary(['unzip']) ?? findBinary(['bsdtar']);
  if (!bin) throw new Error('unzip is needed to unpack it');
  mkdirSync(LOCAL_TOOLS, { recursive: true });
  const dir = mkdtempSync(path.join(LOCAL_TOOLS, 'tmp-'));
  try {
    const file = path.join(dir, 'download.zip');
    writeFileSync(file, zip);
    const args = path.basename(bin) === 'unzip' ? ['-q', file, '-d', dir] : ['-xf', file, '-C', dir];
    if (spawnSync(bin, args, { stdio: 'inherit' }).status !== 0) throw new Error('could not unpack it');
    use(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Official release, checked against its published SHA-256, into .tools/ in this project. */
async function installNuclei(): Promise<void> {
  const os = { linux: 'linux', darwin: 'macOS' }[process.platform as string];
  let arch = { x64: 'amd64', arm64: 'arm64' }[process.arch as string];
  // The amd64 build crashes on older processors without PCLMULQDQ; the 32-bit build runs there.
  if (os === 'linux' && arch === 'amd64' && !/\bpclmulqdq\b/.test(readFileSync('/proc/cpuinfo', 'utf8'))) arch = '386';
  if (!os || !arch) throw new Error(`no automatic install for ${process.platform} ${process.arch}`);
  const repo = 'https://github.com/projectdiscovery/nuclei';
  const version = await latestVersion(repo);
  const name = `nuclei_${version}_${os}_${arch}.zip`;
  console.log(`\nDownloading ${name}`);
  const base = `${repo}/releases/download/v${version}`;
  const [zip, sums] = await Promise.all([download(`${base}/${name}`), download(`${base}/nuclei_${version}_checksums.txt`)]);
  const expected = sums.toString().split('\n').map((l) => l.trim().split(/\s+/)).find(([, file]) => file === name)?.[0];
  if (!expected || createHash('sha256').update(zip).digest('hex') !== expected) throw new Error('checksum mismatch; nothing was installed');

  unpack(zip, (dir) => {
    chmodSync(path.join(dir, 'nuclei'), 0o755);
    renameSync(path.join(dir, 'nuclei'), path.join(LOCAL_TOOLS, 'nuclei'));
  });
  console.log(`nuclei ${version} installed in ${LOCAL_TOOLS}`);
}

/** nuclei's own installer gives up after 30 seconds and still reports success, so fetch them here. */
async function installTemplates(): Promise<void> {
  const repo = 'https://github.com/projectdiscovery/nuclei-templates';
  const version = await latestVersion(repo);
  const marker = path.join(NUCLEI_TEMPLATES, `.secscan-v${version}`);
  if (existsSync(marker)) return console.log(`\nnuclei templates ${version} are up to date`);
  console.log(`\nDownloading nuclei templates ${version}`);
  unpack(await download(`${repo}/archive/refs/tags/v${version}.zip`), (dir) => {
    const fresh = path.join(dir, `nuclei-templates-${version}`);
    writeFileSync(path.join(fresh, path.basename(marker)), '');
    rmSync(NUCLEI_TEMPLATES, { recursive: true, force: true });
    renameSync(fresh, NUCLEI_TEMPLATES);
  });
}

run('npm', ['install']);
installPackages();
try {
  if (!tool('nuclei')) await installNuclei();
  await installTemplates();
} catch (e) {
  console.error(`nuclei setup failed: ${e instanceof Error ? e.message : e}`);
}

console.log('\nResult');
const found = [...TOOLS.map((t) => [t.name, findBinary(t.binaries)]), ['nuclei templates', existsSync(NUCLEI_TEMPLATES) ? NUCLEI_TEMPLATES : null], ['PDF browser', findBrowser()]] as Array<[string, string | null]>;
for (const [name, bin] of found) console.log(`  ${bin ? '✓' : '✗'} ${name.padEnd(16)} ${bin ?? 'missing'}`);
const complete = found.every(([, bin]) => bin);
console.log(complete ? '\nReady. Next: npm run build' : '\nSecScan works without the missing items; their checks are listed as not tested.');
process.exitCode = complete ? 0 : 1;
