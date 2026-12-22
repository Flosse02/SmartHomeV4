// lib/backup.ts — everything the dashboard keeps, as one JSON file (server-only).
// Settings → Data: "Download backup" and "Restore from file"; plus a nightly copy
// (src/instrumentation.ts → startAutoBackups) in ~/.smarthome-backups/auto, or in the
// folder chosen in Settings (settings.backupFolder, e.g. a USB stick), keeping the newest 7.
//
// Included: settings.json, recipes, shopping list, sticky notes, to-dos, pets with their
// photos and receipts, recipe images, and (unless left out) the saved connection keys and
// Google sign-in. Not included: kitchen timers (short-lived), and the slideshow/music
// folders (they're your own folders, often large).
//
// A backup file names each entry by a fixed relative path ("data/pets.json",
// "data/pet-files/<name>"); restore only writes those names, so a file can't write
// anywhere else. Before restoring, the current state is saved as a backup first.
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { SERVICES } from './connections';
import { env } from './env';
import { DATA_DIR } from './jsonStore';
import { parseConfig } from './serverConfig';
import { checkBackupFolder, readSettings } from './settings';

export const BACKUP_KIND = 'smarthome-backup';
const VERSION = 1;
const KEEP_AUTO = 7;
const MAX_FILE_BYTES = 25 * 1024 * 1024;

type Entry = { text: string } | { base64: string };
export type Backup = { kind: typeof BACKUP_KIND; version: number; createdAt: string; withKeys: boolean; files: Record<string, Entry> };
export type BackupInfo = { name: string; path: string; createdAt: string; bytes: number };

const CWD_DATA = path.join(process.cwd(), 'data');

/** Single files: backup name → where it lives. */
function files(withKeys: boolean): Record<string, string> {
  const f: Record<string, string> = {
    'settings.json': path.join(process.cwd(), 'settings.json'),
    'data/recipes.json': path.join(CWD_DATA, 'recipes.json'),
    'data/shopping-note.json': path.join(CWD_DATA, 'shopping-note.json'),
    'data/notes.json': path.join(DATA_DIR, 'notes.json'),
    'data/pets.json': path.join(DATA_DIR, 'pets.json'),
    'data/todos.json': path.join(DATA_DIR, 'todos.json'),
  };
  if (withKeys) {
    f['data/config.json'] = path.join(DATA_DIR, 'config.json');
    f['data/google-account.json'] = path.join(DATA_DIR, 'google-account.json');
  }
  return f;
}
/** Folders of binary files: backup prefix → folder. */
const FOLDERS: Record<string, string> = {
  'data/pet-files/': path.join(DATA_DIR, 'pet-files'),
  'data/recipe-images/': path.join(CWD_DATA, 'recipe-images'),
};
const SECRET = new Set(['data/config.json', 'data/google-account.json']);
const SAFE_NAME = /^[\w.-]{1,200}$/;

/** Where a backup entry name goes on disk, or null if it isn't one we know. */
function target(name: string): string | null {
  const single = files(true)[name];
  if (single) return single;
  for (const [prefix, dir] of Object.entries(FOLDERS)) {
    if (!name.startsWith(prefix)) continue;
    const base = name.slice(prefix.length);
    return SAFE_NAME.test(base) && !base.startsWith('.') ? path.join(dir, base) : null;
  }
  return null;
}

export async function createBackup(withKeys = true): Promise<Backup> {
  const out: Record<string, Entry> = {};
  for (const [name, file] of Object.entries(files(withKeys))) {
    const text = await fs.readFile(file, 'utf8').catch(() => null);
    if (text !== null) out[name] = { text };
  }
  for (const [prefix, dir] of Object.entries(FOLDERS)) {
    const names = await fs.readdir(dir).catch(() => [] as string[]);
    for (const n of names) {
      if (!SAFE_NAME.test(n) || n.startsWith('.') || n.endsWith('.tmp')) continue;
      const stat = await fs.stat(path.join(dir, n)).catch(() => null);
      if (!stat?.isFile() || stat.size > MAX_FILE_BYTES) continue;
      out[prefix + n] = { base64: (await fs.readFile(path.join(dir, n))).toString('base64') };
    }
  }
  return { kind: BACKUP_KIND, version: VERSION, createdAt: new Date().toISOString(), withKeys, files: out };
}

export const backupName = (b: Pick<Backup, 'createdAt'>, prefix = 'smarthome-backup') =>
  `${prefix}-${b.createdAt.slice(0, 16).replace(/[T:]/g, '-')}.json`;

/** Checks a parsed file is a backup; returns why not, or null. */
export function invalid(b: unknown): string | null {
  const x = b as Partial<Backup> | null;
  if (!x || x.kind !== BACKUP_KIND || typeof x.files !== 'object' || !x.files) return 'That isn’t a SmartHome backup file';
  if (typeof x.version !== 'number' || x.version > VERSION) return 'That backup is from a newer version: update the dashboard first';
  for (const [name, e] of Object.entries(x.files)) {
    if (!target(name)) return `Unexpected file in the backup: ${name}`;
    const ok = e && (typeof (e as { text?: unknown }).text === 'string' || typeof (e as { base64?: unknown }).base64 === 'string');
    if (!ok) return `Damaged entry in the backup: ${name}`;
    if (name.endsWith('.json') && 'text' in e) {
      try { JSON.parse(e.text); } catch { return `Damaged file in the backup: ${name}`; }
    }
  }
  return null;
}

