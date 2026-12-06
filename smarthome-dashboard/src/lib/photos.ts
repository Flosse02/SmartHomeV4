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

export async function listPhotos(): Promise<PhotoInfo[]> {
  const entries = await fs.readdir(photoDir());
  return entries
    .filter(f => PHOTO_EXT.test(f))
    .map(f => ({ src: `/api/photos/${encodeURIComponent(f)}`, name: f, fromPhone: PHONE_PHOTO.test(f) }));
}

/** Tell every screen (kiosk slideshow, phone) the folder changed. */
export async function broadcastPhotos() {
  const wss = (global as any).wss; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!wss) return;
  const msg = JSON.stringify({ type: 'photos_updated', photos: await listPhotos().catch(() => []) });
  wss.clients.forEach((c: { readyState: number; send: (m: string) => void }) => { if (c.readyState === 1) c.send(msg); });
}
