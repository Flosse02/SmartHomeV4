// The lists the dashboard's Pets page computes (src/pages/Pets.tsx), shared by
// the phone's overview and pet detail so both say the same thing.
import {
  BIRTHDAY_WINDOW_DAYS, TODO_WINDOW_DAYS,
  daysUntil, dueDateOf, formatDate, logTypeLabel, nextBirthday, relativeDays, statusOf, today,
  type Appointment, type CareItem, type LogEntry, type Pet, type PetsDb, type Status,
} from './types';

export type Due = { item: CareItem; pet: Pet; due: string; days: number };
export type Booked = { a: Appointment; pet: Pet };
export type Birthday = { pet: Pet; date: string; turns: number; days: number };

export function derive(db: PetsDb) {
  const petById = new Map(db.pets.map(p => [p.id, p]));

  const dueItems: Due[] = db.careItems
    .flatMap(item => {
      const pet = petById.get(item.petId);
      const due = dueDateOf(item);
      return pet && due ? [{ item, pet, due, days: daysUntil(due) }] : [];
    })
    .sort((a, b) => a.days - b.days);
  const todos = dueItems.filter(t => t.days <= TODO_WINDOW_DAYS);

  const booked: Booked[] = db.appointments
    .flatMap(a => {
      const pet = petById.get(a.petId);
      return pet ? [{ a, pet }] : [];
    })
    .sort((x, y) => `${x.a.date} ${x.a.time ?? ''}`.localeCompare(`${y.a.date} ${y.a.time ?? ''}`));

  const birthdays: Birthday[] = db.pets
    .flatMap(pet => {
      const b = nextBirthday(pet);
      return b && b.days <= BIRTHDAY_WINDOW_DAYS ? [{ pet, ...b }] : [];
    })
    .sort((a, b) => a.days - b.days);

  const logSorted = [...db.log].sort((a, b) => b.date.localeCompare(a.date));

  /** The soonest thing for this pet: a care item, a booking or a birthday. */
  function nextLine(pet: Pet): { text: string; status?: Status; tone?: 'accent' | 'secondary' } {
    const cands: { text: string; days: number; status?: Status; tone?: 'accent' | 'secondary' }[] = [];
    const first = dueItems.find(t => t.pet.id === pet.id);
    if (first) cands.push({ text: `${first.item.label}, ${relativeDays(first.days)}`, days: first.days, status: statusOf(first.days) });
    const appt = booked.find(b => b.pet.id === pet.id && b.a.date >= today());
    if (appt) {
      const d = daysUntil(appt.a.date);
      cands.push({ text: `${logTypeLabel(appt.a.type)}, ${relativeDays(d)}`, days: d });
    }
    const bday = birthdays.find(b => b.pet.id === pet.id);
    if (bday) cands.push({ text: `Birthday, ${relativeDays(bday.days)}`, days: bday.days, tone: 'accent' });
    cands.sort((a, b) => a.days - b.days);
    return cands[0] ?? { text: 'Nothing due', tone: 'secondary' };
  }

  function lastVisit(pet: Pet) {
    const l = logSorted.find(x => x.petId === pet.id);
    return l ? `${formatDate(l.date)}, ${l.what[0] ?? logTypeLabel(l.type)}` : '—';
  }

  return { petById, dueItems, todos, booked, birthdays, logSorted, nextLine, lastVisit };
}

export const logTitle = (l: LogEntry) => (l.what.length ? l.what.join(', ') : logTypeLabel(l.type));

export function logSub(l: LogEntry, withYear = true) {
  const n = l.attachments?.length ?? 0;
  return [
    formatDate(l.date, withYear),
    l.provider,
    l.cost != null ? `$${l.cost.toFixed(2)}` : undefined,
    n ? `${n} file${n === 1 ? '' : 's'}` : undefined,
  ].filter(Boolean).join(' · ');
}
