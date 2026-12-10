// Offline-first recipe sync, ported from SmartPan's api.ts + localStore.ts +
// recipePrefs.ts. Plain module (no React) so it can run from anywhere.
//
// Load-bearing rules, unchanged from SmartPan:
// - The dashboard server is the source of truth; ids are server-issued UUIDs.
// - A "temp-" id is the ONLY signal for "created offline, not on the server yet".
// - getRecipes() merges server + cache by id: temp- records are always kept;
//   non-temp records missing from the server were deleted there, so they go.
//   Otherwise the newer updatedAt wins.
// - Offline edits bump updatedAt locally and set editPending, so they win the
//   merge and get retried by pushPendingEdits().
// - Retries back off per record (5s doubling, capped at 5 min), never give up.
import { getJSON, KEYS, setJSON } from '@/lib/storage';
import { deleteLocal, needsUpload, readForUpload } from '@/lib/photos';
import { absoluteUrl, req } from '@/net/api';
import { decodeEntities } from './importer';
import type { CachedRecipe, Recipe, RecipeDraft } from './types';
import { isUnsynced } from './types';

const RETRY_BASE_DELAY_MS = 5_000;
const RETRY_MAX_DELAY_MS = 5 * 60_000;

const backoff = (attempts: number) => Math.min(RETRY_BASE_DELAY_MS * 2 ** (attempts - 1), RETRY_MAX_DELAY_MS);
const now = () => new Date().toISOString();

// ── Local cache ──────────────────────────────────────────────────────────────
// Every read-modify-write goes through `serial` so a background save, a
// reconnect sync and a live WS update can't interleave and drop each other.

let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

const readAll = () => getJSON<CachedRecipe[]>(KEYS.recipes, []);
const writeAll = (list: CachedRecipe[]) => setJSON(KEYS.recipes, list);

export const cache = {
  getAll: readAll,
  /** Replace the whole cache. Callers pass the complete, authoritative list. */
  setAll: (list: CachedRecipe[]) => serial(() => writeAll(list)),
  /** Apply a change to the whole list atomically. */
  update: (fn: (list: CachedRecipe[]) => CachedRecipe[]) => serial(async () => {
    const next = fn(await readAll());
    await writeAll(next);
    return next;
  }),
  upsert: (recipe: CachedRecipe) =>
    cache.update(all => {
      const i = all.findIndex(r => r.id === recipe.id);
      if (i === -1) return [recipe, ...all];
      const copy = [...all];
      copy[i] = { ...copy[i], ...recipe };
      return copy;
    }),
  remove: (id: string) => cache.update(all => all.filter(r => r.id !== id)),
  /** Swap a temp- record for its server copy, keeping its position. */
  replace: (oldId: string, real: CachedRecipe) =>
    cache.update(all => {
      const i = all.findIndex(r => r.id === oldId);
      const without = all.filter(r => r.id !== oldId && r.id !== real.id);
      without.splice(i === -1 ? 0 : Math.min(i, without.length), 0, real);
      return without;
    }),
  clear: () => serial(() => writeAll([])),
};

// ── Favourites (device-local, never sent to the server) ──────────────────────

export type PrefsMap = Record<string, { favourite?: boolean }>;

export const prefs = {
  getAll: () => getJSON<PrefsMap>(KEYS.recipePrefs, {}),
  async set(id: string, patch: { favourite?: boolean }) {
    const all = await prefs.getAll();
    all[id] = { ...all[id], ...patch };
    await setJSON(KEYS.recipePrefs, all);
    return all;
  },
  /** Carry a favourite across when a temp- id becomes a server id. */
  async rekey(oldId: string, newId: string) {
    const all = await prefs.getAll();
    if (all[oldId]) {
      all[newId] = all[oldId];
      delete all[oldId];
      await setJSON(KEYS.recipePrefs, all);
    }
    return all;
  },
};

// ── Server payloads ──────────────────────────────────────────────────────────

/** Strip device-only fields before anything goes to the server. */
function toServer(r: Partial<CachedRecipe>) {
  const {
    favourite: _f,
    editPending: _e,
    syncAttempts: _sa,
    nextRetryAt: _nr,
    editSyncAttempts: _esa,
    editNextRetryAt: _enr,
    ...rest
  } = r;
  return rest;
}

/**
 * If the image is still local (file:// or data:), upload it and swap in the
 * absolute server URL. Never throws: offline just leaves it local, and every
 * write/retry path calls this again.
 */
async function resolveImage<T extends { image?: string | null }>(data: T): Promise<T> {
  if (!needsUpload(data.image)) return data;
  try {
    const body = await readForUpload(data.image);
    const res = await req<{ url: string }>('/api/recipes/images', { method: 'POST', json: body, timeoutMs: 30000 });
    // SmartPan stored absolute URLs; the dashboard handles both, so keep that.
    const url = absoluteUrl(res.url) ?? res.url;
    deleteLocal(data.image);
    return { ...data, image: url };
  } catch {
    return data;
  }
}

// ── Operations ───────────────────────────────────────────────────────────────

/** Pull the server list and merge with the cache. Falls back to the cache when offline. */
export async function getRecipes(): Promise<CachedRecipe[]> {
  let remote: Recipe[];
  try {
    remote = await req<Recipe[]>('/api/recipes');
  } catch {
    return cache.getAll();
  }
  return cache.update(local => mergeRemote(local, remote));
}

