// lib/weatherWarnings.ts — current Bureau of Meteorology warnings for one state (server-only).
//
// Source: the Bureau's public RSS warning summaries, one per state
// (https://reg.bom.gov.au/fwo/IDZ000nn.warnings_<state>.xml): free, no key, for
// personal non-commercial use. The feed says to re-read it at most every 10 minutes
// (<ttl>10</ttl>), so it's cached 10 minutes on globalThis. The Bureau says RSS
// shouldn't be anyone's only source during an emergency: the UI links to the warning.
//
// Everything comes from the saved location (Settings → Location): the point is looked up in
// the Bureau's own district boundaries (data/warning-districts.json, built by
// scripts/build-warning-districts.py), which gives the state and the names its warnings use.
// The server decides here, once, for kiosk and phone:
//  - marine-only warnings are left out;
//  - `near`: the warning names the location's forecast district, fire weather district,
//    council (WA), town or capital city, or covers the whole state;
//  - `severe`: the kinds worth a pop-up/notification (never a cancellation);
//  - `alert` = near && severe.
// Heatwave titles only say the state ("Heatwave Warning (WA)"), so the districts are read
// from the state's heatwave page, cached the same way.
import path from 'path';
import { findArea } from './areaLookup';
import { waCouncilAt } from './fireDanger/emergencyWA';
import type { WeatherWarning, WeatherWarnings, WarningState } from './weatherWarningTypes';
import { readSettings } from './settings';

export * from './weatherWarningTypes';

const FEEDS: Record<WarningState, string> = {
  NSW: 'IDZ00054.warnings_nsw', NT: 'IDZ00055.warnings_nt', QLD: 'IDZ00056.warnings_qld', SA: 'IDZ00057.warnings_sa',
  TAS: 'IDZ00058.warnings_tas', VIC: 'IDZ00059.warnings_vic', WA: 'IDZ00060.warnings_wa',
};
const TTL_MS = 10 * 60 * 1000;

const BASE = 'https://reg.bom.gov.au';
type Entry = { text: string | null; at: number; pending: Promise<string> | null };
const g = globalThis as unknown as { __bomWarnings?: Map<string, Entry> };
const cache = (g.__bomWarnings ??= new Map());

async function read(url: string, pick: (text: string) => string = t => t): Promise<string> {
  let e = cache.get(url);
  if (!e) { e = { text: null, at: 0, pending: null }; cache.set(url, e); }
  if (e.text !== null && Date.now() - e.at < TTL_MS) return e.text;
  if (e.pending) return e.pending;
  const entry = e;
  entry.pending = (async () => {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(10_000), cache: 'no-store', headers: { 'User-Agent': 'smarthome-dashboard' } });
      if (!res.ok) throw new Error(`Bureau of Meteorology feed returned ${res.status}`);
      entry.text = pick(await res.text());
      return entry.text;
    } catch (err) {
      if (entry.text !== null) return entry.text; // keep the last good copy
      throw err;
    } finally {
      entry.at = Date.now();
      entry.pending = null;
    }
  })();
  return entry.pending;
}

const decode = (s: string) => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .trim();
const tag = (item: string, name: string) => decode(item.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1] ?? '');

const MARINE = /marine wind|coastal waters|ocean wind|hazardous surf|damaging waves|high seas|gale warning|storm force wind warning|hurricane force wind/i;

export function kindOf(title: string): WeatherWarning['kind'] {
  const t = title.toLowerCase();
  if (t.includes('tropical cyclone') || t.includes('cyclone')) return 'cyclone';
  if (t.includes('thunderstorm')) return 'storm';
  if (t.includes('flood')) return 'flood';
  if (t.includes('heatwave') || t.includes('heat ')) return 'heat';
  if (t.includes('fire weather') || t.includes('bushfire')) return 'fire';
  if (t.includes('frost') || t.includes('sheep graziers') || t.includes('cold')) return 'cold';
  if (t.includes('tsunami')) return 'tsunami';
  if (t.includes('wind') || t.includes('severe weather')) return 'wind';
  return 'other';
}

/** Worth interrupting for, if near: severe storms/weather, cyclones, flood (moderate or major), heatwaves, fire weather, tsunami. */
export function isSevere(title: string): boolean {
  const t = title.toLowerCase();
  if (/cancel|final /.test(t)) return false;
  if (t.includes('flood')) return /moderate|major/.test(t);
  return /severe|tropical cyclone|tsunami|heatwave|fire weather|extreme/.test(t);
}

const CAPITALS: [string, number, number][] = [
  ['Perth', -31.95, 115.86], ['Adelaide', -34.93, 138.6], ['Melbourne', -37.81, 144.96], ['Sydney', -33.87, 151.21],
  ['Brisbane', -27.47, 153.03], ['Hobart', -42.88, 147.33], ['Darwin', -12.46, 130.84], ['Canberra', -35.28, 149.13],
];
const CITY_KM = 50;

export type WarningArea = { state: WarningState; places: string[] };
let lastArea: { key: string; area: WarningArea | null } | null = null;

