import { NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import path from 'path';
import { readSettings } from '@/lib/settings';
import { broadcastPhotos, listPhotos, PHONE_PHOTO, photoDir } from '@/lib/photos';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ filename: string }> }
) {
  const { filename: rawFilename } = await params;  // ← await here

  const { photoLocation } = readSettings();
  const dir = photoLocation || path.join(process.cwd(), 'public/photos');

  const filename = path.basename(rawFilename);
  const filepath = path.join(dir, filename);

  if (!filepath.startsWith(path.resolve(dir))) {
    return new NextResponse('Forbidden', { status: 403 });
  }

  const ext = path.extname(filename).toLowerCase().slice(1);
  const mimeTypes: Record<string, string> = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg',
    png: 'image/png',  webp: 'image/webp',
  };

  try {
    const buffer = await fs.readFile(filepath);
    return new NextResponse(buffer, {
      headers: { 'Content-Type': mimeTypes[ext] ?? 'application/octet-stream' },
    });
  } catch {
    return new NextResponse('Not found', { status: 404 });
  }
}

/** Remove a photo the phone added (phone-*.jpg|png|webp only). Returns the new list. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ filename: string }> }) {
  const { filename } = await params;
  const name = path.basename(filename);
  if (name !== filename || !PHONE_PHOTO.test(name)) {
    return NextResponse.json({ error: 'Only photos sent from the phone can be removed here' }, { status: 403 });
  }
  await fs.unlink(path.join(photoDir(), name)).catch(() => undefined);
  await broadcastPhotos();
  return NextResponse.json(await listPhotos());
}