function mergeRemote(local: CachedRecipe[], remote: Recipe[]): CachedRecipe[] {
  const remoteIds = new Set(remote.map(r => r.id));
  const map = new Map<string, CachedRecipe>();

  for (const r of local) {
    if (isUnsynced(r) || remoteIds.has(r.id)) map.set(r.id, r);
  }
  for (const r of remote) {
    const existing = map.get(r.id);
    if (!existing) {
      map.set(r.id, r);
      continue;
    }
    const remoteTime = new Date(r.updatedAt ?? 0).getTime();
    const localTime = new Date(existing.updatedAt ?? 0).getTime();
    map.set(r.id, remoteTime >= localTime ? r : existing);
  }

  // Keep unsynced (temp-) recipes first, then server order (newest first).
  return [...local.filter(isUnsynced), ...remote.map(r => map.get(r.id)!)];
}

/** Create: cache a temp- record immediately, then try the POST. Returns whichever exists. */
export async function createRecipe(draft: RecipeDraft): Promise<{ temp: CachedRecipe; real: Promise<CachedRecipe | null> }> {
  const temp: CachedRecipe = {
    ...draft,
    id: `temp-${Date.now()}`,
    source: 'local',
    createdAt: now(),
    updatedAt: now(),
  };
  await cache.upsert(temp);

  const real = (async () => {
    try {
      const resolved = await resolveImage(draft);
      const saved = await req<Recipe>('/api/recipes', { method: 'POST', json: toServer(resolved) });
      await cache.replace(temp.id, saved);
      return saved;
    } catch {
      return null; // stays temp-, pushUnsyncedRecipes() retries it
    }
  })();
  return { temp, real };
}

export async function updateRecipe(recipe: CachedRecipe): Promise<CachedRecipe> {
  // A temp- recipe isn't on the server yet: just update the cached copy, and
  // pushUnsyncedRecipes() will POST the latest version.
  if (isUnsynced(recipe)) {
    const updated = { ...recipe, updatedAt: now() };
    await cache.upsert(updated);
    return updated;
  }

  const resolved = await resolveImage(toServer(recipe) as CachedRecipe);
  const updated: CachedRecipe = { ...resolved, updatedAt: now() };
  await cache.upsert(updated);
  try {
    const real = await req<Recipe>('/api/recipes', { method: 'PUT', json: toServer(updated) });
    const clean = { ...real, editPending: false, editSyncAttempts: undefined, editNextRetryAt: undefined };
    await cache.upsert(clean);
    return clean;
  } catch {
    const pending = { ...updated, editPending: true };
    await cache.upsert(pending);
    return pending;
  }
}

export async function deleteRecipe(recipe: Pick<Recipe, 'id' | 'image'>) {
  await cache.remove(recipe.id);
  deleteLocal(recipe.image);
  if (isUnsynced(recipe)) return;
  try {
    await req(`/api/recipes?id=${encodeURIComponent(recipe.id)}`, { method: 'DELETE' });
  } catch {
    // Offline delete isn't queued (same as SmartPan): the next getRecipes()
    // brings it back from the server, so the user can delete it again.
  }
}

/** POST any temp- recipes whose backoff window has passed. Called on every reconnect. Returns [tempId, serverId] pairs. */
export async function pushUnsyncedRecipes(): Promise<[string, string][]> {
  const synced: [string, string][] = [];
  const t = Date.now();
  const due = (await cache.getAll()).filter(
    r => isUnsynced(r) && (!r.nextRetryAt || new Date(r.nextRetryAt).getTime() <= t),
  );
  for (const r of due) {
    try {
      const { id: _id, createdAt: _c, updatedAt: _u, source: _s, ...rest } = toServer(r) as CachedRecipe;
      const resolved = await resolveImage(rest);
      const saved = await req<Recipe>('/api/recipes', { method: 'POST', json: resolved });
      await cache.replace(r.id, saved);
      await prefs.rekey(r.id, saved.id);
      synced.push([r.id, saved.id]);
    } catch {
      const attempts = (r.syncAttempts ?? 0) + 1;
      await cache.upsert({ ...r, syncAttempts: attempts, nextRetryAt: new Date(t + backoff(attempts)).toISOString() });
    }
  }
  return synced;
}

/** PUT edits that failed offline, with the same backoff. Called on every reconnect. */
export async function pushPendingEdits(): Promise<void> {
  const t = Date.now();
  const due = (await cache.getAll()).filter(
    r => r.editPending && (!r.editNextRetryAt || new Date(r.editNextRetryAt).getTime() <= t),
  );
  for (const r of due) {
    try {
      const resolved = await resolveImage(toServer(r) as CachedRecipe);
      const real = await req<Recipe>('/api/recipes', { method: 'PUT', json: resolved });
      await cache.upsert({ ...real, editPending: false, editSyncAttempts: undefined, editNextRetryAt: undefined });
    } catch {
      const attempts = (r.editSyncAttempts ?? 0) + 1;
      await cache.upsert({ ...r, editSyncAttempts: attempts, editNextRetryAt: new Date(t + backoff(attempts)).toISOString() });
    }
  }
}

/**
 * Delete duplicate titles on the server, keeping the oldest of each. Titles are
 * normalised (entities decoded, whitespace collapsed, case-insensitive).
 * Returns how many were removed.
 */
export async function dedupeRecipes(): Promise<number> {
  const remote = await req<Recipe[]>('/api/recipes');
  const norm = (t: string) => decodeEntities(t || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const groups = new Map<string, Recipe[]>();
  for (const r of remote) {
    const k = norm(r.title);
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const toDelete = [...groups.values()].flatMap(g =>
    g.length < 2
      ? []
      : g
          .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
          .slice(1)
          .map(r => r.id),
  );
  for (const id of toDelete) {
    await req(`/api/recipes?id=${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
  }
  await getRecipes();
  return toDelete.length;
}
