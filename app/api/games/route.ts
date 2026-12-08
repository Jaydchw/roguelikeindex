import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { games, gameBlobs, rateLimits } from '@/lib/schema';
import { and, eq, lt } from 'drizzle-orm';
import { getCurrentUser } from '@/lib/get-user';
import { revalidatePath } from 'next/cache';
import { invalidateGames } from '@/lib/game-queries';
import { getGamesPage, parseBoundedNumber, type GameSort } from '@/lib/catalogue';
import { 
  sanitizeString,
  isValidTitle,
  isValidDescription,
  isValidSteamAppId,
  hasProfanity 
} from '@/lib/validation';

// Public, non-personalised data: let the CDN answer repeat requests.
const LIST_CACHE_CONTROL = 'public, max-age=0, s-maxage=60, stale-while-revalidate=300';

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

    invalidateGames(slug);
    for (const type of imageTypes) {
      revalidatePath(`/api/games/${slug}/image/${type}`);
    }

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

  const validSorts: GameSort[] = ['rating', 'newest', 'alphabetical', 'complexity'];
  const sanitizedSort = validSorts.includes(sort as GameSort) ? (sort as GameSort) : 'rating';

  const validCombat = ['Turn-Based', 'Real-Time', 'Auto-Battler'];
  const validNarrative = ['None', 'Environmental', 'Light', 'Story-Rich'];

  try {
    // Filtering, sorting and paging all happen against the in-memory
    // catalogue, so no query string combination needs a database round trip.
    const result = await getGamesPage(page, limit, sanitizedSort, {
      search,
      tags: tagNames
        ? tagNames.split(',').slice(0, 20).map(t => sanitizeString(t)).filter(t => t.length > 0)
        : [],
      combat: combat ? combat.split(',').filter(c => validCombat.includes(c)) : [],
      narrative: narrative ? narrative.split(',').filter(n => validNarrative.includes(n)) : [],
      minRating: rating ? parseBoundedNumber(rating, 5) : null,
      complexity: parseBoundedNumber(complexityParam, 10),
      difficulty: parseBoundedNumber(difficultyParam, 10),
      replayability: parseBoundedNumber(replayabilityParam, 10),
      synergy: parseBoundedNumber(synergyParam, 10),
      rng: parseBoundedNumber(rngParam, 10),
      friendliness: parseBoundedNumber(friendlinessParam, 10),
      meta: meta === 'true',
      deck: deck === 'true',
    });

    return NextResponse.json(result, {
      headers: { 'Cache-Control': LIST_CACHE_CONTROL },
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Error fetching games' }, { status: 500 });
  }
}
