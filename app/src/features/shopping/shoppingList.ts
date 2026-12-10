// Shopping list, ported from SmartPan's shoppingList.ts. Plain module (no React)
// so the home-screen widget task (widget/widgetTask.ts) can use it too.
//
// Sync contract with the dashboard (smarthome-dashboard/src/app/api/shopping-note):
// - One record, { items, updatedAt }. Every PUT sends the WHOLE list.
// - Broadcast on change: { type: 'shopping_note_updated', note: { items, updatedAt } }.
// - Conflicts: whichever side has the newer updatedAt wins, wholesale.
import { getJSON, KEYS, setJSON } from '@/lib/storage';
import { req } from '@/net/api';
import { capitalise, cleanIngredientName, normaliseUnit } from '@/features/recipes/ingredients';

/** Mirrors the dashboard's ShoppingItem field for field. */
export interface ShoppingItem {
  id: string;
  name: string;
  amount: number | null;
  unit: string | null;
  checked: boolean;
  recipeTitles: string[];
}

export interface ShoppingNote {
  items: ShoppingItem[];
  updatedAt: string;
}

export type IngredientInput = { name: string; amount: number | null; unit: string | null };

// Epoch = never synced, so the server copy always wins the first reconcile.
const NEVER_SYNCED = new Date(0).toISOString();
export const MANUAL_SOURCE = 'Added by hand';

type Listener = (items: ShoppingItem[]) => void;
const listeners = new Set<Listener>();
/** Notified after every local write. */
export function onShoppingChange(fn: Listener) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

async function readState(): Promise<ShoppingNote> {
  const s = await getJSON<ShoppingNote | null>(KEYS.shoppingList, null);
  return s && Array.isArray(s.items) ? s : { items: [], updatedAt: NEVER_SYNCED };
}

type WriteOptions = {
  /** Data came from the server: don't PUT it straight back. */
  fromServer?: boolean;
  /** Keep the server's timestamp instead of stamping "now". */
  updatedAt?: string;
};

async function write(items: ShoppingItem[], options: WriteOptions = {}): Promise<ShoppingItem[]> {
  const note = { items, updatedAt: options.updatedAt ?? new Date().toISOString() };
  await setJSON(KEYS.shoppingList, note);
  listeners.forEach(l => l(items));
  if (!options.fromServer) {
    // Best effort. If it fails, the newer local updatedAt makes sync() push it on reconnect.
    req('/api/shopping-note', { method: 'PUT', json: note }).catch(() => {});
  }
  return items;
}

/** Read-modify-write under the queue. */
function mutate(fn: (items: ShoppingItem[]) => ShoppingItem[]) {
  return serial(async () => write(fn((await readState()).items.map(i => ({ ...i, recipeTitles: [...i.recipeTitles] })))));
}

// Names and units arrive free-typed or from several importers, so compare
// normalised forms or every spelling becomes its own line.
const normName = (n: string) => n.trim().toLowerCase().replace(/\s+/g, ' ');
const matchKey = (name: string, unit: string | null) => `${normName(name)}|${unit ? normaliseUnit(unit).toLowerCase() : ''}`;
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export const shoppingList = {
  getAll: async () => (await readState()).items,

  /**
   * Add ingredients. An UNCHECKED line with the same name + unit is merged
   * (amounts summed; null if either side has none) and the recipe recorded.
   * Checked lines are never merged into, so a tick isn't silently undone.
   */
  addIngredients: (ingredients: IngredientInput[], source: string) =>
    mutate(list => {
      for (const ing of ingredients) {
        const name = cleanIngredientName(ing.name);
        if (!name) continue;
        const unit = ing.unit?.trim() ? normaliseUnit(ing.unit.trim()) : null;
        const key = matchKey(name, unit);
        const existing = list.find(i => !i.checked && matchKey(i.name, i.unit) === key);
        if (existing) {
          existing.amount = existing.amount != null && ing.amount != null ? existing.amount + ing.amount : null;
          if (!existing.recipeTitles.includes(source)) existing.recipeTitles.push(source);
        } else {
          list.push({ id: newId(), name: capitalise(name), amount: ing.amount, unit, checked: false, recipeTitles: [source] });
        }
      }
      return list;
    }),

  toggleChecked: (id: string) => mutate(list => list.map(i => (i.id === id ? { ...i, checked: !i.checked } : i))),

  updateItem: (id: string, patch: Partial<Pick<ShoppingItem, 'name' | 'amount' | 'unit'>>) =>
    mutate(list => list.map(i => (i.id === id ? { ...i, ...patch } : i))),

  removeItem: (id: string) => mutate(list => list.filter(i => i.id !== id)),

  clearChecked: () => mutate(list => list.filter(i => !i.checked)),

  clearAll: () => mutate(() => []),

  /**
   * Adopt a server snapshot (WS broadcast) without PUTing it back. Applied
   * unconditionally: a broadcast is always the server's latest state, and the
   * server stamps updatedAt with ITS clock, so comparing against the phone's
   * clock could wrongly ignore a dashboard edit.
   */
  applyRemote: (note: ShoppingNote) =>
    serial(() => write(note.items ?? [], { fromServer: true, updatedAt: note.updatedAt })),

  /** Reconcile with the server (on mount and every reconnect). Newer side wins. */
  sync: () =>
    serial(async () => {
      const local = await readState();
      let remote: ShoppingNote;
      try {
        remote = await req<ShoppingNote>('/api/shopping-note');
      } catch {
        return local.items;
      }
      const remoteTime = new Date(remote.updatedAt ?? 0).getTime();
      const localTime = new Date(local.updatedAt).getTime();
      if (remoteTime > localTime) return write(remote.items ?? [], { fromServer: true, updatedAt: remote.updatedAt });
      if (localTime > remoteTime) req('/api/shopping-note', { method: 'PUT', json: local }).catch(() => {});
      return local.items;
    }),
};
