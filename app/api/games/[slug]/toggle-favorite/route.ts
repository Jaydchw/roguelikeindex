import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { favorites } from '@/lib/schema';
import { eq, and } from 'drizzle-orm';
import { getCurrentUser } from '@/lib/get-user';
import { getGameIdBySlug } from '@/lib/game-queries';

export async function POST(
  request: Request,
  props: { params: Promise<{ slug: string }> }
) {
  const params = await props.params;
  const [user, gameId] = await Promise.all([
    getCurrentUser(),
    getGameIdBySlug(params.slug),
  ]);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameId) return NextResponse.json({ error: 'Game not found' }, { status: 404 });

  // Try to remove first; if nothing was there, add it. One write instead of
  // a read followed by a write.
  const removed = await db.delete(favorites)
    .where(and(eq(favorites.userId, user.id), eq(favorites.gameId, gameId)))
    .returning({ userId: favorites.userId });

  if (removed.length > 0) {
    return NextResponse.json({ favorited: false });
  }

  await db.insert(favorites).values({ userId: user.id, gameId }).onConflictDoNothing().run();
  return NextResponse.json({ favorited: true });
}
