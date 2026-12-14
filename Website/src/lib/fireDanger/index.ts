// Fire danger provider registry (server-only).
//
// To add a provider for another state/agency: create `<yourProvider>.ts` in this
// folder implementing `FireDangerProvider` (see types.ts and emergencyWA.ts), then
// add it to PROVIDERS below. It then shows up in Settings → Fire danger.

import { readSettings } from '@/lib/settings';
import emergencyWA from './emergencyWA';
import type { FireBan, FireDangerProvider, FireDangerStatus } from './types';

export const PROVIDERS: FireDangerProvider[] = [
  emergencyWA,
];

export const DEFAULT_PROVIDER = emergencyWA.id;

export interface FireDangerSettings {
  provider: string;
  district: string;
  council: string;
}

export function getProvider(id: string | undefined): FireDangerProvider {
  return PROVIDERS.find(p => p.id === id) ?? PROVIDERS.find(p => p.id === DEFAULT_PROVIDER)!;
}

export function readFireSettings(): FireDangerSettings {
  const s = readSettings() as { fireDanger?: Partial<FireDangerSettings> };
  return {
    provider: s.fireDanger?.provider || DEFAULT_PROVIDER,
    district: s.fireDanger?.district ?? '',
    council:  s.fireDanger?.council ?? '',
  };
}

/** YYYY-MM-DD for `date` in the given time zone (system zone if none/invalid). */
function localDate(date: Date, timeZone?: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timeZone || undefined }).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-CA').format(date);
  }
}

export async function getFireDangerStatus(): Promise<FireDangerStatus> {
  const cfg = readFireSettings();
  const provider = getProvider(cfg.provider);
  const timeZone = (readSettings() as { timeZone?: string }).timeZone;

  const now = new Date();
  const today = localDate(now, timeZone);
  const tomorrow = localDate(new Date(now.getTime() + 24 * 60 * 60 * 1000), timeZone);

  const base: FireDangerStatus = {
    configured: Boolean(cfg.district || cfg.council),
    provider: provider.id,
    providerName: provider.name,
    district: cfg.district,
    council: cfg.council,
    today:    { date: today, rating: null },
    tomorrow: { date: tomorrow, rating: null },
    bans: [],
    upcomingBans: [],
    updatedAt: now.toISOString(),
  };
  if (!base.configured) return base;

  try {
    const { ratings, bans } = await provider.fetch({ district: cfg.district, council: cfg.council });
    base.today.rating = ratings[today] ?? null;
    base.tomorrow.rating = ratings[tomorrow] ?? null;

    const todays: FireBan[] = bans.filter(b => b.date === today);
    if (base.today.rating === 'Catastrophic') {
      todays.unshift({ kind: 'catastrophic', date: today, detail: 'For your survival, leave high-risk areas' });
    }
    base.bans = todays;
    base.upcomingBans = bans.filter(b => b.date === tomorrow);
  } catch (err) {
    base.error = err instanceof Error ? err.message : 'Fire danger feed unavailable';
  }
  return base;
}
