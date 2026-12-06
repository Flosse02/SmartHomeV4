// app/api/pets/files/[filename]/route.ts — serve an uploaded pet photo or receipt.
import { NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import path from 'path';
import { PET_FILE_URL } from '@/lib/pets';
import { PET_FILE_TYPES, PET_FILES_DIR } from '@/lib/petFiles';

export async function GET(_req: Request, { params }: { params: Promise<{ filename: string }> }) {
  const { filename } = await params;
  // Same shape check as the store: <uuid>.<ext>, nothing else, so no path tricks.
  if (!PET_FILE_URL.test(`/api/pets/files/${filename}`)) return new NextResponse('Not found', { status: 404 });
  try {
    const buf = await fs.readFile(path.join(PET_FILES_DIR, filename));
    return new NextResponse(buf, {
      headers: {
        'Content-Type': PET_FILE_TYPES[path.extname(filename).slice(1)],
        'Cache-Control': 'public, max-age=31536000, immutable', // names are never reused
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return new NextResponse('Not found', { status: 404 });
  }
}
