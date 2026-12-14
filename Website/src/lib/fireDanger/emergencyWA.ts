// Fire danger provider for Western Australia, using Emergency WA's public RSS feeds.
//
// These are DFES's designated feeds (see https://www.emergency.wa.gov.au/about#rss):
// free, no account or key. Their terms allow automated access of at most one
// request per feed every 5 minutes, so each feed is cached for 5 minutes below
// (on globalThis, so every API route shares the one cache).
//
//   /v1/rss/fire-danger-ratings  one <item> per day (today + tomorrow), listing the
//                                fire weather districts under each rating level
//   /v1/rss/total-fire-bans      one <item> per declared day, listing the local
//                                governments under a ban ("City of Karratha - All day")
//
// Harvest & vehicle movement bans are set by each council and are not in any
// Emergency WA feed, so this provider never returns them.
//
// locate() finds the fire weather district and local government for a point using
// data/wa-fire-districts.json (Bureau of Meteorology boundaries; names match the
// feed exactly) and data/wa-councils.json (ABS boundaries; bare names mapped to
// WA_COUNCILS below), both built by scripts/build-wa-fire-areas.py.

import fs from 'fs';
import path from 'path';
import type { FireAreaChoice, FireAreas, FireBan, FireDangerProvider, FireRating, ProviderResult } from './types';

const FEED_BASE = 'https://api.emergency.wa.gov.au/v1/rss';
const FEED_TTL_MS = 5 * 60 * 1000; // Emergency WA fair-use limit: 1 request per feed per 5 minutes
const FETCH_TIMEOUT_MS = 10_000;

// ─── Feed cache ───────────────────────────────────────────────────────────────

interface CacheEntry { text: string | null; fetchedAt: number; pending: Promise<string> | null }

const g = globalThis as unknown as { __emergencyWaFeeds?: Map<string, CacheEntry> };
const cache = (g.__emergencyWaFeeds ??= new Map());

