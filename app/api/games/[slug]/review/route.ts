import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { games, reviews, rateLimits } from '@/lib/schema';
import { eq, and, lt } from 'drizzle-orm';
import { getCurrentUser } from '@/lib/get-user';
import { invalidateGames } from '@/lib/game-queries';
import { 
  sanitizeString,
  isValidRating,
  isValidStat,
  isValidTimeFormat,
  isValidNarrativePresence,
  isValidCombatType,
  isValidComment,
  hasProfanity
} from '@/lib/validation';

const parseTime = (val: string | null): number | null => {
  if (!val) return null;
  const match = val.toLowerCase().match(/^(\d+)(h|m)$/);
  if (!match) return null;
  const num = parseInt(match[1]);
  return match[2] === 'h' ? num * 60 : num;
};

const formatTime = (minutes: number): string => {
  if (minutes >= 60) return `${Math.round(minutes / 60)}h`;
  return `${Math.round(minutes)}m`;
};

const getMode = (arr: string[]): string | null => {
  if (arr.length === 0) return null;
  const counts: Record<string, number> = {};
  for (const item of arr) {
    if (item) counts[item] = (counts[item] || 0) + 1;
  }
  let best = null;
  let max = 0;
  for (const [key, val] of Object.entries(counts)) {
    if (val > max) {
      max = val;
      best = key;
    }
  }
  return best;
};

async function updateGameStats(gameId: string) {
  const allReviews = await db.select({
    rating: reviews.rating,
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
  }).from(reviews).where(eq(reviews.gameId, gameId));

  const avg = (field: keyof typeof allReviews[0], asFloat = false): number | null => {
    const valid = allReviews.filter(r => r[field] !== null && typeof r[field] === 'number');
    if (valid.length === 0) return null;
    const sum = valid.reduce((a, b) => a + (b[field] as number), 0);
    const value = sum / valid.length;
    return asFloat ? parseFloat(value.toFixed(1)) : Math.round(value);
  };

  const avgTime = (field: 'avgRunLength' | 'timeToFirstWin' | 'timeTo100') => {
    const valid = allReviews.map(r => parseTime(r[field])).filter(v => v !== null) as number[];
    if (valid.length === 0) return null;
    const sum = valid.reduce((a, b) => a + b, 0);
    return formatTime(sum / valid.length);
  };

  const mode = (field: 'narrativePresence' | 'combatType') => {
    const values = allReviews.map(r => r[field]).filter(v => v !== null) as string[];
    return getMode(values);
  };

  const newStats = {
    rating: avg('rating', true) ?? 0,
    difficulty: avg('difficulty') ?? 0,
    replayability: avg('replayability') ?? 0,
    synergyDepth: avg('synergyDepth') ?? 0,
    complexity: avg('complexity') ?? 0,
    rngReliance: avg('rngReliance') ?? 0,
    userFriendliness: avg('userFriendliness') ?? 0,
    avgRunLength: avgTime('avgRunLength') ?? undefined,
    timeToFirstWin: avgTime('timeToFirstWin') ?? undefined,
    timeTo100: avgTime('timeTo100') ?? undefined,
    narrativePresence: mode('narrativePresence') ?? undefined,
    combatType: mode('combatType') ?? undefined,
  };

  await db.update(games).set(newStats).where(eq(games.id, gameId));
}

