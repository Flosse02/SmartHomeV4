// app/api/pets/route.ts — JSON-file store. GET returns everything; POST applies one action and returns the new state.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { EMPTY_DB, LOG_TYPES, type Appointment, type CareItem, type LogType, type Pet, type PetsDb } from '@/lib/pets';

export const dynamic = 'force-dynamic';

const FILE = path.join(process.env.PETS_DATA_DIR ?? path.join(process.cwd(), 'data'), 'pets.json');

// One write at a time, so two quick taps can't overwrite each other.
let queue: Promise<unknown> = Promise.resolve();
function locked<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn);
  queue = run.catch(() => undefined);
  return run;
}

async function load(): Promise<PetsDb> {
  try {
    return { ...EMPTY_DB, ...JSON.parse(await fs.readFile(FILE, 'utf8')) };
  } catch {
    return structuredClone(EMPTY_DB);
  }
}
async function save(db: PetsDb) {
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
      typeof p.photo === 'string' && p.photo.startsWith('data:image/') && p.photo.length < 400_000
        ? p.photo
        : undefined,
  };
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
      const id = randomUUID();
      db.careItems.push({ id, petId: e.petId, label, intervalDays: every, lastDone: e.date });
      careItemIds.push(id);
    }
  }

  if (typeof e.appointmentId === 'string') {
    db.appointments = db.appointments.filter(a => a.id !== e.appointmentId);
  }

  db.log.push({
    id: randomUUID(),
    petId: e.petId,
    date: e.date,
    type,
    provider: str(e.provider, 100),
    cost: typeof e.cost === 'number' && e.cost >= 0 && e.cost < 1e7 ? e.cost : undefined,
    notes: str(e.notes, 1000),
    what: Array.from(new Set(what)),
    careItemIds: Array.from(new Set(careItemIds)),
  });

  const next = e.nextAppointment;
  if (next && isDate(next.date)) {
    db.appointments.push(
      cleanAppt({ petId: e.petId, type, date: next.date, time: next.time, provider: e.provider }, db),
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

export async function GET() {
  return NextResponse.json(await load());
}

export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  try {
    const db = await locked(async () => {
      const db = await load();
      apply(db, body); // throws before anything is written
      await save(db);
      return db;
    });
    return NextResponse.json(db);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed' }, { status: 400 });
  }
}