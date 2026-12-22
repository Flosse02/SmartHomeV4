// lib/serverConfig.ts — service addresses and keys entered in the dashboard (Settings →
// Connections), kept in data/config.json on the server (gitignored, never sent to a browser).
// lib/env.ts reads this first, then .env.local, so a fresh install needs no file editing.
import { randomBytes } from 'crypto';
import { readFileSync, statSync, mkdirSync, writeFileSync, renameSync } from 'fs';
import path from 'path';

const FILE = path.join(process.env.PETS_DATA_DIR ?? path.join(process.cwd(), 'data'), 'config.json');

/** Every setting the Connections section can save. */
export const CONFIG_KEYS = [
  'HA_URL', 'HA_TOKEN',
  'JELLYFIN_URL', 'JELLYFIN_API_KEY',
  'RADARR_URL', 'RADARR_KEY',
  'SONARR_URL', 'SONARR_KEY',
  'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET',
  'NEXTAUTH_SECRET',
] as const;
export type ConfigKey = (typeof CONFIG_KEYS)[number];
/** Shown back to the dashboard only as "saved", never as the value. */
export const SECRET_KEYS: ConfigKey[] = ['HA_TOKEN', 'JELLYFIN_API_KEY', 'RADARR_KEY', 'SONARR_KEY', 'GOOGLE_CLIENT_SECRET', 'NEXTAUTH_SECRET'];

let cache: { mtime: number; values: Partial<Record<ConfigKey, string>> } | null = null;

/** The usable values in a config file: known names, non-blank strings, trimmed. Restoring a
 *  backup checks and writes exactly this, so nothing can pass there and read differently here. */
export function parseConfig(text: string): Partial<Record<ConfigKey, string>> {
  const raw = JSON.parse(text) as Record<string, unknown> | null;
  const values: Partial<Record<ConfigKey, string>> = {};
  for (const k of CONFIG_KEYS) {
    const v = raw?.[k];
    if (typeof v === 'string' && v.trim()) values[k] = v.trim();
  }
  return values;
}

/** Saved values (re-read when the file changes; cheap enough to call per request). */
export function readConfig(): Partial<Record<ConfigKey, string>> {
  try {
    const mtime = statSync(FILE).mtimeMs;
    if (cache?.mtime === mtime) return cache.values;
    const values = parseConfig(readFileSync(FILE, 'utf8'));
    cache = { mtime, values };
    return values;
  } catch {
    return {};
  }
}

/** Merge `patch` into the saved config ('' clears a value). Atomic write. */
export function writeConfig(patch: Partial<Record<ConfigKey, string>>) {
  const next: Partial<Record<ConfigKey, string>> = { ...readConfig() };
  for (const k of CONFIG_KEYS) {
    if (!(k in patch)) continue;
    const v = (patch[k] ?? '').trim();
    if (v) next[k] = v;
    else delete next[k];
  }
  mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(next, null, 2), { mode: 0o600 });
  renameSync(tmp, FILE);
  cache = null;
}

/** NextAuth needs a secret: make one on first use instead of asking anyone to. */
export function ensureAuthSecret(): string {
  const existing = readConfig().NEXTAUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (existing && existing !== 'any-random-string') return existing;
  const secret = randomBytes(32).toString('base64url');
  writeConfig({ NEXTAUTH_SECRET: secret });
  return secret;
}
