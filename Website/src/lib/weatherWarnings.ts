// lib/weatherWarnings.ts — current Bureau of Meteorology warnings for one state (server-only).
//
// Source: the Bureau's public RSS warning summaries, one per state
// (https://reg.bom.gov.au/fwo/IDZ000nn.warnings_<state>.xml): free, no key, for
// personal non-commercial use. The feed says to re-read it at most every 10 minutes
// (<ttl>10</ttl>), so it's cached 10 minutes on globalThis. The Bureau says RSS
// shouldn't be anyone's only source during an emergency: the UI links to the warning.
//
// The feed only has titles ("Severe Thunderstorm Warning for people in the Perth
// Metropolitan, …"), no areas. So the server decides here, once, for kiosk and phone:
//  - marine-only warnings are left out;
//  - `near`: the title names the saved fire weather district, council or weather
//    location, or the warning covers the whole state ("Heatwave Warning (WA)");
//  - `severe`: the kinds worth a pop-up/notification;
//  - `alert` = near && severe.
import type { WeatherWarning, WeatherWarnings, WarningState } from './weatherWarningTypes';
import { readSettings } from './settings';

export * from './weatherWarningTypes';

const FEEDS: Record<WarningState, string> = {
  NSW: 'IDZ00054.warnings_nsw', NT: 'IDZ00055.warnings_nt', QLD: 'IDZ00056.warnings_qld', SA: 'IDZ00057.warnings_sa',
  TAS: 'IDZ00058.warnings_tas', VIC: 'IDZ00059.warnings_vic', WA: 'IDZ00060.warnings_wa',
};
const TTL_MS = 10 * 60 * 1000;

type Entry = { text: string | null; at: number; pending: Promise<string> | null };
const g = globalThis as unknown as { __bomWarnings?: Map<WarningState, Entry> };
const cache = (g.__bomWarnings ??= new Map());

async function feed(state: WarningState): Promise<string> {
  let e = cache.get(state);
  if (!e) { e = { text: null, at: 0, pending: null }; cache.set(state, e); }
  if (e.text !== null && Date.now() - e.at < TTL_MS) return e.text;
  if (e.pending) return e.pending;
  const entry = e;
  entry.pending = (async () => {
    try {
      const res = await fetch(`https://reg.bom.gov.au/fwo/${FEEDS[state]}.xml`, { signal: AbortSignal.timeout(10_000), cache: 'no-store', headers: { 'User-Agent': 'smarthome-dashboard' } });
      if (!res.ok) throw new Error(`Bureau of Meteorology feed returned ${res.status}`);
      entry.text = await res.text();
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
  if (/cancellation|final /.test(t)) return false;
  if (t.includes('flood')) return /moderate|major/.test(t);
  return /severe|tropical cyclone|tsunami|heatwave|fire weather|extreme/.test(t);
}

/** Words that identify the saved area: "Lower West Inland" also as "Lower West", "Shire of Mundaring" as "Mundaring". */
export function placeNames(): string[] {
  const s = readSettings();
  const out = new Set<string>();
  const add = (v?: string) => { const x = (v ?? '').trim(); if (x.length >= 4) out.add(x.toLowerCase()); };
  const district = String(s.fireDanger?.district ?? '');
  add(district);
  add(district.replace(/\s+(inland|coastal|coast)$/i, ''));
  add(String(s.fireDanger?.council ?? '').replace(/^(city|shire|town|municipality|district|council) of\s+/i, '').replace(/\s+(city|shire|council)$/i, ''));
  const town = String(s.location ?? '').split(',')[0];
  add(town);
  add(town.replace(/\s+(heads|beach|hills|park|valley|bay|point|north|south|east|west|central)$/i, ''));
  if (/perth/i.test(district) || /perth/i.test(String(s.location ?? ''))) add('Perth');
  return [...out];
}

/** The state to read: settings.weatherWarnings.state, else WA when the WA fire provider is set up. */
export function warningState(): WarningState | null {
  const s = readSettings();
  const picked = s.weatherWarnings?.state;
  if (picked === 'off') return null;
  if (picked && picked in FEEDS) return picked as WarningState;
  return s.fireDanger?.provider === 'emergencyWA' ? 'WA' : null;
}

export function parseWarnings(xml: string, state: WarningState, places: string[]): WeatherWarning[] {
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  const out: WeatherWarning[] = [];
  for (const it of items) {
    const raw = tag(it, 'title');
    if (!raw || MARINE.test(raw)) continue;
    const title = raw.replace(/\s+/g, ' ').replace(/^\d{1,2}\/\d{1,2}:\d{2}\s+[A-Z]{3,4}\s+/, '').trim(); // "22/14:08 EDT "
    const issued = new Date(tag(it, 'pubDate'));
    const link = tag(it, 'link').replace(/^http:\/\//, 'https://');
    const t = title.toLowerCase();
    const near = places.some(p => t.includes(p)) || t.includes(`(${state.toLowerCase()})`) || t.endsWith(`for ${stateName(state).toLowerCase()}`);
    const severe = isSevere(title);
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
  const state = warningState();
  if (!state) return { configured: false, state: null, warnings: [], places: [], error: null };
  const places = placeNames();
  try {
    return { configured: true, state, warnings: parseWarnings(await feed(state), state, places), places, error: null };
  } catch (e) {
    return { configured: true, state, warnings: [], places, error: (e as Error).message || 'Feed unavailable' };
  }
}
