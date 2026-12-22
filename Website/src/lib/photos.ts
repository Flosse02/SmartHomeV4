// lib/photos.ts — the slideshow's photo folder (server-only).
// Photos sent from the phone are saved here as phone-*.jpg|png|webp; only those
// can be deleted through the API, so the phone can't remove the rest of the library.
import path from 'path';
import { promises as fs } from 'fs';
import { readSettings } from './settings';

export const photoDir = () => readSettings().photoLocation || path.join(process.cwd(), 'public/photos');
export const PHOTO_EXT = /\.(jpg|jpeg|png|webp)$/i;
export const PHONE_PHOTO = /^phone-[\w-]+\.(jpg|png|webp)$/;

export type PhotoInfo = { src: string; name: string; fromPhone: boolean };

const MAX_PHOTOS = 5000;
const MAX_DEPTH = 4;

/**
 * Every photo in the folder and its subfolders (a typical Pictures folder keeps them in
 * year/album folders). `name` is the path inside the folder, e.g. "2025/beach.jpg";
 * phone uploads sit at the top as phone-*.jpg.
 */
export async function listPhotos(): Promise<PhotoInfo[]> {
  const root = photoDir();
  const out: PhotoInfo[] = [];
  const walk = async (dir: string, depth: number) => {
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => (dir === root ? null : []));
    if (!entries) throw new Error(`Can't read the photo folder ${root}`);
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      if (out.length >= MAX_PHOTOS || e.name.startsWith('.')) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory() && depth < MAX_DEPTH) await walk(full, depth + 1);
      else if (e.isFile() && PHOTO_EXT.test(e.name)) {
        const rel = path.relative(root, full).split(path.sep).join('/');
        out.push({ src: `/api/photos/${encodeURIComponent(rel)}`, name: rel, fromPhone: depth === 0 && PHONE_PHOTO.test(e.name) });
      }
    }
  };
  await walk(root, 0);
  return out;
}

/** The file behind a photo `name` from listPhotos, or null if it isn't one (stays inside the folder). */
export function photoPath(name: string): string | null {
  const root = path.resolve(photoDir());
  const full = path.resolve(root, name);
  const rel = path.relative(root, full);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || !PHOTO_EXT.test(full)) return null;
  return full;
}

/** Tell every screen (kiosk slideshow, phone) the folder changed. */
export async function broadcastPhotos() {
  const wss = (global as any).wss; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!wss) return;
  const msg = JSON.stringify({ type: 'photos_updated', photos: await listPhotos().catch(() => []) });
  wss.clients.forEach((c: { readyState: number; send: (m: string) => void }) => { if (c.readyState === 1) c.send(msg); });
}
