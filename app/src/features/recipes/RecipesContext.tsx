import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { useSocket } from '@/net/SocketContext';
import * as sync from './recipeSync';
import type { PrefsMap } from './recipeSync';
import type { CachedRecipe, Recipe, RecipeDraft } from './types';

type RecipesContextType = {
  recipes: Recipe[];
  /** True until the cache has loaded, so screens don't flash "no recipes". */
  loading: boolean;
  refreshing: boolean;
  refresh: () => Promise<void>;
  /** Saves immediately (offline-safe) and returns the id to navigate to. */
  create: (draft: RecipeDraft) => Promise<string>;
  update: (recipe: Recipe) => Promise<void>;
  remove: (recipe: Recipe) => Promise<void>;
  toggleFavourite: (id: string) => Promise<void>;
  dedupe: () => Promise<number>;
  resetLocal: () => Promise<void>;
  getById: (id: string) => Recipe | undefined;
};

const RecipesContext = createContext<RecipesContextType | null>(null);

function withPrefs(list: CachedRecipe[], prefs: PrefsMap): Recipe[] {
  return list.map(r => {
    const { syncAttempts: _a, nextRetryAt: _b, editSyncAttempts: _c, editNextRetryAt: _d, ...recipe } = r;
    return prefs[r.id] ? { ...recipe, ...prefs[r.id] } : recipe;
  });
}

// Warm the image cache so recipes synced while online still show photos offline.
function prefetchImages(list: Recipe[]) {
  const urls = list.map(r => r.image).filter((u): u is string => !!u && /^https?:/.test(u));
  if (urls.length) Image.prefetch(urls).catch(() => {});
}

export function RecipesProvider({ children }: { children: React.ReactNode }) {
  const { subscribe, onConnect, status } = useSocket();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const prefsRef = useRef<PrefsMap>({});
  // temp- id → server id, so a screen opened on a just-saved recipe keeps
  // finding it after the server assigns the real id.
  const [aliases, setAliases] = useState<Record<string, string>>({});
  const addAlias = useCallback((from: string, to: string) => setAliases(a => ({ ...a, [from]: to })), []);

  const show = useCallback((list: CachedRecipe[]) => setRecipes(withPrefs(list, prefsRef.current)), []);

  // 1. Show the cache straight away.
  useEffect(() => {
    (async () => {
      const [list, p] = await Promise.all([sync.cache.getAll(), sync.prefs.getAll()]);
      prefsRef.current = p;
      show(list);
      setLoading(false);
    })();
  }, [show]);

  // 2. On every (re)connect: push offline creates and edits, then pull the merged list.
  const pullAll = useCallback(async () => {
    const synced = await sync.pushUnsyncedRecipes();
    synced.forEach(([from, to]) => addAlias(from, to));
    await sync.pushPendingEdits();
    prefsRef.current = await sync.prefs.getAll(); // pushUnsynced may have re-keyed favourites
    const list = await sync.getRecipes();
    show(list);
    prefetchImages(withPrefs(list, prefsRef.current));
  }, [show, addAlias]);

  useEffect(() => onConnect(() => void pullAll().catch(() => {})), [onConnect, pullAll]);

  // 3. Live updates from the dashboard / other devices. Ids are server UUIDs,
  //    so "already have this id?" filters out the echo of our own save.
  useEffect(() => {
    const subs = [
      subscribe('recipe_added', (msg: { recipe: Recipe }) => {
        sync.cache.update(all => (all.some(r => r.id === msg.recipe.id) ? all : [msg.recipe, ...all])).then(show);
      }),
      subscribe('recipe_updated', (msg: { recipe: Recipe }) => {
        sync.cache
          .update(all => all.map(r => (r.id === msg.recipe.id && !r.editPending ? msg.recipe : r)))
          .then(show);
      }),
      subscribe('recipe_deleted', (msg: { id: string }) => {
        sync.cache.remove(msg.id).then(show);
      }),
    ];
    return () => subs.forEach(u => u());
  }, [subscribe, show]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (status === 'online') await pullAll();
      else show(await sync.getRecipes());
    } finally {
      setRefreshing(false);
    }
  }, [pullAll, show, status]);

  const create = useCallback(
    async (draft: RecipeDraft) => {
      const { temp, real } = await sync.createRecipe(draft);
      show(await sync.cache.getAll());
      real.then(async saved => {
        if (!saved) return;
        addAlias(temp.id, saved.id);
        prefsRef.current = await sync.prefs.rekey(temp.id, saved.id);
        show(await sync.cache.getAll());
      });
      return temp.id;
    },
    [show, addAlias],
  );

  const update = useCallback(
    async (recipe: Recipe) => {
      await sync.updateRecipe(recipe);
      show(await sync.cache.getAll());
    },
    [show],
  );

  const remove = useCallback(
    async (recipe: Recipe) => {
      setRecipes(prev => prev.filter(r => r.id !== recipe.id));
      await sync.deleteRecipe(recipe);
    },
    [],
  );

  const toggleFavourite = useCallback(async (id: string) => {
    const next = !prefsRef.current[id]?.favourite;
    prefsRef.current = await sync.prefs.set(id, { favourite: next });
    setRecipes(prev => prev.map(r => (r.id === id ? { ...r, favourite: next } : r)));
  }, []);

  const dedupe = useCallback(async () => {
    const removed = await sync.dedupeRecipes();
    show(await sync.cache.getAll());
    return removed;
  }, [show]);

  const resetLocal = useCallback(async () => {
    await sync.cache.clear();
    show(await sync.getRecipes());
  }, [show]);

  const getById = useCallback(
    (id: string) => {
      const target = aliases[id] ?? id;
      return recipes.find(r => r.id === target);
    },
    [recipes, aliases],
  );

  const value = useMemo(
    () => ({ recipes, loading, refreshing, refresh, create, update, remove, toggleFavourite, dedupe, resetLocal, getById }),
    [recipes, loading, refreshing, refresh, create, update, remove, toggleFavourite, dedupe, resetLocal, getById],
  );
  return <RecipesContext.Provider value={value}>{children}</RecipesContext.Provider>;
}

export function useRecipes() {
  const ctx = useContext(RecipesContext);
  if (!ctx) throw new Error('useRecipes must be used inside RecipesProvider');
  return ctx;
}
