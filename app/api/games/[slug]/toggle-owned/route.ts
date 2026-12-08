import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { ownedGames } from '@/lib/schema';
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
  const removed = await db.delete(ownedGames)
    .where(and(eq(ownedGames.userId, user.id), eq(ownedGames.gameId, gameId)))
    .returning({ userId: ownedGames.userId });

  if (removed.length > 0) {
    return NextResponse.json({ owned: false });
  }

  await db.insert(ownedGames).values({ userId: user.id, gameId }).onConflictDoNothing().run();
  return NextResponse.json({ owned: true });
}
