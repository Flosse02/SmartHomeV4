// lib/connections.ts — the services Settings → Connections can set up, shared by the
// Settings UI and /api/setup. Plain data: no secrets, safe in the browser bundle.
import type { ConfigKey } from './serverConfig';

export type ServiceId = 'ha' | 'jellyfin' | 'radarr' | 'sonarr' | 'google';

export interface ServiceDef {
  id: ServiceId;
  name: string;
  what: string;
  /** Saved under these names (lib/serverConfig.ts). */
  urlKey?: ConfigKey;
  keyKey: ConfigKey;
  /** Google: the "address" is the OAuth client id. */
  idKey?: ConfigKey;
  urlPlaceholder?: string;
  keyLabel: string;
  /** Where to get the key, given the address typed so far. */
  help: (url: string) => { text: string; link?: string; linkLabel?: string };
}

export const SERVICES: ServiceDef[] = [
  {
    id: 'ha',
    name: 'Home Assistant',
    what: 'Lights, speakers, cameras, people and solar',
    urlKey: 'HA_URL',
    keyKey: 'HA_TOKEN',
    urlPlaceholder: 'http://homeassistant.local:8123',
    keyLabel: 'Long-lived access token',
    help: url => ({
      text: 'In Home Assistant open your profile → Security → Long-lived access tokens → Create token, then paste it here.',
      link: url ? `${url.replace(/\/+$/, '')}/profile/security` : undefined,
      linkLabel: 'Open token page',
    }),
  },
  {
    id: 'jellyfin',
    name: 'Jellyfin',
    what: 'Music, films and shows',
    urlKey: 'JELLYFIN_URL',
    keyKey: 'JELLYFIN_API_KEY',
    urlPlaceholder: 'http://192.168.1.10:8096',
    keyLabel: 'API key',
    help: url => ({
      text: 'In Jellyfin go to Dashboard → API Keys → +, name it "SmartHome", then paste the key here.',
      link: url ? `${url.replace(/\/+$/, '')}/web/#/dashboard/keys` : undefined,
      linkLabel: 'Open API keys',
    }),
  },
  {
    id: 'radarr',
    name: 'Radarr',
    what: 'Request films from the Jellyfin tab',
    urlKey: 'RADARR_URL',
    keyKey: 'RADARR_KEY',
    urlPlaceholder: 'http://192.168.1.10:7878',
    keyLabel: 'API key',
    help: url => ({
      text: 'In Radarr go to Settings → General → Security and copy the API Key.',
      link: url ? `${url.replace(/\/+$/, '')}/settings/general` : undefined,
      linkLabel: 'Open Radarr settings',
    }),
  },
  {
    id: 'sonarr',
    name: 'Sonarr',
    what: 'Request shows from the Jellyfin tab',
    urlKey: 'SONARR_URL',
    keyKey: 'SONARR_KEY',
    urlPlaceholder: 'http://192.168.1.10:8989',
    keyLabel: 'API key',
    help: url => ({
      text: 'In Sonarr go to Settings → General → Security and copy the API Key.',
      link: url ? `${url.replace(/\/+$/, '')}/settings/general` : undefined,
      linkLabel: 'Open Sonarr settings',
    }),
  },
  {
    id: 'google',
    name: 'Google Calendar',
    what: 'Calendar on the bottom half of the screen',
    idKey: 'GOOGLE_CLIENT_ID',
    keyKey: 'GOOGLE_CLIENT_SECRET',
    keyLabel: 'Client secret',
    help: () => ({
      text: 'Google needs a free "OAuth client" from Google Cloud: create a project, add the Google Calendar API, make an OAuth client of type "Web application" with redirect URI http://localhost:3000/api/auth/callback/google, and set the app to "In production" (otherwise sign-in expires every 7 days). Then sign in from the kiosk itself.',
      link: 'https://console.cloud.google.com/apis/credentials',
      linkLabel: 'Open Google Cloud',
    }),
  },
];

/** GET /api/setup. */
export interface SetupStatus {
  services: Record<ServiceId, {
    /** Address (or Google client id): not secret, shown so it can be edited. */
    url: string;
    hasKey: boolean;
    /** Where the saved values come from: entered here, or the older .env.local. */
    source: 'dashboard' | 'env' | null;
  }>;
  /** How the phone app reaches this dashboard. */
  lan: { addresses: string[]; port: number };
}

/** POST /api/setup { action: 'test', … } reply. */
export interface TestResult {
  ok: boolean;
  message: string;
}
