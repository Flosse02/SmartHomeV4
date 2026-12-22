'use client';
// hooks/useConfig.ts — /api/config (configured services + link addresses), fetched once per page load.
import { useEffect, useState } from 'react';

export type DashboardConfig = {
  jellyfin: boolean;
  homeAssistant: boolean;
  links: { homeAssistant: string | null; jellyfin: string | null; radarr: string | null; sonarr: string | null };
};

let cached: Promise<DashboardConfig | null> | null = null;
const load = () => (cached ??= fetch('/api/config').then(r => (r.ok ? r.json() : null)).catch(() => null));

/** After Settings → Connections saves: everyone using useConfig fetches again. */
export function reloadConfig() {
  cached = null;
  window.dispatchEvent(new Event('config-changed'));
}

export function useConfig(): DashboardConfig | null {
  const [config, setConfig] = useState<DashboardConfig | null>(null);
  useEffect(() => {
    let live = true;
    const get = () => void load().then(c => { if (live) setConfig(c); });
    get();
    window.addEventListener('config-changed', get);
    return () => { live = false; window.removeEventListener('config-changed', get); };
  }, []);
  return config;
}