/** State and place names for the saved location; null when there's none, or it isn't in Australia. */
export function warningArea(): WarningArea | null {
  const { location, latitude: lat, longitude: lon } = readSettings();
  if (typeof lat !== 'number' || typeof lon !== 'number') return null;
  const key = `${lat},${lon},${location}`;
  if (lastArea?.key === key) return lastArea.area;

  const file = path.join(process.cwd(), 'src', 'lib', 'data', 'warning-districts.json');
  const forecast = findArea(file, lat, lon, 'forecast');
  const fire = findArea(file, lat, lon, 'fire');
  const code = forecast?.state ?? fire?.state;
  const state = (code === 'ACT' ? 'NSW' : code) as WarningState | undefined; // one feed for both
  let area: WarningArea | null = null;
  if (state && state in FEEDS) {
    const km = (la: number, lo: number) => Math.hypot(la - lat, (lo - lon) * Math.cos((lat * Math.PI) / 180)) * 111;
    const city = CAPITALS.find(([, la, lo]) => km(la, lo) <= CITY_KM)?.[0];
    const council = state === 'WA' ? waCouncilAt(lat, lon)?.replace(/^(city|shire|town) of\s+/i, '') : null;
    const town = String(location ?? '').split(',')[0].trim();
    const names = [forecast?.name, fire?.name, council, town, ...(city ? [city, `${city} Metropolitan`, `${city} and Surrounds`] : [])];
    area = { state, places: [...new Set(names.filter((n): n is string => !!n))] };
  }
  lastArea = { key, area };
  return area;
}

/** Is `place` one of the areas listed? Whole names only: "West Coast" isn't "Upper West Coast". */
export function names(text: string, place: string): boolean {
  const p = place.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  return new RegExp(
    `(?:^|[,:;(/-]|\\b(?:for|and|of|the|in|near|over|around))\\s*${p}(?=\\s*(?:$|[,.;:)/-]|\\b(?:and|area|areas|region|district|districts|forecast|fire|council|metropolitan)\\b))`, 'i',
  ).test(text.trim());
}

type HeatGroup = { label: string; areas: string };
/** "Severe Heatwave Warning for: South Coast District" lines from a state's heatwave page. */
export function heatGroups(html: string): HeatGroup[] {
  return [...html.matchAll(/<b>\s*([^<]*Heatwave Warning) for:\s*<\/b>([^<]*)/gi)]
    .map(m => ({ label: decode(m[1]), areas: decode(m[2]).replace(/\s+/g, ' ') }))
    .filter(x => x.areas);
}

/** Which part of a heatwave warning matters here: the one covering this place, else the first still active. */
function heatFor(groups: HeatGroup[], places: string[]) {
  const active = groups.filter(x => !/cancel/i.test(x.label));
  const hit = (list: HeatGroup[]) => list.find(x => places.some(p => names(x.areas, p)));
  const mine = hit(active) ?? hit(groups);
  const show = mine ?? active[0] ?? groups[0];
  return { title: `${show.label} for ${show.areas}`, near: !!mine };
}

export function parseWarnings(xml: string, state: WarningState, places: string[], heat: HeatGroup[] | null = null): WeatherWarning[] {
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  const out: WeatherWarning[] = [];
  for (const it of items) {
    const raw = tag(it, 'title');
    if (!raw || MARINE.test(raw)) continue;
    let title = raw.replace(/\s+/g, ' ').replace(/^\d{1,2}\/\d{1,2}:\d{2}\s+[A-Z]{3,4}\s+/, '').trim(); // "22/14:08 EDT "
    const issued = new Date(tag(it, 'pubDate'));
    const link = tag(it, 'link').replace(/^http:\/\//, 'https://');
    const t = title.toLowerCase();
    let near = places.some(p => names(title, p)) || t.includes(`(${state.toLowerCase()})`) || t.endsWith(`for ${stateName(state).toLowerCase()}`);
    let severe = isSevere(title);
    if (/heatwave warning \(/i.test(title)) {
      if (heat?.length) {
        ({ title, near } = heatFor(heat, places));
        severe = isSevere(title);
      } else severe = false; // districts unknown: list it, but don't interrupt for it
    }
    out.push({
      id: `${tag(it, 'guid') || link || title}@${isNaN(+issued) ? '' : issued.toISOString()}`,
      title, kind: kindOf(title), severe, near, alert: near && severe,
      issued: isNaN(+issued) ? null : issued.toISOString(),
      url: /^https:\/\/[\w.-]*bom\.gov\.au\//.test(link) ? link : null,
    });
  }
  return out.sort((a, b) => Number(b.alert) - Number(a.alert) || Number(b.near) - Number(a.near) || (b.issued ?? '').localeCompare(a.issued ?? ''));
}

function stateName(s: WarningState) {
  return { NSW: 'New South Wales', NT: 'Northern Territory', QLD: 'Queensland', SA: 'South Australia', TAS: 'Tasmania', VIC: 'Victoria', WA: 'Western Australia' }[s];
}

export async function getWeatherWarnings(): Promise<WeatherWarnings> {
  const area = readSettings().weatherWarnings?.state === 'off' ? null : warningArea();
  if (!area) return { configured: false, state: null, warnings: [], places: [], error: null };
  const { state, places } = area;
  try {
    const xml = await read(`${BASE}/fwo/${FEEDS[state]}.xml`);
    let heat: HeatGroup[] | null = null;
    if (/heatwave warning \(/i.test(xml)) {
      // The page is large (inline maps): keep only the district lines.
      heat = await read(`${BASE}/${state.toLowerCase()}/warnings/heatwave.shtml`, t => JSON.stringify(heatGroups(t)))
        .then(t => JSON.parse(t) as HeatGroup[]).catch(() => null);
    }
    return { configured: true, state, warnings: parseWarnings(xml, state, places, heat), places, error: null };
  } catch (e) {
    return { configured: true, state, warnings: [], places, error: (e as Error).message || 'Feed unavailable' };
  }
}
