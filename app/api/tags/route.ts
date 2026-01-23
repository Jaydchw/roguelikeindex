import { NextResponse } from 'next/server';
import { getCachedTags } from '@/lib/game-queries';

export const revalidate = 86400;

export async function GET() {
  try {
    const filteredTags = await getCachedTags();
    return NextResponse.json(filteredTags);
  } catch {
    return NextResponse.json({ error: 'Failed to fetch tags' }, { status: 500 });
  }
}