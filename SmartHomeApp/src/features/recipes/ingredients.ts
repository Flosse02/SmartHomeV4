// Ingredient text helpers, ported from SmartPan's util/cleanIngridents.ts.
// Shared by the importer, recipe detail, cooking mode and the shopping list.

/** Maps common unit spellings/plurals to one abbreviated form. */
const UNIT_ALIASES: Record<string, string> = {
  teaspoon: 'tsp', teaspoons: 'tsp', tsp: 'tsp', tsps: 'tsp',
  tablespoon: 'tbsp', tablespoons: 'tbsp', tbsp: 'tbsp', tbsps: 'tbsp', tbs: 'tbsp',
  cup: 'cup', cups: 'cup',
  ounce: 'oz', ounces: 'oz', oz: 'oz',
  pound: 'lb', pounds: 'lb', lb: 'lb', lbs: 'lb',
  gram: 'g', grams: 'g', g: 'g',
  kilogram: 'kg', kilograms: 'kg', kg: 'kg',
  milliliter: 'ml', milliliters: 'ml', millilitre: 'ml', millilitres: 'ml', ml: 'ml',
  liter: 'L', liters: 'L', litre: 'L', litres: 'L', l: 'L',
  pinch: 'pinch', pinches: 'pinch',
  clove: 'clove', cloves: 'clove',
  can: 'can', cans: 'can',
  slice: 'slice', slices: 'slice',
  bunch: 'bunch', bunches: 'bunch',
  handful: 'handful', handfuls: 'handful',
  sprig: 'sprig', sprigs: 'sprig',
  tin: 'tin', tins: 'tin',
  pack: 'pack', packs: 'pack', packet: 'packet', packets: 'packet',
  stick: 'stick', sticks: 'stick',
  head: 'head', heads: 'head',
  knob: 'knob', knobs: 'knob',
  dash: 'dash', dashes: 'dash',
  piece: 'piece', pieces: 'piece',
};

/** True if `raw` is a unit word we recognise (any spelling/plural). */
export function isKnownUnit(raw: string): boolean {
  return !!raw && Object.prototype.hasOwnProperty.call(UNIT_ALIASES, raw.toLowerCase().trim());
}

export function normaliseUnit(raw: string): string {
  if (!raw) return raw;
  return isKnownUnit(raw) ? UNIT_ALIASES[raw.toLowerCase().trim()] : raw;
}

export function capitalise(text: string): string {
  if (!text) return text;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Strips parenthetical asides from an ingredient name: leftover amount notes
 * the importer couldn't separate ("(50g) sugar") and prep notes
 * ("Apple (cored)"). Both clutter a shopping list line.
 */
export function cleanIngredientName(name: string): string {
  if (!name) return name;
  return name.replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
}

const FRACTIONS: [number, string][] = [
  [0.125, '1/8'],
  [0.25, '1/4'],
  [0.333, '1/3'],
  [0.5, '1/2'],
  [0.667, '2/3'],
  [0.75, '3/4'],
];

export function formatFraction(value: number) {
  const whole = Math.floor(value);
  const decimal = Number((value - whole).toFixed(3));
  const fraction = FRACTIONS.find(([k]) => Math.abs(decimal - k) < 0.02)?.[1] ?? '';
  if (whole && fraction) return `${whole} ${fraction}`;
  if (fraction) return fraction;
  if (decimal === 0) return String(whole);
  return String(Number(value.toFixed(2)));
}

/** Amount scaled from the recipe's base servings to `current`, as display text. */
export function scaleAmount(amount: number | null, base: number, current: number) {
  if (amount == null) return '';
  const scaled = (amount * current) / (base || 1);
  if (Number.isInteger(scaled)) return String(scaled);
  return formatFraction(Number(scaled.toFixed(3)));
}

/** "1 1/2" → 1.5, "1/4" → 0.25, "½" → 0.5, "1 and 1/2" → 1.5. */
export function parseFraction(input: string): number | null {
  if (!input) return null;
  input = input.trim();
  if (!input) return null;

  const unicode: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 0.333, '⅔': 0.667, '⅛': 0.125 };
  for (const [k, v] of Object.entries(unicode)) {
    if (input.includes(k)) return (parseInt(input.replace(k, '').trim(), 10) || 0) + v;
  }

  if (input.includes('and')) {
    const [a, b] = input.split('and').map(p => p.trim());
    const whole = parseFloat(a) || 0;
    if (b?.includes('/')) {
      const [n, d] = b.split('/');
      return whole + parseInt(n, 10) / parseInt(d, 10);
    }
    return whole;
  }

  // "1 1/2"
  const mixed = input.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) return parseInt(mixed[1], 10) + parseInt(mixed[2], 10) / parseInt(mixed[3], 10);

  if (input.includes('/')) {
    const [n, d] = input.split('/');
    const v = parseInt(n, 10) / parseInt(d, 10);
    return Number.isFinite(v) ? v : null;
  }

  const v = parseFloat(input);
  return Number.isFinite(v) ? v : null;
}

/** Amount text typed into a form ("1 1/2", "0.5", "½") → number, or null if blank/unparseable. */
export function parseAmountInput(text: string): number | null {
  return parseFraction(text.replace(',', '.'));
}

export function formatAmount(amount: number | null, unit: string | null) {
  return [amount != null ? formatFraction(Number(amount.toFixed(3))) : null, unit].filter(Boolean).join(' ');
}
