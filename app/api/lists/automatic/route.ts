import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/get-user';
import { getAutomaticLists } from '@/lib/list-queries';

export async function GET() {
  const user = await getSessionUser();
  try {
    return NextResponse.json(await getAutomaticLists(user));
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Failed to fetch automatic lists' }, { status: 500 });
  }
}
