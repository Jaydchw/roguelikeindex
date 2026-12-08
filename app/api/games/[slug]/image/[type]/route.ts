import { getGameImage } from '@/lib/game-queries';

// Each image is rendered once, then served from the static route cache (and
// the CDN in front of it) without touching the database again.
export const dynamic = 'force-static';
export const revalidate = 604800;

export function generateStaticParams() {
  return [];
}

const IMAGE_TYPES = ['header', 'hero', 'logo'];

export async function GET(
  request: Request,
  props: { params: Promise<{ slug: string; type: string }> }
) {
  const { slug, type } = await props.params;

  if (!IMAGE_TYPES.includes(type)) {
    return new Response(null, { status: 400 });
  }

  const image = await getGameImage(slug, type);
  if (!image) {
    return new Response(null, { status: 404 });
  }

  return new Response(new Uint8Array(image), {
    headers: {
      'Content-Type': type === 'logo' ? 'image/png' : 'image/jpeg',
      'Content-Length': String(image.byteLength),
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}
