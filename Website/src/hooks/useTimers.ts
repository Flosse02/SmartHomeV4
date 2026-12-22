'use client';
// hooks/useTimers.ts — the shared kitchen timers (/api/timers), live over the app socket.
// One module-level copy for the whole page, so the Clock tab, the floating timer bar,
// cooking mode and the alarm all agree without each fetching.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { onOpen, subscribe } from '@/lib/appSocket';
import type { KitchenTimer, TimersDb } from '@/lib/timers';

let timers: KitchenTimer[] = [];
/** Server clock minus ours, so countdowns match the phone's. */
let offset = 0;
const listeners = new Set<() => void>();
let started = false;

function take(db: TimersDb | null) {
  if (!db || !Array.isArray(db.timers)) return;
  timers = db.timers;
  if (typeof db.now === 'number') offset = db.now - Date.now();
  listeners.forEach(fn => fn());
}

async function load() {
  take(await fetch('/api/timers', { cache: 'no-store' }).then(r => r.json()).catch(() => null));
}

function start() {
  if (started || typeof window === 'undefined') return;
  started = true;
  void load();
  subscribe('timers_updated', take);
  onOpen(() => void load());
}

async function post(body: unknown): Promise<string | null> {
  try {
    const res = await fetch('/api/timers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const json = await res.json();
    if (!res.ok) return json?.error ?? 'Failed';
    take(json);
    return null;
  } catch {
    return 'Server unreachable';
  }
}

export const timerActions = {
  start: (durationMs: number, label = '') => post({ action: 'start', id: crypto.randomUUID(), durationMs, label }),
  pause: (id: string) => post({ action: 'pause', id }),
  resume: (id: string) => post({ action: 'resume', id }),
  add: (id: string, ms: number) => post({ action: 'add', id, ms }),
  cancel: (id: string) => post({ action: 'cancel', id }),
};

const subscribeStore = (fn: () => void) => { start(); listeners.add(fn); return () => { listeners.delete(fn); }; };

/** Timers plus `now` on the server's clock, ticking every second while any is running. */
export function useTimers() {
  const list = useSyncExternalStore(subscribeStore, () => timers, () => timers);
  const [now, setNow] = useState(() => Date.now() + offset);
  const running = list.some(t => t.endsAt != null);
  useEffect(() => {
    const tick = () => setNow(Date.now() + offset);
    const first = setTimeout(tick, 0); // catch up at once when the list changes
    const t = running ? setInterval(tick, 250) : undefined;
    return () => { clearTimeout(first); clearInterval(t); };
  }, [running, list]);
  return { timers: list, now, ...timerActions };
}
