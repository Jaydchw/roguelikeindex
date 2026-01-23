import { NextResponse } from 'next/server';
import { getGameDetails } from '@/lib/game-queries';

export async function GET(
  request: Request,
  props: { params: Promise<{ slug: string }> }
) {
  const params = await props.params;
  const game = await getGameDetails(params.slug);

  if (!game) {
    return NextResponse.json({ error: 'Game not found' }, { status: 404 });
  }

  return NextResponse.json(game);
}