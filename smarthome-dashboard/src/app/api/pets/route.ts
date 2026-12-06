// app/api/pets/route.ts — JSON-file store. GET returns everything; POST applies one action and returns the new state.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import {
  EMPTY_DB, LOG_TYPES, PET_FILE_URL,
  type Appointment, type Attachment, type CareItem, type LogType, type Pet, type PetsDb,
} from '@/lib/pets';
import { PET_FILES_DIR } from '@/lib/petFiles';

export const dynamic = 'force-dynamic';

const FILE = path.join(process.env.PETS_DATA_DIR ?? path.join(process.cwd(), 'data'), 'pets.json');

// One write at a time, so two quick taps can't overwrite each other.
let queue: Promise<unknown> = Promise.resolve();
function locked<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn);
  queue = run.catch(() => undefined);
  return run;
}

/** On disk the db also keeps `appliedOps`: ids of the latest phone actions, so a resend is ignored. */
type StoredDb = PetsDb & { appliedOps?: string[] };
const MAX_OPS = 1000;

async function load(): Promise<StoredDb> {
  try {
    return { ...EMPTY_DB, ...JSON.parse(await fs.readFile(FILE, 'utf8')) };
  } catch {
    return structuredClone(EMPTY_DB);
  }
}
/** What clients see: everything but the bookkeeping. */
function publicDb(db: StoredDb): PetsDb {
  const { appliedOps: _ops, ...rest } = db; // eslint-disable-line @typescript-eslint/no-unused-vars
  return rest;
}

async function save(db: StoredDb) {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(db, null, 2));
  await fs.rename(tmp, FILE);
}

// ── Validation ──────────────────────────────────────────────────────────────
const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const isTime = (s: unknown): s is string => typeof s === 'string' && /^\d{2}:\d{2}$/.test(s);
const str = (v: unknown, max = 200) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
const posInt = (v: unknown, max = 3650) =>
  Number.isInteger(v) && (v as number) > 0 && (v as number) <= max ? (v as number) : undefined;
const logType = (v: unknown): LogType => (LOG_TYPES.some(t => t.value === v) ? (v as LogType) : 'other');
const upsert = <T extends { id: string }>(list: T[], item: T) => {
  const i = list.findIndex(x => x.id === item.id);
  if (i >= 0) list[i] = item;
  else list.push(item);
};

function cleanPet(p: any): Pet {
  const name = str(p?.name, 60);
  if (!name) throw new Error('Name is required');
  return {
    id: str(p.id, 64) ?? randomUUID(),
    name,
    species: str(p.species, 40) ?? 'Other',
    breed: str(p.breed, 60),
    sex: str(p.sex, 20),
    birthday: isDate(p.birthday) ? p.birthday : undefined,
    approxAge: !!p.approxAge,
    adoptedOn: isDate(p.adoptedOn) ? p.adoptedOn : undefined,
    weightKg: typeof p.weightKg === 'number' && p.weightKg > 0 && p.weightKg < 1000 ? p.weightKg : undefined,
    food: str(p.food, 100),
    vet: str(p.vet, 100),
    microchip: str(p.microchip, 40),
    insured: !!p.insured,
    insurance: p.insured ? str(p.insurance, 100) : undefined,
    desexed: !!p.desexed,
    notes: str(p.notes, 1000),
    photo:
      typeof p.photo === 'string' &&
      ((p.photo.startsWith('data:image/') && p.photo.length < 400_000) || PET_FILE_URL.test(p.photo))
        ? p.photo
        : undefined,
  };
}

/** Only files uploaded through /api/pets/files, at most 20 per entry. */
function cleanAttachments(list: unknown): Attachment[] | undefined {
  if (!Array.isArray(list)) return undefined;
  const out: Attachment[] = [];
  for (const a of list.slice(0, 20) as any[]) {
    if (typeof a?.url !== 'string' || !PET_FILE_URL.test(a.url)) continue;
    if (out.some(x => x.url === a.url)) continue;
    out.push({ id: str(a.id, 64) ?? randomUUID(), url: a.url, kind: a.kind === 'receipt' ? 'receipt' : 'photo' });
  }
  return out.length ? out : undefined;
}

