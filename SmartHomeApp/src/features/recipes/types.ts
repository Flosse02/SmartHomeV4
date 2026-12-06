// Recipe shape shared with the dashboard (smarthome-dashboard/src/app/types/recipe.ts)
// and the WebSocket contract (recipe_added / recipe_updated / recipe_deleted).

export interface Ingredient {
  amount: number | null;
  unit: string | null;
  name: string;
}

export interface Step {
  text: string;
}

export interface Note {
  text: string;
}

export interface Recipe {
  id: string;
  title: string;
  description?: string;
  image?: string | null;
  servings: number;
  prepTime?: number;
  cookTime?: number;
  tags: string[];
  ingredients: Ingredient[];
  steps: Step[];
  notes: Note[];
  /** Original web page, set on import. The dashboard's "View original" link reads this. */
  url?: string;
  source: 'local' | 'server';
  createdAt: string;
  updatedAt: string;

  // ── Device-local only, never sent to the server ──
  /** Merged in from recipe prefs. */
  favourite?: boolean;
  /** An edit whose PUT failed offline; retried by pushPendingEdits. */
  editPending?: boolean;
}

/** What the add/edit form and the importer produce: a recipe without server-owned fields. */
export type RecipeDraft = Omit<Recipe, 'id' | 'source' | 'createdAt' | 'updatedAt' | 'favourite' | 'editPending'>;

/** Retry bookkeeping stored on cached recipes alongside the recipe itself. */
export type CachedRecipe = Recipe & {
  syncAttempts?: number;
  nextRetryAt?: string;
  editSyncAttempts?: number;
  editNextRetryAt?: string;
};

export const CATEGORIES = ['Breakfast', 'Lunch', 'Dinner', 'Dessert', 'Snack', 'Quick', 'Vegetarian', 'Vegan'];

/** "temp-" id prefix = created offline, not yet on the server. The only signal used for that. */
export const isUnsynced = (r: Pick<Recipe, 'id'>) => r.id.startsWith('temp-');
export const isPendingSync = (r: Pick<Recipe, 'id' | 'editPending'>) => isUnsynced(r) || !!r.editPending;

export function fmtMinutes(min?: number) {
  if (!min) return null;
  if (min < 60) return `${min}m`;
  return `${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}m` : ''}`;
}
