import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { lists, listRatings, savedLists, listItems } from '@/lib/schema';
import { desc, eq, and, not, like, count, inArray } from 'drizzle-orm';
import { getCurrentUser } from '@/lib/get-user';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const page = Math.max(1, parseInt(searchParams.get('page') || '1'));
    const limit = Math.max(1, Math.min(50, parseInt(searchParams.get('limit') || '10')));
    const offset = (page - 1) * limit;

    const user = await getCurrentUser();
    
    const userLists = await db.query.lists.findMany({
      where: and(
        eq(lists.isPublic, true),
        not(like(lists.id, 'auto-%'))
      ),
      orderBy: desc(lists.createdAt),
      limit: limit,
      offset: offset,
      with: {
        creator: {
          columns: {
            id: true,
            username: true
          }
        }
      }
    });

    if (userLists.length === 0) {
      return NextResponse.json([]);
    }

    const listIds = userLists.map(l => l.id);

    const counts = await db.select({
      listId: listItems.listId,
      count: count()
    })
    .from(listItems)
    .where(inArray(listItems.listId, listIds))
    .groupBy(listItems.listId);
    
    const countMap = Object.fromEntries(counts.map(c => [c.listId, c.count]));

    const previewItems = await db.query.listItems.findMany({
        where: and(
            inArray(listItems.listId, listIds),
        ),
        with: {
            game: {
                columns: {
                    id: true,
                    slug: true,
                    title: true
                }
            }
        },
        orderBy: (listItems, { asc }) => [asc(listItems.order)]
    });

    const previewMap: Record<string, typeof previewItems> = {};
    previewItems.forEach(item => {
        if (!previewMap[item.listId]) previewMap[item.listId] = [];
        if (previewMap[item.listId].length < 4) {
            previewMap[item.listId].push(item);
        }
    });

    const savedMap: Record<string, boolean> = {};
    const ratingMap: Record<string, number> = {};

    if (user) {
      const [saved, ratings] = await Promise.all([
          db.select({ listId: savedLists.listId })
            .from(savedLists)
            .where(and(eq(savedLists.userId, user.id), inArray(savedLists.listId, listIds))),
          
          db.select({ listId: listRatings.listId, rating: listRatings.rating })
            .from(listRatings)
            .where(and(eq(listRatings.userId, user.id), inArray(listRatings.listId, listIds)))
      ]);

      saved.forEach(s => savedMap[s.listId] = true);
      ratings.forEach(r => ratingMap[r.listId] = r.rating);
    }

    const formattedLists = userLists.map((list) => {
        const isOwner = user ? list.creator.id === user.id : false;
        const items = previewMap[list.id] || [];

        return {
            id: list.id,
            title: list.title,
            description: list.description,
            creator: list.creator.username,
            averageRating: list.averageRating,
            gameCount: countMap[list.id] || 0,
            type: 'user' as const,
            isSaved: !!savedMap[list.id],
            userRating: ratingMap[list.id] || 0,
            isOwner,
            games: items.map(item => ({
                id: item.game.id,
                slug: item.game.slug,
                title: item.game.title,
                image: `/api/games/${item.game.slug}/image/header`
            }))
        };
    });

    return NextResponse.json(formattedLists);
  } catch (error) {
    console.error("Error fetching user lists:", error);
    return NextResponse.json({ error: 'Failed to fetch user lists' }, { status: 500 });
  }
}