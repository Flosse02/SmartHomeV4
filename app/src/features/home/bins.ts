// Bin collection days for the Home card. The schedule lives in the dashboard's
// settings (`bins`, edited on its Settings tab); collection dates are worked
// out here. The date rules mirror SmartHomeV4's
// smarthome-dashboard/src/lib/bins.ts so the phone, the calendar and the sleep
// screen agree on which week is a recycling week. Change both together.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { getJSON, KEYS, setJSON } from '@/lib/storage';
import { req } from '@/net/api';
import { useSocket } from '@/net/SocketContext';

export interface Bin {
  id: string;
  type: string;
  customName: string;
  /** 0 = Sunday … 6 = Saturday */
  day: number;
  frequency: 'weekly' | 'fortnightly' | 'monthly' | string;
  /** Fortnightly only: any date in a week that IS a collection week (YYYY-MM-DD). */
  anchorDate?: string;
  /** Monthly only: 1–4 = nth weekday of the month, -1 = last. Defaults to 1. */
  weekOfMonth?: number;
}

const BIN_TYPES: { value: string; label: string; color: string }[] = [
  { value: 'general', label: 'General Waste', color: '#e5484d' },
  { value: 'recycling', label: 'Recycling', color: '#f5c518' },
  { value: 'organic', label: 'Organic / Green', color: '#46a758' },
  { value: 'glass', label: 'Glass', color: '#8e4ec6' },
  { value: 'other', label: 'Other', color: '#8b8d98' },
];

// Same fixed fallback as the dashboard, for fortnightly bins saved before anchorDate existed.
const DEFAULT_ANCHOR = '2025-01-06';

export function binLabel(bin: Bin): string {
  if (bin.type === 'other') return bin.customName?.trim() || 'Other';
  return BIN_TYPES.find(t => t.value === bin.type)?.label ?? 'Bin';
}

export function binColor(bin: Bin): string {
  return BIN_TYPES.find(t => t.value === bin.type)?.color ?? '#8b8d98';
}

function parseISODate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

function mondayOf(d: Date): Date {
  const s = startOfDay(d);
  s.setDate(s.getDate() - ((s.getDay() + 6) % 7));
  return s;
}

function weeksBetween(a: Date, b: Date): number {
  return Math.round((mondayOf(b).getTime() - mondayOf(a).getTime()) / (7 * 86400000));
}

export function isCollectionDay(bin: Bin, date: Date): boolean {
  if (date.getDay() !== Number(bin.day)) return false;
  switch (bin.frequency) {
    case 'fortnightly': {
      const anchor = parseISODate(bin.anchorDate || DEFAULT_ANCHOR);
      return Math.abs(weeksBetween(anchor, date)) % 2 === 0;
    }
    case 'monthly': {
      const nth = bin.weekOfMonth ?? 1;
      if (nth === -1) {
        const nextWeek = new Date(date);
        nextWeek.setDate(date.getDate() + 7);
        return nextWeek.getMonth() !== date.getMonth();
      }
      return Math.ceil(date.getDate() / 7) === nth;
    }
    default:
      return true; // weekly
  }
}

/** The next `count` days (from today, inclusive) with any collection, and which bins go out. */
export function upcomingBinDays(bins: Bin[], from = new Date(), count = 3, maxDays = 60): { date: Date; bins: Bin[] }[] {
  const out: { date: Date; bins: Bin[] }[] = [];
  const d = startOfDay(from);
  for (let i = 0; i < maxDays && out.length < count; i++) {
    const due = bins.filter(b => isCollectionDay(b, d));
    if (due.length) out.push({ date: new Date(d), bins: due });
    d.setDate(d.getDate() + 1);
  }
  return out;
}

const REFRESH_MS = 60 * 60_000;

/**
 * The bin schedule from the dashboard's settings, cached for offline. The
 * dashboard doesn't announce settings changes, so this re-reads on connect,
 * when the app comes back to the front, and hourly.
 */
export function useBins(): Bin[] {
  const { onConnect } = useSocket();
  const [bins, setBins] = useState<Bin[]>([]);
  const fresh = useRef(false); // the dashboard answered: the cache mustn't overwrite it

  const load = useCallback(async () => {
    try {
      const s = await req<{ bins?: Bin[] }>('/api/settings');
      const next = Array.isArray(s?.bins) ? s.bins : [];
      fresh.current = true;
      setBins(next);
      void setJSON(KEYS.bins, next);
    } catch {
      // keep the cached schedule
    }
  }, []);

  useEffect(() => {
    (async () => {
      const cached = await getJSON<Bin[]>(KEYS.bins, []);
      if (!fresh.current && Array.isArray(cached)) setBins(cached);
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

  return bins;
}
