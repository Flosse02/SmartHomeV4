// Shared types for fire danger providers.
//
// A provider is one file in this folder that knows how to fetch the fire danger
// rating and fire bans for one state/agency (e.g. emergencyWA.ts for Western
// Australia). To add your own, implement `FireDangerProvider` and register it in
// `index.ts`. Everything else (API route, top bar, sleep overlay, phone app) only
// ever sees the provider-neutral `FireDangerStatus` produced by `index.ts`.

/** Australian Fire Danger Rating System levels, plus "No Rating". */
export type FireRating = 'No Rating' | 'Moderate' | 'High' | 'Extreme' | 'Catastrophic';

export const FIRE_RATINGS: FireRating[] = ['No Rating', 'Moderate', 'High', 'Extreme', 'Catastrophic'];

export type BanKind =
  | 'total-fire-ban'
  /** Harvest & vehicle movement ban. No current provider supplies it, but a provider may. */
  | 'harvest-vehicle-movement'
  /** Not a ban as such: added by index.ts when today's rating is Catastrophic. */
  | 'catastrophic';

export interface FireBan {
  kind: BanKind;
  /** YYYY-MM-DD the ban applies to (local date in the provider's state). */
  date: string;
  /** Short human text, e.g. "All day" or "12:00 PM to 6:00 PM". */
  detail: string;
}

/** Areas a user can choose from in Settings. */
export interface FireAreas {
  /** Areas ratings are issued for (fire weather districts in WA). */
  districts: string[];
  /** Areas bans are declared for (local governments in WA). */
  councils: string[];
}

export interface FireAreaChoice {
  district: string;
  council: string;
}

/** What a provider returns: ratings by date, and bans that apply to the chosen council. */
export interface ProviderResult {
  /** Rating for the chosen district, keyed by YYYY-MM-DD. */
  ratings: Record<string, FireRating>;
  bans: FireBan[];
}

export interface FireDangerProvider {
  /** Stable id stored in settings.json, e.g. "emergencyWA". */
  id: string;
  /** Name shown in Settings, e.g. "Emergency WA (Western Australia)". */
  name: string;
  /** Label for the rating area dropdown, e.g. "Fire weather district". */
  districtLabel: string;
  /** Label for the ban area dropdown, e.g. "Local government". */
  councilLabel: string;
  listAreas(): Promise<FireAreas>;
  /**
   * Optional: work out the area(s) for a point (the weather location in Settings).
   * Return only what you can determine; omit locate() entirely if you can't.
   */
  locate?(latitude: number, longitude: number): Promise<Partial<FireAreaChoice>>;
  fetch(area: FireAreaChoice): Promise<ProviderResult>;
}

/** The provider-neutral answer served at GET /api/fire-danger. */
export interface FireDangerStatus {
  configured: boolean;
  provider: string;
  providerName: string;
  district: string;
  council: string;
  today: { date: string; rating: FireRating | null };
  tomorrow: { date: string; rating: FireRating | null };
  /** Bans and warnings in force today. Empty = no bans. */
  bans: FireBan[];
  /** Total fire bans already declared for tomorrow. */
  upcomingBans: FireBan[];
  updatedAt: string;
  error?: string;
}
