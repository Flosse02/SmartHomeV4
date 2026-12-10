// Picking photos and keeping them safe until they reach the dashboard.
//
// A picked photo is resized, saved as JPEG and moved into the app's document
// folder (`pending-uploads/`). Records point at that file:// URI until the
// upload succeeds, then switch to the server URL and the local file is
// deleted. Storing a file path rather than SmartPan's base64 data: URI keeps
// multi-MB strings out of AsyncStorage, and the photo survives app restarts
// so offline retries still have something to send.
//
// Used by recipes and pets (pet photos, visit photos and receipts).
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Directory, File, Paths } from 'expo-file-system';
import { alert } from '@/components/alert';

const MAX_EDGE = 1600;
const JPEG_QUALITY = 0.7;

function pendingDir() {
  const dir = new Directory(Paths.document, 'pending-uploads');
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
}

/**
 * True only for a photo this app picked: a file directly inside its own
 * pending-uploads folder. Recipes and pets arrive from web pages and the
 * dashboard too, so a bare "file:" scheme proves nothing. Trusting it would
 * let a crafted record make the app read, upload and delete arbitrary files.
 */
export function isLocalFile(uri: string | null | undefined): uri is string {
  if (!uri || !uri.startsWith('file:')) return false;
  if (uri.includes('..') || /%2e%2e|%2f/i.test(uri)) return false;
  const base = pendingDir().uri.replace(/\/?$/, '/');
  const rest = uri.startsWith(base) ? uri.slice(base.length) : null;
  return !!rest && !rest.includes('/');
}
export const isDataUri = (uri: string | null | undefined): uri is string => !!uri && uri.startsWith('data:');
/** Not yet on the server: a local file or a data: URI. */
export const needsUpload = (uri: string | null | undefined): uri is string => isLocalFile(uri) || isDataUri(uri);

async function ensurePermission(source: 'camera' | 'library') {
  const res =
    source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!res.granted) {
    alert(
      source === 'camera' ? 'Camera access needed' : 'Photo access needed',
      'Allow access in your phone settings to add photos.',
    );
  }
  return res.granted;
}

/** Shrink to at most maxEdge on the long side, JPEG, then move into pending-uploads. */
async function prepare(asset: ImagePicker.ImagePickerAsset, maxEdge = MAX_EDGE): Promise<string> {
  const ctx = ImageManipulator.manipulate(asset.uri);
  const tooBig = Math.max(asset.width, asset.height) > maxEdge;
  if (tooBig) {
    ctx.resize(asset.width >= asset.height ? { width: maxEdge, height: null } : { width: null, height: maxEdge });
  }
  const rendered = await ctx.renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY });

  const dest = new File(pendingDir(), `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`);
  await new File(saved.uri).move(dest);
  return dest.uri;
}

export type PickOptions = {
  multiple?: boolean;
  /** Crop to a square in the picker (avatars). Ignored with multiple. */
  square?: boolean;
  /** Long-edge limit in px; default 1600. */
  maxEdge?: number;
};

/** Let the user take or choose photos. Returns local file URIs (empty if cancelled). */
export async function pickPhotos(source: 'camera' | 'library', multipleOrOptions: boolean | PickOptions = false): Promise<string[]> {
  const opts: PickOptions = typeof multipleOrOptions === 'boolean' ? { multiple: multipleOrOptions } : multipleOrOptions;
  if (!(await ensurePermission(source))) return [];
  const multiple = source === 'library' && !!opts.multiple;
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    quality: 1,
    allowsMultipleSelection: multiple,
    ...(opts.square && !multiple ? { allowsEditing: true, aspect: [1, 1] as [number, number] } : {}),
  };
  const result =
    source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled) return [];
  try {
    return await Promise.all(result.assets.map(a => prepare(a, opts.maxEdge)));
  } catch (e) {
    alert('Could not use that photo', (e as Error)?.message);
    return [];
  }
}

export async function pickPhoto(source: 'camera' | 'library', options: Omit<PickOptions, 'multiple'> = {}): Promise<string | null> {
  return (await pickPhotos(source, options))[0] ?? null;
}

/** Base64 body + mime type for a local file or data: URI, ready for the dashboard's JSON upload routes. */
export async function readForUpload(uri: string): Promise<{ data: string; mimeType: string }> {
  if (isDataUri(uri)) {
    const m = uri.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
    if (!m) throw new Error('Invalid image data');
    return { mimeType: m[1], data: m[2] };
  }
  if (!isLocalFile(uri)) throw new Error('Not a photo picked in this app');
  return { mimeType: 'image/jpeg', data: await new File(uri).base64() };
}

/** Best-effort delete of a pending-upload file once it's on the server (or discarded). */
export function deleteLocal(uri: string | null | undefined) {
  if (!isLocalFile(uri)) return;
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // already gone; nothing to do
  }
}
