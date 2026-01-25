import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { games, gameBlobs, rateLimits, gamesToTags, tags } from '@/lib/schema';
import { and, eq, gte, inArray, like, desc, asc, count, lt } from 'drizzle-orm';
import { type AnySQLiteColumn } from 'drizzle-orm/sqlite-core';
import { unstable_cache } from 'next/cache';
import { getCurrentUser } from '@/lib/get-user';
import { getCachedHomepageGames } from '@/lib/game-queries';
import { 
  sanitizeString,
  isValidTitle,
  isValidDescription,
  isValidSteamAppId,
  hasProfanity 
} from '@/lib/validation';

export const revalidate = 60;

const getCachedTotal = unstable_cache(
  async () => {
    const res = await db.select({ value: count() }).from(games);
    return res[0]?.value || 0;
  },
  ['total-games-count'],
  { revalidate: 3600 }
);

async function processImage(entry: FormDataEntryValue | null): Promise<Buffer | null> {
  if (!entry) return null;

  try {
    if (typeof entry === 'object' && 'arrayBuffer' in entry) {
      const arrayBuffer = await entry.arrayBuffer();
      if (arrayBuffer.byteLength > 5 * 1024 * 1024) {
        return null;
      }
      return Buffer.from(arrayBuffer);
    }
    
    if (typeof entry === 'string' && entry.startsWith('http')) {
      try {
        const url = new URL(entry);
        if (url.protocol !== 'http:' && url.protocol !== 'https:') {
          return null;
        }
        
        const allowedDomains = ['.steamstatic.com', '.steampowered.com'];
        const isAllowed = allowedDomains.some(domain => url.hostname.endsWith(domain));
        
        if (!isAllowed) {
          return null;
        }
      } catch {
        return null;
      }
      
      const res = await fetch(entry);
      if (!res.ok) return null;
      const arrayBuffer = await res.arrayBuffer();
      if (arrayBuffer.byteLength > 5 * 1024 * 1024) {
        return null;
      }
      return Buffer.from(arrayBuffer);
    }
  } catch (e) {
    console.error("Image processing error:", e);
  }
  return null;
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const userId = user.id;
  const RATE_LIMIT_WINDOW = 60 * 60 * 1000;
  const MAX_ATTEMPTS = 5;
  const now = new Date();
  
  await db.delete(rateLimits).where(
    and(
      eq(rateLimits.key, userId), 
      eq(rateLimits.action, 'create_game'), 
      lt(rateLimits.expiresAt, now)
    )
  );

  const limitRecord = await db.select().from(rateLimits).where(
    and(eq(rateLimits.key, userId), eq(rateLimits.action, 'create_game'))
  ).get();

  if (limitRecord) {
    if (limitRecord.count >= MAX_ATTEMPTS) {
       return NextResponse.json({ error: 'Too many submissions. Try again later.' }, { status: 429 });
    }
    await db.update(rateLimits)
      .set({ count: limitRecord.count + 1 })
      .where(eq(rateLimits.id, limitRecord.id));
  } else {
    await db.insert(rateLimits).values({
      key: userId,
      action: 'create_game',
      count: 1,
      expiresAt: new Date(now.getTime() + RATE_LIMIT_WINDOW),
    });
  }

  try {
    const formData = await req.formData();
    
    const title = sanitizeString(formData.get("title"));
    const description = sanitizeString(formData.get("description"));
    const steamAppId = formData.get("steamAppId") ? sanitizeString(formData.get("steamAppId")) : null;
    const releaseDate = formData.get("releaseDate") ? sanitizeString(formData.get("releaseDate")) : null;
    const developer = formData.get("developer") ? sanitizeString(formData.get("developer")) : null;
    const publisher = formData.get("publisher") ? sanitizeString(formData.get("publisher")) : null;
    
    if (!title || !description) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    if (!isValidTitle(title)) {
      return NextResponse.json({ error: 'Title must be between 1 and 200 characters' }, { status: 400 });
    }

    if (!isValidDescription(description)) {
      return NextResponse.json({ error: 'Description must be less than 2000 characters' }, { status: 400 });
    }

    if (hasProfanity(title) || hasProfanity(description)) {
      return NextResponse.json({ error: 'Inappropriate content' }, { status: 400 });
    }

    if (developer && (developer.length > 100 || hasProfanity(developer))) {
      return NextResponse.json({ error: 'Invalid developer name' }, { status: 400 });
    }

    if (publisher && (publisher.length > 100 || hasProfanity(publisher))) {
      return NextResponse.json({ error: 'Invalid publisher name' }, { status: 400 });
    }

    if (steamAppId && !isValidSteamAppId(steamAppId)) {
      return NextResponse.json({ error: 'Invalid Steam App ID' }, { status: 400 });
    }

    if (releaseDate && releaseDate.length > 50) {
      return NextResponse.json({ error: 'Invalid release date' }, { status: 400 });
    }

    const slug = title.toLowerCase().replace(/[^\w ]+/g, '').replace(/ +/g, '-');
    
    if (slug.length === 0 || slug.length > 250) {
      return NextResponse.json({ error: 'Invalid title for URL generation' }, { status: 400 });
    }
    
    const existing = await db.select().from(games).where(eq(games.slug, slug)).get();
    
    if (existing) {
      return NextResponse.json({ error: 'Game with this title already exists' }, { status: 400 });
    }

    const newGame = await db.insert(games).values({
      slug,
      title,
      description,
      steamAppId: steamAppId || null,
      releaseDate: releaseDate || null,
      developer: developer || null,
      publisher: publisher || null,
      
      status: 'pending',
      submitterId: user.id,
      
      subgenre: 'Unknown',
      narrativePresence: 'Unknown',
      combatType: 'Unknown',
      avgRunLength: 'Unknown',
      timeToFirstWin: 'Unknown',
      timeTo100: 'Unknown',
      
      difficulty: null,
      rngReliance: null,
      userFriendliness: null,
      complexity: null,
      synergyDepth: null,
      replayability: null,
      
      metaProgression: false,
      steamDeckVerified: false,
      rating: 0
    }).returning().get();

    const imageTypes = ['header', 'hero', 'logo'];
    await Promise.all(imageTypes.map(async (type) => {
      const buffer = await processImage(formData.get(type));
      if (buffer) {
        await db.insert(gameBlobs).values({
          gameId: newGame.id,
          type,
          data: buffer
        });
      }
    }));

    return NextResponse.json({ success: true, slug });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Failed to create game' }, { status: 500 });
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  
  const pageParam = searchParams.get('page');
  const limitParam = searchParams.get('limit');
  const page = pageParam ? Math.max(1, Math.min(100, parseInt(pageParam) || 1)) : 1;
  const limit = limitParam ? Math.max(1, Math.min(50, parseInt(limitParam) || 10)) : 10;
  
  const search = searchParams.get('search') ? sanitizeString(searchParams.get('search')).substring(0, 100) : null;
  const tagNames = searchParams.get('tags');
  const combat = searchParams.get('combat');
  const narrative = searchParams.get('narrative');
  const rating = searchParams.get('rating');
  const complexityParam = searchParams.get('complexity');
  const difficultyParam = searchParams.get('difficulty');
  const replayabilityParam = searchParams.get('replayability');
  const synergyParam = searchParams.get('synergy');
  const rngParam = searchParams.get('rng');
  const friendlinessParam = searchParams.get('friendliness');
  
  const meta = searchParams.get('meta');
  const deck = searchParams.get('deck');
  const sort = searchParams.get('sort') || 'rating';

  const isDefaultView = page === 1 && 
                        sort === 'rating' && 
                        !search && 
                        !tagNames && 
                        !combat && 
                        !narrative && 
                        !rating && 
                        !complexityParam && 
                        !difficultyParam && 
                        !replayabilityParam && 
                        !synergyParam && 
                        !rngParam && 
                        !friendlinessParam &&
                        !meta && 
                        !deck;

  if (isDefaultView) {
    try {
      const cachedData = await getCachedHomepageGames();
      return NextResponse.json(cachedData);
    } catch (e) {
      console.error("Cache fetch failed, falling back to dynamic", e);
    }
  }

  const validSorts = ['rating', 'newest', 'alphabetical', 'complexity'];
  const sanitizedSort = validSorts.includes(sort) ? sort : 'rating';

  try {
    const conditions = [];

    if (search) conditions.push(like(games.title, `%${search}%`));

    if (tagNames) {
      const selectedTags = tagNames.split(',').slice(0, 20).map(t => sanitizeString(t)).filter(t => t.length > 0);
      if (selectedTags.length > 0) {
        const subQuery = db.select({ gameId: gamesToTags.gameId })
          .from(gamesToTags)
          .innerJoin(tags, eq(gamesToTags.tagId, tags.id))
          .where(inArray(tags.name, selectedTags));
          
        conditions.push(inArray(games.id, subQuery));
      }
    }

    if (combat) {
      const validCombat = ['Turn-Based', 'Real-Time', 'Auto-Battler'];
      const combatTypes = combat.split(',').filter(c => validCombat.includes(c));
      if (combatTypes.length > 0) {
        conditions.push(inArray(games.combatType, combatTypes));
      }
    }
    
    if (narrative) {
      const validNarrative = ['None', 'Environmental', 'Light', 'Story-Rich'];
      const narrativeTypes = narrative.split(',').filter(n => validNarrative.includes(n));
      if (narrativeTypes.length > 0) {
        conditions.push(inArray(games.narrativePresence, narrativeTypes));
      }
    }
    
    if (rating) {
      const ratingNum = parseFloat(rating);
      if (!isNaN(ratingNum) && ratingNum >= 0 && ratingNum <= 5) {
        conditions.push(gte(games.rating, ratingNum));
      }
    }
    
    const addStatCondition = (param: string | null, column: AnySQLiteColumn) => {
      const num = parseFloat(param || '');
      if (!isNaN(num) && num >= 0 && num <= 10) {
        conditions.push(gte(column, num));
      }
    };

    addStatCondition(complexityParam, games.complexity);
    addStatCondition(difficultyParam, games.difficulty);
    addStatCondition(replayabilityParam, games.replayability);
    addStatCondition(synergyParam, games.synergyDepth);
    addStatCondition(rngParam, games.rngReliance);
    addStatCondition(friendlinessParam, games.userFriendliness);
    
    if (meta === 'true') conditions.push(eq(games.metaProgression, true));
    if (deck === 'true') conditions.push(eq(games.steamDeckVerified, true));

    let orderBy;
    switch (sanitizedSort) {
      case 'newest':
        orderBy = desc(games.releaseDate);
        break;
      case 'alphabetical':
        orderBy = asc(games.title);
        break;
      case 'complexity':
        orderBy = desc(games.complexity);
        break;
      default:
        orderBy = desc(games.rating);
    }

    const offset = (page - 1) * limit;
    
    const gamesListIds = await db.select({ id: games.id })
      .from(games)
      .where(and(...conditions))
      .limit(limit)
      .offset(offset)
      .orderBy(orderBy);

    if (gamesListIds.length === 0) {
      return NextResponse.json({ games: [], total: 0 });
    }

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

    let total = 0;
    const hasActiveFilters = search || tagNames || combat || narrative || rating || complexityParam || 
                             difficultyParam || replayabilityParam || synergyParam || rngParam || friendlinessParam ||
                             meta || deck;

    if (hasActiveFilters) {
      const totalResult = await db.select({ value: count() })
        .from(games)
        .where(and(...conditions));
      total = totalResult[0]?.value || 0;
    } else {
      total = await getCachedTotal();
    }

    return NextResponse.json({
      games: formattedData,
      total: total
    });

  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Error fetching games' }, { status: 500 });
  }
}