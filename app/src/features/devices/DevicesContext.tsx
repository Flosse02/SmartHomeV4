// Home Assistant devices, through the dashboard (the HA token never reaches the phone).
//
// GET /api/ha/devices gives the full picture; `ha_update` on the shared socket
// patches it live. Controls are optimistic: the change shows at once and
// HA's next state for that device replaces it (or it's rolled back after a
// few seconds if HA never confirms), so sliders and toggles feel instant.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { alert } from '@/components/alert';
import { getJSON, KEYS, setJSON } from '@/lib/storage';
import { ApiError, req } from '@/net/api';
import { useSocket } from '@/net/SocketContext';
import type { HaDevice, HaSnapshot, HaUpdateMessage, SolarReading } from './types';

const OPTIMISTIC_MS = 6000;

type DevicesContextType = {
  devices: HaDevice[];
  solar: SolarReading | null;
  /** Dashboard has HA settings. */
  configured: boolean;
  /** Dashboard is connected to HA right now. */
  haConnected: boolean;
  loading: boolean;
  /** Last fetch failed: showing the saved copy. */
  stale: boolean;
  refresh: () => Promise<void>;
  /** Run an HA service. `optimistic` is applied to the device(s) straight away. */
  call: (domain: string, service: string, entityId: string | string[], data?: Record<string, unknown>, optimistic?: Partial<HaDevice>) => Promise<void>;
  /** Starred devices (this phone only): the Home screen's quick controls. */
  favourites: string[];
  toggleFavourite: (id: string) => void;
};

const DevicesContext = createContext<DevicesContextType | null>(null);

type Cached = { devices: HaDevice[]; solar: SolarReading | null; configured: boolean };

/** The server's error text is JSON ({ error }); show just the message. */
function message(e: unknown) {
  if (e instanceof ApiError) {
    try {
      const j = JSON.parse(e.message);
      if (typeof j?.error === 'string') return j.error;
    } catch {
      // plain text already
    }
    return e.message;
  }
  return (e as Error)?.message ?? 'Something went wrong';
}

export function DevicesProvider({ children }: { children: React.ReactNode }) {
  const { subscribe, onConnect } = useSocket();
  const [base, setBase] = useState<Cached>({ devices: [], solar: null, configured: true });
  const [haConnected, setHaConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [stale, setStale] = useState(false);
  // id → { patch, expires }
  const [overrides, setOverrides] = useState<Record<string, { patch: Partial<HaDevice>; until: number }>>({});
  const [hydrated, setHydrated] = useState(false);
  const [favourites, setFavourites] = useState<string[]>([]);

  useEffect(() => {
    getJSON<string[]>(KEYS.deviceFavourites, []).then(setFavourites);
  }, []);

  const toggleFavourite = useCallback((id: string) => {
    setFavourites(f => {
      const next = f.includes(id) ? f.filter(x => x !== id) : [...f, id];
      void setJSON(KEYS.deviceFavourites, next);
      return next;
    });
  }, []);

  // Persist whatever we last showed, once the saved copy has been read back.
  useEffect(() => {
    if (hydrated) void setJSON(KEYS.devices, base);
  }, [base, hydrated]);

  const refresh = useCallback(async () => {
    try {
      const snap = await req<HaSnapshot>('/api/ha/devices', { timeoutMs: 10000 });
      setBase({ devices: snap.devices ?? [], solar: snap.solar ?? null, configured: snap.configured });
      setHaConnected(snap.connected);
      setStale(false);
    } catch {
      setStale(true);
    }
  }, []);

  useEffect(() => {
    (async () => {
      const cached = await getJSON<Cached | null>(KEYS.devices, null);
      if (cached) setBase(b => (b.devices.length ? b : cached)); // a fetch may have landed first
      setHydrated(true);
      setLoading(false);
      await refresh();
    })();
  }, [refresh]);

  useEffect(() => onConnect(() => void refresh()), [onConnect, refresh]);

  useEffect(
    () =>
      subscribe('ha_update', (msg: HaUpdateMessage) => {
        setHaConnected(msg.connected);
        if (!msg.devices?.length && !msg.removed?.length && msg.solar === undefined) return;
        setBase(cur => {
          const map = new Map(cur.devices.map(d => [d.id, d]));
          for (const d of msg.devices ?? []) map.set(d.id, d);
          for (const id of msg.removed ?? []) map.delete(id);
          return { ...cur, devices: [...map.values()], solar: msg.solar === undefined ? cur.solar : msg.solar };
        });
        // HA has spoken for these devices: drop our guesses.
        const confirmed = new Set([...(msg.devices ?? []).map(d => d.id), ...(msg.removed ?? [])]);
        if (confirmed.size) {
          setOverrides(o => {
            const next = { ...o };
            confirmed.forEach(id => delete next[id]);
            return next;
          });
        }
      }),
    [subscribe],
  );

  // Expire guesses HA never confirmed (command ignored, device asleep…).
  useEffect(() => {
    const ids = Object.keys(overrides);
    if (!ids.length) return;
    const soonest = Math.min(...ids.map(id => overrides[id].until));
    const t = setTimeout(() => {
      const now = Date.now();
      setOverrides(o => Object.fromEntries(Object.entries(o).filter(([, v]) => v.until > now)));
    }, Math.max(0, soonest - Date.now()) + 50);
    return () => clearTimeout(t);
  }, [overrides]);

  const call = useCallback<DevicesContextType['call']>(async (domain, service, entityId, data, optimistic) => {
    const ids = Array.isArray(entityId) ? entityId : [entityId];
    if (optimistic) {
      const until = Date.now() + OPTIMISTIC_MS;
      setOverrides(o => ({ ...o, ...Object.fromEntries(ids.map(id => [id, { patch: { ...o[id]?.patch, ...optimistic }, until }])) }));
    }
    try {
      await req('/api/ha/service', { method: 'POST', json: { domain, service, entity_id: entityId, data } });
    } catch (e) {
      setOverrides(o => {
        const next = { ...o };
        ids.forEach(id => delete next[id]);
        return next;
      });
      alert('Couldn’t do that', message(e));
    }
  }, []);

  const devices = useMemo(
    () =>
      base.devices
        .map(d => (overrides[d.id] ? { ...d, ...overrides[d.id].patch } : d))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [base.devices, overrides],
  );

  const value = useMemo(
    () => ({ devices, solar: base.solar, configured: base.configured, haConnected, loading, stale, refresh, call, favourites, toggleFavourite }),
    [devices, base.solar, base.configured, haConnected, loading, stale, refresh, call, favourites, toggleFavourite],
  );
  return <DevicesContext.Provider value={value}>{children}</DevicesContext.Provider>;
}

export function useDevices() {
  const ctx = useContext(DevicesContext);
  if (!ctx) throw new Error('useDevices must be used inside DevicesProvider');
  return ctx;
}
