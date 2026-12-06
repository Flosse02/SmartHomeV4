// Pets data on the phone. The dashboard's /api/pets is the source of truth.
//
// Two things are kept in AsyncStorage:
//  - `base`: the last state the dashboard sent (fetch, socket or action reply).
//  - the outbox: actions not yet confirmed by the dashboard, oldest first.
// What the screens show is `base` with the outbox replayed on top (applyLocal),
// so a change made offline appears at once and stays across app restarts.
//
// Every action goes through the outbox, online or not, and is sent with an
// `opId`. If the reply gets lost and the action is sent again, the dashboard
// sees the opId and ignores the repeat, so a log entry can't roll a due date
// forward twice. Things created on the phone get their id here, so later
// queued actions (a care item for a pet added offline) can point at them.
//
// Photos and receipts picked offline stay in pending-uploads/ and upload just
// before their action is sent. An action the dashboard rejects (pet deleted on
// the kitchen screen meanwhile, say) leaves the queue and is listed in
// `failures` so the user hears about it.
import { getJSON, KEYS, setJSON } from '@/lib/storage';
import { deleteLocal, isLocalFile, readForUpload } from '@/lib/photos';
import { ApiError, req } from '@/net/api';
import { applyLocal } from './applyLocal';
import { EMPTY_DB, formatDate, type Attachment, type PetsDb } from './types';

type Op = { opId: string; action: string; payload: any; label: string; at: number };
export type Failure = { opId: string; label: string; error: string };
type Outbox = { ops: Op[]; failed: Failure[]; uploads: Record<string, string> };

const MAX_UPLOAD_MEMORY = 200;

let base: PetsDb = EMPTY_DB;
let outbox: Outbox = { ops: [], failed: [], uploads: {} };
let shown: PetsDb = EMPTY_DB;
/** The op an open form is waiting on: if it's rejected, the form keeps its local files for a retry. */
let activeOpId: string | null = null;
const listeners = new Set<() => void>();

export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

/** Defensive: whatever arrives, give the UI the four lists it expects. */
export function normalize(db: Partial<PetsDb> | null | undefined): PetsDb {
  return {
    pets: Array.isArray(db?.pets) ? db.pets : [],
    careItems: Array.isArray(db?.careItems) ? db.careItems : [],
    appointments: Array.isArray(db?.appointments) ? db.appointments : [],
    log: Array.isArray(db?.log) ? db.log.map(l => ({ ...l, what: l.what ?? [], careItemIds: l.careItemIds ?? [] })) : [],
  };
}

// ── State + listeners ───────────────────────────────────────────────────────

function recompute() {
  let db = base;
  for (const op of outbox.ops) {
    try {
      db = applyLocal(db, op.action, op.payload);
    } catch {
      // can't preview it on top of the latest state; the dashboard will decide when it's sent
    }
  }
  shown = db;
  listeners.forEach(l => l());
}

export const view = () => shown;
export const pendingCount = () => outbox.ops.length;
export const failures = () => outbox.failed;

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

const saveOutbox = () => setJSON(KEYS.petsOutbox, outbox);

let ready: Promise<void> | null = null;
/** Load the cached state and the outbox. Safe to call more than once. */
export function init() {
  ready ??= (async () => {
    base = normalize(await getJSON<PetsDb>(KEYS.pets, EMPTY_DB));
    const saved = await getJSON<Partial<Outbox>>(KEYS.petsOutbox, {});
    outbox = {
      ops: Array.isArray(saved.ops) ? saved.ops : [],
      failed: Array.isArray(saved.failed) ? saved.failed : [],
      uploads: saved.uploads && typeof saved.uploads === 'object' ? saved.uploads : {},
    };
    recompute();
  })();
  return ready;
}

/** A fresh state from the dashboard (fetch, socket message or action reply). */
export async function setBase(db: Partial<PetsDb>) {
  await init();
  base = normalize(db);
  recompute();
  await setJSON(KEYS.pets, base);
}

