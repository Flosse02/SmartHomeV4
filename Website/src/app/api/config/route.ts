// GET /api/config — what the kiosk needs to know about configured services, without any secrets:
// which integrations are set up, and the plain web addresses for the Settings "Open …" links.
import { NextResponse } from 'next/server';
import { env, jellyfinConfigured } from '@/lib/env';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    jellyfin: jellyfinConfigured(),
    homeAssistant: !!env('HA_URL') && !!env('HA_TOKEN'),
    links: {
      homeAssistant: env('HA_URL') || null,
      jellyfin: env('JELLYFIN_URL') || null,
      radarr: env('RADARR_URL') || null,
      sonarr: env('SONARR_URL') || null,
    },
  });
}
