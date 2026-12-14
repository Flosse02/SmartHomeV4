'use client';

import useSWR from 'swr';
import { useEffect } from 'react';
import type { BanKind, FireDangerStatus, FireRating } from '@/lib/fireDanger/types';

const fetcher = (url: string) => fetch(url, { cache: 'no-store' }).then(r => {
  if (!r.ok) throw new Error(`fire-danger ${r.status}`);
  return r.json();
});

/** Fire danger status from /api/fire-danger, refreshed every 5 minutes and on settings save. */
export function useFireDanger() {
  const swr = useSWR<FireDangerStatus>('/api/fire-danger', fetcher, {
    refreshInterval: 5 * 60 * 1000,
    revalidateOnFocus: false,
  });
  const { mutate } = swr;
  useEffect(() => {
    const handler = () => { void mutate(); };
    window.addEventListener('settings-changed', handler);
    return () => window.removeEventListener('settings-changed', handler);
  }, [mutate]);
  return swr;
}

/** Official Australian Fire Danger Rating System colours. */
export function ratingColors(rating: FireRating | null): { bg: string; fg: string } {
  switch (rating) {
    case 'Moderate':     return { bg: '#64bf30', fg: '#000' };
    case 'High':         return { bg: '#fedd00', fg: '#000' };
    case 'Extreme':      return { bg: '#f4793b', fg: '#000' };
    case 'Catastrophic': return { bg: '#ad0909', fg: '#fff' };
    default:             return { bg: 'var(--bg-elevated)', fg: 'var(--text-secondary)' };
  }
}

export function ratingLabel(rating: FireRating | null): string {
  return rating ?? 'No rating';
}

export function banLabel(kind: BanKind): string {
  switch (kind) {
    case 'total-fire-ban':           return 'Total Fire Ban';
    case 'harvest-vehicle-movement': return 'Harvest & Vehicle Ban';
    case 'catastrophic':             return 'Catastrophic Fire Danger';
  }
}