export async function fetchDb() {
  await setBase(await req<PetsDb>('/api/pets'));
}

export async function dismissFailures() {
  outbox.failed = [];
  recompute();
  await saveOutbox();
}

// ── Errors ──────────────────────────────────────────────────────────────────

/** The server's error text is JSON ({ error }); show just the message. */
function message(e: unknown): string {
  if (e instanceof ApiError) {
    try {
      const parsed = JSON.parse(e.message);
      if (typeof parsed?.error === 'string') return parsed.error;
    } catch {
      // not JSON: the message is already readable
    }
    return e.message;
  }
  return (e as Error)?.message ?? 'Something went wrong';
}

/** No answer, or the server broke: try again later. A 4xx means the dashboard said no. */
const isTransient = (e: unknown) =>
  e instanceof ApiError && (e.status === undefined || e.status >= 500 || e.status === 408 || e.status === 429);

// ── Actions ─────────────────────────────────────────────────────────────────

/** Give everything the phone creates an id now, so later queued actions can refer to it. */
function withIds(action: string, p: any) {
  if (action === 'savePet' && p.pet) p.pet.id ??= newId();
  if (action === 'saveCareItem' && p.item) p.item.id ??= newId();
  if (action === 'saveAppointment' && p.appointment) p.appointment.id ??= newId();
  if (action === 'logEntry' && p.entry) {
    p.entry.id ??= newId();
    for (const t of p.entry.treatments ?? []) t.id ??= newId();
    if (p.entry.nextAppointment) p.entry.nextAppointment.id ??= newId();
  }
  return p;
}

/** Short description for the "waiting to sync" / "couldn't sync" list. */
function labelFor(db: PetsDb, action: string, p: any): string {
  const petName = (id?: string) => db.pets.find(x => x.id === id)?.name ?? 'a pet';
  const entryPet = (id?: string) => petName(db.log.find(l => l.id === id)?.petId);
  switch (action) {
    case 'savePet': return `${db.pets.some(x => x.id === p.pet?.id) ? 'Edit' : 'Add'} ${p.pet?.name ?? 'pet'}`;
    case 'deletePet': return `Delete ${petName(p.id)}`;
    case 'saveCareItem': return `${p.item?.label ?? 'Care item'} for ${petName(p.item?.petId)}`;
    case 'deleteCareItem': return `Remove ${db.careItems.find(c => c.id === p.id)?.label ?? 'care item'}`;
    case 'saveAppointment': return `Booking for ${petName(p.appointment?.petId)}${p.appointment?.date ? ` on ${formatDate(p.appointment.date)}` : ''}`;
    case 'deleteAppointment': return `Remove booking for ${petName(db.appointments.find(a => a.id === p.id)?.petId)}`;
    case 'logEntry': return `Log for ${petName(p.entry?.petId)}`;
    case 'saveLogEntry': return `Edit log entry for ${entryPet(p.entry?.id)}`;
    case 'deleteLogEntry': return `Delete log entry for ${entryPet(p.id)}`;
    default: return 'Pets change';
  }
}

/**
 * Run one dashboard action. The change shows at once; it's sent now when
 * `online`, otherwise when the dashboard is next reachable. Throws (readable
 * message) only when the change can't be made at all: the dashboard rejected
 * it, or it doesn't make sense against what the phone has.
 */
export async function act(action: string, payload: Record<string, unknown> = {}, online = true): Promise<void> {
  await init();
  const prepared = withIds(action, JSON.parse(JSON.stringify(payload)));
  applyLocal(shown, action, prepared); // same checks as the preview: fail here, in the form, rather than later
  const op: Op = { opId: newId(), action, payload: prepared, label: labelFor(shown, action, prepared), at: Date.now() };
  outbox.ops.push(op);
  recompute();
  await saveOutbox();

  if (!online) {
    void flush(); // the socket may just not have noticed yet; costs nothing if it fails
    return;
  }
  activeOpId = op.opId;
  try {
    await flush();
  } finally {
    activeOpId = null;
  }
  const rejected = outbox.failed.find(f => f.opId === op.opId);
  if (rejected) {
    outbox.failed = outbox.failed.filter(f => f !== rejected);
    recompute();
    await saveOutbox();
    throw new Error(rejected.error);
  }
}