export async function POST(
  request: Request,
  props: { params: Promise<{ slug: string }> }
) {
  const params = await props.params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const userId = user.id;
  const RATE_LIMIT_WINDOW = 60 * 60 * 1000;
  const MAX_ATTEMPTS = 10;
  const now = new Date();
  
  await db.delete(rateLimits).where(
    and(
      eq(rateLimits.key, userId), 
      eq(rateLimits.action, 'create_review'), 
      lt(rateLimits.expiresAt, now)
    )
  );

  const limitRecord = await db.select().from(rateLimits).where(
    and(eq(rateLimits.key, userId), eq(rateLimits.action, 'create_review'))
  ).get();

  if (limitRecord) {
    if (limitRecord.count >= MAX_ATTEMPTS) {
       return NextResponse.json({ error: 'Too many reviews. Try again later.' }, { status: 429 });
    }
    await db.update(rateLimits)
      .set({ count: limitRecord.count + 1 })
      .where(eq(rateLimits.id, limitRecord.id));
  } else {
    await db.insert(rateLimits).values({
      key: userId,
      action: 'create_review',
      count: 1,
      expiresAt: new Date(now.getTime() + RATE_LIMIT_WINDOW),
    });
  }

  const json = await request.json();
  
  const rating = json.rating;
  const comment = json.comment !== undefined ? sanitizeString(json.comment) : "";
  const difficulty = json.difficulty;
  const replayability = json.replayability;
  const synergyDepth = json.synergyDepth;
  const complexity = json.complexity;
  const rngReliance = json.rngReliance;
  const userFriendliness = json.userFriendliness;
  const avgRunLength = json.avgRunLength ? sanitizeString(json.avgRunLength) : null;
  const timeToFirstWin = json.timeToFirstWin ? sanitizeString(json.timeToFirstWin) : null;
  const timeTo100 = json.timeTo100 ? sanitizeString(json.timeTo100) : null;
  const narrativePresence = json.narrativePresence ? sanitizeString(json.narrativePresence) : null;
  const combatType = json.combatType ? sanitizeString(json.combatType) : null;

  if (!isValidRating(rating)) {
    return NextResponse.json({ error: 'Rating must be between 1 and 5' }, { status: 400 });
  }

  if (!isValidComment(comment)) {
    return NextResponse.json({ error: 'Comment is too long' }, { status: 400 });
  }

  if (hasProfanity(comment)) {
    return NextResponse.json({ error: 'Comment contains inappropriate language' }, { status: 400 });
  }

  if (!isValidStat(difficulty)) {
    return NextResponse.json({ error: 'Difficulty must be between 0 and 10' }, { status: 400 });
  }

  if (!isValidStat(replayability)) {
    return NextResponse.json({ error: 'Replayability must be between 0 and 10' }, { status: 400 });
  }

  if (!isValidStat(synergyDepth)) {
    return NextResponse.json({ error: 'Synergy depth must be between 0 and 10' }, { status: 400 });
  }

  if (!isValidStat(complexity)) {
    return NextResponse.json({ error: 'Complexity must be between 0 and 10' }, { status: 400 });
  }

  if (!isValidStat(rngReliance)) {
    return NextResponse.json({ error: 'RNG reliance must be between 0 and 10' }, { status: 400 });
  }

  if (!isValidStat(userFriendliness)) {
    return NextResponse.json({ error: 'User friendliness must be between 0 and 10' }, { status: 400 });
  }

  if (!isValidTimeFormat(avgRunLength)) {
    return NextResponse.json({ error: 'Invalid time format for average run length (use format like 30m or 2h)' }, { status: 400 });
  }

  if (!isValidTimeFormat(timeToFirstWin)) {
    return NextResponse.json({ error: 'Invalid time format for time to first win (use format like 15h or 30m)' }, { status: 400 });
  }

  if (!isValidTimeFormat(timeTo100)) {
    return NextResponse.json({ error: 'Invalid time format for time to 100% (use format like 80h or 30m)' }, { status: 400 });
  }

  if (!isValidNarrativePresence(narrativePresence)) {
    return NextResponse.json({ error: 'Invalid narrative presence value' }, { status: 400 });
  }

  if (!isValidCombatType(combatType)) {
    return NextResponse.json({ error: 'Invalid combat type value' }, { status: 400 });
  }

  const game = await db.select({ id: games.id }).from(games).where(eq(games.slug, params.slug)).get();
  if (!game) return NextResponse.json({ error: 'Game not found' }, { status: 404 });

  const existing = await db.select({ id: reviews.id }).from(reviews).where(and(eq(reviews.userId, user.id), eq(reviews.gameId, game.id))).get();

  const reviewData = {
    user: user.name || user.email.split('@')[0],
    userId: user.id,
    gameId: game.id,
    date: new Date().toISOString(),
    rating: rating,
    comment: comment,
    
    difficulty: difficulty ?? null,
    replayability: replayability ?? null,
    synergyDepth: synergyDepth ?? null,
    complexity: complexity ?? null,
    rngReliance: rngReliance ?? null,
    userFriendliness: userFriendliness ?? null,
    
    avgRunLength: avgRunLength || null,
    timeToFirstWin: timeToFirstWin || null,
    timeTo100: timeTo100 || null, 
    narrativePresence: narrativePresence || null,
    combatType: combatType || null,
  };

  let result;
  if (existing) {
    result = await db.update(reviews).set(reviewData).where(eq(reviews.id, existing.id)).returning().get();
  } else {
    result = await db.insert(reviews).values(reviewData).returning().get();
  }

  await updateGameStats(game.id);
  
  invalidateGames(params.slug);

  return NextResponse.json({ review: result });
}

export async function DELETE(
  request: Request,
  props: { params: Promise<{ slug: string }> }
) {
  const params = await props.params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const game = await db.select({ id: games.id }).from(games).where(eq(games.slug, params.slug)).get();
  if (!game) return NextResponse.json({ error: 'Game not found' }, { status: 404 });

  await db.delete(reviews).where(and(eq(reviews.userId, user.id), eq(reviews.gameId, game.id)));

  await updateGameStats(game.id);
  
  invalidateGames(params.slug);

  return NextResponse.json({ success: true });
}