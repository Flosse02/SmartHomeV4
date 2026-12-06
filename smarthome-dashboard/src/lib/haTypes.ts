// lib/haTypes.ts — what the server-side HA bridge sends to clients (the phone
// app mirrors this in src/features/devices/types.ts; change both together).
// Compact on purpose: no raw attributes, and never a URL carrying an HA token.

export type HaDeviceType = 'light' | 'speaker' | 'speaker_group' | 'tv' | 'tablet' | 'receiver' | 'camera' | 'person';

export interface HaDevice {
  id: string;               // entity_id
  type: HaDeviceType;
  name: string;
  state: string;            // HA state: on/off/playing/paused/idle/home/not_home/unavailable…
  lastChanged: string;      // ISO
  // lights
  brightness?: number;      // 0–255 when on
  colorTempK?: number;
  minK?: number;
  maxK?: number;
  dimmable?: boolean;
  colorTemp?: boolean;      // supports colour temperature
  color?: boolean;          // supports rgb/hs
  rgb?: [number, number, number];
  // media players
  volume?: number;          // 0–1
  muted?: boolean;
  title?: string;
  artist?: string;
  album?: string;
  app?: string;
  source?: string;
  sources?: string[];
  art?: string;             // /api/ha/art/<entity>?v=… (proxied, no token)
  features?: number;        // HA supported_features bitmask
  members?: string[];       // group_members (speaker grouping)
  duration?: number;        // seconds
  position?: number;        // seconds, as of positionAt
  positionAt?: string;      // ISO
  jellyfinItem?: string;    // Jellyfin item id when it's playing a track cast from the dashboard
}

export interface SolarReading {
  pvPower: number;
  batterySoc: number;
  batteryCharging: boolean;
  batteryDischarging: boolean;
  gridImport: number;
  gridExport: number;
  consumedPower: number;
}

/** GET /api/ha/devices */
export interface HaSnapshot {
  configured: boolean;
  connected: boolean;
  devices: HaDevice[];
  solar: SolarReading | null;
}

/** WS message on the shared socket. */
export interface HaUpdateMessage {
  type: 'ha_update';
  devices: HaDevice[];      // changed or new
  removed: string[];        // entity ids gone
  solar?: SolarReading | null;
  connected: boolean;
}

// media_player supported_features bits (homeassistant.components.media_player.MediaPlayerEntityFeature)
export const MP = {
  PAUSE: 1, SEEK: 2, VOLUME_SET: 4, VOLUME_MUTE: 8, PREVIOUS_TRACK: 16, NEXT_TRACK: 32,
  TURN_ON: 128, TURN_OFF: 256, PLAY_MEDIA: 512, VOLUME_STEP: 1024, SELECT_SOURCE: 2048,
  STOP: 4096, PLAY: 16384, GROUPING: 524288,
} as const;
