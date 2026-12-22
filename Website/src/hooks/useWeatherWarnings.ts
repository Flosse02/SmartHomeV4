'use client';
import useSWR from 'swr';
import { useEffect } from 'react';
import type { WeatherWarnings } from '@/lib/weatherWarningTypes';

const fetcher = (url: string) => fetch(url, { cache: 'no-store' }).then(r => {
  if (!r.ok) throw new Error(`weather-warnings ${r.status}`);
  return r.json();
});

/** Bureau of Meteorology warnings from /api/weather-warnings, every 5 minutes and on settings save. */
export function useWeatherWarnings() {
  const swr = useSWR<WeatherWarnings>('/api/weather-warnings', fetcher, { refreshInterval: 5 * 60 * 1000, revalidateOnFocus: false });
  const { mutate } = swr;
  useEffect(() => {
    const handler = () => { void mutate(); };
    window.addEventListener('settings-changed', handler);
    return () => window.removeEventListener('settings-changed', handler);
  }, [mutate]);
  return swr;
}
