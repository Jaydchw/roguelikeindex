import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { db } from '@/lib/db';
import { users } from '@/lib/schema';
import { eq } from 'drizzle-orm';
import { cache } from 'react';

export interface SessionUser {
  id: string;
  email: string;
  name: string;
}

const readTokenPayload = cache(async () => {
  const cookieStore = await cookies();
  const token = cookieStore.get('token')?.value;
  if (!token) return null;

  const payload = await verifyToken(token);
  if (!payload || typeof payload.email !== 'string') return null;
  return payload;
});

/**
 * The signed-in user, re-checked against the database. Use this for anything
 * that writes, so deleted or renamed accounts are caught immediately.
 */
export const getCurrentUser = cache(async () => {
  const payload = await readTokenPayload();
  if (!payload) return null;

  const user = await db.select({
    id: users.id,
    email: users.email,
    name: users.username
  }).from(users).where(eq(users.email, payload.email as string)).get();

  return user;
});

/**
 * The signed-in user as recorded in the (signed) session token, without a
 * database round trip. Use this on read-only endpoints, where the worst case
 * of a stale token is showing nothing for an account that no longer exists.
 * Tokens issued before the username was added to the token fall back to the
 * database lookup.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null | undefined> => {
  const payload = await readTokenPayload();
  if (!payload) return null;

  if (typeof payload.id === 'string' && typeof payload.name === 'string') {
    return { id: payload.id, email: payload.email as string, name: payload.name };
  }

  return getCurrentUser();
});
