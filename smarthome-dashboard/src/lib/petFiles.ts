// lib/petFiles.ts — where uploaded pet photos and receipts live (server-only).
import path from 'path';

export const PET_FILES_DIR = path.join(
  process.env.PETS_DATA_DIR ?? path.join(process.cwd(), 'data'),
  'pet-files',
);

export const PET_FILE_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

/** Extension for the image the bytes really are (not what the client claims), or null. */
export function sniffImage(buf: Buffer): string | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}
