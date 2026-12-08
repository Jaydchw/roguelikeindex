import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { users, roles, usersToRoles } from '@/lib/schema';
import { hashPassword, signToken } from '@/lib/auth';
import { eq, or, count } from 'drizzle-orm';
import { 
  sanitizeString, 
  isValidEmail, 
  isValidUsername, 
  isValidPassword,
  hasProfanity 
} from '@/lib/validation';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    
    const email = sanitizeString(body.email);
    const password = body.password;
    const rawUsername = sanitizeString(body.username);

    if (!email || !password || !rawUsername) {
      return NextResponse.json({ error: 'Missing fields' }, { status: 400 });
    }

    if (!isValidEmail(email)) {
      return NextResponse.json({ error: 'Invalid email format' }, { status: 400 });
    }

    const username = rawUsername.toLowerCase();

    if (!isValidUsername(username)) {
      return NextResponse.json({ error: 'Username must be between 3 and 16 characters and contain only letters, numbers, and underscores' }, { status: 400 });
    }
    
    if (hasProfanity(username)) {
      return NextResponse.json({ error: 'Username contains inappropriate words' }, { status: 400 });
    }

    if (!isValidPassword(password)) {
      return NextResponse.json({ error: 'Password must be greater than 4 characters and not a common password' }, { status: 400 });
    }

    const existing = await db.select()
      .from(users)
      .where(or(eq(users.email, email), eq(users.username, username)))
      .get();
      
    if (existing) {
      if (existing.email === email) {
        return NextResponse.json({ error: 'Email already exists' }, { status: 400 });
      }
      return NextResponse.json({ error: 'Username already taken' }, { status: 400 });
    }

    const hashedPassword = await hashPassword(password);

    const newUser = await db.insert(users).values({
      email,
      password: hashedPassword,
      username,
    }).returning().get();

    const userCountRes = await db.select({ value: count() }).from(users);
    const totalUsers = userCountRes[0]?.value || 0;

    if (totalUsers <= 100) {
      let role = await db.select().from(roles).where(eq(roles.name, 'early-adopter')).get();
      
      if (!role) {
        role = await db.insert(roles).values({ name: 'early-adopter' }).returning().get();
      }

      if (role) {
        await db.insert(usersToRoles).values({
          userId: newUser.id,
          roleId: role.id
        });
      }
    }

    const token = await signToken({ id: newUser.id, email: newUser.email, name: newUser.username });

    const response = NextResponse.json({ success: true });
    
    response.cookies.set('token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 86400,
      path: '/',
    });

    return response;
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Registration failed' }, { status: 500 });
  }
}