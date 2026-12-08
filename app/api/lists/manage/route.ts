import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { lists, listItems, savedLists, games } from '@/lib/schema';
import { eq, desc, count, and } from 'drizzle-orm';
import { getCurrentUser, getSessionUser } from '@/lib/get-user';
import { sanitizeString, isValidTitle, isValidDescription, hasProfanity } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const gameIdToCheck = searchParams.get('gameId') ? sanitizeString(searchParams.get('gameId')) : null;

  try {
    const userLists = await db.select({
      id: lists.id,
      title: lists.title,
      description: lists.description,
      averageRating: lists.averageRating,
      createdAt: lists.createdAt,
    })
    .from(lists)
    .where(eq(lists.userId, user.id))
    .orderBy(desc(lists.createdAt));

    const listsWithStats = await Promise.all(userLists.map(async (list) => {
      const [gameCountRes, saveCountRes, previewGames, entry] = await Promise.all([
        db.select({ value: count() })
          .from(listItems)
          .where(eq(listItems.listId, list.id)),

        db.select({ value: count() })
          .from(savedLists)
          .where(eq(savedLists.listId, list.id)),

        db.select({
          slug: games.slug,
        })
        .from(listItems)
        .innerJoin(games, eq(listItems.gameId, games.id))
        .where(eq(listItems.listId, list.id))
        .limit(4)
        .orderBy(listItems.order),

        gameIdToCheck
          ? db.select().from(listItems)
              .where(and(eq(listItems.listId, list.id), eq(listItems.gameId, gameIdToCheck)))
              .get()
          : Promise.resolve(undefined),
      ]);
      const hasGame = !!entry;

      return {
        ...list,
        gameCount: gameCountRes[0]?.value || 0,
        saveCount: saveCountRes[0]?.value || 0,
        previewImages: previewGames.map(g => `/api/games/${g.slug}/image/header`),
        hasGame
      };
    }));

    return NextResponse.json(listsWithStats);
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Failed to fetch lists' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const body = await req.json();
    
    const title = sanitizeString(body.title);
    const description = body.description ? sanitizeString(body.description) : null;
    const gameId = body.gameId ? sanitizeString(body.gameId) : null;

    if (!title) {
      return NextResponse.json({ error: 'Title is required' }, { status: 400 });
    }

    if (!isValidTitle(title)) {
      return NextResponse.json({ error: 'Title must be between 1 and 200 characters' }, { status: 400 });
    }

    if (hasProfanity(title)) {
      return NextResponse.json({ error: 'Title contains inappropriate content' }, { status: 400 });
    }

    if (description !== null) {
      if (!isValidDescription(description)) {
        return NextResponse.json({ error: 'Description must be less than 2000 characters' }, { status: 400 });
      }
      if (hasProfanity(description)) {
        return NextResponse.json({ error: 'Description contains inappropriate content' }, { status: 400 });
      }
    }

    if (gameId) {
      const game = await db.select({ id: games.id }).from(games).where(eq(games.id, gameId)).get();
      if (!game) {
        return NextResponse.json({ error: 'Game not found' }, { status: 404 });
      }
    }

    const newList = await db.insert(lists).values({
      userId: user.id,
      title,
      description,
      isPublic: true 
    }).returning().get();

    if (gameId) {
        await db.insert(listItems).values({
            listId: newList.id,
            gameId,
            order: 0
        });
    }

    return NextResponse.json(newList);
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Failed to create list' }, { status: 500 });
  }
}