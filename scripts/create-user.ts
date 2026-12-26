// Create a user, or reset a password, from the server's shell:
//   npm run user:create -- --admin alice
//   npm run user:create -- --tester bob
//   npm run user:create -- --reset alice
// The password is read from the terminal without echo (or from stdin when piped).
import { createInterface } from 'node:readline';
import { get, run, dbPath } from '../lib/db.ts';
import { MIN_PASSWORD_LENGTH, hashPassword } from '../lib/password.ts';

const args = process.argv.slice(2);
const role = args.includes('--admin') ? 'admin' : args.includes('--viewer') ? 'viewer' : 'tester';
const reset = args.includes('--reset');
const username = args.find((a) => !a.startsWith('--'))?.toLowerCase();

if (!username || !/^[a-z0-9._-]{3,32}$/.test(username)) {
  console.error('Usage: npm run user:create -- [--admin|--tester|--viewer|--reset] <username>');
  console.error('Username: 3-32 characters, letters, digits, . _ -');
  process.exit(1);
}

function readHidden(prompt: string): Promise<string> {
  if (!process.stdin.isTTY) {
    const rl = createInterface({ input: process.stdin });
    return new Promise((resolve) => rl.once('line', (line) => (rl.close(), resolve(line))));
  }
  return new Promise((resolve) => {
    process.stdout.write(prompt);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    let value = '';
    const onData = (buf: Buffer) => {
      for (const ch of buf.toString('utf8')) {
        if (ch === '\r' || ch === '\n') {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.off('data', onData);
          process.stdout.write('\n');
          return resolve(value);
        }
        if (ch === '\u0003') process.exit(130);
        if (ch === '\u007f') value = value.slice(0, -1);
        else value += ch;
      }
    };
    process.stdin.on('data', onData);
  });
}

const existing = get<{ id: number }>('SELECT id FROM users WHERE username = ?', username);
if (existing && !reset) {
  console.error(`User ${username} exists. Use --reset to set a new password.`);
  process.exit(1);
}
if (!existing && reset) {
  console.error(`No user named ${username}.`);
  process.exit(1);
}

const password = await readHidden(`Password for ${username} (min ${MIN_PASSWORD_LENGTH} chars): `);
if (password.length < MIN_PASSWORD_LENGTH) {
  console.error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  process.exit(1);
}
if (process.stdin.isTTY && (await readHidden('Repeat password: ')) !== password) {
  console.error('Passwords do not match.');
  process.exit(1);
}

const hash = await hashPassword(password);
if (existing) {
  run('UPDATE users SET password_hash = ?, disabled = 0 WHERE id = ?', hash, existing.id);
  run('DELETE FROM sessions WHERE user_id = ?', existing.id);
  run(`INSERT INTO audit_log (username, action, target) VALUES ('cli', 'password_reset', ?)`, username);
  console.log(`Password reset for ${username}; their sessions were signed out.`);
} else {
  run('INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)', username, hash, role);
  run(`INSERT INTO audit_log (username, action, target, detail) VALUES ('cli', 'user_created', ?, ?)`, username, `role ${role}`);
  console.log(`Created ${role} ${username} in ${dbPath()}`);
}
