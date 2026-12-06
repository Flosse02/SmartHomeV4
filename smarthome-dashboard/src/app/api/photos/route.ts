// GET  /api/photos — the slideshow's photos: [{ src, name, fromPhone }].
// POST /api/photos { data: base64 } — add a photo from the phone; returns the new list.
import { NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { sniffImage } from '@/lib/petFiles';
import { broadcastPhotos, listPhotos, photoDir } from '@/lib/photos';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 15 * 1024 * 1024;

export async function GET() {
  try {
    return NextResponse.json(await listPhotos());
  } catch {
    console.error('Cannot read photos directory:', photoDir());
    return NextResponse.json([]);
  }
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const data = body?.data;
  if (typeof data !== 'string' || !data) return NextResponse.json({ error: 'Expected { data: base64 image }' }, { status: 400 });
  if (data.length > Math.ceil(MAX_BYTES / 3) * 4) return NextResponse.json({ error: 'Photo too large' }, { status: 413 });
  const buf = Buffer.from(data, 'base64');
  const ext = sniffImage(buf);
  if (!ext) return NextResponse.json({ error: 'Only JPEG, PNG or WebP images' }, { status: 400 });

  const dir = photoDir();
  try {
    await fs.mkdir(dir, { recursive: true });
    const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    await fs.writeFile(path.join(dir, `phone-${day}-${randomUUID().slice(0, 8)}.${ext}`), buf);
  } catch {
    return NextResponse.json({ error: 'Could not save to the photo folder' }, { status: 500 });
  }
  await broadcastPhotos();
  return NextResponse.json(await listPhotos());
}
