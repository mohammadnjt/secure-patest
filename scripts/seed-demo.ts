// Creates test accounts in a separate demo database, never in the real one.
// Usage: npm run seed:demo
import { randomBytes } from 'node:crypto';

process.env.SECSCAN_DB = './data/demo.db';
const { dbPath, get, run } = await import('../lib/db.ts');
const { hashPassword } = await import('../lib/password.ts');

if (get('SELECT 1 FROM users')) {
  console.error(`${dbPath()} already has users. Delete data/demo.db* to start over.`);
  process.exit(1);
}

// Random on every run, so no known password ships with the project.
const password = randomBytes(12).toString('base64url');
const hash = await hashPassword(password);
for (const role of ['admin', 'tester', 'viewer']) run('INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)', role, hash, role);

console.log(`Created admin, tester and viewer in ${dbPath()}
Password for all three: ${password}

Start the app with:
  SECSCAN_DB=./data/demo.db npm start`);
