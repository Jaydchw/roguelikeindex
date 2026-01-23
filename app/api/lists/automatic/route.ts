import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { games, tags, gamesToTags, externalRatings, lists, users, listRatings, savedLists } from '@/lib/schema';
import { desc, eq, and, gte, inArray, like, SQL } from 'drizzle-orm';
import { unstable_cache } from 'next/cache';
import { getCurrentUser } from '@/lib/get-user';

interface PartialGame {
  id: string;
  slug: string;
  title: string;
}

const getAutomaticListsBase = unstable_cache(
  async () => {
    const SYSTEM_USER_ID = 'system-auto-list-creator';
    
    const fetchGamesByIds = async (ids: string[]) => {
      if (ids.length === 0) return [];
      return await db.select({
        id: games.id,
        slug: games.slug,
        title: games.title,
      })
      .from(games)
      .where(inArray(games.id, ids))
      .limit(10);
    };

    const getGameIds = async (condition: SQL | undefined) => {
      const res = await db.select({ id: games.id })
        .from(games)
        .where(condition)
        .orderBy(desc(games.rating))
        .limit(10);
      return res.map((g: { id: string }) => g.id);
    };

    const [
        topRatedIds,
        deckVerifiedIds,
        deckbuilderIds,
        actionIds,
        turnBasedIds,
        traditionalIds
    ] = await Promise.all([
        getGameIds(gte(games.rating, 4.0)),
        getGameIds(eq(games.steamDeckVerified, true)),
        getGameIds(eq(games.subgenre, 'Deckbuilder')),
        getGameIds(eq(games.subgenre, 'Action')),
        getGameIds(eq(games.subgenre, 'Turn-Based')),
        getGameIds(eq(games.subgenre, 'Traditional'))
    ]);

    const ignRatings = await db.select({ gameId: externalRatings.gameId })
      .from(externalRatings)
      .where(and(like(externalRatings.source, 'IGN%'), gte(externalRatings.score, '8')))
      .limit(10);
    
    const metaRatings = await db.select({ gameId: externalRatings.gameId })
      .from(externalRatings)
      .where(and(like(externalRatings.source, 'Metacritic%'), gte(externalRatings.score, '85')))
      .limit(10);

    const getTagGames = async (tagName: string) => {
        const tag = await db.select({ id: tags.id }).from(tags).where(eq(tags.name, tagName)).get();
        if (!tag) return [];
        
        const links = await db.select({ gameId: gamesToTags.gameId })
            .from(gamesToTags)
            .where(eq(gamesToTags.tagId, tag.id))
            .limit(10);
            
        return links.map(l => l.gameId);
    };

    const [
        strategyIds,
        storyIds,
        pixelArtIds,
        multiplayerIds
    ] = await Promise.all([
        getTagGames('Strategy'),
        getTagGames('Story Rich'),
        getTagGames('Pixel Art'),
        getTagGames('Multiplayer')
    ]);

    const allIds = [
        ...topRatedIds, ...deckVerifiedIds, ...deckbuilderIds, ...actionIds, ...turnBasedIds, ...traditionalIds,
        ...ignRatings.map(r => r.gameId), ...metaRatings.map(r => r.gameId),
        ...strategyIds, ...storyIds, ...pixelArtIds, ...multiplayerIds
    ];
    
    const uniqueIds = Array.from(new Set(allIds));
    const gameMap = new Map<string, PartialGame>();
    
    if (uniqueIds.length > 0) {
        const details = await fetchGamesByIds(uniqueIds);
        details.forEach(g => gameMap.set(g.id, g));
    }

    const resolveGames = (ids: string[]) => ids.map(id => gameMap.get(id)).filter((g): g is PartialGame => !!g);

    const definitions = [
      { id: 'auto-top', title: 'Hall of Fame', desc: 'The absolute best roguelikes as rated by the community.', games: resolveGames(topRatedIds) },
      { id: 'auto-deck', title: 'Perfect on Deck', desc: 'Verified gems for your portable sessions.', games: resolveGames(deckVerifiedIds) },
      { id: 'auto-action', title: 'Action Packed', desc: 'Fast-paced combat and reflex-heavy challenges.', games: resolveGames(actionIds) },
      { id: 'auto-deckbuilder', title: 'Master Deckbuilders', desc: 'Draft your way to victory with these card-based hits.', games: resolveGames(deckbuilderIds) },
      { id: 'auto-turnbased', title: 'Tactical Thinkers', desc: 'Take your time and plan every move carefully.', games: resolveGames(turnBasedIds) },
      { id: 'auto-traditional', title: 'Classic Roguelikes', desc: 'The purest form of the genre.', games: resolveGames(traditionalIds) },
      { id: 'auto-ign', title: 'IGN Editor\'s Choice', desc: 'Critically acclaimed titles scoring 8+ on IGN.', games: resolveGames(ignRatings.map(r => r.gameId)) },
      { id: 'auto-metacritic', title: 'Metacritic Must-Plays', desc: 'Games with a Metascore of 85 or higher.', games: resolveGames(metaRatings.map(r => r.gameId)) },
      { id: 'auto-strat', title: 'Strategic Minds', desc: 'For those who prefer planning over reflexes.', games: resolveGames(strategyIds) },
      { id: 'auto-story', title: 'Rich Narratives', desc: 'Roguelikes with compelling stories and lore.', games: resolveGames(storyIds) },
      { id: 'auto-pixel', title: 'Pixel Perfect', desc: 'Beautiful retro-styled roguelikes.', games: resolveGames(pixelArtIds) },
      { id: 'auto-multiplayer', title: 'Play Together', desc: 'Roguelikes you can enjoy with friends.', games: resolveGames(multiplayerIds) },
    ].filter(d => d.games.length > 0);

    const formatGames = (gamesList: PartialGame[]) => gamesList.map(g => ({
        id: g.id,
        slug: g.slug,
        title: g.title,
        image: `/api/games/${g.slug}/image/header`
    }));

    const existingLists = await db.select({ id: lists.id }).from(lists).where(inArray(lists.id, definitions.map(d => d.id)));
    const existingIds = new Set(existingLists.map(l => l.id));
    const missingLists = definitions.filter(d => !existingIds.has(d.id));
    
    if (missingLists.length > 0) {
        await db.insert(users).values({
            id: SYSTEM_USER_ID,
            email: 'system@roguelikeindex.com',
            username: 'RoguelikeIndex',
            password: 'system-password-placeholder' 
        }).onConflictDoNothing();

        await db.insert(lists).values(
            missingLists.map(d => ({
                id: d.id,
                userId: SYSTEM_USER_ID,
                title: d.title,
                description: d.desc,
                isPublic: true,
            }))
        ).onConflictDoNothing();
    }

    return definitions.map(def => ({
        id: def.id,
        title: def.title,
        description: def.desc,
        type: 'automatic' as const,
        creator: 'RoguelikeIndex',
        gameCount: def.games.length,
        games: formatGames(def.games)
    }));
  },
  ['automatic-lists-v4'], 
  { revalidate: 3600, tags: ['games'] }
);

