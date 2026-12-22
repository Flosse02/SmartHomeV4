// /api/backup — Settings → Data (see lib/backup.ts).
// GET ?keys=0|1  → downloads a backup file (keys=0 leaves out connection keys and Google sign-in;
//                  keys=1 only for requests from this machine itself).
// GET ?list=1    → { auto: BackupInfo[], folder } — the automatic backups.
// POST { action: 'restore', backup } | { action: 'restoreAuto', name } | { action: 'backupNow' }
//   A backup with keys is only restored for requests from this machine itself.
//   Restore saves the current state first, reconnects Home Assistant and broadcasts
//   `restored` ({ type }) so open dashboards reload.
import { NextResponse } from 'next/server';
import { autoBackup, autoDir, backupName, createBackup, hasSecrets, listAutoBackups, readAutoBackup, restoreBackup, type Backup } from '@/lib/backup';
import { restartHaBridge } from '@/lib/haBridge';
import { broadcast } from '@/lib/jsonStore';
import { fromThisMachine, sameOriginJson } from '@/lib/sameOrigin';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  if (q.get('list')) return NextResponse.json({ auto: await listAutoBackups(), folder: autoDir() });
  // A download carries keys: only for this dashboard's own pages or the Pi itself.
  const denied = sameOriginJson(new Request(req.url, { headers: { ...Object.fromEntries(req.headers), 'content-type': 'application/json' } }));
  if (denied) return NextResponse.json({ error: denied }, { status: 403 });
  // Keys and the Google sign-in only go into a download made on the Pi's own screen;
  // any other device gets a backup without them.
  const wantKeys = q.get('keys') !== '0';
  if (wantKeys && !fromThisMachine(req)) {
    return NextResponse.json({ error: 'Backups with keys only download on the dashboard’s own screen. Untick “Include keys and sign-in” to download one here.' }, { status: 403 });
  }
  const withKeys = wantKeys;
  const b = await createBackup(withKeys);
  return new NextResponse(JSON.stringify(b), {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="${backupName(b)}"`,
      'Cache-Control': 'no-store',
    },
  });
}

export async function POST(req: Request) {
  const denied = sameOriginJson(req);
  if (denied) return NextResponse.json({ error: denied }, { status: 403 });
  const body = await req.json().catch(() => null);
  try {
    if (body?.action === 'backupNow') {
      const name = await autoBackup();
      return NextResponse.json({ ok: true, name, auto: await listAutoBackups() });
    }
    let backup: Backup;
    if (body?.action === 'restore') {
      backup = body.backup;
      // Keys can only be replaced from the Pi itself, like downloading them.
      if (hasSecrets(backup) && !fromThisMachine(req)) {
        return NextResponse.json({ error: 'This backup has keys in it, so restore it on the dashboard’s own screen' }, { status: 403 });
      }
    }
    else if (body?.action === 'restoreAuto') backup = await readAutoBackup(String(body.name ?? ''));
    else return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    const { restored, saved } = await restoreBackup(backup);
    restartHaBridge();
    broadcast({ type: 'restored' });
    return NextResponse.json({ ok: true, restored, saved });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message || 'Restore failed' }, { status: 400 });
  }
}
