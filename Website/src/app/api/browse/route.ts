// GET /api/browse?path=… — the folders inside a folder on the dashboard machine, for the
// Settings folder picker. "~" is the home folder; a folder that doesn't exist opens its
// nearest existing parent instead, so a mistyped path still gives somewhere to start.
import { NextRequest, NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { cleanFolder } from '@/lib/settings';

export async function GET(req: NextRequest) {
  const asked = req.nextUrl.searchParams.get('path') ?? '/';
  let dir = asked === '~' ? os.homedir() : path.resolve(cleanFolder(asked) || '/');
  for (;;) {
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      return NextResponse.json({
        path: dir,
        parent: path.dirname(dir),
        entries: entries
          .filter(e => e.isDirectory() && !e.name.startsWith('.'))
          .map(e => ({ name: e.name, path: path.join(dir, e.name) }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      });
    } catch {
      if (dir === path.dirname(dir)) return NextResponse.json({ error: 'Cannot read directory' }, { status: 400 });
      dir = path.dirname(dir);
    }
  }
}
