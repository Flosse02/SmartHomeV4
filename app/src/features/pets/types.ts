// Pets types and date/status helpers. Mirrors SmartHomeV4's
// smarthome-dashboard/src/lib/pets.ts so due dates and overdue status come out
// identical on the phone and the kitchen screen. Change both together.
// (Only difference: STATUS_COLOR is a theme key here, not a CSS variable.)

export type LogType = 'vet' | 'treatment' | 'grooming' | 'other';
export const LOG_TYPES: { value: LogType; label: string }[] = [
  { value: 'vet', label: 'Vet visit' },
  { value: 'treatment', label: 'Treatment' },
  { value: 'grooming', label: 'Grooming' },
  { value: 'other', label: 'Other' },
];
export const logTypeLabel = (t: LogType) => LOG_TYPES.find(x => x.value === t)?.label ?? 'Other';

export interface Pet {
  id: string;
  name: string;
  species: string;
  breed?: string;
  sex?: string;
  birthday?: string;      // YYYY-MM-DD
  approxAge?: boolean;    // birthday is an estimate (rescues): no birthday reminders
  adoptedOn?: string;
  weightKg?: number;
  food?: string;
  vet?: string;
  microchip?: string;
  insured?: boolean;
  insurance?: string;      // provider, only kept when insured
  desexed?: boolean;
  notes?: string;
  photo?: string;         // small JPEG data URL (resized in the browser) or an uploaded /api/pets/files/ path
}

/** A photo or receipt uploaded to /api/pets/files and attached to a log entry. */
export type AttachmentKind = 'photo' | 'receipt';
export interface Attachment {
  id: string;
  url: string;            // /api/pets/files/<uuid>.<ext>
  kind: AttachmentKind;
}
export const PET_FILE_URL = /^\/api\/pets\/files\/[0-9a-f-]{36}\.(?:jpg|png|webp)$/;

/** Something you need to do. Due date is derived: lastDone + intervalDays, or the fixed dueDate. */
export interface CareItem {
  id: string;
  petId: string;
  label: string;
  intervalDays?: number;
  lastDone?: string;
  dueDate?: string;
  atHome?: boolean;       // true: "Done" logs it in one tap, no Book button
}

/** A booked visit with a date. */
export interface Appointment {
  id: string;
  petId: string;
  type: LogType;
  date: string;
  time?: string;          // HH:MM
  provider?: string;
  notes?: string;
  careItemId?: string;    // the to-do this booking is for
  remindDays?: number;    // stored for later (calendar / notifications)
}

/** What actually happened. */
export interface LogEntry {
  id: string;
  petId: string;
  date: string;
  type: LogType;
  provider?: string;
  cost?: number;
  notes?: string;
  what: string[];         // care item / treatment labels done at this entry
  careItemIds: string[];
  attachments?: Attachment[];
}

export interface PetsDb {
  pets: Pet[];
  careItems: CareItem[];
  appointments: Appointment[];
  log: LogEntry[];
}
export const EMPTY_DB: PetsDb = { pets: [], careItems: [], appointments: [], log: [] };

export const SOON_DAYS = 14;
export const TODO_WINDOW_DAYS = 45;   // to-dos further out than this stay on the pet's page only
export const BIRTHDAY_WINDOW_DAYS = 60;

// ── Dates (local, YYYY-MM-DD strings) ───────────────────────────────────────
const pad = (n: number) => String(n).padStart(2, '0');
export const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => toISO(new Date());
export function parseISO(s: string) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(s: string, n: number) {
  const d = parseISO(s);
  d.setDate(d.getDate() + n);
  return toISO(d);
}
export const daysBetween = (a: string, b: string) =>
  Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / 86400000);
export const daysUntil = (s: string) => daysBetween(today(), s);

export function formatDate(s: string, withYear = false) {
  return parseISO(s).toLocaleDateString(undefined, {
    day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}),
  });
}
export function formatTime(t: string) {
  const [h, m] = t.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}
export function relativeDays(d: number) {
  if (d === 0) return 'today';
  if (d === 1) return 'tomorrow';
  if (d > 1) return d <= 60 ? `in ${d} days` : `in ${Math.round(d / 30)} months`;
  return `${-d} day${d === -1 ? '' : 's'} over`;
}

// ── Care status ─────────────────────────────────────────────────────────────
export type Status = 'overdue' | 'soon' | 'ok';
export const STATUS_COLOR: Record<Status, 'error' | 'warning' | 'success'> = {
  overdue: 'error',
  soon: 'warning',
  ok: 'success',
};
export const statusOf = (days: number): Status => (days < 0 ? 'overdue' : days <= SOON_DAYS ? 'soon' : 'ok');

export function dueDateOf(item: CareItem): string | null {
  if (item.intervalDays && item.lastDone) return addDays(item.lastDone, item.intervalDays);
  return item.dueDate ?? null;
}

export function petStatus(petId: string, items: CareItem[]): Status {
  let worst: Status = 'ok';
  for (const it of items) {
    if (it.petId !== petId) continue;
    const due = dueDateOf(it);
    if (!due) continue;
    const s = statusOf(daysUntil(due));
    if (s === 'overdue') return 'overdue';
    if (s === 'soon') worst = 'soon';
  }
  return worst;
}

// ── Age / birthdays ─────────────────────────────────────────────────────────
export function petAge(pet: Pet): string | null {
  if (!pet.birthday) return null;
  const b = parseISO(pet.birthday);
  const n = new Date();
  let months = (n.getFullYear() - b.getFullYear()) * 12 + n.getMonth() - b.getMonth();
  if (n.getDate() < b.getDate()) months--;
  months = Math.max(0, months);
  const y = Math.floor(months / 12);
  const s = y > 0 ? `${y}y ${months % 12}m` : `${months}m`;
  return pet.approxAge ? `~${s}` : s;
}

export function nextBirthday(pet: Pet): { date: string; turns: number; days: number } | null {
  if (!pet.birthday || pet.approxAge) return null;
  const b = parseISO(pet.birthday);
  const t = parseISO(today());
  const next = new Date(t.getFullYear(), b.getMonth(), b.getDate());
  if (next < t) next.setFullYear(t.getFullYear() + 1);
  const date = toISO(next);
  return { date, turns: next.getFullYear() - b.getFullYear(), days: daysBetween(today(), date) };
}