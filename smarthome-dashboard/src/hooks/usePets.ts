'use client';

import { useEffect } from 'react';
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

  // Live updates from the phone app (and other screens) over the shared socket.
  useEffect(() => {
    let cancelled = false;
    let ws: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout>;
    const connect = () => {
      if (cancelled) return;
      ws = new WebSocket(`ws://${window.location.hostname}:3000/api/recipes/ws`);
      ws.onopen = () => { void mutate(); }; // catch up on anything missed while disconnected
      ws.onmessage = e => {
        try {
          const msg = JSON.parse(e.data);
          if (msg.type === 'pets_updated' && msg.db) void mutate(msg.db as PetsDb, { revalidate: false });
        } catch { /* ignore malformed message */ }
      };
      ws.onclose = () => { if (!cancelled) retry = setTimeout(connect, 5000); };
      ws.onerror = () => ws?.close();
    };
    connect();
    return () => {
      cancelled = true;
      clearTimeout(retry);
      if (ws) { ws.onclose = null; ws.close(); }
    };
  }, [mutate]);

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