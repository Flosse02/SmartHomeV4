// Recipe import from a web page, ported from SmartPan's api.importUrl.
// Two tiers: the page's own schema.org JSON-LD Recipe (preferred), then the
// Spoonacular extract API as a fallback (needs EXPO_PUBLIC_SPOONACULAR_KEY).
// Runs on the phone, like SmartPan did; the dashboard's /api/recipes/import is
// a simpler JSON-LD-only version.
import { isKnownUnit, normaliseUnit, parseFraction } from './ingredients';
import type { Ingredient, Note, RecipeDraft, Step } from './types';

const SPOONACULAR_KEY = process.env.EXPO_PUBLIC_SPOONACULAR_KEY;
const FETCH_TIMEOUT_MS = 15000;

export function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/&rsquo;/g, '’')
    .replace(/&lsquo;/g, '‘')
    .replace(/&ldquo;/g, '“')
    .replace(/&rdquo;/g, '”')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    // &lt;/&gt; last so they can't re-open tag-like text mid-decode
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

/** Free-text ingredient line → { amount, unit, name }. */
export function parseIngredient(raw: string): Ingredient {
  if (!raw) return { amount: null, unit: null, name: '' };
  const cleaned = decodeEntities(raw.replace(/\([^)]*\b(g|ml|kg|l|oz)\b[^)]*\)/gi, ''))
    .replace(/\s+/g, ' ')
    .trim()
    // "1 and 1/2 cups" → "1 1/2 cups", so the amount pattern below sees one number.
    .replace(/^(\d+)\s+and\s+(\d+\/\d+)/i, '$1 $2');

  const match = cleaned.match(/^([\d\s/.½¼¾⅓⅔⅛]+)?\s*([A-Za-z-]+)?\s+(.*)$/);
  if (!match) return { amount: null, unit: null, name: cleaned };

  const amount = parseFraction(match[1]?.trim() ?? '');
  const word = match[2] ?? '';
  const rest = match[3]?.trim() ?? '';
  // Only a recognised unit word counts as the unit. Anything else belongs to
  // the name: "2 large eggs" → 2 × "large eggs", "Salt to taste" → name only.
  if (word && isKnownUnit(word)) return { amount, unit: normaliseUnit(word), name: rest || cleaned };
  if (amount == null) return { amount: null, unit: null, name: cleaned };
  return { amount, unit: null, name: [word, rest].filter(Boolean).join(' ') || cleaned };
}

const NOTE_PATTERNS = [/note/i, /make ahead/i, /storage/i, /freez/i, /\btip\b/i, /special tools/i, /substitut/i, /pro tip/i, /leftover/i];

/** Splits instruction lines into cooking steps vs note-like asides. */
export function classifySteps(lines: string[]): { steps: Step[]; notes: Note[] } {
  const steps: Step[] = [];
  const notes: Note[] = [];
  for (const line of lines) {
    const text = decodeEntities(line).trim();
    if (!text) continue;
    (NOTE_PATTERNS.some(p => p.test(text)) ? notes : steps).push({ text });
  }
  return { steps, notes };
}

/** ISO 8601 duration ("PT1H30M") → whole minutes. */
function parseISODuration(iso?: unknown): number | undefined {
  if (typeof iso !== 'string') return undefined;
  const m = iso.match(/P(?:\d+D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/i);
  if (!m) return undefined;
  const total = parseInt(m[1] || '0', 10) * 60 + parseInt(m[2] || '0', 10);
  return total > 0 ? total : undefined;
}

/** recipeYield: "4", "4 servings", 4, or an array of those. */
function parseYield(y: any): number {
  if (Array.isArray(y)) y = y[0];
  if (typeof y === 'number') return y;
  if (typeof y === 'string') {
    const m = y.match(/\d+/);
    return m ? parseInt(m[0], 10) : 4;
  }
  return 4;
}

/** Only web images are accepted from a page; never file:, data: or other schemes. */
const webOnly = (u: unknown): string | null => (typeof u === 'string' && /^https?:\/\//i.test(u.trim()) ? u.trim() : null);

/** image: a string, an ImageObject, or an array of either. */
function parseImage(img: any): string | null {
  if (!img) return null;
  if (Array.isArray(img)) img = img[0];
  if (typeof img === 'string') return webOnly(img);
  if (typeof img === 'object') return webOnly(img.url);
  return null;
}

/** recipeInstructions: a string, string[], or HowToStep/HowToSection objects. */
function flattenInstructions(instr: any): string[] {
  if (!instr) return [];
  if (typeof instr === 'string') {
    return instr.replace(/<[^>]+>/g, '\n').split('\n').map(s => s.trim()).filter(Boolean);
  }
  if (Array.isArray(instr)) {
    return instr.flatMap((item: any) => {
      if (typeof item === 'string') return [item];
      if (item && typeof item === 'object') {
        if (item.itemListElement) return flattenInstructions(item.itemListElement);
        if (item.text) return [item.text];
        if (item.name) return [item.name];
      }
      return [];
    });
  }
  return [];
}

/** Recursively finds a JSON-LD node with @type Recipe. */
function findRecipeNode(node: any): any | null {
  if (!node) return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findRecipeNode(item);
      if (found) return found;
    }
    return null;
  }
  if (typeof node === 'object') {
    const type = node['@type'];
    const isRecipe = Array.isArray(type)
      ? type.some((t: unknown) => typeof t === 'string' && t.toLowerCase() === 'recipe')
      : typeof type === 'string' && type.toLowerCase() === 'recipe';
    if (isRecipe) return node;
    if (node['@graph']) return findRecipeNode(node['@graph']);
    if (node.mainEntity) return findRecipeNode(node.mainEntity);
  }
  return null;
}