/** Does this backup carry connection keys or the Google sign-in? */
export const hasSecrets = (b: unknown) => Object.keys((b as Partial<Backup> | null)?.files ?? {}).some(n => SECRET.has(n));

const CONFIG_ENTRY = 'data/config.json';
const origin = (u: string) => { try { return new URL(u).origin; } catch { return ''; } };

/**
 * Same rule as /api/setup: a key only goes to the address it was saved for. A config with an
 * address but no key would pair that address with the key in .env.local, so it's refused
 * unless the address is the one in use now. Returns why not, or null.
 */
function strayAddress(b: Backup): string | null {
  const e = b.files[CONFIG_ENTRY];
  if (!e) return null;
  const config = parseConfig(contents(CONFIG_ENTRY, e).toString());
  for (const s of SERVICES) {
    if (!s.urlKey || !config[s.urlKey] || config[s.keyKey]) continue;
    const envKey = process.env[s.keyKey] ?? process.env[`NEXT_PUBLIC_${s.keyKey}`];
    if (envKey && origin(config[s.urlKey]!) !== origin(env(s.urlKey))) return `The backup has a new ${s.name} address without its key. Set ${s.name} up in Connections instead`;
  }
  return null;
}

/** What gets written for an entry; the config is reduced to the values the server would read. */
function contents(name: string, e: Entry): string | Buffer {
  const data = 'text' in e ? e.text : Buffer.from(e.base64, 'base64');
  return name === CONFIG_ENTRY ? JSON.stringify(parseConfig(data.toString()), null, 2) : data;
}

async function writeAtomic(file: string, data: string | Buffer, secret: boolean) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.restore.tmp`;
  await fs.writeFile(tmp, data, secret ? { mode: 0o600 } : undefined);
  await fs.rename(tmp, file);
}

/**
 * Restore a backup. Saves the current state first (returned as `saved`). Files the backup
 * doesn't have are left alone, so a backup without keys keeps the keys already saved here.
 */
export async function restoreBackup(b: Backup): Promise<{ restored: number; saved: string }> {
  const why = invalid(b) ?? strayAddress(b);
  if (why) throw new Error(why);
  const before = await createBackup(true);
  const savedDir = path.join(backupRoot(), 'before-restore');
  await fs.mkdir(savedDir, { recursive: true, mode: 0o700 });
  const saved = path.join(savedDir, backupName(before));
  await fs.writeFile(saved, JSON.stringify(before), { mode: 0o600 });

  let restored = 0;
  for (const [name, e] of Object.entries(b.files)) {
    const file = target(name)!;
    await writeAtomic(file, contents(name, e), SECRET.has(name));
    restored++;
  }
  return { restored, saved };
}

// ── Automatic backups ────────────────────────────────────────────────────────

const backupRoot = () => path.join(os.homedir(), '.smarthome-backups');
/** Checked on every use, not just on save: the photo folder can change later, or a restore bring in another settings.json. */
export const autoDir = () => {
  const s = readSettings();
  try {
    const dir = checkBackupFolder(s.backupFolder, s);
    if (dir) return dir;
  } catch { /* not allowed any more: use the default */ }
  return path.join(backupRoot(), 'auto');
};

export async function listAutoBackups(): Promise<BackupInfo[]> {
  const dir = autoDir();
  const names = (await fs.readdir(dir).catch(() => [] as string[])).filter(n => /^smarthome-auto-.*\.json$/.test(n));
  const infos = await Promise.all(names.map(async n => {
    const stat = await fs.stat(path.join(dir, n)).catch(() => null);
    return stat ? { name: n, path: path.join(dir, n), createdAt: stat.mtime.toISOString(), bytes: stat.size } : null;
  }));
  return infos.filter((i): i is BackupInfo => !!i).sort((a, b) => b.name.localeCompare(a.name));
}

export async function readAutoBackup(name: string): Promise<Backup> {
  if (!/^smarthome-auto-[\w-]+\.json$/.test(name)) throw new Error('Unknown backup');
  return JSON.parse(await fs.readFile(path.join(autoDir(), name), 'utf8'));
}

/** Write today's automatic backup (once a day) and keep the newest KEEP_AUTO. */
export async function autoBackup(): Promise<string | null> {
  const dir = autoDir();
  const b = await createBackup(true);
  const name = `smarthome-auto-${b.createdAt.slice(0, 10)}.json`;
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  await fs.writeFile(path.join(dir, `${name}.tmp`), JSON.stringify(b), { mode: 0o600 });
  await fs.rename(path.join(dir, `${name}.tmp`), path.join(dir, name));
  const all = await listAutoBackups();
  for (const old of all.slice(KEEP_AUTO)) await fs.unlink(old.path).catch(() => {});
  return name;
}

type G = typeof globalThis & { __smarthomeAutoBackup?: ReturnType<typeof setInterval> };

/** Started once per server process (instrumentation.ts): a backup now if today's is missing, then every 6 h checks again. */
export function startAutoBackups() {
  const g = globalThis as G;
  if (g.__smarthomeAutoBackup) return;
  const run = async () => {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const list = await listAutoBackups();
      if (!list.some(b => b.name.includes(today))) await autoBackup();
    } catch (e) {
      console.error('[backup] automatic backup failed:', (e as Error).message);
    }
  };
  setTimeout(run, 60_000);
  g.__smarthomeAutoBackup = setInterval(run, 6 * 3600_000);
}
