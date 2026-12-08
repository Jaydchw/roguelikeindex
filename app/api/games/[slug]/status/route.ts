import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { favorites, ownedGames, reviews } from '@/lib/schema';
import { eq, and } from 'drizzle-orm';
import { getSessionUser } from '@/lib/get-user';
import { getGameIdBySlug } from '@/lib/game-queries';

export async function GET(
  request: Request,
  props: { params: Promise<{ slug: string }> }
) {
  const params = await props.params;
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ favorited: false, owned: false, review: null });

  const gameId = await getGameIdBySlug(params.slug);
  if (!gameId) return NextResponse.json({ error: 'Game not found' }, { status: 404 });

  const [fav, owned, review] = await Promise.all([
    db.select().from(favorites).where(and(eq(favorites.userId, user.id), eq(favorites.gameId, gameId))).get(),
    db.select().from(ownedGames).where(and(eq(ownedGames.userId, user.id), eq(ownedGames.gameId, gameId))).get(),
    db.select().from(reviews).where(and(eq(reviews.userId, user.id), eq(reviews.gameId, gameId))).get()
  ]);

  return NextResponse.json({
    favorited: !!fav,
    owned: !!owned,
    review: review || null
  });
}
