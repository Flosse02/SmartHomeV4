import fs from 'fs';
import path from 'path';

const SETTINGS_PATH = path.join(process.cwd(), 'settings.json');

export const DEFAULTS = {
  location:       '',
  latitude:       null as number | null,
  longitude:      null as number | null,
  musicLocation:  '',
  photoLocation:  '',
  slideshowTimer: '5',
  idleTimeout:    '10',
  defaultTab:     'Pictures',
  theme:          'Dark',
  layout:         'Default',
  availablePages:  [] as string[],
  // Fire danger provider + chosen areas (see src/lib/fireDanger/).
  fireDanger:     { provider: 'emergencyWA', district: '', council: '' },
  // The first-run setup guide (components/SetupGuide.tsx) was finished.
  setupDone:      false,
  // Bureau of Meteorology warnings (lib/weatherWarnings.ts): a state, 'off', or '' = WA when the WA fire area is set.
  weatherWarnings: { state: '' as string },
  // Where the nightly backups go (lib/backup.ts); empty = ~/.smarthome-backups/auto.
  backupFolder:   '',
};

export function readSettings() {
  try {
    return { ...DEFAULTS, ...JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf-8')) };
  } catch {
    return DEFAULTS;
  }
}

const onWSL = (() => { try { return /microsoft/i.test(fs.readFileSync('/proc/version', 'utf8')); } catch { return false; } })();

/**
 * Tidy a folder typed or pasted in Settings: trims quotes and spaces, drops a trailing
 * slash, and on WSL turns a Windows path (C:\Users\me\Music) into /mnt/c/Users/me/Music.
 */
export function cleanFolder(v: unknown): string {
  let s = typeof v === 'string' ? v.trim().replace(/^["']|["']$/g, '').trim() : '';
  const win = s.match(/^([A-Za-z]):[\\/]*(.*)$/);
  if (win && onWSL) s = `/mnt/${win[1].toLowerCase()}/${win[2].replace(/\\/g, '/')}`;
  return s.length > 1 ? s.replace(/\/+$/, '') : s;
}

/**
 * The nightly backup holds every key, so it mustn't land somewhere the dashboard or
 * anything else serves: not inside this app's folder (public/ is served), the photo or
 * music folder. Must be a full path. '' = the default ~/.smarthome-backups/auto.
 */
export function checkBackupFolder(dir: string, s: { photoLocation?: string; musicLocation?: string }): string {
  if (!dir) return '';
  if (!path.isAbsolute(dir)) throw new Error('Backup folder: use a full path, like /media/pi/USB/smarthome');
  // Follows symlinks, also when the last folders don't exist yet (resolve the nearest one that does).
  const real = (p: string): string => {
    const full = path.resolve(p);
    try { return fs.realpathSync(full); } catch { /* not there yet */ }
    const parent = path.dirname(full);
    return parent === full ? full : path.join(real(parent), path.basename(full));
  };
  const target = real(dir);
  const inside = (root: string) => { const r = path.relative(real(root), target); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
  const blocked = [process.cwd(), s.photoLocation || path.join(process.cwd(), 'public/photos'), s.musicLocation].filter((x): x is string => !!x);
  if (blocked.some(inside)) throw new Error('Backup folder can’t be inside the dashboard, photo or music folder');
  return dir;
}

export function writeSettings(patch: Partial<typeof DEFAULTS>) {
  if ('musicLocation' in patch) patch.musicLocation = cleanFolder(patch.musicLocation);
  if ('photoLocation' in patch) patch.photoLocation = cleanFolder(patch.photoLocation);
  if ('backupFolder' in patch) patch.backupFolder = checkBackupFolder(cleanFolder(patch.backupFolder), { ...readSettings(), ...patch });
  const next = { ...readSettings(), ...patch };
  fs.writeFileSync(SETTINGS_PATH, JSON.stringify(next, null, 2));
  return next;
}