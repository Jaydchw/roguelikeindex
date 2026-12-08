import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/get-user';
import { getUserLists } from '@/lib/list-queries';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const page = Math.max(1, parseInt(searchParams.get('page') || '1'));
    const limit = Math.max(1, Math.min(50, parseInt(searchParams.get('limit') || '10')));

    const user = await getSessionUser();

    return NextResponse.json(await getUserLists(page, limit, user));
  } catch (error) {
    console.error("Error fetching user lists:", error);
    return NextResponse.json({ error: 'Failed to fetch user lists' }, { status: 500 });
  }
}
