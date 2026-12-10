'use client';
// hooks/useConfig.ts — /api/config (configured services + link addresses), fetched once per page load.
import { useEffect, useState } from 'react';

export type DashboardConfig = {
  jellyfin: boolean;
  homeAssistant: boolean;
  links: { homeAssistant: string | null; radarr: string | null; sonarr: string | null };
};

let cached: Promise<DashboardConfig | null> | null = null;
const load = () => (cached ??= fetch('/api/config').then(r => (r.ok ? r.json() : null)).catch(() => null));

export function useConfig(): DashboardConfig | null {
  const [config, setConfig] = useState<DashboardConfig | null>(null);
  useEffect(() => {
    let live = true;
    void load().then(c => { if (live) setConfig(c); });
    return () => { live = false; };
  }, []);
  return config;
}
