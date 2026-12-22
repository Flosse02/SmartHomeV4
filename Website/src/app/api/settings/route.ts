import { NextResponse } from 'next/server';
import { readSettings, writeSettings } from '@/lib/settings';
import { broadcastPhotos } from '@/lib/photos';
import { sameOriginJson } from '@/lib/sameOrigin';

export async function GET() {
  return NextResponse.json(readSettings());
}

export async function POST(req: Request) {
  const denied = sameOriginJson(req);
  if (denied) return NextResponse.json({ error: denied }, { status: 403 });
  const before = readSettings().photoLocation;
  let next;
  try {
    next = writeSettings(await req.json());
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
  // A new photo folder: every slideshow (kiosk and phone) loads the new photos.
  if (next.photoLocation !== before) await broadcastPhotos();
  return NextResponse.json(next);
}
