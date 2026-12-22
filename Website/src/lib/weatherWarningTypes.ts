// Weather warning types shared by the server (lib/weatherWarnings.ts) and the browser.
// Mirrored by the phone app in app/src/features/home/weatherWarnings.ts: change both together.
export type WarningState = 'NSW' | 'NT' | 'QLD' | 'SA' | 'TAS' | 'VIC' | 'WA';
export const WARNING_STATES: WarningState[] = ['NSW', 'NT', 'QLD', 'SA', 'TAS', 'VIC', 'WA'];

export type WeatherWarning = {
  id: string;
  title: string;
  kind: 'storm' | 'wind' | 'flood' | 'heat' | 'cyclone' | 'fire' | 'cold' | 'tsunami' | 'other';
  /** Kinds worth interrupting for (severe storms/weather, cyclone, moderate/major flood, heatwave, fire weather, tsunami). */
  severe: boolean;
  /** The title names the saved area, or the warning covers the whole state. */
  near: boolean;
  /** near && severe: pop up on the kiosk, notify on the phone. */
  alert: boolean;
  issued: string | null;
  url: string | null;
};

export type WeatherWarnings = {
  configured: boolean;
  state: WarningState | null;
  warnings: WeatherWarning[];
  /** The place names matched against titles, for the "near you" hint. */
  places: string[];
  error: string | null;
};
