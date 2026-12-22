// lib/env.ts — server-only access to service URLs and secrets.
//
// Next.js copies every NEXT_PUBLIC_* variable that browser code mentions into
// the page bundle, so tokens must never be read from components or hooks.
// Server code reads them here instead. Order: what was entered in the dashboard
// (Settings → Connections, lib/serverConfig.ts), then .env.local by its plain name
// (HA_TOKEN), then the old NEXT_PUBLIC_ name so an un-renamed .env.local keeps working.
// Read per request (never into a module-level constant), so a change in the
// dashboard applies without a restart.
import { CONFIG_KEYS, readConfig, type ConfigKey } from './serverConfig';

export function env(name: string): string {
  const saved = (CONFIG_KEYS as readonly string[]).includes(name) ? readConfig()[name as ConfigKey] : undefined;
  return (saved ?? process.env[name] ?? process.env[`NEXT_PUBLIC_${name}`] ?? '').trim();
}

/** Where a value comes from, for the Connections section. */
export function envSource(name: string): 'dashboard' | 'env' | null {
  if (readConfig()[name as ConfigKey]) return 'dashboard';
  return (process.env[name] ?? process.env[`NEXT_PUBLIC_${name}`] ?? '').trim() ? 'env' : null;
}

export const jellyfin = () => ({ url: env('JELLYFIN_URL').replace(/\/+$/, ''), key: env('JELLYFIN_API_KEY') });
export const jellyfinConfigured = () => { const j = jellyfin(); return !!j.url && !!j.key; };

/** Jellyfin item ids are 32 hex characters (dashes allowed). */
export const isJellyfinId = (s: unknown): s is string => typeof s === 'string' && /^[a-f0-9-]{32,36}$/i.test(s);

/** GET from Jellyfin with the key in a header, never in a URL a client sees. */
export function jellyfinGet(path: string, init: RequestInit = {}) {
  const { url, key } = jellyfin();
  return fetch(`${url}${path}`, { ...init, headers: { ...init.headers, 'X-Emby-Token': key }, cache: 'no-store' });
}
