// Weather for the Home header, from the dashboard's /api/weather (Open-Meteo,
// cached there for 10 min, location from the dashboard's settings). Units follow
// the dashboard's settings too (tempUnits), so the phone and kitchen screen agree.
import { createContext, createElement, useCallback, useContext, useEffect, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { getJSON, KEYS, setJSON } from '@/lib/storage';
import { req } from '@/net/api';
import { useSocket } from '@/net/SocketContext';

export type Weather = {
  location: string;
  temperature: number;     // °C from the server
  feelsLike: number;
  weatherCode: number;
  humidity: number;
  windSpeed: number;
  uvIndex: number;
  daily?: { temperature_2m_max?: number[]; temperature_2m_min?: number[]; precipitation_probability_max?: number[]; sunset?: string[] };
  hourly?: { time?: string[]; temperature_2m?: number[]; weather_code?: number[]; precipitation_probability?: number[] };
  stale?: boolean;
};

type Cached = { weather: Weather | null; fahrenheit: boolean; at: number };
const REFRESH_MS = 15 * 60_000;

function useWeatherSource() {
  const { onConnect } = useSocket();
  const [state, setState] = useState<Cached>({ weather: null, fahrenheit: false, at: 0 });

  const load = useCallback(async () => {
    try {
      const [weather, settings] = await Promise.all([
        req<Weather>('/api/weather', { timeoutMs: 15000 }),
        req<{ tempUnits?: string }>('/api/settings').catch(() => null),
      ]);
      if (typeof weather?.temperature !== 'number') return;
      const next = { weather, fahrenheit: settings?.tempUnits === '°F', at: Date.now() };
      setState(next);
      void setJSON(KEYS.weather, next);
    } catch {
      // keep what we have; the card shows it as-is
    }
  }, []);

  useEffect(() => {
    (async () => {
      const c = await getJSON<Cached | null>(KEYS.weather, null);
      if (c) setState(s => (s.at ? s : c)); // a fresh fetch may already have landed
      await load();
    })();
    const t = setInterval(load, REFRESH_MS);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => onConnect(() => void load()), [onConnect, load]);

  const temp = (c: number | undefined) =>
    c == null ? '–' : `${Math.round(state.fahrenheit ? c * 9 / 5 + 32 : c)}°`;

  return { weather: state.weather, temp, updatedAt: state.at };
}

export type WeatherState = ReturnType<typeof useWeatherSource>;

const WeatherContext = createContext<WeatherState | null>(null);

/** One weather feed for the whole app (top bar + Home card). */
export function WeatherProvider({ children }: { children: React.ReactNode }) {
  return createElement(WeatherContext.Provider, { value: useWeatherSource() }, children);
}

export function useWeather() {
  const ctx = useContext(WeatherContext);
  if (!ctx) throw new Error('useWeather must be used inside WeatherProvider');
  return ctx;
}

/** After today's sunset (or before 6am): use moon icons. */
export function isNight(w: Weather, now = new Date()) {
  const sunset = w.daily?.sunset?.[0] ? new Date(w.daily.sunset[0]) : null;
  return sunset ? now > sunset || now.getHours() < 6 : now.getHours() >= 19 || now.getHours() < 6;
}

type IconName = keyof typeof Ionicons.glyphMap;

/** WMO weather code → icon + the dashboard's wording (src/lib/icons.tsx WeatherIcon). */
export function weatherLook(code: number, night = false): { icon: IconName; label: string } {
  const clear: IconName = night ? 'moon-outline' : 'sunny-outline';
  const partly: IconName = night ? 'cloudy-night-outline' : 'partly-sunny-outline';
  const map: Record<number, [IconName, string]> = {
    0: [clear, 'Clear sky'], 1: [clear, 'Mainly clear'], 2: [partly, 'Partly cloudy'], 3: ['cloud-outline', 'Overcast'],
    45: ['cloud-outline', 'Fog'], 48: ['cloud-outline', 'Rime fog'],
    51: ['rainy-outline', 'Light drizzle'], 53: ['rainy-outline', 'Moderate drizzle'], 55: ['rainy-outline', 'Dense drizzle'],
    56: ['rainy-outline', 'Light freezing drizzle'], 57: ['rainy-outline', 'Dense freezing drizzle'],
    61: ['rainy-outline', 'Slight rain'], 63: ['rainy-outline', 'Moderate rain'], 65: ['rainy', 'Heavy rain'],
    66: ['rainy-outline', 'Light freezing rain'], 67: ['rainy', 'Heavy freezing rain'],
    71: ['snow-outline', 'Slight snowfall'], 73: ['snow-outline', 'Moderate snowfall'], 75: ['snow', 'Heavy snowfall'], 77: ['snow-outline', 'Snow grains'],
    80: ['rainy-outline', 'Slight rain showers'], 81: ['rainy-outline', 'Moderate rain showers'], 82: ['thunderstorm-outline', 'Violent rain showers'],
    85: ['snow-outline', 'Slight snow showers'], 86: ['snow', 'Heavy snow showers'],
    95: ['thunderstorm-outline', 'Thunderstorm'], 96: ['thunderstorm-outline', 'Thunderstorm with slight hail'], 99: ['thunderstorm', 'Thunderstorm with heavy hail'],
  };
  const [icon, label] = map[code] ?? ['cloud-outline', 'Cloudy'];
  return { icon, label };
}
