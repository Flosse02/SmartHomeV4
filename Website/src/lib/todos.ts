// lib/todos.ts — household to-dos and chores, shared by the kiosk's Notes tab and the
// phone's Lists tab (data/todos.json via /api/todos).
//
// `applyTodo` is the one place an action changes the list. The phone app keeps an exact
// copy (src/features/todos/todos.ts) to show queued offline actions straight away:
// change both together.

export type Repeat = 'none' | 'daily' | 'weekly' | 'fortnightly' | 'monthly';
export const REPEATS: { value: Repeat; label: string }[] = [
  { value: 'none', label: 'Once' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'fortnightly', label: 'Fortnightly' },
  { value: 'monthly', label: 'Monthly' },
];

export interface Todo {
  id: string;
  title: string;
  /** One of TodosDb.people, or '' for anyone. */
  assignee: string;
  /** YYYY-MM-DD, or null for "whenever". */
  due: string | null;
  repeat: Repeat;
  /** One-offs only: ticked off. Repeating chores roll their due date forward instead. */
  done: boolean;
  /** When it was last ticked off (ISO), and by whom. */
  doneAt: string | null;
  doneBy: string;
  createdAt: string;
}

export interface TodosDb {
  todos: Todo[];
  /** The household, set up from the to-do list itself. */
  people: string[];
}

export type TodoAction =
  | { action: 'save'; todo: Todo }
  | { action: 'delete'; id: string }
  | { action: 'complete'; id: string; by?: string }
  | { action: 'reopen'; id: string }
  | { action: 'clearDone' }
  | { action: 'setPeople'; people: string[] };

export const MAX_TODOS = 500;
export const MAX_PEOPLE = 12;
/** Ticked-off one-offs are tidied away after this many days. */
export const DONE_KEEP_DAYS = 14;

// ── Dates (local, YYYY-MM-DD) ───────────────────────────────────────────────
const pad = (n: number) => String(n).padStart(2, '0');
export const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function parseISO(s: string) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(s: string, n: number) {
  const d = parseISO(s);
  d.setDate(d.getDate() + n);
  return toISO(d);
}
function addMonth(s: string) {
  const d = parseISO(s);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + 1);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); // 31 Jan → 28/29 Feb
  return toISO(d);
}
export const daysBetween = (a: string, b: string) => Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / 86_400_000);

export function nextDue(from: string, repeat: Repeat): string {
  switch (repeat) {
    case 'daily': return addDays(from, 1);
    case 'weekly': return addDays(from, 7);
    case 'fortnightly': return addDays(from, 14);
    case 'monthly': return addMonth(from);
    default: return from;
  }
}

export type TodoStatus = 'overdue' | 'today' | 'soon' | 'later' | 'someday' | 'done';

export function todoStatus(t: Todo, today: string): TodoStatus {
  if (t.done) return 'done';
  if (!t.due) return 'someday';
  const d = daysBetween(today, t.due);
  return d < 0 ? 'overdue' : d === 0 ? 'today' : d <= 7 ? 'soon' : 'later';
}

/** "Today", "Tomorrow", "3 days late", "Fri 12 Dec". */
export function dueLabel(t: Todo, today: string): string {
  if (!t.due) return 'Whenever';
  const d = daysBetween(today, t.due);
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d === -1) return 'Yesterday';
  if (d < 0) return `${-d} days late`;
  const date = parseISO(t.due);
  return date.toLocaleDateString('en-AU', d < 7 ? { weekday: 'long' } : { weekday: 'short', day: 'numeric', month: 'short' });
}

export const repeatLabel = (r: Repeat) => REPEATS.find(x => x.value === r)?.label ?? 'Once';

/** Open to-dos first (overdue → today → by date → undated), then done ones, newest first. */
export function sortTodos(list: Todo[]): Todo[] {
  return [...list].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    if (a.done) return (b.doneAt ?? '').localeCompare(a.doneAt ?? '');
    if (!a.due !== !b.due) return a.due ? -1 : 1;
    return (a.due ?? '').localeCompare(b.due ?? '') || a.createdAt.localeCompare(b.createdAt);
  });
}

/**
 * Apply one action. Mutates `db`; returns false if nothing changed. Throws on a bad
 * action. `today` is YYYY-MM-DD and `nowISO` a timestamp, passed in so the phone's
 * preview and the server agree.
 */
export function applyTodo(db: TodosDb, a: TodoAction, today: string, nowISO: string): boolean {
  const find = (id: string) => db.todos.find(t => t.id === id);
  switch (a.action) {
    case 'save': {
      const i = db.todos.findIndex(t => t.id === a.todo.id);
      if (i >= 0) db.todos[i] = a.todo;
      else if (db.todos.length >= MAX_TODOS) throw new Error('Too many to-dos');
      else db.todos.push(a.todo);
      return true;
    }
    case 'delete': {
      const before = db.todos.length;
      db.todos = db.todos.filter(t => t.id !== a.id);
      return db.todos.length !== before;
    }
    case 'complete': {
      const t = find(a.id);
      if (!t || t.done) return false;
      t.doneAt = nowISO;
      t.doneBy = a.by ?? '';
      if (t.repeat === 'none') {
        t.done = true;
      } else {
        // Next one after today, counted from when it was due (a chore done late keeps its day).
        let next = nextDue(t.due ?? today, t.repeat);
        while (next <= today) next = nextDue(next, t.repeat);
        t.due = next;
      }
      return true;
    }
    case 'reopen': {
      const t = find(a.id);
      if (!t || !t.done) return false;
      t.done = false;
      t.doneAt = null;
      t.doneBy = '';
      return true;
    }
    case 'clearDone': {
      const before = db.todos.length;
      db.todos = db.todos.filter(t => !t.done);
      return db.todos.length !== before;
    }
    case 'setPeople': {
      db.people = a.people;
      // Someone removed: their chores become anyone's.
      for (const t of db.todos) if (t.assignee && !a.people.includes(t.assignee)) t.assignee = '';
      return true;
    }
  }
}

/** Drop one-offs ticked off more than DONE_KEEP_DAYS ago. Returns true if any went. */
export function tidyDone(db: TodosDb, today: string): boolean {
  const cutoff = addDays(today, -DONE_KEEP_DAYS);
  const before = db.todos.length;
  db.todos = db.todos.filter(t => !t.done || !t.doneAt || t.doneAt.slice(0, 10) >= cutoff);
  return db.todos.length !== before;
}