async function getFeed(name: 'fire-danger-ratings' | 'total-fire-bans'): Promise<string> {
  let entry = cache.get(name);
  if (!entry) { entry = { text: null, fetchedAt: 0, pending: null }; cache.set(name, entry); }

  if (entry.text !== null && Date.now() - entry.fetchedAt < FEED_TTL_MS) return entry.text;
  if (entry.pending) return entry.pending;

  const e = entry;
  e.pending = (async () => {
    try {
      const res = await fetch(`${FEED_BASE}/${name}`, {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(`Emergency WA ${name} feed returned ${res.status}`);
      e.text = await res.text();
      return e.text;
    } catch (err) {
      // Keep serving the last good copy if there is one, but still wait out the
      // 5 minutes before trying again so a failing feed isn't hammered.
      if (e.text !== null) return e.text;
      throw err;
    } finally {
      e.fetchedAt = Date.now();
      e.pending = null;
    }
  })();
  return e.pending;
}

// ─── Parsing ──────────────────────────────────────────────────────────────────

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july',
  'august', 'september', 'october', 'november', 'december'];

const pad = (n: number) => String(n).padStart(2, '0');

/** "December 14, 2026" or "14 December 2026" → "2026-12-14" (null if not a date). */
function parseDate(s: string): string | null {
  const t = s.trim().toLowerCase();
  let m = t.match(/([a-z]+)\s+(\d{1,2}),?\s+(\d{4})/); // December 14, 2026
  if (m && MONTHS.includes(m[1])) return `${m[3]}-${pad(MONTHS.indexOf(m[1]) + 1)}-${pad(+m[2])}`;
  m = t.match(/(\d{1,2})\s+([a-z]+)\s+(\d{4})/); // 14 December 2026
  if (m && MONTHS.includes(m[2])) return `${m[3]}-${pad(MONTHS.indexOf(m[2]) + 1)}-${pad(+m[1])}`;
  return null;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ');
}

const stripTags = (s: string) => decodeEntities(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

interface FeedItem { title: string; description: string }

function parseItems(xml: string): FeedItem[] {
  const items: FeedItem[] = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const body = m[1];
    const title = body.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '';
    let description = body.match(/<description>([\s\S]*?)<\/description>/)?.[1] ?? '';
    const cdata = description.match(/<!\[CDATA\[([\s\S]*?)\]\]>/);
    description = cdata ? cdata[1] : decodeEntities(description);
    items.push({ title: stripTags(title), description });
  }
  return items;
}

const listItems = (ulBody: string) =>
  [...ulBody.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map(m => stripTags(m[1])).filter(Boolean);

function toRating(word: string): FireRating {
  switch (word.toLowerCase()) {
    case 'moderate':     return 'Moderate';
    case 'high':         return 'High';
    case 'extreme':      return 'Extreme';
    case 'catastrophic': return 'Catastrophic';
    default:             return 'No Rating';
  }
}

/** date → district → rating */
function parseRatings(xml: string): Map<string, Map<string, FireRating>> {
  const out = new Map<string, Map<string, FireRating>>();
  for (const item of parseItems(xml)) {
    const itemDate = parseDate(item.title);
    // "<strong>High Fire Danger Ratings have been forecast for the following Fire
    //  Weather Districts for 14 December 2026:</strong> ... <ul><li>Avon</li>...</ul>"
    const re = /(\w+)\s+Fire Danger Ratings? (?:have|has) been forecast for the following Fire Weather Districts? for ([^:<]+):[\s\S]*?<ul[^>]*>([\s\S]*?)<\/ul>/gi;
    for (const m of item.description.matchAll(re)) {
      const date = parseDate(m[2]) ?? itemDate;
      if (!date) continue;
      if (!out.has(date)) out.set(date, new Map());
      const day = out.get(date)!;
      for (const district of listItems(m[3])) day.set(district, toRating(m[1]));
    }
  }
  return out;
}

interface DeclaredBan { date: string; council: string; detail: string }

function parseBans(xml: string): DeclaredBan[] {
  const out: DeclaredBan[] = [];
  for (const item of parseItems(xml)) {
    // "A Total Fire Ban has been declared for 14 December 2026 for the local
    //  government districts listed below: <ul><li>City of Karratha - All day</li></ul>"
    const m = item.description.match(/declared for ([^<]*?) for the local government[\s\S]*?<ul[^>]*>([\s\S]*?)<\/ul>/i);
    if (!m) continue;
    const date = parseDate(m[1]) ?? parseDate(item.title);
    if (!date) continue;
    for (const li of listItems(m[2])) {
      const dash = li.search(/\s+[-–]\s+/);
      const council = dash >= 0 ? li.slice(0, dash).trim() : li;
      const detail = dash >= 0 ? li.slice(dash).replace(/^\s*[-–]\s*/, '').trim() : 'All day';
      out.push({ date, council, detail });
    }
  }
  return out;
}

/** "City of Karratha" and "Karratha" match; so do "Shire of X" and "X Shire". */
function normaliseCouncil(s: string): string {
  return s.toLowerCase()
    .replace(/\b(city|shire|town|municipality|district) of\b/g, '')
    .replace(/\b(city|shire|town)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// ─── Council list ─────────────────────────────────────────────────────────────
// The ban feed only names councils that currently have a ban, so the Settings
// dropdown needs a full list. These are WA's local governments; names seen in
// the live feed are merged in too, and matching ignores the City/Shire/Town prefix.

const WA_COUNCILS = [
  'City of Albany', 'City of Armadale', 'City of Bayswater', 'City of Belmont', 'City of Bunbury',
  'City of Busselton', 'City of Canning', 'City of Cockburn', 'City of Fremantle', 'City of Gosnells',
  'City of Greater Geraldton', 'City of Joondalup', 'City of Kalamunda', 'City of Kalgoorlie-Boulder',
  'City of Karratha', 'City of Kwinana', 'City of Mandurah', 'City of Melville', 'City of Nedlands',
  'City of Perth', 'City of Rockingham', 'City of South Perth', 'City of Stirling', 'City of Subiaco',
  'City of Swan', 'City of Vincent', 'City of Wanneroo',
  'Town of Bassendean', 'Town of Cambridge', 'Town of Claremont', 'Town of Cottesloe',
  'Town of East Fremantle', 'Town of Mosman Park', 'Town of Port Hedland', 'Town of Victoria Park',
  'Shire of Ashburton', 'Shire of Augusta-Margaret River', 'Shire of Beverley', 'Shire of Boddington',
  'Shire of Boyup Brook', 'Shire of Bridgetown-Greenbushes', 'Shire of Brookton', 'Shire of Broome',
  'Shire of Broomehill-Tambellup', 'Shire of Bruce Rock', 'Shire of Capel', 'Shire of Carnamah',
  'Shire of Carnarvon', 'Shire of Chapman Valley', 'Shire of Chittering', 'Shire of Christmas Island',
  'Shire of Cocos (Keeling) Islands', 'Shire of Collie', 'Shire of Coolgardie', 'Shire of Coorow',
  'Shire of Corrigin', 'Shire of Cranbrook', 'Shire of Cuballing', 'Shire of Cue', 'Shire of Cunderdin',
  'Shire of Dalwallinu', 'Shire of Dandaragan', 'Shire of Dardanup', 'Shire of Denmark',
  'Shire of Derby-West Kimberley', 'Shire of Donnybrook-Balingup', 'Shire of Dowerin',
  'Shire of Dumbleyung', 'Shire of Dundas', 'Shire of East Pilbara', 'Shire of Esperance',
  'Shire of Exmouth', 'Shire of Gingin', 'Shire of Gnowangerup', 'Shire of Goomalling',
  'Shire of Halls Creek', 'Shire of Harvey', 'Shire of Irwin', 'Shire of Jerramungup',
  'Shire of Katanning', 'Shire of Kellerberrin', 'Shire of Kent', 'Shire of Kojonup', 'Shire of Kondinin',
  'Shire of Koorda', 'Shire of Kulin', 'Shire of Lake Grace', 'Shire of Laverton', 'Shire of Leonora',
  'Shire of Manjimup', 'Shire of Meekatharra', 'Shire of Menzies', 'Shire of Merredin',
  'Shire of Mingenew', 'Shire of Moora', 'Shire of Morawa', 'Shire of Mount Magnet',
  'Shire of Mount Marshall', 'Shire of Mukinbudin', 'Shire of Mundaring', 'Shire of Murchison',
  'Shire of Murray', 'Shire of Nannup', 'Shire of Narembeen', 'Shire of Narrogin',
  'Shire of Ngaanyatjarraku', 'Shire of Northam', 'Shire of Northampton', 'Shire of Nungarin',
  'Shire of Peppermint Grove', 'Shire of Perenjori', 'Shire of Pingelly', 'Shire of Plantagenet',
  'Shire of Quairading', 'Shire of Ravensthorpe', 'Shire of Sandstone', 'Shire of Serpentine-Jarrahdale',
  'Shire of Shark Bay', 'Shire of Tammin', 'Shire of Three Springs', 'Shire of Toodyay',
  'Shire of Trayning', 'Shire of Upper Gascoyne', 'Shire of Victoria Plains', 'Shire of Wagin', 'Shire of Wandering',
  'Shire of Waroona', 'Shire of West Arthur', 'Shire of Westonia', 'Shire of Wickepin',
  'Shire of Williams', 'Shire of Wiluna', 'Shire of Wongan-Ballidu', 'Shire of Woodanilling',
  'Shire of Wyalkatchem', 'Shire of Wyndham-East Kimberley', 'Shire of Yalgoo', 'Shire of Yilgarn',
  'Shire of York',
];

const byName = (a: string, b: string) => a.localeCompare(b, 'en-AU');

// ─── Area lookup (district + local government) ───────────────────────────────

interface AreaShape { name: string; rings: [number, number][][] }

const DATA_DIR = path.join(process.cwd(), 'src', 'lib', 'fireDanger', 'data');
const shapeCache = new Map<string, AreaShape[]>();

function loadShapes(file: string): AreaShape[] {
  // Read on first use rather than imported, so the boundary files (0.6 MB + 1.6 MB)
  // aren't bundled into routes and are only loaded when someone presses "Find".
  let shapes = shapeCache.get(file);
  if (!shapes) {
    shapes = (JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf-8')) as { areas: AreaShape[] }).areas;
    shapeCache.set(file, shapes);
  }
  return shapes;
}

/** Even-odd test across all of an area's rings (handles islands and holes). */
function contains(shape: AreaShape, lon: number, lat: number): boolean {
  let inside = false;
  for (const ring of shape.rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

function distanceToShape(shape: AreaShape, lon: number, lat: number): number {
  let best = Infinity;
  for (const ring of shape.rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [x1, y1] = ring[j];
      const [x2, y2] = ring[i];
      const dx = x2 - x1, dy = y2 - y1;
      const len = dx * dx + dy * dy;
      const t = len ? Math.max(0, Math.min(1, ((lon - x1) * dx + (lat - y1) * dy) / len)) : 0;
      best = Math.min(best, Math.hypot(lon - (x1 + t * dx), lat - (y1 + t * dy)));
    }
  }
  return best;
}

/** Area containing the point; if none (e.g. just off a simplified coastline), the nearest within ~2 km. */
function areaAt(file: string, lat: number, lon: number): string | null {
  const shapes = loadShapes(file);
  const hit = shapes.find(s => contains(s, lon, lat));
  if (hit) return hit.name;
  let nearest: { name: string; d: number } | null = null;
  for (const s of shapes) {
    const d = distanceToShape(s, lon, lat);
    if (!nearest || d < nearest.d) nearest = { name: s.name, d };
  }
  return nearest && nearest.d < 0.02 ? nearest.name : null;
}

// ─── Provider ─────────────────────────────────────────────────────────────────

const emergencyWA: FireDangerProvider = {
  id: 'emergencyWA',
  name: 'Emergency WA (Western Australia)',
  districtLabel: 'Fire weather district',
  councilLabel: 'Local government',

  async listAreas(): Promise<FireAreas> {
    const [ratingsXml, bansXml] = await Promise.all([
      getFeed('fire-danger-ratings'),
      getFeed('total-fire-bans').catch(() => ''),
    ]);
    // Every district appears under some level (including "No Fire Danger Ratings").
    const districts = new Set<string>();
    for (const day of parseRatings(ratingsXml).values()) for (const d of day.keys()) districts.add(d);

    const councils = new Map(WA_COUNCILS.map(c => [normaliseCouncil(c), c]));
    for (const b of parseBans(bansXml)) {
      const key = normaliseCouncil(b.council);
      if (!councils.has(key)) councils.set(key, b.council);
    }
    return { districts: [...districts].sort(byName), councils: [...councils.values()].sort(byName) };
  },

  async locate(latitude: number, longitude: number) {
    const district = areaAt('wa-fire-districts.json', latitude, longitude);
    const lga = areaAt('wa-councils.json', latitude, longitude);
    // ABS names are bare ("Mundaring"); return the full name the dropdown uses.
    const council = lga && (WA_COUNCILS.find(c => normaliseCouncil(c) === normaliseCouncil(lga)) ?? lga);
    return { ...(district ? { district } : {}), ...(council ? { council } : {}) };
  },

  async fetch({ district, council }: FireAreaChoice): Promise<ProviderResult> {
    const [ratingsXml, bansXml] = await Promise.all([
      district ? getFeed('fire-danger-ratings') : Promise.resolve(''),
      council ? getFeed('total-fire-bans') : Promise.resolve(''),
    ]);

    const ratings: Record<string, FireRating> = {};
    const wantDistrict = district.trim().toLowerCase();
    for (const [date, day] of parseRatings(ratingsXml)) {
      for (const [d, rating] of day) if (d.toLowerCase() === wantDistrict) ratings[date] = rating;
    }

    const wantCouncil = normaliseCouncil(council);
    const bans: FireBan[] = parseBans(bansXml)
      .filter(b => normaliseCouncil(b.council) === wantCouncil)
      .map(b => ({ kind: 'total-fire-ban', date: b.date, detail: b.detail }));

    return { ratings, bans };
  },
};

export default emergencyWA;
