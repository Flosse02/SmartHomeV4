'use client';

import useSWR from 'swr';
import { EMPTY_DB, type PetsDb } from '@/lib/pets';

const fetcher = (url: string) =>
  fetch(url).then(r => {
    if (!r.ok) throw new Error('Failed to load pets');
    return r.json();
  });

export function usePets() {
  const { data, error, isLoading, mutate } = useSWR<PetsDb>('/api/pets', fetcher, {
    refreshInterval: 60_000,
  });

  /** Send one action; the server returns the new state. Throws with the server's message on failure. */
  async function act(action: string, payload: Record<string, unknown> = {}) {
    const res = await fetch('/api/pets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ...payload }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? 'Request failed');
    await mutate(json, { revalidate: false });
    return json as PetsDb;
  }

  return { db: data ?? EMPTY_DB, isLoading, error, act };
}