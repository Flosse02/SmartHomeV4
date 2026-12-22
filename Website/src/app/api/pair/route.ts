// POST /api/pair — the phone app calls this once it has saved this dashboard as its
// server (app/src/app/pair.tsx). Broadcasts `phone_paired` ({ type }) so an open QR code
// on the kiosk closes. Changes nothing on the server.
import { NextResponse } from 'next/server';
import { broadcast } from '@/lib/jsonStore';
import { sameOriginJson } from '@/lib/sameOrigin';

export async function POST(req: Request) {
  const denied = sameOriginJson(req);
  if (denied) return NextResponse.json({ error: denied }, { status: 403 });
  broadcast({ type: 'phone_paired' });
  return NextResponse.json({ ok: true });
}
