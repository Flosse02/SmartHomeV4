// app/api/notes/route.ts — sticky notes as a JSON file, shared by the kiosk and the phone.
// GET → { notes, initialized }. POST { action, … } applies one change, saves, broadcasts
// `notes_updated` and returns the new state:
//   save   { note }   — add or replace one whole note (so edits to different notes never clash)
//   delete { id }
//   import { notes }  — one-time move of the kiosk's old browser-only notes; ignored once initialized
/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { NOTE_COLORS, type NoteChecklistItem, type NotesDb, type StickyNote } from '@/lib/notes';

export const dynamic = 'force-dynamic';

const FILE = path.join(process.env.PETS_DATA_DIR ?? path.join(process.cwd(), 'data'), 'notes.json');
const MAX_NOTES = 200;

let queue: Promise<unknown> = Promise.resolve();
function locked<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn);
  queue = run.catch(() => undefined);
  return run;
}

async function load(): Promise<NotesDb> {
  try {
    const raw = JSON.parse(await fs.readFile(FILE, 'utf8'));
    return { notes: Array.isArray(raw.notes) ? raw.notes : [], initialized: true };
  } catch {
    return { notes: [], initialized: false };
  }
}
async function save(db: NotesDb) {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.tmp`;
  await fs.writeFile(tmp, JSON.stringify({ notes: db.notes }, null, 2));
  await fs.rename(tmp, FILE);
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(5000, v)) : fallback);

function cleanItem(i: any): NoteChecklistItem | null {
  const text = str(i?.text, 300).trim();
  if (!text) return null;
  return { id: str(i?.id, 64) || randomUUID(), text, checked: !!i?.checked };
}

function cleanNote(n: any): StickyNote {
  const id = n?.id != null ? String(n.id).slice(0, 64) : '';
  if (!id) throw new Error('Note needs an id');
  return {
    id,
    title: str(n.title, 120),
    text: str(n.text, 10000),
    color: NOTE_COLORS.includes(n.color) ? n.color : 'yellow',
    x: num(n.x, 20 + Math.random() * 200),
    y: num(n.y, 20 + Math.random() * 150),
    mode: n.mode === 'checklist' ? 'checklist' : 'note',
    items: (Array.isArray(n.items) ? n.items : []).slice(0, 200).map(cleanItem).filter((i: NoteChecklistItem | null): i is NoteChecklistItem => !!i),
    updatedAt: new Date().toISOString(),
  };
}

function apply(db: NotesDb, body: any): boolean {
  switch (body?.action) {
    case 'save': {
      const note = cleanNote(body.note);
      const i = db.notes.findIndex(n => n.id === note.id);
      if (i >= 0) db.notes[i] = note;
      else if (db.notes.length >= MAX_NOTES) throw new Error('Too many notes');
      else db.notes.push(note);
      return true;
    }
    case 'delete':
      db.notes = db.notes.filter(n => n.id !== String(body.id));
      return true;
    case 'import': {
      if (db.initialized) return false;
      const seen = new Set<string>();
      for (const raw of (Array.isArray(body.notes) ? body.notes : []).slice(0, MAX_NOTES)) {
        try {
          const note = cleanNote(raw);
          if (seen.has(note.id)) continue;
          seen.add(note.id);
          db.notes.push(note);
        } catch { /* skip a broken old note */ }
      }
      return true;
    }
    default:
      throw new Error('Unknown action');
  }
}

function broadcast(db: NotesDb) {
  const wss = (global as any).wss;
  if (!wss) return;
  const msg = JSON.stringify({ type: 'notes_updated', notes: db.notes });
  wss.clients.forEach((c: any) => { if (c.readyState === 1) c.send(msg); });
}

export async function GET() {
  return NextResponse.json(await load());
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  try {
    const { db, changed } = await locked(async () => {
      const db = await load();
      const changed = apply(db, body);
      if (changed) {
        await save(db);
        db.initialized = true;
      }
      return { db, changed };
    });
    if (changed) broadcast(db);
    return NextResponse.json(db);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Failed' }, { status: 400 });
  }
}
