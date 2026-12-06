// hooks/useSolar.ts — solar readings from the server's HA bridge (live, no polling, no token here).
'use client';

import { useHa } from './useHa';

interface SolarState {
  configured: boolean | null;
  pvPower: number | null;
  batterySoc: number | null;
  batteryCharging: boolean;
  batteryDischarging: boolean;
  gridImport: number | null;
  gridExport: number | null;
  consumedPower: number | null;
  loading: boolean;
  error: string | null;
}

export function useSolar(): SolarState & { refresh: () => void } {
  const ha = useHa();
  const s = ha.solar;
  return {
    configured: ha.configured,
    pvPower: s?.pvPower ?? null,
    batterySoc: s?.batterySoc ?? null,
    batteryCharging: s?.batteryCharging ?? false,
    batteryDischarging: s?.batteryDischarging ?? false,
    gridImport: s?.gridImport ?? null,
    gridExport: s?.gridExport ?? null,
    consumedPower: s?.consumedPower ?? null,
    loading: ha.configured === null,
    error: ha.error ?? (ha.configured && !s ? 'no solar sensors in Home Assistant' : null),
    refresh: () => void ha.refresh(),
  };
}
