// GET /api/jellyfin/audio/<itemId> — the track as MP3 for the browser's <audio>, streamed
// through this server so the key stays here. Range requests pass through (seeking).
import { NextRequest } from 'next/server';
import { isJellyfinId, jellyfinConfigured, jellyfinGet } from '@/lib/env';

export const dynamic = 'force-dynamic';

const PASS = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag'];

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!jellyfinConfigured()) return new Response('Not configured', { status: 503 });
  if (!isJellyfinId(id)) return new Response('Bad id', { status: 400 });
  const range = req.headers.get('range');
  const res = await jellyfinGet(`/Audio/${id}/stream.mp3`, {
    headers: range ? { Range: range } : {},
    signal: req.signal,
  }).catch(() => null);
  if (!res || !res.body || (res.status !== 200 && res.status !== 206)) return new Response('Stream unavailable', { status: 502 });
  const headers = new Headers();
  for (const h of PASS) {
    const v = res.headers.get(h);
    if (v) headers.set(h, v);
  }
  return new Response(res.body, { status: res.status, headers });
}
