import { NextResponse } from 'next/server';
import { getGameIdBySlug, getGameImageBlob } from '@/lib/game-queries';

export const revalidate = 604800;

export async function GET(
  request: Request,
  props: { params: Promise<{ slug: string; type: string }> }
) {
  const params = await props.params;
  const { slug, type } = params;

  if (!['header', 'hero', 'logo'].includes(type)) {
    return new NextResponse(null, { status: 400 });
  }

  const gameId = await getGameIdBySlug(slug);
  if (!gameId) {
    return new NextResponse(null, { status: 404 });
  }

  const blobData = await getGameImageBlob(gameId, type);
  if (!blobData) {
    return new NextResponse(null, { status: 404 });
  }

  const contentType = type === 'logo' ? 'image/png' : 'image/jpeg';

  return new NextResponse(blobData as unknown as BodyInit, {
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}