import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { lists, listItems, users, savedLists, listRatings } from '@/lib/schema';
import { eq, and, sql } from 'drizzle-orm';
import { getSessionUser } from '@/lib/get-user';
import { sanitizeString } from '@/lib/validation';
import { getCatalogue, filterGames, parseBoundedNumber, type CatalogueGame } from '@/lib/catalogue';

const toListGame = (g: CatalogueGame) => ({
  id: g.id,
  slug: g.slug,
  title: g.title,
  description: g.description,
  subgenre: g.subgenre,
  combatType: g.combatType,
  narrativePresence: g.narrativePresence,
  avgRunLength: g.avgRunLength,
  difficulty: g.difficulty,
  rating: g.rating,
  steamAppId: g.steamAppId,
  steamDeckVerified: g.steamDeckVerified,
  metaProgression: g.metaProgression,
  tags: g.tagNames.slice(0, 3).map(name => ({ name })),
});

export async function GET(
  request: Request,
  props: { params: Promise<{ slug: string }> }
) {
  const params = await props.params;
  const { searchParams } = new URL(request.url);
  
  const slug = decodeURIComponent(params.slug);

  const parts = slug.split('-');
  const username = sanitizeString(parts[0]);
  const listNameSlug = parts.slice(1).join('-');

  if (!username || username.length > 16) {
    return NextResponse.json({ error: 'Invalid username' }, { status: 400 });
  }

  try {
    const creatorFilter = username.toLowerCase() === 'roguelikeindex'
      ? eq(users.id, 'system-auto-list-creator')
      : sql`lower(${users.username}) = ${username.toLowerCase()}`;

    const user = await getSessionUser();

    // One round trip: the creator, all of their lists and every list's items,
    // plus (when signed in) which of those lists the viewer saved / rated.
    const [creatorRows, savedRows, ratingRows, catalogue] = await Promise.all([
      db.select({
        creatorId: users.id,
        creatorName: users.username,
        listId: lists.id,
        listUserId: lists.userId,
        title: lists.title,
        description: lists.description,
        averageRating: lists.averageRating,
        gameId: listItems.gameId,
      })
      .from(users)
      .leftJoin(lists, eq(lists.userId, users.id))
      .leftJoin(listItems, eq(listItems.listId, lists.id))
      .where(creatorFilter),

      user
        ? db.select({ listId: savedLists.listId })
            .from(savedLists)
            .innerJoin(lists, eq(savedLists.listId, lists.id))
            .innerJoin(users, eq(lists.userId, users.id))
            .where(and(eq(savedLists.userId, user.id), creatorFilter))
        : Promise.resolve([] as { listId: string }[]),

      user
        ? db.select({ listId: listRatings.listId, rating: listRatings.rating })
            .from(listRatings)
            .innerJoin(lists, eq(listRatings.listId, lists.id))
            .innerJoin(users, eq(lists.userId, users.id))
            .where(and(eq(listRatings.userId, user.id), creatorFilter))
        : Promise.resolve([] as { listId: string; rating: number }[]),

      getCatalogue(),
    ]);

    if (creatorRows.length === 0) {
      return NextResponse.json({ error: 'Creator not found' }, { status: 404 });
    }

    const creatorId = creatorRows[0].creatorId;
    const list = creatorRows.find(l => {
      if (l.creatorId !== creatorId || l.listId === null || l.title === null) return false;
      const titleSlug = l.title.toLowerCase().trim().replace(/[^\w ]+/g, '').replace(/ +/g, '-');
      return titleSlug === listNameSlug;
    });

    if (!list || list.listId === null) {
      return NextResponse.json({ error: 'List not found' }, { status: 404 });
    }
    const listId = list.listId;

    const gameIds = creatorRows.filter(r => r.listId === listId && r.gameId !== null);
    const savedRow = savedRows.find(r => r.listId === listId);
    const ratingRow = ratingRows.find(r => r.listId === listId);

    const listInfo = {
      id: listId,
      title: list.title,
      description: list.description,
      creator: list.creatorName,
      averageRating: list.averageRating || 0,
      isSaved: !!savedRow,
      userRating: ratingRow?.rating || 0,
      isOwner: user?.id === list.listUserId
    };

    const search = searchParams.get('search') ? sanitizeString(searchParams.get('search')).substring(0, 100) : null;
    const tagNames = searchParams.get('tags');
    const combat = searchParams.get('combat');
    const narrative = searchParams.get('narrative');
    const rating = searchParams.get('rating');

    const validCombat = ['Turn-Based', 'Real-Time', 'Auto-Battler'];
    const validNarrative = ['None', 'Environmental', 'Light', 'Story-Rich'];

    // Games come from the in-memory catalogue; ordered by id to match the
    // order the database used to return them in.
    const idSet = new Set(gameIds.map(g => g.gameId as string));
    const listGames = catalogue.games
      .filter(g => idSet.has(g.id))
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

    const filtered = filterGames(listGames, {
      search,
      searchDescription: true,
      tags: tagNames
        ? tagNames.split(',').slice(0, 20).map(t => sanitizeString(t)).filter(t => t.length > 0)
        : [],
      combat: combat ? combat.split(',').filter(c => validCombat.includes(c)) : [],
      narrative: narrative ? narrative.split(',').filter(n => validNarrative.includes(n)) : [],
      minRating: rating ? parseBoundedNumber(rating, 5) : null,
      complexity: parseBoundedNumber(searchParams.get('complexity'), 10),
      difficulty: parseBoundedNumber(searchParams.get('difficulty'), 10),
      replayability: parseBoundedNumber(searchParams.get('replayability'), 10),
      synergy: parseBoundedNumber(searchParams.get('synergy'), 10),
      rng: parseBoundedNumber(searchParams.get('rng'), 10),
      friendliness: parseBoundedNumber(searchParams.get('friendliness'), 10),
      meta: searchParams.get('meta') === 'true',
      deck: searchParams.get('deck') === 'true',
    });

    const formattedGames = filtered.map(toListGame);

    return NextResponse.json({
      list: listInfo,
      games: formattedGames,
      total: formattedGames.length
    });

  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Failed to fetch list' }, { status: 500 });
  }
}
