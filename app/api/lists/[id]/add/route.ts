import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { listItems, lists, games } from '@/lib/schema';
import { eq, and, desc } from 'drizzle-orm';
import { getCurrentUser } from '@/lib/get-user';
import { sanitizeString } from '@/lib/validation';

export async function POST(
  request: Request,
  props: { params: Promise<{ id: string }> }
) {
  const params = await props.params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const body = await request.json();
    const gameId = sanitizeString(body.gameId);
    const listId = params.id;

    if (!gameId || typeof gameId !== 'string') {
      return NextResponse.json({ error: 'Invalid game ID' }, { status: 400 });
    }

    if (!listId || typeof listId !== 'string') {
      return NextResponse.json({ error: 'Invalid list ID' }, { status: 400 });
    }

    const list = await db.select({ id: lists.id }).from(lists)
      .where(and(eq(lists.id, listId), eq(lists.userId, user.id)))
      .get();

    if (!list) return NextResponse.json({ error: 'List not found' }, { status: 404 });

    const game = await db.select({ id: games.id }).from(games).where(eq(games.id, gameId)).get();
    if (!game) return NextResponse.json({ error: 'Game not found' }, { status: 404 });

    const existing = await db.select({ id: listItems.id }).from(listItems)
      .where(and(eq(listItems.listId, listId), eq(listItems.gameId, gameId)))
      .get();

    if (existing) {
      return NextResponse.json({ message: 'Game already in list' });
    }

    const maxOrderResult = await db.select({ order: listItems.order })
      .from(listItems)
      .where(eq(listItems.listId, listId))
      .orderBy(desc(listItems.order))
      .limit(1)
      .get();
    
    const nextOrder = (maxOrderResult?.order ?? -1) + 1;

    await db.insert(listItems).values({
      listId,
      gameId,
      order: nextOrder
    });

    return NextResponse.json({ success: true });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Failed to add game' }, { status: 500 });
  }
}