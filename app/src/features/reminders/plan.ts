// Which reminders to schedule, worked out from the bin schedule and pets data.
// Pure: no notification calls here (RemindersContext does that).
//
//  - Bins: the evening before each collection, at the chosen time.
//  - Pet care: on the day an item falls due, at the chosen time. Items with a
//    booking are skipped: the booking's own reminder covers them.
//  - Bookings: `remindDays` before (default 1), at the chosen time; on the day
//    itself if it was booked too late for that.
//  - To-dos: on the day one falls due, at the chosen time, if it's yours or anyone's
//    (everyone's when this phone hasn't said who it belongs to).
// Only the next HORIZON_DAYS are scheduled; the app refreshes the plan every
// time it opens or the data changes.
import { binLabel, upcomingBinDays, type Bin } from '@/features/home/bins';
import { addDays, dueDateOf, formatTime, logTypeLabel, parseISO, toISO, type PetsDb } from '@/features/pets/types';
import type { TodosDb } from '@/features/todos/todos';

export type ReminderPrefs = {
  bins: boolean;
  binsTime: string;     // HH:MM, the evening before
  pets: boolean;        // care items falling due
  bookings: boolean;    // vet / grooming bookings
  petsTime: string;     // HH:MM for both pet kinds
  todos: boolean;       // to-dos and chores falling due
  todosTime: string;    // HH:MM
  timers: boolean;      // kitchen timers going off (incl. ones started on the kitchen screen)
  fire: boolean;        // total fire bans and Catastrophic days (features/fire)
};
export const DEFAULT_PREFS: ReminderPrefs = {
  bins: false, binsTime: '19:00', pets: false, bookings: false, petsTime: '09:00',
  todos: false, todosTime: '08:00', timers: true, fire: false,
};

export type Reminder = { at: Date; title: string; body: string; url: string };

const HORIZON_DAYS = 30;
const MAX = 60;

function at(dateISO: string, hhmm: string): Date {
  const d = parseISO(dateISO);
  const [h, m] = hhmm.split(':').map(Number);
  d.setHours(h || 0, m || 0, 0, 0);
  return d;
}

function list(names: string[]) {
  return names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

export function planReminders(prefs: ReminderPrefs, bins: Bin[], pets: PetsDb, todos: TodosDb, me: string, now = new Date()): Reminder[] {
  const out: Reminder[] = [];
  const today = toISO(now);
  const until = addDays(today, HORIZON_DAYS);
  const petName = (id: string) => pets.pets.find(p => p.id === id)?.name ?? 'Your pet';

  if (prefs.bins) {
    for (const day of upcomingBinDays(bins, now, 6, HORIZON_DAYS + 1)) {
      const names = day.bins.map(binLabel);
      out.push({
        at: at(addDays(toISO(day.date), -1), prefs.binsTime),
        title: 'Bins out tonight',
        body: `${list(names)} ${names.length === 1 ? 'goes' : 'go'} out tomorrow.`,
        url: '/',
      });
    }
  }

  if (prefs.pets) {
    const booked = new Set(pets.appointments.map(a => a.careItemId).filter(Boolean));
    for (const item of pets.careItems) {
      const due = dueDateOf(item);
      if (!due || due < today || due > until || booked.has(item.id)) continue;
      out.push({ at: at(due, prefs.petsTime), title: `${petName(item.petId)}: ${item.label}`, body: 'Due today.', url: '/pets' });
    }
  }

  if (prefs.bookings) {
    for (const a of pets.appointments) {
      if (a.date < today || a.date > until) continue;
      const daysBefore = a.remindDays ?? 1;
      const when = a.time ? ` at ${formatTime(a.time)}` : '';
      const where = a.provider ? ` · ${a.provider}` : '';
      const kind = logTypeLabel(a.type);
      let fire = at(addDays(a.date, -daysBefore), prefs.petsTime);
      let lead = daysBefore === 1 ? 'tomorrow' : `in ${daysBefore} days`;
      if (fire <= now && a.date >= today) {
        // Booked too late for the usual heads-up: remind on the morning of the day instead.
        fire = at(a.date, prefs.petsTime);
        lead = 'today';
      }
      out.push({ at: fire, title: `${petName(a.petId)}: ${kind} ${lead}`, body: `${kind}${when}${where}`, url: '/pets' });
    }
  }

  if (prefs.todos) {
    const due = new Map<string, string[]>(); // date → titles
    for (const t of todos.todos) {
      if (t.done || !t.due || t.due < today || t.due > until) continue;
      if (me && t.assignee && t.assignee !== me) continue;
      due.set(t.due, [...(due.get(t.due) ?? []), t.title]);
    }
    for (const [date, titles] of due) {
      out.push({
        at: at(date, prefs.todosTime),
        title: titles.length === 1 ? `To do today: ${titles[0]}` : `${titles.length} things to do today`,
        body: titles.length === 1 ? 'Tick it off in Lists → To-dos.' : list(titles),
        url: '/shopping?view=todos',
      });
    }
  }

  return out
    .filter(r => r.at.getTime() > now.getTime() + 30_000)
    .sort((x, y) => x.at.getTime() - y.at.getTime())
    .slice(0, MAX);
}
