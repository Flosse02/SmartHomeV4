// Bureau of Meteorology weather warnings for the Home card, from the dashboard's
// GET /api/weather-warnings. The dashboard decides which are near (from the area saved
// in its Settings) and which are severe, so the phone only shows them.
//
// Types mirror Website/src/lib/weatherWarningTypes.ts: change both together.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { getJSON, KEYS, setJSON } from '@/lib/storage';
import { req } from '@/net/api';
import { useSocket } from '@/net/SocketContext';

export type WarningState = 'NSW' | 'NT' | 'QLD' | 'SA' | 'TAS' | 'VIC' | 'WA';

export type WeatherWarning = {
  id: string;
  title: string;
  kind: 'storm' | 'wind' | 'flood' | 'heat' | 'cyclone' | 'fire' | 'cold' | 'tsunami' | 'other';
  severe: boolean;
  near: boolean;
  alert: boolean;
  issued: string | null;
  url: string | null;
};

export type WeatherWarnings = {
  configured: boolean;
  state: WarningState | null;
  warnings: WeatherWarning[];
  places: string[];
  error: string | null;
};

const listeners = new Set<(w: WeatherWarnings) => void>();
/** Told about every fresh answer (features/fire/fireTask.ts notifies from it). */
export function onWarnings(fn: (w: WeatherWarnings) => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

const REFRESH_MS = 10 * 60_000; // the dashboard caches the Bureau's feed for 10 minutes

export function useWeatherWarnings(): WeatherWarnings | null {
  const { onConnect } = useSocket();
  const [data, setData] = useState<WeatherWarnings | null>(null);
  const fresh = useRef(false);

  const load = useCallback(async () => {
    try {
      const w = await req<WeatherWarnings>('/api/weather-warnings', { timeoutMs: 15000 });
      if (!w || typeof w.configured !== 'boolean') return;
      fresh.current = true;
      setData(w);
      void setJSON(KEYS.weatherWarnings, w);
      listeners.forEach(fn => fn(w));
    } catch {
      // keep the cached answer (an older dashboard has no such route: nothing shows)
    }
  }, []);

  useEffect(() => {
    (async () => {
      const cached = await getJSON<WeatherWarnings | null>(KEYS.weatherWarnings, null);
      if (!fresh.current && cached) setData(cached);
      await load();
    })();
    const t = setInterval(load, REFRESH_MS);
    const sub = AppState.addEventListener('change', s => s === 'active' && void load());
    return () => { clearInterval(t); sub.remove(); };
  }, [load]);
  useEffect(() => onConnect(() => void load()), [onConnect, load]);

  return data;
}
