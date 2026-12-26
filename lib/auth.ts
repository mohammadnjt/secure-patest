import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { get, run } from './db.ts';

export type Role = 'viewer' | 'tester' | 'admin';
export type User = { id: number; username: string; role: Role };

const ROLE_RANK: Record<Role, number> = { viewer: 1, tester: 2, admin: 3 };
const COOKIE = 'secscan_session';
const SESSION_HOURS = 12;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export function hasRole(user: User, min: Role): boolean {
  return ROLE_RANK[user.role] >= ROLE_RANK[min];
}

export async function createSession(userId: number): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_HOURS * 3600_000);
  run(
    'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
    hashToken(token),
    userId,
    expires.toISOString(),
  );
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production' && process.env.SECSCAN_INSECURE_COOKIES !== '1',
    path: '/',
    expires,
  });
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) run('DELETE FROM sessions WHERE token_hash = ?', hashToken(token));
  jar.delete(COOKIE);
}

/** The signed-in user, or null. Checked against the database on every request. */
export const getUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const row = get<User>(
    `SELECT u.id, u.username, u.role FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND u.disabled = 0`,
    hashToken(token),
    new Date().toISOString(),
  );
  return row ?? null;
});

/**
 * Every page, route handler and server action calls this itself; layouts are not
 * re-run on client navigation, so they cannot be the only gate.
 */
export async function requireUser(min: Role = 'viewer'): Promise<User> {
  const user = await getUser();
  if (!user) redirect('/login');
  // Not found rather than forbidden: pages a role cannot use do not exist for it.
  if (!hasRole(user, min)) notFound();
  return user;
}
