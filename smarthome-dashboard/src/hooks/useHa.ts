'use client';
// hooks/useHa.ts — Home Assistant for the kiosk, through this server's bridge
// (lib/haBridge.ts): GET /api/ha/devices, live `ha_update` messages, and
// POST /api/ha/service. The HA token stays on the server.
import { useCallback, useEffect, useState } from 'react';
import { onOpen, subscribe } from '@/lib/appSocket';
import type { HaDevice, HaSnapshot, HaUpdateMessage, SolarReading } from '@/lib/haTypes';

type State = { configured: boolean | null; connected: boolean; devices: HaDevice[]; solar: SolarReading | null; error: string | null };

// One copy for every component using the hook.
let shared: State = { configured: null, connected: false, devices: [], solar: null, error: null };
const listeners = new Set<(s: State) => void>();
const set = (patch: Partial<State>) => { shared = { ...shared, ...patch }; listeners.forEach(l => l(shared)); };

let loading: Promise<void> | null = null;
export function loadHa() {
  loading ??= (async () => {
    try {
      const res = await fetch('/api/ha/devices', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HA bridge ${res.status}`);
      const s: HaSnapshot = await res.json();
      set({ configured: s.configured, connected: s.connected, devices: s.devices, solar: s.solar, error: null });
    } catch (e) {
      set({ error: e instanceof Error ? e.message : 'Home Assistant unavailable' });
    } finally {
      loading = null;
    }
  })();
  return loading;
}

let wired = false;
function wire() {
  if (wired) return;
  wired = true;
  onOpen(() => void loadHa());
  subscribe('ha_update', (m: HaUpdateMessage) => {
    const gone = new Set([...m.removed, ...m.devices.map(d => d.id)]);
    set({
      connected: m.connected,
      devices: [...shared.devices.filter(d => !gone.has(d.id)), ...m.devices],
      ...(m.solar !== undefined ? { solar: m.solar } : {}),
    });
  });
}

/** The latest devices, outside React (e.g. right after `await loadHa()`). */
export const haDevicesNow = () => shared.devices;

/** Run one allowed service (see /api/ha/service). Throws with the server's message. */
export async function haService(domain: string, service: string, entityId: string | string[], data?: Record<string, unknown>) {
  const res = await fetch('/api/ha/service', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ domain, service, entity_id: entityId, data }),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `HA ${res.status}`);
}

export function useHa() {
  const [state, setState] = useState(shared);
  useEffect(() => {
    listeners.add(setState);
    wire();
    if (shared.configured === null) void loadHa();
    return () => { listeners.delete(setState); };
  }, []);
  const refresh = useCallback(() => loadHa(), []);
  return { ...state, refresh };
}
