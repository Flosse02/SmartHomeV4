// app/api/update/route.ts — Settings → "Check for updates".
// GET → UpdateStatus (cached 10 min) plus the running install job, if any.
// POST { action: 'check' } re-asks GitHub now; { action: 'install' } pulls, installs,
// builds and restarts (see lib/update.ts). The phone app reads `app` for its own update.
import { NextResponse } from 'next/server';
import { checkForUpdate, currentJob, startUpdate } from '@/lib/update';
import { sameOriginJson } from '@/lib/sameOrigin';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ ...(await checkForUpdate()), job: currentJob() });
}

export async function POST(req: Request) {
  const denied = sameOriginJson(req);
  if (denied) return NextResponse.json({ error: denied }, { status: 403 });
  const body = await req.json().catch(() => null);
  if (body?.action === 'check') return NextResponse.json({ ...(await checkForUpdate(true)), job: currentJob() });
  if (body?.action === 'install') {
    const status = await checkForUpdate(true);
    const error = startUpdate(status);
    if (error) return NextResponse.json({ error }, { status: 409 });
    return NextResponse.json({ ...status, job: currentJob() });
  }
  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}
