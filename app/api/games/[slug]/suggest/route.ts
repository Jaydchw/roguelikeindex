import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { suggestions, games, rateLimits, usersToRoles, roles } from '@/lib/schema';
import { eq, and, lt, sql } from 'drizzle-orm';
import { getCurrentUser } from '@/lib/get-user';
import { applyChange, invalidateSuggestions } from '@/lib/suggestions';
import { invalidateGames } from '@/lib/game-queries';
import { 
  sanitizeString,
  isValidUrl,
  isValidPlatform,
  isValidPrice,
  isValidScore,
  isValidTagName,
  hasProfanity
} from '@/lib/validation';

function validateSuggestionValue(field: string, operation: string, value: unknown): { valid: boolean; error?: string } {
  if (field === 'metaProgression' || field === 'steamDeckVerified') {
    if (typeof value !== 'boolean') {
      return { valid: false, error: 'Invalid value type' };
    }
    return { valid: true };
  }

  if (field === 'tags') {
    if (typeof value !== 'object' || value === null) {
      return { valid: false, error: 'Invalid tag format' };
    }
    const tagValue = value as Record<string, unknown>;
    if (!isValidTagName(tagValue.name)) {
      return { valid: false, error: 'Tag name must be between 1 and 50 characters' };
    }
    if (hasProfanity(tagValue.name as string)) {
      return { valid: false, error: 'Tag contains inappropriate content' };
    }
    return { valid: true };
  }

  if (field === 'pricing') {
    if (typeof value !== 'object' || value === null) {
      return { valid: false, error: 'Invalid pricing format' };
    }
    const pricingValue = value as Record<string, unknown>;
    
    if (operation !== 'remove') {
      if (!isValidPlatform(pricingValue.platform)) {
        return { valid: false, error: 'Invalid platform' };
      }
      if (!pricingValue.store || typeof pricingValue.store !== 'string' || pricingValue.store.length === 0 || pricingValue.store.length > 50) {
        return { valid: false, error: 'Invalid store name' };
      }
      if (!isValidPrice(pricingValue.price)) {
        return { valid: false, error: 'Invalid price format' };
      }
      if (!isValidUrl(pricingValue.url)) {
        return { valid: false, error: 'Invalid URL' };
      }
      if (hasProfanity(pricingValue.store as string)) {
        return { valid: false, error: 'Store name contains inappropriate content' };
      }
    }
    return { valid: true };
  }

  if (field === 'externalRatings') {
    if (typeof value !== 'object' || value === null) {
      return { valid: false, error: 'Invalid rating format' };
    }
    const ratingValue = value as Record<string, unknown>;
    
    if (operation !== 'remove') {
      if (!ratingValue.source || typeof ratingValue.source !== 'string' || ratingValue.source.length === 0 || ratingValue.source.length > 50) {
        return { valid: false, error: 'Invalid source name' };
      }
      if (!isValidScore(ratingValue.score)) {
        return { valid: false, error: 'Invalid score format' };
      }
      if (!isValidUrl(ratingValue.url)) {
        return { valid: false, error: 'Invalid URL' };
      }
      if (hasProfanity(ratingValue.source as string)) {
        return { valid: false, error: 'Source name contains inappropriate content' };
      }
    }
    return { valid: true };
  }

  return { valid: false, error: 'Unknown field type' };
}

export async function POST(
  request: Request,
  props: { params: Promise<{ slug: string }> }
) {
  const params = await props.params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const body = await request.json();
    
    const targetField = sanitizeString(body.targetField);
    const operation = sanitizeString(body.operation);
    const originalValue = body.originalValue;
    const suggestedValue = body.suggestedValue;

    if (!targetField || !operation || suggestedValue === undefined) {
      return NextResponse.json({ error: 'Missing fields' }, { status: 400 });
    }

    const validFields = ['metaProgression', 'steamDeckVerified', 'tags', 'pricing', 'externalRatings'];
    if (!validFields.includes(targetField)) {
      return NextResponse.json({ error: 'Invalid target field' }, { status: 400 });
    }

    const validOperations = ['toggle', 'add', 'edit', 'remove'];
    if (!validOperations.includes(operation)) {
      return NextResponse.json({ error: 'Invalid operation' }, { status: 400 });
    }

    const validation = validateSuggestionValue(targetField, operation, suggestedValue);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const game = await db.select({ id: games.id }).from(games).where(eq(games.slug, params.slug)).get();
    if (!game) return NextResponse.json({ error: 'Game not found' }, { status: 404 });

    const isAdmin = await db.select({ userId: usersToRoles.userId })
        .from(usersToRoles)
        .innerJoin(roles, eq(usersToRoles.roleId, roles.id))
        .where(and(eq(usersToRoles.userId, user.id), eq(roles.name, 'admin')))
        .get();

    const safeOriginalValue = originalValue === undefined ? null : originalValue;
    const suggestedSql = sql`${JSON.stringify(suggestedValue)}`;
    const originalSql = safeOriginalValue ? sql`${JSON.stringify(safeOriginalValue)}` : null;

    if (isAdmin) {
        await applyChange({
            gameId: game.id,
            targetField,
            operation,
            suggestedValue,
            originalValue: safeOriginalValue
        });

        await db.insert(suggestions).values({
            gameId: game.id,
            userId: user.id,
            targetField,
            operation,
            originalValue: originalSql,
            suggestedValue: suggestedSql,
            voteCount: 999,
            status: 'approved'
        });

        invalidateGames(params.slug);

        return NextResponse.json({ success: true, status: 'approved' });
    }

    const userId = user.id;
    const RATE_LIMIT_WINDOW = 60 * 60 * 1000;
    const MAX_ATTEMPTS = 10;
    const now = new Date();
    
    await db.delete(rateLimits).where(
      and(
        eq(rateLimits.key, userId), 
        eq(rateLimits.action, 'suggest_edit'), 
        lt(rateLimits.expiresAt, now)
      )
    );

    const limitRecord = await db.select().from(rateLimits).where(
      and(eq(rateLimits.key, userId), eq(rateLimits.action, 'suggest_edit'))
    ).get();

    if (limitRecord) {
      if (limitRecord.count >= MAX_ATTEMPTS) {
         return NextResponse.json({ error: 'Too many suggestions. Try again later.' }, { status: 429 });
      }
      await db.update(rateLimits)
        .set({ count: limitRecord.count + 1 })
        .where(eq(rateLimits.id, limitRecord.id));
    } else {
      await db.insert(rateLimits).values({
        key: userId,
        action: 'suggest_edit',
        count: 1,
        expiresAt: new Date(now.getTime() + RATE_LIMIT_WINDOW),
      });
    }

    const existing = await db.select({ id: suggestions.id }).from(suggestions).where(
        and(
            eq(suggestions.gameId, game.id),
            eq(suggestions.userId, user.id),
            eq(suggestions.targetField, targetField),
            eq(suggestions.status, 'pending')
        )
    ).get();

    if (existing) {
        return NextResponse.json({ error: 'You already have a pending suggestion for this field' }, { status: 400 });
    }

    await db.insert(suggestions).values({
      gameId: game.id,
      userId: user.id,
      targetField,
      operation,
      originalValue: originalSql,
      suggestedValue: suggestedSql,
      voteCount: 1 
    });

    invalidateSuggestions(game.id);

    return NextResponse.json({ success: true, status: 'pending' });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Failed to submit suggestion' }, { status: 500 });
  }
}