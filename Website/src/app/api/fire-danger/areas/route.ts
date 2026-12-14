import { NextResponse } from 'next/server';
import { getProvider, PROVIDERS, readFireSettings } from '@/lib/fireDanger';

export const dynamic = 'force-dynamic';

// GET /api/fire-danger/areas?provider=<id> → the providers available, plus the
// district/council names the chosen provider offers (for the Settings dropdowns).
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get('provider') || readFireSettings().provider;
  const provider = getProvider(id);
  const providers = PROVIDERS.map(p => ({ id: p.id, name: p.name }));
  const labels = {
    districtLabel: provider.districtLabel,
    councilLabel: provider.councilLabel,
    canLocate: typeof provider.locate === 'function',
  };
  try {
    const areas = await provider.listAreas();
    return NextResponse.json({ provider: provider.id, providers, ...labels, ...areas });
  } catch (err) {
    return NextResponse.json({
      provider: provider.id, providers, ...labels, districts: [], councils: [],
      error: err instanceof Error ? err.message : 'Could not load areas',
    });
  }
}
