import { db } from '@/lib/db';
import { games, reviews, tags, gamesToTags, pricePoints, externalRatings, gameImages, gameBlobs } from '@/lib/schema';
import { eq, desc, and, count, sql } from 'drizzle-orm';
import { unstable_cache, revalidateTag } from 'next/cache';
import { getCatalogue, getGamesPage, invalidateCatalogue } from '@/lib/catalogue';

/**
 * Resolves a slug to a game id from the in-memory catalogue (no database
 * round trip). Falls back to a direct lookup for games created after the
 * catalogue was last loaded.
 */
export async function getGameIdBySlug(slug: string): Promise<string | null> {
  const catalogue = await getCatalogue();
  const known = catalogue.bySlug.get(slug);
  if (known) return known.id;

  const game = await db.select({ id: games.id }).from(games).where(eq(games.slug, slug)).get();
  return game ? game.id : null;
}

const gameTag = (slug: string) => `game:${slug}`;

/**
 * Call after anything that changes a game (reviews, approvals, applied
 * suggestions, new submissions) so cached pages and lists pick it up.
 */
export function invalidateGames(slug?: string) {
  invalidateCatalogue();
  if (slug) revalidateTag(gameTag(slug), { expire: 0 });
  revalidateTag('games', 'max');
  revalidateTag('tags', 'max');
}

/** Same as invalidateGames(), for callers that only hold the game's id. */
export async function invalidateGameById(gameId: string) {
  const game = await db.select({ slug: games.slug }).from(games).where(eq(games.id, gameId)).get();
  invalidateGames(game?.slug);
}

async function loadGameDetails(slug: string) {
  // Everything is keyed off the slug so the six queries go out together
  // instead of waiting on the game row first.
  const gameId = sql`(select ${games.id} from ${games} where ${games.slug} = ${slug})`;

  const [
    game,
    dbTags,
    dbPricing,
    dbExternalRatings,
    dbReviews,
    dbGallery
  ] = await Promise.all([
    db.select({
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
    .get(),

    db.select({
      id: tags.id,
      name: tags.name
    })
    .from(gamesToTags)
    .innerJoin(tags, eq(gamesToTags.tagId, tags.id))
    .where(eq(gamesToTags.gameId, gameId)),

    db.select().from(pricePoints).where(eq(pricePoints.gameId, gameId)),

    db.select().from(externalRatings).where(eq(externalRatings.gameId, gameId)),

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
      .where(eq(reviews.gameId, gameId))
      .orderBy(desc(reviews.date))
      .limit(20),

    db.select().from(gameImages).where(eq(gameImages.gameId, gameId)),
  ]);

  if (!game) return null;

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
}

export type GameDetails = NonNullable<Awaited<ReturnType<typeof loadGameDetails>>>;

export function getGameDetails(slug: string) {
  return unstable_cache(
    () => loadGameDetails(slug),
    ['game-details-full', slug],
    { revalidate: 3600, tags: ['games', gameTag(slug)] }
  )();
}

/**
 * Raw image bytes for a game. Deliberately NOT wrapped in unstable_cache:
 * that cache stores JSON, so a Buffer comes back as a plain object and the
 * response body turns into the text "[object Object]". The image route is
 * cached as a whole response instead.
 */
export async function getGameImage(slug: string, type: string): Promise<Buffer | null> {
  const row = await db.select({ data: gameBlobs.data })
    .from(gameBlobs)
    .innerJoin(games, eq(gameBlobs.gameId, games.id))
    .where(and(eq(games.slug, slug), eq(gameBlobs.type, type)))
    .get();
  return row?.data ?? null;
}

export const getCachedTags = unstable_cache(
  async () => {
    const [totalGamesRes, tagsWithCounts] = await Promise.all([
      db.select({ value: count() }).from(games),
      db
        .select({
          id: tags.id,
          name: tags.name,
          gameCount: count(gamesToTags.gameId),
        })
        .from(tags)
        .leftJoin(gamesToTags, eq(tags.id, gamesToTags.tagId))
        .groupBy(tags.id)
        .orderBy(desc(count(gamesToTags.gameId))),
    ]);
    const totalGames = totalGamesRes[0]?.value || 0;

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

/** First page of the default (top rated) view, straight from memory. */
export function getCachedHomepageGames() {
  return getGamesPage(1, 10, 'rating', {});
}

export async function getTotalGames(): Promise<number> {
  return (await getCatalogue()).games.length;
}
