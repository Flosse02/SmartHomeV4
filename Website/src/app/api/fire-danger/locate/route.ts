import { NextResponse } from 'next/server';
import { getProvider, readFireSettings } from '@/lib/fireDanger';
import { readSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';

// GET /api/fire-danger/locate?provider=<id>&lat=<lat>&lon=<lon>
// Works out the provider's area(s) for a point. lat/lon default to the saved
// weather location, so Settings can pass an unsaved location too.
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const provider = getProvider(params.get('provider') || readFireSettings().provider);
  const saved = readSettings();
  const lat = params.has('lat') ? Number(params.get('lat')) : saved.latitude;
  const lon = params.has('lon') ? Number(params.get('lon')) : saved.longitude;

  if (lat == null || lon == null || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    return NextResponse.json({ error: 'Set a weather location first' }, { status: 400 });
  }
  if (!provider.locate) {
    return NextResponse.json({ error: `${provider.name} can't look up areas from a location` }, { status: 501 });
  }
  try {
    return NextResponse.json({ provider: provider.id, latitude: lat, longitude: lon, ...(await provider.locate(lat, lon)) });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Lookup failed' }, { status: 500 });
  }
}
