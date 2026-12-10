// GET /api/ha/art/<media_player.entity>?v=… — the current album art / thumbnail.
// HA's entity_picture URLs carry an access token, so the phone never sees them;
// it gets this path instead (v changes with the track, so caches stay correct).
import { bridge, haConfigured, haGet } from '@/lib/haBridge';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ entityId: string }> }) {
  const { entityId } = await params;
  if (!haConfigured()) return new Response('Not configured', { status: 503 });
  const b = bridge();
  await b.waitReady();
  const pic = entityId.startsWith('media_player.') ? b.states.get(entityId)?.attributes?.entity_picture : undefined;
  if (typeof pic !== 'string' || !pic) return new Response('Not found', { status: 404 });
  // Relative: served by HA (needs the token). Absolute: a public URL HA put in the state.
  const res = await (pic.startsWith('/') ? haGet(pic) : /^https?:\/\//.test(pic) ? fetch(pic, { cache: 'no-store' }) : Promise.resolve(null)).catch(() => null);
  const type = res?.headers.get('content-type') ?? '';
  if (!res?.ok || !res.body || !type.startsWith('image/')) return new Response('Art unavailable', { status: 502 });
  return new Response(res.body, { headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=86400' } });
}
