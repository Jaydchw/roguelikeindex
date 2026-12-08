import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { db } from '@/lib/db';
import { users } from '@/lib/schema';
import { eq, sql } from 'drizzle-orm';

export const dynamic = 'force-dynamic';

export async function GET() {
  const cookieStore = await cookies();
  const token = cookieStore.get('token')?.value;

  if (!token) {
    return NextResponse.json({ user: null });
  }

  const payload = await verifyToken(token);
  
  if (!payload || typeof payload.email !== 'string') {
    return NextResponse.json({ user: null });
  }

  // One round trip: the user row and all three counters together.
  // The outer id is written out as users.id on purpose: an interpolated column
  // is emitted unqualified here, and inside the reviews subquery a bare "id"
  // would mean reviews.id.
  const row = await db.select({
    id: users.id,
    email: users.email,
    name: users.username,
    favorites: sql<number>`(select count(*) from favorites where favorites.user_id = users.id)`,
    owned: sql<number>`(select count(*) from owned_games where owned_games.user_id = users.id)`,
    reviews: sql<number>`(select count(*) from reviews where reviews.user_id = users.id)`,
  }).from(users).where(eq(users.email, payload.email)).get();

  if (!row) {
     return NextResponse.json({ user: null });
  }

  return NextResponse.json({ 
    user: {
      id: row.id,
      email: row.email,
      name: row.name,
      stats: {
        favorites: row.favorites || 0,
        owned: row.owned || 0,
        reviews: row.reviews || 0
      }
    } 
  });
}
