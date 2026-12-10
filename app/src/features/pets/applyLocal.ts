// What a pets action will do, worked out on the phone so a change made offline
// shows straight away. Mirrors `apply()` in SmartHomeV4's
// smarthome-dashboard/src/app/api/pets/route.ts: change both together.
//
// It is only a preview: the dashboard stays the source of truth. When a queued
// action reaches it, the dashboard's answer replaces this guess. So this keeps
// the same effects (due dates roll forward, bookings go, next visit gets
// booked) but skips most of the server's validation; anything the dashboard
// rejects is reported to the user then.
import type { Appointment, CareItem, LogEntry, LogType, PetsDb } from './types';

const LOG_TYPES: LogType[] = ['vet', 'treatment', 'grooming', 'other'];
const logType = (v: unknown): LogType => (LOG_TYPES.includes(v as LogType) ? (v as LogType) : 'other');
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const posInt = (v: unknown) => (Number.isInteger(v) && (v as number) > 0 ? (v as number) : undefined);

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  return list.some(x => x.id === item.id) ? list.map(x => (x.id === item.id ? item : x)) : [...list, item];
}

/** Returns a new db with the action applied. Throws (like the server) when it can't apply. */
export function applyLocal(input: PetsDb, action: string, p: any): PetsDb {
  const db: PetsDb = JSON.parse(JSON.stringify(input)); // plain JSON; structuredClone isn't on every Hermes build
  switch (action) {
    case 'savePet': {
      if (!str(p.pet?.name)) throw new Error('Name is required');
      db.pets = upsert(db.pets, { ...p.pet, name: p.pet.name.trim(), species: str(p.pet.species) ?? 'Other' });
      return db;
    }
    case 'deletePet':
      db.pets = db.pets.filter(x => x.id !== p.id);
      db.careItems = db.careItems.filter(c => c.petId !== p.id);
      db.appointments = db.appointments.filter(a => a.petId !== p.id);
      db.log = db.log.filter(l => l.petId !== p.id);
      return db;
    case 'saveCareItem': {
      if (!db.pets.some(x => x.id === p.item?.petId)) throw new Error('Unknown pet');
      db.careItems = upsert(db.careItems, p.item as CareItem);
      return db;
    }
    case 'deleteCareItem':
      db.careItems = db.careItems.filter(c => c.id !== p.id);
      db.appointments = db.appointments.map(a => (a.careItemId === p.id ? { ...a, careItemId: undefined } : a));
      return db;
    case 'saveAppointment': {
      if (!db.pets.some(x => x.id === p.appointment?.petId)) throw new Error('Unknown pet');
      db.appointments = upsert(db.appointments, { ...p.appointment, type: logType(p.appointment.type) } as Appointment);
      return db;
    }
    case 'deleteAppointment':
      db.appointments = db.appointments.filter(a => a.id !== p.id);
      return db;
    case 'logEntry':
      logEntry(db, p.entry ?? {});
      return db;
    case 'saveLogEntry':
      updateLog(db, p.entry ?? {});
      return db;
    case 'deleteLogEntry':
      deleteLog(db, p.id);
      return db;
    default:
      throw new Error('Unknown action');
  }
}

function logEntry(db: PetsDb, e: any) {
  if (db.log.some(l => l.id === e.id)) return; // already on the dashboard (its reply arrived before the queue caught up)
  if (!db.pets.some(x => x.id === e.petId)) throw new Error('Unknown pet');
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
    const label = str(t?.label);
    if (!label) continue;
    what.push(label);
    const every = posInt(t.everyDays);
    if (!every) continue;
    const existing = db.careItems.find(c => c.petId === e.petId && c.label.toLowerCase() === label.toLowerCase());
    if (existing) {
      Object.assign(existing, { intervalDays: every, lastDone: e.date, dueDate: undefined });
      careItemIds.push(existing.id);
    } else {
      db.careItems.push({ id: t.id, petId: e.petId, label, intervalDays: every, lastDone: e.date });
      careItemIds.push(t.id);
    }
  }

  if (typeof e.appointmentId === 'string') db.appointments = db.appointments.filter(a => a.id !== e.appointmentId);

  const entry: LogEntry = {
    id: e.id,
    petId: e.petId,
    date: e.date,
    type,
    provider: str(e.provider),
    cost: typeof e.cost === 'number' ? e.cost : undefined,
    notes: str(e.notes),
    what: Array.from(new Set(what)),
    careItemIds: Array.from(new Set(careItemIds)),
    attachments: Array.isArray(e.attachments) && e.attachments.length ? e.attachments : undefined,
  };
  db.log.push(entry);

  const next = e.nextAppointment;
  if (next && isDate(next.date)) {
    db.appointments.push({ id: next.id, petId: e.petId, type, date: next.date, time: next.time, provider: str(e.provider) });
  }
}

function updateLog(db: PetsDb, e: any) {
  const entry = db.log.find(l => l.id === e.id);
  if (!entry) throw new Error('Entry not found');
  if (!isDate(e.date)) throw new Error('Pick a date');
  const oldDate = entry.date;
  entry.date = e.date;
  entry.type = logType(e.type);
  entry.provider = str(e.provider);
  entry.cost = typeof e.cost === 'number' ? e.cost : undefined;
  entry.notes = str(e.notes);
  if (Array.isArray(e.attachments)) entry.attachments = e.attachments.length ? e.attachments : undefined;
  if (Array.isArray(e.what)) entry.what = e.what.map(str).filter((w: string | undefined): w is string => !!w);
  if (oldDate !== e.date) {
    for (const id of entry.careItemIds) {
      const item = db.careItems.find(c => c.id === id);
      if (item && item.lastDone === oldDate) item.lastDone = e.date;
    }
  }
}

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
