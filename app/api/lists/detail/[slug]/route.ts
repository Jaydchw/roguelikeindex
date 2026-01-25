import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { lists, listItems, users, savedLists, listRatings, games, gamesToTags, tags } from '@/lib/schema';
import { eq, and, inArray, gte, or, sql, like } from 'drizzle-orm';
import { type AnySQLiteColumn } from 'drizzle-orm/sqlite-core';
import { getCurrentUser } from '@/lib/get-user';
import { sanitizeString } from '@/lib/validation';

const gameCardColumns = {
  id: true,
  slug: true,
  title: true,
  description: true,
  subgenre: true,
  combatType: true,
  narrativePresence: true,
  avgRunLength: true,
  difficulty: true,
  rating: true,
  steamAppId: true,
  steamDeckVerified: true,
  metaProgression: true,
};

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

  const user = await getCurrentUser();

  try {
    let creator;

    if (username.toLowerCase() === 'roguelikeindex') {
      creator = await db.select().from(users).where(eq(users.id, 'system-auto-list-creator')).get();
    } else {
      creator = await db.select()
        .from(users)
        .where(sql`lower(${users.username}) = ${username.toLowerCase()}`)
        .get();
    }

    if (!creator) {
      return NextResponse.json({ error: 'Creator not found' }, { status: 404 });
    }

    const allLists = await db.query.lists.findMany({
      where: eq(lists.userId, creator.id),
      with: {
        creator: {
          columns: {
            id: true,
            username: true
          }
        }
      }
    });

    const list = allLists.find(l => {
      const titleSlug = l.title.toLowerCase().trim().replace(/[^\w ]+/g, '').replace(/ +/g, '-');
      return titleSlug === listNameSlug;
    });

    if (!list) {
      return NextResponse.json({ error: 'List not found' }, { status: 404 });
    }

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

    const gameIds = await db.select({ gameId: listItems.gameId })
      .from(listItems)
      .where(eq(listItems.listId, list.id))
      .all();

    const filteredGameIds = gameIds.map((g: { gameId: string }) => g.gameId);

    if (filteredGameIds.length === 0) {
      const isSaved = user ? !!(await db.select().from(savedLists).where(and(eq(savedLists.userId, user.id), eq(savedLists.listId, list.id))).get()) : false;
      const userRating = user ? (await db.select().from(listRatings).where(and(eq(listRatings.userId, user.id), eq(listRatings.listId, list.id))).get())?.rating || 0 : 0;

      return NextResponse.json({
        list: {
          id: list.id,
          title: list.title,
          description: list.description,
          creator: list.creator.username,
          averageRating: list.averageRating || 0,
          isSaved,
          userRating,
          isOwner: user?.id === list.userId
        },
        games: [],
        total: 0
      });
    }

    const conditions = [inArray(games.id, filteredGameIds)];

    if (search) {
      conditions.push(
        or(
          like(games.title, `%${search}%`),
          like(games.description, `%${search}%`)
        )!
      );
    }
    
    if (tagNames) {
      const selectedTags = tagNames.split(',').slice(0, 20).map(t => sanitizeString(t)).filter(t => t.length > 0);
      if (selectedTags.length > 0) {
        const matchingGames = await db.selectDistinct({ gameId: gamesToTags.gameId })
          .from(gamesToTags)
          .leftJoin(tags, eq(gamesToTags.tagId, tags.id))
          .where(inArray(tags.name, selectedTags));
        
        const tagGameIds = matchingGames.map((g: { gameId: string }) => g.gameId);
        if (tagGameIds.length > 0) {
          conditions.push(inArray(games.id, tagGameIds));
        } else {
          const isSaved = user ? !!(await db.select().from(savedLists).where(and(eq(savedLists.userId, user.id), eq(savedLists.listId, list.id))).get()) : false;
          const userRating = user ? (await db.select().from(listRatings).where(and(eq(listRatings.userId, user.id), eq(listRatings.listId, list.id))).get())?.rating || 0 : 0;

          return NextResponse.json({
            list: {
              id: list.id,
              title: list.title,
              description: list.description,
              creator: list.creator.username,
              averageRating: list.averageRating || 0,
              isSaved,
              userRating,
              isOwner: user?.id === list.userId
            },
            games: [],
            total: 0
          });
        }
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

    const data = await db.query.games.findMany({
      where: and(...conditions),
      columns: gameCardColumns,
      with: {
        tags: {
          limit: 3,
          with: {
            tag: true
          }
        }
      }
    });

    const formattedGames = data.map(game => ({
      ...game,
      tags: game.tags.map(t => ({ name: t.tag.name }))
    }));

    const isSaved = user ? !!(await db.select().from(savedLists).where(and(eq(savedLists.userId, user.id), eq(savedLists.listId, list.id))).get()) : false;
    const userRating = user ? (await db.select().from(listRatings).where(and(eq(listRatings.userId, user.id), eq(listRatings.listId, list.id))).get())?.rating || 0 : 0;

    return NextResponse.json({
      list: {
        id: list.id,
        title: list.title,
        description: list.description,
        creator: list.creator.username,
        averageRating: list.averageRating || 0,
        isSaved,
        userRating,
        isOwner: user?.id === list.userId
      },
      games: formattedGames,
      total: formattedGames.length
    });

  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Failed to fetch list' }, { status: 500 });
  }
}