function extractJsonLdRecipe(html: string): any | null {
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    try {
      const found = findRecipeNode(JSON.parse(m[1].trim()));
      if (found) return found;
    } catch {
      // malformed block; keep looking
    }
  }
  return null;
}

/** Best-effort scrape of a "Notes" section (schema.org has no field for it). */
function scrapeNotesFromHtml(html: string): Note[] {
  const patterns = [
    /class="[^"]*tasty-recipes-notes-body[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
    /class="[^"]*wprm-recipe-notes[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
    /class="[^"]*recipe-notes[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
  ];
  for (const p of patterns) {
    const m = html.match(p);
    if (!m) continue;
    const items = m[1]
      .split(/<\/(?:li|p)>/i)
      .map(chunk => decodeEntities(chunk.replace(/<[^>]+>/g, '')).trim())
      .filter(Boolean);
    if (items.length) return items.map(text => ({ text }));
  }
  return [];
}

async function fetchWithTimeout(url: string, init?: RequestInit) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPageHtml(url: string): Promise<string> {
  try {
    const res = await fetchWithTimeout(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SmartHomeApp/1.0)' } });
    return res.ok ? await res.text() : '';
  } catch {
    return '';
  }
}

function toTags(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.filter((t): t is string => typeof t === 'string').map(t => t.trim()).filter(Boolean);
  if (typeof raw === 'string') return raw.split(',').map(t => t.trim()).filter(Boolean);
  return [];
}

export async function importRecipeFromUrl(url: string): Promise<RecipeDraft> {
  const html = await fetchPageHtml(url);
  const ld = html ? extractJsonLdRecipe(html) : null;

  if (ld) {
    const { steps, notes } = classifySteps(flattenInstructions(ld.recipeInstructions));
    return {
      title: decodeEntities(ld.name ?? ''),
      description: typeof ld.description === 'string' ? decodeEntities(ld.description.replace(/<[^>]+>/g, '')) : undefined,
      image: parseImage(ld.image),
      servings: parseYield(ld.recipeYield),
      prepTime: parseISODuration(ld.prepTime),
      cookTime: parseISODuration(ld.cookTime),
      ingredients: (Array.isArray(ld.recipeIngredient) ? ld.recipeIngredient : []).map((i: string) => parseIngredient(i)),
      steps,
      notes: notes.length ? notes : scrapeNotesFromHtml(html),
      tags: toTags(ld.recipeCategory ?? ld.keywords),
      url,
    };
  }

  if (!SPOONACULAR_KEY) {
    throw new Error("This page has no recipe data the app can read, and the Spoonacular fallback isn't set up.");
  }

  let res: Response;
  try {
    res = await fetchWithTimeout(
      `https://api.spoonacular.com/recipes/extract?url=${encodeURIComponent(url)}&apiKey=${SPOONACULAR_KEY}`,
    );
  } catch {
    throw new Error('Could not reach the recipe service. Check your internet connection.');
  }
  if (!res.ok) throw new Error(`Couldn't read a recipe from that page (HTTP ${res.status}).`);
  const data = await res.json();

  let lines: string[] = [];
  if (data.analyzedInstructions?.some((g: any) => (g.steps ?? []).length > 0)) {
    for (const g of data.analyzedInstructions) for (const s of g.steps ?? []) lines.push(s.step || '');
  } else if (data.instructions) {
    lines = String(data.instructions)
      .replace(/<\/?(li|p|br)[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .split('\n')
      .map(l => l.trim())
      .filter(Boolean);
  }
  const { steps, notes } = classifySteps(lines);

  return {
    title: data.title ?? '',
    description: typeof data.summary === 'string' ? decodeEntities(data.summary.replace(/<[^>]+>/g, '')) : undefined,
    image: webOnly(data.image),
    servings: data.servings || 4,
    prepTime: data.preparationMinutes > 0 ? data.preparationMinutes : undefined,
    cookTime: data.cookingMinutes > 0 ? data.cookingMinutes : undefined,
    ingredients: (data.extendedIngredients ?? []).map((i: any) => parseIngredient(i.original || i.originalString || '')),
    steps,
    notes: notes.length ? notes : html ? scrapeNotesFromHtml(html) : [],
    tags: toTags(data.dishTypes),
    url,
  };
}