export async function GET() {
  const user = await getCurrentUser();
  try {
    const baseLists = await getAutomaticListsBase();

    const listIds = baseLists.map(l => l.id);
    const savedMap: Record<string, boolean> = {};
    const ratingMap: Record<string, number> = {};
    const avgRatingMap: Record<string, number> = {};

    if (listIds.length > 0) {
        const avgRatings = await db.select({ listId: lists.id, avg: lists.averageRating })
            .from(lists)
            .where(inArray(lists.id, listIds));
        avgRatings.forEach(r => avgRatingMap[r.listId] = r.avg || 0);

        if (user) {
             const saved = await db.select({ listId: savedLists.listId })
                .from(savedLists)
                .where(and(eq(savedLists.userId, user.id), inArray(savedLists.listId, listIds)));
             saved.forEach(s => savedMap[s.listId] = true);

             const ratings = await db.select({ listId: listRatings.listId, rating: listRatings.rating })
                .from(listRatings)
                .where(and(eq(listRatings.userId, user.id), inArray(listRatings.listId, listIds)));
             ratings.forEach(r => ratingMap[r.listId] = r.rating);
        }
    }

    const result = baseLists.map(list => ({
        ...list,
        averageRating: avgRatingMap[list.id] || 0,
        isSaved: !!savedMap[list.id],
        userRating: ratingMap[list.id] || 0,
    }));

    return NextResponse.json(result);
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Failed to fetch automatic lists' }, { status: 500 });
  }
}