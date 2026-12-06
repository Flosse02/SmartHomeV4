// GET /api/jellyfin/items?… — Jellyfin's /Items search, with the API key added here.
// Only the query options the music player uses are passed on.
import { NextRequest, NextResponse } from 'next/server';
import { jellyfinConfigured, jellyfinGet } from '@/lib/env';

export const dynamic = 'force-dynamic';

const ALLOWED = ['SearchTerm', 'IncludeItemTypes', 'Recursive', 'Limit', 'StartIndex', 'SortBy', 'SortOrder', 'ParentId', 'Fields'];

export async function GET(req: NextRequest) {
  if (!jellyfinConfigured()) return NextResponse.json({ error: 'Jellyfin not configured' }, { status: 503 });
  const q = new URLSearchParams();
  for (const k of ALLOWED) {
    const v = req.nextUrl.searchParams.get(k);
    if (v != null) q.set(k, v.slice(0, 200));
  }
  try {
    const res = await jellyfinGet(`/Items?${q}`, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) return NextResponse.json({ error: `Jellyfin ${res.status}` }, { status: 502 });
    return NextResponse.json(await res.json());
  } catch {
    return NextResponse.json({ error: 'Jellyfin unreachable' }, { status: 502 });
  }
}
