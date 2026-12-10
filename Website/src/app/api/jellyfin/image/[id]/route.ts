// GET /api/jellyfin/image/<itemId>?maxHeight=60 — an item's cover, fetched with the key server-side.
import { NextRequest } from 'next/server';
import { isJellyfinId, jellyfinConfigured, jellyfinGet } from '@/lib/env';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!jellyfinConfigured()) return new Response('Not configured', { status: 503 });
  if (!isJellyfinId(id)) return new Response('Bad id', { status: 400 });
  const h = Math.min(1000, Math.max(16, parseInt(req.nextUrl.searchParams.get('maxHeight') ?? '300', 10) || 300));
  const res = await jellyfinGet(`/Items/${id}/Images/Primary?maxHeight=${h}&quality=80`).catch(() => null);
  const type = res?.headers.get('content-type') ?? '';
  if (!res?.ok || !res.body || !type.startsWith('image/')) return new Response('No image', { status: 404 });
  return new Response(res.body, { headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=86400' } });
}
