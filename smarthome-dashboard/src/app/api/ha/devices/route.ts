// GET /api/ha/devices — everything the phone's Devices tab shows, from the server-side HA bridge.
import { NextResponse } from 'next/server';
import { bridge, haConfigured } from '@/lib/haBridge';
import type { HaSnapshot } from '@/lib/haTypes';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!haConfigured()) {
    return NextResponse.json({ configured: false, connected: false, devices: [], solar: null } satisfies HaSnapshot);
  }
  const b = bridge();
  await b.waitReady();
  return NextResponse.json(b.snapshot());
}