function cleanCare(c: any, db: PetsDb): CareItem {
  const label = str(c?.label, 80);
  if (!label) throw new Error('Name the care item');
  if (!db.pets.some(p => p.id === c.petId)) throw new Error('Unknown pet');
  const item: CareItem = {
    id: str(c.id, 64) ?? randomUUID(),
    petId: c.petId,
    label,
    intervalDays: posInt(c.intervalDays),
    lastDone: isDate(c.lastDone) ? c.lastDone : undefined,
    dueDate: isDate(c.dueDate) ? c.dueDate : undefined,
    atHome: !!c.atHome,
  };
  if (!(item.intervalDays && item.lastDone) && !item.dueDate) {
    throw new Error('Set a due date, or a repeat with a last done date');
  }
  return item;
}

function cleanAppt(a: any, db: PetsDb): Appointment {
  if (!db.pets.some(p => p.id === a?.petId)) throw new Error('Unknown pet');
  if (!isDate(a.date)) throw new Error('Pick a date');
  return {
    id: str(a.id, 64) ?? randomUUID(),
    petId: a.petId,
    type: logType(a.type),
    date: a.date,
    time: isTime(a.time) ? a.time : undefined,
    provider: str(a.provider, 100),
    notes: str(a.notes, 1000),
    careItemId: db.careItems.some(c => c.id === a.careItemId) ? a.careItemId : undefined,
    remindDays: posInt(a.remindDays, 60),
  };
}

/** The phone picks ids for things it creates offline, so later queued actions can point at them. */
function freshId(list: { id: string }[], wanted: unknown) {
  const id = str(wanted, 64);
  return id && !list.some(x => x.id === id) ? id : randomUUID();
}

// ── Actions ─────────────────────────────────────────────────────────────────
function apply(db: PetsDb, body: any) {
  switch (body?.action) {
    case 'savePet':
      upsert(db.pets, cleanPet(body.pet));
      break;
    case 'deletePet': {
      const id = body.id;
      db.pets = db.pets.filter(p => p.id !== id);
      db.careItems = db.careItems.filter(c => c.petId !== id);
      db.appointments = db.appointments.filter(a => a.petId !== id);
      db.log = db.log.filter(l => l.petId !== id);
      break;
    }
    case 'saveCareItem':
      upsert(db.careItems, cleanCare(body.item, db));
      break;
    case 'deleteCareItem':
      db.careItems = db.careItems.filter(c => c.id !== body.id);
      db.appointments.forEach(a => {
        if (a.careItemId === body.id) a.careItemId = undefined;
      });
      break;
    case 'saveAppointment':
      upsert(db.appointments, cleanAppt(body.appointment, db));
      break;
    case 'deleteAppointment':
      db.appointments = db.appointments.filter(a => a.id !== body.id);
      break;
    case 'logEntry':
      logEntry(db, body.entry ?? {});
      break;
    case 'saveLogEntry':
      updateLog(db, body.entry ?? {});
      break;
    case 'deleteLogEntry':
      deleteLog(db, body.id);
      break;
    default:
      throw new Error('Unknown action');
  }
}

/**
 * One log entry:
 *  - ticks off care items (repeating ones move forward, one-offs are removed)
 *  - creates/updates a to-do for each treatment given with a "due again" interval
 *  - removes the booking it came from, and books the next visit if one was given
 */
function logEntry(db: PetsDb, e: any) {
  if (!db.pets.some(p => p.id === e.petId)) throw new Error('Unknown pet');
  if (!isDate(e.date)) throw new Error('Pick a date');
  const type = logType(e.type);
  const what: string[] = [];
  const careItemIds: string[] = [];

  for (const id of Array.isArray(e.completeItemIds) ? e.completeItemIds : []) {
    const item = db.careItems.find(c => c.id === id && c.petId === e.petId);
    if (!item) continue;
    what.push(item.label);
    careItemIds.push(item.id);
    if (item.intervalDays) {
      item.lastDone = e.date;
      item.dueDate = undefined;
    } else {
      db.careItems = db.careItems.filter(c => c.id !== id);
    }
  }

  for (const t of Array.isArray(e.treatments) ? e.treatments : []) {
    const label = str(t?.label, 80);
    if (!label) continue;
    what.push(label);
    const every = posInt(t.everyDays);
    if (!every) continue; // "due again: none" — logged, no to-do
    const existing = db.careItems.find(
      c => c.petId === e.petId && c.label.toLowerCase() === label.toLowerCase(),
    );
    if (existing) {
      Object.assign(existing, { intervalDays: every, lastDone: e.date, dueDate: undefined });
      careItemIds.push(existing.id);
    } else {
      const id = freshId(db.careItems, t.id);
      db.careItems.push({ id, petId: e.petId, label, intervalDays: every, lastDone: e.date });
      careItemIds.push(id);
    }
  }

  if (typeof e.appointmentId === 'string') {
    db.appointments = db.appointments.filter(a => a.id !== e.appointmentId);
  }

  db.log.push({
    id: freshId(db.log, e.id),
    petId: e.petId,
    date: e.date,
    type,
    provider: str(e.provider, 100),
    cost: typeof e.cost === 'number' && e.cost >= 0 && e.cost < 1e7 ? e.cost : undefined,
    notes: str(e.notes, 1000),
    what: Array.from(new Set(what)),
    careItemIds: Array.from(new Set(careItemIds)),
    attachments: cleanAttachments(e.attachments),
  });

  const next = e.nextAppointment;
  if (next && isDate(next.date)) {
    db.appointments.push(
      cleanAppt({ id: freshId(db.appointments, next.id), petId: e.petId, type, date: next.date, time: next.time, provider: e.provider }, db),
    );
  }
}

