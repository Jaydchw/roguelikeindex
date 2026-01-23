import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { games, suggestions, users, suggestionVotes } from '@/lib/schema';
import { eq, and, inArray } from 'drizzle-orm';
import { getCurrentUser } from '@/lib/get-user';

export async function GET(
  request: Request,
  props: { params: Promise<{ slug: string }> }
) {
  const params = await props.params;
  const user = await getCurrentUser();

  const game = await db.select({ id: games.id })
    .from(games)
    .where(eq(games.slug, params.slug))
    .get();
    
  if (!game) return NextResponse.json({ error: 'Game not found' }, { status: 404 });

  const pendingSuggestions = await db.select({
    id: suggestions.id,
    targetField: suggestions.targetField,
    operation: suggestions.operation,
    originalValue: suggestions.originalValue,
    suggestedValue: suggestions.suggestedValue,
    voteCount: suggestions.voteCount,
    userId: suggestions.userId,
    createdAt: suggestions.createdAt,
  })
  .from(suggestions)
  .where(and(
    eq(suggestions.gameId, game.id),
    eq(suggestions.status, 'pending')
  ));

  if (pendingSuggestions.length === 0) {
    return NextResponse.json({ suggestions: [], votedIds: [] });
  }

  const userIds = [...new Set(pendingSuggestions.map(s => s.userId).filter(Boolean))];
  
  let userMap: Record<string, string> = {};
  if (userIds.length > 0) {
    const usersData = await db.select({ id: users.id, username: users.username })
      .from(users)
      .where(inArray(users.id, userIds));
    userMap = Object.fromEntries(usersData.map(u => [u.id, u.username]));
  }

  let votedIds: string[] = [];
  if (user) {
    const suggestionIds = pendingSuggestions.map(s => s.id);
    try {
      const votes = await db.select({ suggestionId: suggestionVotes.suggestionId })
        .from(suggestionVotes)
        .where(and(
          eq(suggestionVotes.userId, user.id),
          inArray(suggestionVotes.suggestionId, suggestionIds)
        ));
      votedIds = votes.map(v => v.suggestionId);
    } catch {
      votedIds = [];
    }
  }

  const formattedSuggestions = pendingSuggestions.map(s => ({
    id: s.id,
    targetField: s.targetField,
    operation: s.operation,
    originalValue: s.originalValue,
    suggestedValue: s.suggestedValue,
    voteCount: s.voteCount,
    suggester: userMap[s.userId] || 'Unknown',
    createdAt: s.createdAt,
  }));

  return NextResponse.json({
    suggestions: formattedSuggestions,
    votedIds
  });
}