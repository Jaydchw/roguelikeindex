import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { lists } from '@/lib/schema';
import { eq, and } from 'drizzle-orm';
import { getCurrentUser } from '@/lib/get-user';
import { sanitizeString, isValidTitle, isValidDescription, hasProfanity } from '@/lib/validation';

export async function PUT(
  request: Request,
  props: { params: Promise<{ id: string }> }
) {
  const params = await props.params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const body = await request.json();
    const title = body.title ? sanitizeString(body.title) : undefined;
    const description = body.description !== undefined ? sanitizeString(body.description) : undefined;
    const listId = params.id;

    if (!listId || typeof listId !== 'string') {
      return NextResponse.json({ error: 'Invalid list ID' }, { status: 400 });
    }

    const list = await db.select().from(lists)
      .where(and(eq(lists.id, listId), eq(lists.userId, user.id)))
      .get();

    if (!list) return NextResponse.json({ error: 'List not found' }, { status: 404 });

    if (title !== undefined) {
      if (!isValidTitle(title)) {
        return NextResponse.json({ error: 'Title must be between 1 and 200 characters' }, { status: 400 });
      }
      if (hasProfanity(title)) {
        return NextResponse.json({ error: 'Title contains inappropriate content' }, { status: 400 });
      }
    }

    if (description !== undefined) {
      if (!isValidDescription(description)) {
        return NextResponse.json({ error: 'Description must be less than 2000 characters' }, { status: 400 });
      }
      if (hasProfanity(description)) {
        return NextResponse.json({ error: 'Description contains inappropriate content' }, { status: 400 });
      }
    }

    const updatedList = await db.update(lists)
      .set({ 
        title: title || list.title, 
        description: description !== undefined ? description : list.description,
        updatedAt: new Date().toISOString()
      })
      .where(eq(lists.id, listId))
      .returning()
      .get();

    return NextResponse.json(updatedList);
  } catch {
    return NextResponse.json({ error: 'Failed to update list' }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  props: { params: Promise<{ id: string }> }
) {
  const params = await props.params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const listId = params.id;
    
    if (!listId || typeof listId !== 'string') {
      return NextResponse.json({ error: 'Invalid list ID' }, { status: 400 });
    }
    
    const list = await db.select().from(lists)
      .where(and(eq(lists.id, listId), eq(lists.userId, user.id)))
      .get();

    if (!list) return NextResponse.json({ error: 'List not found or unauthorized' }, { status: 404 });

    await db.delete(lists).where(eq(lists.id, listId));

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'Failed to delete list' }, { status: 500 });
  }
}