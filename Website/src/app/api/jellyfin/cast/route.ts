// POST /api/jellyfin/cast { entity_id, itemId, startSeconds? } — play a Jellyfin track on a speaker.
// The stream URL carries the Jellyfin key, so it's built here and handed straight to
// Home Assistant; browsers only ever name the track and the speaker.
import { NextResponse } from 'next/server';
import { bridge, haConfigured } from '@/lib/haBridge';
import { isJellyfinId, jellyfin, jellyfinConfigured } from '@/lib/env';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!haConfigured()) return NextResponse.json({ error: 'Home Assistant is not configured on the dashboard' }, { status: 503 });
  if (!jellyfinConfigured()) return NextResponse.json({ error: 'Jellyfin not configured' }, { status: 503 });
  const body = await req.json().catch(() => null);
  const { entity_id, itemId } = body ?? {};
  const start = typeof body?.startSeconds === 'number' && body.startSeconds > 0 ? Math.min(body.startSeconds, 86400) : 0;
  if (!isJellyfinId(itemId)) return NextResponse.json({ error: 'Unknown track' }, { status: 400 });
  const b = bridge();
  await b.waitReady();
  if (typeof entity_id !== 'string' || !entity_id.startsWith('media_player.') || !b.states.has(entity_id)) {
    return NextResponse.json({ error: 'Unknown speaker' }, { status: 404 });
  }
  const { url, key } = jellyfin();
  const stream = `${url}/Audio/${itemId}/stream.mp3?api_key=${encodeURIComponent(key)}` +
    (start ? `&StartTimeTicks=${Math.floor(start * 10_000_000)}` : '');
  try {
    await b.callService('media_player', 'play_media', {
      entity_id, media_content_id: stream, media_content_type: 'music', enqueue: 'play',
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Failed' }, { status: 502 });
  }
}