// ── Sending the outbox ──────────────────────────────────────────────────────

let chain: Promise<void> = Promise.resolve();
/** Send queued actions in order until the queue is empty or the dashboard is unreachable. */
export function flush(): Promise<void> {
  chain = chain.then(sendAll, sendAll);
  return chain;
}

async function sendAll() {
  await init();
  while (outbox.ops.length) {
    const op = outbox.ops[0];
    let sentFiles: string[] = [];
    try {
      sentFiles = await uploadFiles(op);
      const db = await req<PetsDb>('/api/pets', { method: 'POST', json: { ...op.payload, action: op.action, opId: op.opId } });
      outbox.ops.shift();
      await saveOutbox();
      sentFiles.forEach(deleteLocal);
      await setBase(db);
    } catch (e) {
      if (isTransient(e)) return; // keep it, try again on reconnect
      outbox.ops.shift();
      outbox.failed.push({ opId: op.opId, label: op.label, error: message(e) });
      if (op.opId !== activeOpId) localFiles(op).forEach(deleteLocal);
      recompute();
      await saveOutbox();
    }
  }
}

/** The pending-uploads files an action points at. */
function localFiles(op: Op): string[] {
  const p = op.payload;
  const uris: string[] = [];
  if (op.action === 'savePet' && isLocalFile(p.pet?.photo)) uris.push(p.pet.photo);
  if (op.action === 'logEntry' || op.action === 'saveLogEntry') {
    for (const a of (p.entry?.attachments ?? []) as Attachment[]) if (isLocalFile(a.url)) uris.push(a.url);
  }
  return uris;
}

/** Point every queued action at `to` instead of local file `from`. */
function replaceEverywhere(from: string, to: string) {
  for (const op of outbox.ops) {
    const p = op.payload;
    if (p.pet?.photo === from) p.pet.photo = to;
    for (const a of (p.entry?.attachments ?? []) as Attachment[]) if (a.url === from) a.url = to;
  }
}

/** Upload this action's local files (once each); returns the local paths it sent. */
async function uploadFiles(op: Op): Promise<string[]> {
  const local = localFiles(op);
  for (const uri of local) {
    const url = outbox.uploads[uri] ?? (await uploadOne(uri));
    rememberUpload(uri, url);
    replaceEverywhere(uri, url);
    await saveOutbox();
  }
  return local;
}

function rememberUpload(local: string, url: string) {
  outbox.uploads[local] = url;
  const keys = Object.keys(outbox.uploads);
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_UPLOAD_MEMORY))) delete outbox.uploads[k];
}

async function uploadOne(uri: string): Promise<string> {
  let data: string;
  try {
    ({ data } = await readForUpload(uri));
  } catch {
    throw new Error('A photo for this change is missing from the phone');
  }
  try {
    const res = await req<{ url: string }>('/api/pets/files', { method: 'POST', json: { data }, timeoutMs: 30000 });
    return res.url;
  } catch (e) {
    if (isTransient(e)) throw e;
    throw new Error(`Photo upload failed: ${message(e)}`);
  }
}

/**
 * A form closed: delete the photos it picked, except any a queued action still
 * needs (those go once they've uploaded).
 */
export function discardLocal(uris: (string | null | undefined)[]) {
  const queued = new Set(outbox.ops.flatMap(localFiles));
  uris.forEach(u => {
    if (u && !queued.has(u)) deleteLocal(u);
  });
}
