// GET /api/ha/camera/<camera.entity> — one current JPEG snapshot, fetched with the server's HA token.
// The phone refreshes it every second or two for a "live" view.
import { bridge, haConfigured, haGet } from '@/lib/haBridge';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ entityId: string }> }) {
  const { entityId } = await params;
  if (!haConfigured()) return new Response('Not configured', { status: 503 });
  const b = bridge();
  await b.waitReady();
  if (!entityId.startsWith('camera.') || !b.states.has(entityId)) return new Response('Not found', { status: 404 });
  const res = await haGet(`/api/camera_proxy/${encodeURIComponent(entityId)}`).catch(() => null);
  if (!res?.ok || !res.body) return new Response('Camera unavailable', { status: 502 });
  return new Response(res.body, {
    headers: { 'Content-Type': res.headers.get('content-type') ?? 'image/jpeg', 'Cache-Control': 'no-store' },
  });
}
