import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { users } from '@/lib/schema';
import { eq, ne, and } from 'drizzle-orm';
import { getCurrentUser } from '@/lib/get-user';
import { hashPassword, verifyPassword, signToken } from '@/lib/auth';
import { 
  sanitizeString, 
  isValidUsername, 
  isValidEmail, 
  isValidBio, 
  isValidPassword,
  hasProfanity 
} from '@/lib/validation';

export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const body = await req.json();
    
    const rawUsername = body.username ? sanitizeString(body.username) : undefined;
    const email = body.email ? sanitizeString(body.email) : undefined;
    const bio = body.bio !== undefined ? sanitizeString(body.bio) : undefined;
    const newPassword = body.newPassword;
    const currentPassword = body.currentPassword;

    const currentUserRecord = await db.select().from(users).where(eq(users.id, user.id)).get();
    if (!currentUserRecord) return NextResponse.json({ error: 'User not found' }, { status: 404 });

    const updates: Partial<typeof users.$inferInsert> = {};

    if (rawUsername && rawUsername !== user.name) {
      const username = rawUsername.toLowerCase();
      
      if (!isValidUsername(username)) {
        return NextResponse.json({ error: 'Username must be between 3 and 16 characters and contain only letters, numbers, and underscores' }, { status: 400 });
      }
      if (hasProfanity(username)) {
        return NextResponse.json({ error: 'Username contains inappropriate words' }, { status: 400 });
      }
      const taken = await db.select().from(users).where(and(eq(users.username, username), ne(users.id, user.id))).get();
      if (taken) return NextResponse.json({ error: 'Username taken' }, { status: 400 });
      updates.username = username;
    }

    if (email && email !== user.email) {
      if (!currentPassword || typeof currentPassword !== 'string') {
        return NextResponse.json({ error: 'Current password required' }, { status: 400 });
      }
      const valid = await verifyPassword(currentPassword, currentUserRecord.password);
      if (!valid) return NextResponse.json({ error: 'Invalid password' }, { status: 403 });

      if (!isValidEmail(email)) {
        return NextResponse.json({ error: 'Invalid email' }, { status: 400 });
      }
      const taken = await db.select().from(users).where(and(eq(users.email, email), ne(users.id, user.id))).get();
      if (taken) return NextResponse.json({ error: 'Email taken' }, { status: 400 });
      updates.email = email;
    }

    if (bio !== undefined) {
      if (!isValidBio(bio)) {
        return NextResponse.json({ error: 'Bio must be less than 500 characters' }, { status: 400 });
      }
      if (hasProfanity(bio)) {
         return NextResponse.json({ error: 'Bio contains inappropriate language' }, { status: 400 });
      }
      updates.bio = bio;
    }

    if (newPassword) {
      if (!currentPassword || typeof currentPassword !== 'string') {
        return NextResponse.json({ error: 'Current password required' }, { status: 400 });
      }
      const valid = await verifyPassword(currentPassword, currentUserRecord.password);
      if (!valid) return NextResponse.json({ error: 'Invalid password' }, { status: 403 });

      if (!isValidPassword(newPassword)) {
        return NextResponse.json({ error: 'Password must be greater than 4 characters and not a common password' }, { status: 400 });
      }
      updates.password = await hashPassword(newPassword);
    }

    if (Object.keys(updates).length > 0) {
      await db.update(users).set(updates).where(eq(users.id, user.id));
    }

    const response = NextResponse.json({ success: true });

    // The session token carries the email and username, so re-issue it when
    // either changes; otherwise the old token would stop matching the account.
    if (updates.username || updates.email) {
      const token = await signToken({
        id: user.id,
        email: updates.email ?? user.email,
        name: updates.username ?? user.name,
      });
      response.cookies.set('token', token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: 86400,
        path: '/',
      });
    }

    return response;
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Update failed' }, { status: 500 });
  }
}