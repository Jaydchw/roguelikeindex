import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { users, favorites, ownedGames, reviews, lists, games } from '@/lib/schema';
import { eq } from 'drizzle-orm';
import { getCurrentUser } from '@/lib/get-user';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const [userData, favs, owned, userReviews, userLists] = await Promise.all([
      db.select().from(users).where(eq(users.id, user.id)).get(),
      db.select({ title: games.title })
        .from(favorites)
        .innerJoin(games, eq(favorites.gameId, games.id))
        .where(eq(favorites.userId, user.id)),
      db.select({ title: games.title })
        .from(ownedGames)
        .innerJoin(games, eq(ownedGames.gameId, games.id))
        .where(eq(ownedGames.userId, user.id)),
      db.select({ title: games.title, rating: reviews.rating, comment: reviews.comment })
        .from(reviews)
        .innerJoin(games, eq(reviews.gameId, games.id))
        .where(eq(reviews.userId, user.id)),
      db.select({ title: lists.title })
        .from(lists)
        .where(eq(lists.userId, user.id))
    ]);

    const csvRows = [];
    
    csvRows.push('SECTION,DATA_1,DATA_2,DATA_3');
    csvRows.push(`PROFILE,Username: ${userData?.username},Email: ${userData?.email},Joined: ${userData?.createdAt}`);
    
    favs.forEach(f => csvRows.push(`FAVORITE,"${f.title.replace(/"/g, '""')}"`));
    owned.forEach(o => csvRows.push(`OWNED,"${o.title.replace(/"/g, '""')}"`));
    userReviews.forEach(r => csvRows.push(`REVIEW,"${r.title.replace(/"/g, '""')}",Rating: ${r.rating},"${r.comment?.replace(/"/g, '""')}"`));
    userLists.forEach(l => csvRows.push(`LIST,"${l.title.replace(/"/g, '""')}"`));

    const csvContent = csvRows.join('\n');

    return new NextResponse(csvContent, {
      headers: {
        'Content-Type': 'text/csv',
        'Content-Disposition': `attachment; filename="roguelike-index-data-${user.name}.csv"`,
      },
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Failed to export data' }, { status: 500 });
  }
}