/** Edit the record. If the date moves, care items it ticked off that were last done on the old date follow it. */
function updateLog(db: PetsDb, e: any) {
  const entry = db.log.find(l => l.id === e.id);
  if (!entry) throw new Error('Entry not found');
  if (!isDate(e.date)) throw new Error('Pick a date');
  const oldDate = entry.date;
  entry.date = e.date;
  entry.type = logType(e.type);
  entry.provider = str(e.provider, 100);
  entry.cost = typeof e.cost === 'number' && e.cost >= 0 && e.cost < 1e7 ? e.cost : undefined;
  entry.notes = str(e.notes, 1000);
  if (Array.isArray(e.attachments)) entry.attachments = cleanAttachments(e.attachments);
  if (Array.isArray(e.what)) entry.what = e.what.map((w: unknown) => str(w, 80)).filter((w: string | undefined): w is string => !!w);
  if (oldDate !== e.date) {
    for (const id of entry.careItemIds) {
      const item = db.careItems.find(c => c.id === id);
      if (item && item.lastDone === oldDate) item.lastDone = e.date;
    }
  }
}

/** Remove the record. Care items it set fall back to their previous log date, if there is one. */
function deleteLog(db: PetsDb, id: unknown) {
  const entry = db.log.find(l => l.id === id);
  if (!entry) return;
  db.log = db.log.filter(l => l.id !== id);
  for (const cid of entry.careItemIds) {
    const item = db.careItems.find(c => c.id === cid);
    if (!item || item.lastDone !== entry.date) continue;
    const prev = db.log.filter(l => l.careItemIds.includes(cid)).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (prev) item.lastDone = prev.date;
  }
}

// ── Live sync + file cleanup ────────────────────────────────────────────────

/** Every change goes to all clients on the shared socket (dashboard + phone), whole state at once. */
function broadcast(db: PetsDb) {
  const wss = (global as any).wss;
  if (!wss) return;
  const message = JSON.stringify({ type: 'pets_updated', db });
  wss.clients.forEach((client: any) => {
    if (client.readyState === 1) client.send(message); // 1 = OPEN
  });
}

/** Uploaded files the db points at (pet photos and log attachments). */
function fileRefs(db: PetsDb) {
  const refs = new Set<string>();
  for (const p of db.pets) if (p.photo && PET_FILE_URL.test(p.photo)) refs.add(path.basename(p.photo));
  for (const l of db.log) for (const a of l.attachments ?? []) refs.add(path.basename(a.url));
  return refs;
}

/** Delete files an action stopped pointing at (photo replaced, attachment removed, entry or pet deleted). */
async function removeDropped(before: PetsDb, after: PetsDb) {
  const keep = fileRefs(after);
  for (const name of fileRefs(before)) {
    if (!keep.has(name)) await fs.unlink(path.join(PET_FILES_DIR, name)).catch(() => undefined);
  }
}

export async function GET() {
  return NextResponse.json(publicDb(await load()));
}

export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  // The phone sends each action with an opId and resends it if the answer got lost (offline queue).
  const opId = str(body?.opId, 64);
  try {
    const { db, changed } = await locked(async () => {
      const db = await load();
      if (opId && db.appliedOps?.includes(opId)) return { db, changed: false };
      const before = structuredClone(db);
      apply(db, body); // throws before anything is written
      if (opId) db.appliedOps = [...(db.appliedOps ?? []), opId].slice(-MAX_OPS);
      await save(db);
      await removeDropped(before, db);
      return { db, changed: true };
    });
    const out = publicDb(db);
    if (changed) broadcast(out);
    return NextResponse.json(out);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed' }, { status: 400 });
  }
}