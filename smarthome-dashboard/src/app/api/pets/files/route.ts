// app/api/pets/files/route.ts — upload a pet photo or receipt image.
// Body: { data: base64 } → { url: '/api/pets/files/<uuid>.<ext>' }.
// The url is then saved on a pet (photo) or log entry (attachments) through /api/pets;
// files nothing points at any more are deleted by that route.
import { NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { PET_FILES_DIR, sniffImage } from '@/lib/petFiles';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 10 * 1024 * 1024;

export async function POST(req: Request) {
  let data: unknown;
  try {
    ({ data } = await req.json());
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  if (typeof data !== 'string' || !data) {
    return NextResponse.json({ error: 'Expected { data: base64 image }' }, { status: 400 });
  }
  if (data.length > Math.ceil(MAX_BYTES / 3) * 4) {
    return NextResponse.json({ error: 'Image too large' }, { status: 413 });
  }
  const buf = Buffer.from(data, 'base64');
  const ext = sniffImage(buf);
  if (!ext) return NextResponse.json({ error: 'Only JPEG, PNG or WebP images' }, { status: 400 });

  await fs.mkdir(PET_FILES_DIR, { recursive: true });
  const name = `${randomUUID()}.${ext}`;
  await fs.writeFile(path.join(PET_FILES_DIR, name), buf);
  return NextResponse.json({ url: `/api/pets/files/${name}` });
}
