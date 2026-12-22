// Fire danger rating + fire bans for the Home card, from the dashboard's
// GET /api/fire-danger. The area (fire weather district + local government) is
// chosen in the dashboard's Settings, so the phone and kitchen screen always agree.
//
// Types mirror Website/src/lib/fireDanger/types.ts (FireDangerStatus): change both together.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { getJSON, KEYS, setJSON } from '@/lib/storage';
import { req } from '@/net/api';
import { useSocket } from '@/net/SocketContext';

export type FireRating = 'No Rating' | 'Moderate' | 'High' | 'Extreme' | 'Catastrophic';
export type BanKind = 'total-fire-ban' | 'harvest-vehicle-movement' | 'catastrophic';

export type FireBan = { kind: BanKind; date: string; detail: string };

export type FireDangerStatus = {
  configured: boolean;
  provider: string;
  providerName: string;
  district: string;
  council: string;
  today: { date: string; rating: FireRating | null };
  tomorrow: { date: string; rating: FireRating | null };
  bans: FireBan[];          // in force today (incl. a Catastrophic warning)
  upcomingBans: FireBan[];  // total fire bans already declared for tomorrow
  updatedAt: string;
  error?: string;
};

/** Official Australian Fire Danger Rating System colours (same as the dashboard). */
export function ratingColors(rating: FireRating | null): { bg: string; fg: string } | null {
  switch (rating) {
    case 'Moderate':     return { bg: '#64bf30', fg: '#000' };
    case 'High':         return { bg: '#fedd00', fg: '#000' };
    case 'Extreme':      return { bg: '#f4793b', fg: '#000' };
    case 'Catastrophic': return { bg: '#ad0909', fg: '#fff' };
    default:             return null; // No Rating / unknown: drawn in neutral theme colours
  }
}

export function banLabel(kind: BanKind): string {
  switch (kind) {
    case 'total-fire-ban':           return 'Total Fire Ban';
    case 'harvest-vehicle-movement': return 'Harvest & Vehicle Ban';
    case 'catastrophic':             return 'Catastrophic Fire Danger';
  }
}

/** Local YYYY-MM-DD, to tell whether a cached status is still today's. */
export function localDate(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Told about every fresh status (features/fire/fireTask.ts sends alerts from it).
// A listener list rather than an import, so the two modules don't import each other.
const listeners = new Set<(s: FireDangerStatus) => void>();
export function onFireStatus(fn: (s: FireDangerStatus) => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

// The dashboard caches Emergency WA's feeds for 5 min (their fair-use limit), so
// polling it more often than that would only return the same answer.
const REFRESH_MS = 10 * 60_000;

/**
 * Fire danger status, cached for offline. Re-read on connect, when the app
 * comes back to the front, and every 10 minutes.
 */
export function useFireDanger(): FireDangerStatus | null {
  const { onConnect } = useSocket();
  const [status, setStatus] = useState<FireDangerStatus | null>(null);
  const fresh = useRef(false); // the dashboard answered: the cache mustn't overwrite it

  const load = useCallback(async () => {
    try {
      const s = await req<FireDangerStatus>('/api/fire-danger', { timeoutMs: 15000 });
      if (!s || typeof s.configured !== 'boolean') return;
      fresh.current = true;
      setStatus(s);
      void setJSON(KEYS.fireDanger, s);
      listeners.forEach(fn => fn(s));
    } catch {
      // keep the cached status
    }
  }, []);

  useEffect(() => {
    (async () => {
      const cached = await getJSON<FireDangerStatus | null>(KEYS.fireDanger, null);
      if (!fresh.current && cached) setStatus(cached);
      await load();
    })();
    const t = setInterval(load, REFRESH_MS);
    const sub = AppState.addEventListener('change', s => s === 'active' && void load());
    return () => {
      clearInterval(t);
      sub.remove();
    };
  }, [load]);
  useEffect(() => onConnect(() => void load()), [onConnect, load]);

  return status;
}
