'use client';

import { useEffect, useState } from 'react';

export type BinFrequency = 'weekly' | 'fortnightly' | 'monthly';

export interface Bin {
  id: string;
  type: string;
  customName: string;
  /** 0 = Sunday … 6 = Saturday */
  day: number;
  frequency: BinFrequency | string;
  /** Fortnightly only: any date in a week that IS a collection week (YYYY-MM-DD). */
  anchorDate?: string;
  /** Monthly only: 1–4 = nth weekday of the month, -1 = last. Defaults to 1. */
  weekOfMonth?: number;
}

export const BIN_TYPES: { value: string; label: string; color: string }[] = [
  { value: 'general',   label: 'General Waste',   color: '#e5484d' }, // red lid
  { value: 'recycling', label: 'Recycling',       color: '#f5c518' }, // yellow lid
  { value: 'organic',   label: 'Organic / Green', color: '#46a758' }, // lime/green lid
  { value: 'glass',     label: 'Glass',           color: '#8e4ec6' }, // purple lid
  { value: 'other',     label: 'Other',           color: '#8b8d98' },
];

// Fallback anchor for fortnightly bins saved before anchorDate existed.
// Fixed (not "today") so the cycle never drifts between reloads.
const DEFAULT_ANCHOR = '2025-01-06';

export function binLabel(bin: Bin): string {
  if (bin.type === 'other') return bin.customName.trim() || 'Other';
  return BIN_TYPES.find(t => t.value === bin.type)?.label ?? 'Bin';
}

export function binColor(bin: Bin): string {
  return BIN_TYPES.find(t => t.value === bin.type)?.color ?? '#8b8d98';
}

export function toISODate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseISODate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Monday of the week containing d (local time). */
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

export function binsOn(bins: Bin[], date: Date): Bin[] {
  return bins.filter(b => isCollectionDay(b, date));
}

/** The next n dates (from `from`, inclusive) on which this bin is collected. */
export function nextCollectionDates(bin: Bin, from: Date, n = 2, maxDays = 120): Date[] {
  const out: Date[] = [];
  const d = startOfDay(from);
  for (let i = 0; i < maxDays && out.length < n; i++) {
    if (isCollectionDay(bin, d)) out.push(new Date(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

/** Next day (from today, inclusive) on which any bin is collected. */
export function nextBinDay(bins: Bin[], from = new Date(), maxDays = 60): { date: Date; bins: Bin[] } | null {
  const d = startOfDay(from);
  for (let i = 0; i < maxDays; i++) {
    const due = binsOn(bins, d);
    if (due.length) return { date: new Date(d), bins: due };
    d.setDate(d.getDate() + 1);
  }
  return null;
}

/** Bins from settings, kept in sync with the Settings tab's save. */
export function useBins(): Bin[] {
  const [bins, setBins] = useState<Bin[]>([]);
  useEffect(() => {
    const load = () =>
      fetch('/api/settings')
        .then(r => r.json())
        .then(s => setBins(Array.isArray(s.bins) ? s.bins : []))
        .catch(() => {});
    load();
    window.addEventListener('settings-changed', load);
    return () => window.removeEventListener('settings-changed', load);
  }, []);
  return bins;
}
