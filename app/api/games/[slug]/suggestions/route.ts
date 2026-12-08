import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { suggestionVotes } from '@/lib/schema';
import { eq, and, inArray } from 'drizzle-orm';
import { getSessionUser } from '@/lib/get-user';
import { getGameIdBySlug } from '@/lib/game-queries';
import { getPendingSuggestions } from '@/lib/suggestions';

export async function GET(
  request: Request,
  props: { params: Promise<{ slug: string }> }
) {
  const params = await props.params;
  const [user, gameId] = await Promise.all([
    getSessionUser(),
    getGameIdBySlug(params.slug),
  ]);

  if (!gameId) return NextResponse.json({ error: 'Game not found' }, { status: 404 });

  const pendingSuggestions = await getPendingSuggestions(gameId);

  if (pendingSuggestions.length === 0) {
    return NextResponse.json({ suggestions: [], votedIds: [] });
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
    suggester: s.suggester || 'Unknown',
    createdAt: s.createdAt,
  }));

  return NextResponse.json({
    suggestions: formattedSuggestions,
    votedIds
  });
}
