import { db } from '@/lib/db';
import { games, reviews, tags, gamesToTags, pricePoints, externalRatings, gameImages, gameBlobs } from '@/lib/schema';
import { eq, desc, and, count, inArray } from 'drizzle-orm';
import { unstable_cache } from 'next/cache';

export const getGameIdBySlug = unstable_cache(
  async (slug: string) => {
    const game = await db.select({ id: games.id }).from(games).where(eq(games.slug, slug)).get();
    return game ? game.id : null;
  },
  ['game-id-by-slug'],
  { revalidate: 3600, tags: ['games'] }
);

export const getGameDetails = unstable_cache(
  async (slug: string) => {
    const game = await db.select({
      id: games.id,
      slug: games.slug,
      title: games.title,
      description: games.description,
      combatType: games.combatType,
      narrativePresence: games.narrativePresence,
      avgRunLength: games.avgRunLength,
      timeToFirstWin: games.timeToFirstWin,
      timeTo100: games.timeTo100,
      difficulty: games.difficulty,
      rngReliance: games.rngReliance,
      userFriendliness: games.userFriendliness,
      complexity: games.complexity,
      synergyDepth: games.synergyDepth,
      replayability: games.replayability,
      metaProgression: games.metaProgression,
      steamDeckVerified: games.steamDeckVerified,
      rating: games.rating,
      releaseDate: games.releaseDate,
      developer: games.developer,
      publisher: games.publisher,
      steamAppId: games.steamAppId,
      status: games.status,
      approvalVotes: games.approvalVotes,
      submitterId: games.submitterId,
    })
    .from(games)
    .where(eq(games.slug, slug))
    .get();

    if (!game) return null;

    const [
      dbTags,
      dbPricing,
      dbExternalRatings,
      dbReviews,
      dbGallery
    ] = await Promise.all([
      db.select({
        id: tags.id,
        name: tags.name
      })
      .from(gamesToTags)
      .innerJoin(tags, eq(gamesToTags.tagId, tags.id))
      .where(eq(gamesToTags.gameId, game.id)),

      db.select().from(pricePoints).where(eq(pricePoints.gameId, game.id)),

      db.select().from(externalRatings).where(eq(externalRatings.gameId, game.id)),

      db.select({
        id: reviews.id,
        user: reviews.user,
        userId: reviews.userId,
        rating: reviews.rating,
        comment: reviews.comment,
        date: reviews.date,
        difficulty: reviews.difficulty,
        replayability: reviews.replayability,
        synergyDepth: reviews.synergyDepth,
        complexity: reviews.complexity,
        rngReliance: reviews.rngReliance,
        userFriendliness: reviews.userFriendliness,
        avgRunLength: reviews.avgRunLength,
        timeToFirstWin: reviews.timeToFirstWin,
        timeTo100: reviews.timeTo100,
        narrativePresence: reviews.narrativePresence,
        combatType: reviews.combatType,
      }).from(reviews)
        .where(eq(reviews.gameId, game.id))
        .orderBy(desc(reviews.date))
        .limit(20),

      db.select().from(gameImages).where(eq(gameImages.gameId, game.id)),
    ]);

    type PricingAccumulator = {
      [key: string]: {
        platform: string;
        stores: { store: string; price: string; url: string }[];
      };
    };

    const formattedPricing = Object.values(
      dbPricing.reduce<PricingAccumulator>((acc, curr) => {
        if (!acc[curr.platform]) {
          acc[curr.platform] = { platform: curr.platform, stores: [] };
        }
        acc[curr.platform].stores.push({ 
          store: curr.store, 
          price: curr.price, 
          url: curr.url 
        });
        return acc;
      }, {})
    );

    return {
      ...game,
      tags: dbTags,
      similarGames: [],
      pricing: formattedPricing,
      externalRatings: dbExternalRatings,
      reviews: dbReviews,
      gallery: dbGallery,
    };
  },
  ['game-details-full'],
  { revalidate: 3600, tags: ['games'] }
);

export const getGameImageBlob = unstable_cache(
  async (gameId: string, type: string) => {
    const blobEntry = await db.select({ data: gameBlobs.data })
      .from(gameBlobs)
      .where(and(eq(gameBlobs.gameId, gameId), eq(gameBlobs.type, type)))
      .get();
    return blobEntry?.data || null;
  },
  ['game-image-blob'],
  { revalidate: 604800, tags: ['game-images'] }
);

export const getCachedTags = unstable_cache(
  async () => {
    const totalGamesRes = await db.select({ value: count() }).from(games);
    const totalGames = totalGamesRes[0]?.value || 0;

    const tagsWithCounts = await db
      .select({
        id: tags.id,
        name: tags.name,
        gameCount: count(gamesToTags.gameId),
      })
      .from(tags)
      .leftJoin(gamesToTags, eq(tags.id, gamesToTags.tagId))
      .groupBy(tags.id)
      .orderBy(desc(count(gamesToTags.gameId)));

    const excludedTags = [
      "steam trading cards",
      "steam cloud",
      "custom volume controls",
      "save anytime",
      "stereo sound",
      "remote play on tv",
      "remote play on tablet",
      "remote play on phone",
      "adjustable text size",
      "captions available",
      "surround sound",
      "tracked controller support",
      "steam timeline",
      "subtitle options"
    ];

    return tagsWithCounts.filter(t => 
      t.gameCount > 1 && 
      t.gameCount < totalGames && 
      !excludedTags.includes(t.name.toLowerCase())
    );
  },
  ['all-tags'],
  { revalidate: 86400, tags: ['tags'] }
);

export const getCachedHomepageGames = unstable_cache(
  async () => {
    const gamesListIds = await db.select({ id: games.id })
      .from(games)
      .orderBy(desc(games.rating))
      .limit(10)
      .offset(0);

    if (gamesListIds.length === 0) return { games: [], total: 0 };

    const ids = gamesListIds.map(g => g.id);

    const gamesData = await db.select({
      id: games.id,
      slug: games.slug,
      title: games.title,
      description: games.description,
      combatType: games.combatType,
      narrativePresence: games.narrativePresence,
      avgRunLength: games.avgRunLength,
      difficulty: games.difficulty,
      rating: games.rating,
      steamAppId: games.steamAppId,
      steamDeckVerified: games.steamDeckVerified,
      status: games.status, 
    })
    .from(games)
    .where(inArray(games.id, ids));

    const tagsData = await db.select({
      gameId: gamesToTags.gameId,
      name: tags.name
    })
    .from(gamesToTags)
    .innerJoin(tags, eq(gamesToTags.tagId, tags.id))
    .where(inArray(gamesToTags.gameId, ids));

    const tagsMap: Record<string, { name: string }[]> = {};
    tagsData.forEach(t => {
      if (!tagsMap[t.gameId]) tagsMap[t.gameId] = [];
      if (tagsMap[t.gameId].length < 3) {
        tagsMap[t.gameId].push({ name: t.name });
      }
    });

    const gamesMap = new Map(gamesData.map(g => [g.id, g]));
    const sortedGames = ids.map(id => gamesMap.get(id)!);

    const formattedData = sortedGames.map(game => ({
      ...game,
      tags: tagsMap[game.id] || []
    }));

    const totalResult = await db.select({ value: count() }).from(games);
    const total = totalResult[0]?.value || 0;

    return {
      games: formattedData,
      total: total
    };
  },
  ['homepage-games-page-1'],
  { revalidate: 60, tags: ['games', 'homepage'] }
);