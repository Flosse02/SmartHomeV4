import { NextResponse } from 'next/server';
import { getFireDangerStatus } from '@/lib/fireDanger';

export const dynamic = 'force-dynamic';

// GET /api/fire-danger → FireDangerStatus (see src/lib/fireDanger/types.ts).
// Used by the kiosk top bar, the sleep overlay and the phone app. Upstream feeds
// are cached server-side, so polling this route doesn't hit the provider.
export async function GET() {
  return NextResponse.json(await getFireDangerStatus());
}
