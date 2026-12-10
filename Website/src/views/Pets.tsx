'use client';

import { useEffect, useState } from 'react';
import { usePets } from '@/hooks/usePets';
import {
  BIRTHDAY_WINDOW_DAYS, STATUS_COLOR, TODO_WINDOW_DAYS,
  daysUntil, dueDateOf, formatDate, formatTime, logTypeLabel, nextBirthday, parseISO,
  petAge, petStatus, relativeDays, statusOf, today,
  type Appointment, type CareItem, type Pet,
} from '@/lib/pets';
import { Avatar, attachmentNote, CareItemForm, CareLogModal, LogEditModal, LogEntryModal, PetDetail, PetForm, ScheduleModal } from '@/components/PetModals';

type ModalState =
  | { kind: 'pet'; petId?: string }
  | { kind: 'log'; petId: string; appointmentId?: string; itemIds?: string[] }
  | { kind: 'schedule'; petId?: string; careItemId?: string; appointmentId?: string }
  | { kind: 'careItem'; petId: string; itemId?: string }
  | { kind: 'careLog' }
  | null;

export default function Pets() {
  const { db, isLoading, error, act } = usePets();
  const [, setTick] = useState(0);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalState>(null);
  const [editLogId, setEditLogId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Re-render every minute so overdue / "in N days" stay right on an always-on panel.
  useEffect(() => {
    const t = setInterval(() => setTick(n => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);

  const petById = new Map(db.pets.map(p => [p.id, p]));
  const detailPet = detailId ? petById.get(detailId) : undefined;
  const editingLog = editLogId ? db.log.find(l => l.id === editLogId) : undefined;

  // ── Derived lists ─────────────────────────────────────────────────────────
  const dueItems = db.careItems.flatMap(item => {
    const pet = petById.get(item.petId);
    const due = dueDateOf(item);
    return pet && due ? [{ item, pet, due, days: daysUntil(due) }] : [];
  }).sort((a, b) => a.days - b.days);
  const todos = dueItems.filter(t => t.days <= TODO_WINDOW_DAYS);

  const booked = db.appointments
    .flatMap(a => { const pet = petById.get(a.petId); return pet ? [{ a, pet }] : []; })
    .sort((x, y) => `${x.a.date} ${x.a.time ?? ''}`.localeCompare(`${y.a.date} ${y.a.time ?? ''}`));

  const birthdays = db.pets
    .flatMap(pet => { const b = nextBirthday(pet); return b && b.days <= BIRTHDAY_WINDOW_DAYS ? [{ pet, ...b }] : []; })
    .sort((a, b) => a.days - b.days);

  const recent = [...db.log].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);

  // ── Actions ───────────────────────────────────────────────────────────────
  async function run(fn: () => Promise<unknown>) {
    setActionError(null);
    try { await fn(); } catch (e) { setActionError(e instanceof Error ? e.message : 'Something went wrong'); }
  }

  const doneItem = (item: CareItem) =>
    item.atHome
      ? run(() => act('logEntry', { entry: { petId: item.petId, date: today(), type: 'treatment', provider: 'home', completeItemIds: [item.id] } }))
      : setModal({ kind: 'log', petId: item.petId, itemIds: [item.id] });
  const bookItem = (item: CareItem) => setModal({ kind: 'schedule', petId: item.petId, careItemId: item.id });
  const doneAppt = (a: Appointment) =>
    setModal({ kind: 'log', petId: a.petId, appointmentId: a.id, itemIds: a.careItemId ? [a.careItemId] : [] });
  const removeAppt = (a: Appointment, pet: Pet) => {
    if (window.confirm(`Remove ${pet.name}’s booking on ${formatDate(a.date)}?`)) run(() => act('deleteAppointment', { id: a.id }));
  };

  // ── Pet card helpers ──────────────────────────────────────────────────────
  function nextLine(pet: Pet): { text: string; color: string } {
    const cands: { text: string; days: number; color: string }[] = [];
    const first = dueItems.find(t => t.pet.id === pet.id);
    if (first) cands.push({ text: `${first.item.label}, ${relativeDays(first.days)}`, days: first.days, color: STATUS_COLOR[statusOf(first.days)] });
    const appt = booked.find(b => b.pet.id === pet.id && b.a.date >= today());
    if (appt) { const d = daysUntil(appt.a.date); cands.push({ text: `${logTypeLabel(appt.a.type)}, ${relativeDays(d)}`, days: d, color: 'var(--text-primary)' }); }
    const bday = birthdays.find(b => b.pet.id === pet.id);
    if (bday) cands.push({ text: `Birthday, ${relativeDays(bday.days)}`, days: bday.days, color: 'var(--accent)' });
    cands.sort((a, b) => a.days - b.days);
    return cands[0] ?? { text: 'Nothing due', color: 'var(--text-secondary)' };
  }
  function lastVisit(pet: Pet) {
    const l = db.log.filter(x => x.petId === pet.id).sort((a, b) => b.date.localeCompare(a.date))[0];
    return l ? `${formatDate(l.date)}, ${l.what[0] ?? logTypeLabel(l.type)}` : '—';
  }

  if (isLoading) return <div className="pets-page"><div className="pets-empty">Loading pets…</div></div>;

  return (
    <div className="pets-page">
      {(error || actionError) && <div className="pets-error pets-error--page" role="alert">{actionError ?? 'Couldn’t load pets'}</div>}

      {/* Pet cards */}
      <div className="pets-left">
        <div className="pets-grid">
          {db.pets.map(pet => {
            const status = petStatus(pet.id, db.careItems);
            const next = nextLine(pet);
            const age = petAge(pet);
            return (
                <div
                    key={pet.id} className="pets-card" onClick={() => setDetailId(pet.id)} role="button" tabIndex={0} onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setDetailId(pet.id);
                    }
                    }} >
                    <div className="pets-card-head">
                        <Avatar pet={pet} status={status} />
                        <div>
                            <div className="pets-name">{pet.name}</div>
                            <div className="pets-sub">
                            {[pet.species, pet.breed, age].filter(Boolean).join(' · ')}
                            </div>
                        </div>

                        <button
                            type="button" className="pets-log-button" onClick={(e) => { e.stopPropagation(); setModal({ kind: 'log', petId: pet.id }); 
                        }}> + Add log
                        </button>
                    </div>

                    <div className="pets-kv">
                        <span>Weight</span>
                        <span>{pet.weightKg ? `${pet.weightKg} kg` : '—'}</span>
                    </div>

                    <div className="pets-kv">
                        <span>Last visit</span>
                        <span>{lastVisit(pet)}</span>
                    </div>

                    <div className="pets-kv">
                        <span>Next</span>
                        <span style={{ color: next.color }}>{next.text}</span>
                    </div>
                </div>
                );
          })}
          <button className="pets-add-card" onClick={() => setModal({ kind: 'pet' })}>+ Add pet</button>
        </div>
      </div>

      {/* Upcoming */}
      <div className="pets-right">
        <div className="pets-section-head">
          <div className="pets-label">Booked</div>
          <button className="styled-button styled-button--primary pets-btn" disabled={db.pets.length === 0} onClick={() => setModal({ kind: 'schedule' })}>+ Schedule</button>
        </div>
        {booked.length === 0 && <div className="pets-empty">Nothing booked.</div>}
        {booked.map(({ a, pet }) => {
          const d = parseISO(a.date);
          const days = daysUntil(a.date);
          return (
            <div className="pets-row" key={a.id}>
              <div className="pets-datebox">
                {d.toLocaleDateString(undefined, { weekday: 'short' })}
                <b>{d.getDate()}</b>
                {d.toLocaleDateString(undefined, { month: 'short' })}
              </div>
              <div className="pets-row-text">
                <button className="pets-linklike" onClick={() => setModal({ kind: 'schedule', appointmentId: a.id })}>{pet.name} · {logTypeLabel(a.type)}</button>
                <span>{[a.time && formatTime(a.time), a.provider].filter(Boolean).join(' · ') || 'No time set'}</span>
              </div>
              <span className="pets-when" style={{ color: days < 0 ? STATUS_COLOR.overdue : undefined }}>
                {days < 0 ? 'not logged' : relativeDays(days)}
              </span>
              <div className="pets-row-actions">
                <button className="styled-button pets-btn" onClick={() => doneAppt(a)}>Done</button>
                <button className="pets-icon-btn" aria-label={`Remove booking for ${pet.name}`} onClick={() => removeAppt(a, pet)}>×</button>
              </div>
            </div>
          );
        })}

        <div className="pets-label pets-gap">To do, not booked</div>
        {todos.length === 0 && <div className="pets-empty">Nothing due soon.</div>}
        {todos.map(({ item, pet, due, days }) => {
          const status = statusOf(days);
          const booking = db.appointments.find(a => a.careItemId === item.id);
          return (
            <div className="pets-row" key={item.id}>
              <span className="pets-dot" style={{ background: STATUS_COLOR[status] }} />
              <div className="pets-row-text">
                {pet.name} · {item.label}
                <span>{item.intervalDays ? `Every ${item.intervalDays} days` : 'One-off'} · due {formatDate(due)}</span>
              </div>
              <span className="pets-when" style={{ color: STATUS_COLOR[status] }}>{relativeDays(days)}</span>
              <div className="pets-row-actions">
                {booking
                  ? <span className="pets-when">Booked {formatDate(booking.date)}</span>
                  : !item.atHome && <button className="styled-button pets-btn" onClick={() => bookItem(item)}>Book</button>}
                <button className="styled-button pets-btn" onClick={() => doneItem(item)}>Done</button>
              </div>
            </div>
          );
        })}

        {birthdays.length > 0 && <div className="pets-label pets-gap">Birthdays</div>}
        {birthdays.map(b => (
          <div className="pets-row" key={b.pet.id}>
            <span className="pets-dot" style={{ background: 'var(--accent)' }} />
            <div className="pets-row-text">{b.pet.name} turns {b.turns}<span>{formatDate(b.date)}</span></div>
            <span className="pets-when" style={{ color: 'var(--accent)' }}>{relativeDays(b.days)}</span>
          </div>
        ))}

        {recent.length > 0 && <div className="pets-label pets-gap">Recent activity</div>}
        {recent.map(l => (
          <div className="pets-row" key={l.id}>
            <div className="pets-row-text">
              <button className="pets-linklike" onClick={() => setEditLogId(l.id)}>{petById.get(l.petId)?.name} · {l.what.length ? l.what.join(', ') : logTypeLabel(l.type)}</button>
              <span>{formatDate(l.date)}{l.provider ? ` · ${l.provider}` : ''}{l.cost != null ? ` · $${l.cost.toFixed(2)}` : ''}{attachmentNote(l)}</span>
            </div>
          </div>
        ))}
        {db.log.length > 0 && (
          <button className="styled-button pets-btn" style={{ marginTop: 10 }} onClick={() => setModal({ kind: 'careLog' })}>View full care log</button>
        )}
      </div>

      {/* Detail (underneath any form modal) */}
      {detailPet && (
        <PetDetail
          pet={detailPet} db={db} onClose={() => setDetailId(null)}
          onEdit={() => setModal({ kind: 'pet', petId: detailPet.id })}
          onLog={() => setModal({ kind: 'log', petId: detailPet.id })}
          onSchedule={() => setModal({ kind: 'schedule', petId: detailPet.id })}
          onAddItem={() => setModal({ kind: 'careItem', petId: detailPet.id })}
          onEditItem={i => setModal({ kind: 'careItem', petId: detailPet.id, itemId: i.id })}
          onDoneItem={doneItem} onBookItem={bookItem}
          onEditLog={l => setEditLogId(l.id)}
          onEditBooking={a => setModal({ kind: 'schedule', appointmentId: a.id })}
        />
      )}

      {/* Form modals */}
      {modal?.kind === 'pet' && (
        <PetForm
          pet={modal.petId ? petById.get(modal.petId) : undefined}
          onClose={() => setModal(null)}
          onSave={async p => { await act('savePet', { pet: p }); }}
          onDelete={modal.petId ? async () => { await act('deletePet', { id: modal.petId }); setDetailId(null); } : undefined}
        />
      )}
      {modal?.kind === 'careItem' && (
        <CareItemForm
          petId={modal.petId} item={db.careItems.find(c => c.id === modal.itemId)}
          onClose={() => setModal(null)}
          onSave={async i => { await act('saveCareItem', { item: i }); }}
          onDelete={modal.itemId ? async () => { await act('deleteCareItem', { id: modal.itemId }); } : undefined}
        />
      )}
      {modal?.kind === 'log' && (
        <LogEntryModal
          db={db} petId={modal.petId} appointmentId={modal.appointmentId} itemIds={modal.itemIds}
          onClose={() => setModal(null)} onSave={async e => { await act('logEntry', { entry: e }); }}
        />
      )}
      {modal?.kind === 'schedule' && (
        <ScheduleModal
          db={db} petId={modal.petId} careItemId={modal.careItemId}
          appointment={db.appointments.find(a => a.id === modal.appointmentId)}
          onClose={() => setModal(null)} onSave={async a => { await act('saveAppointment', { appointment: a }); }}
        />
      )}
      {modal?.kind === 'careLog' && <CareLogModal db={db} onClose={() => setModal(null)} onEdit={l => setEditLogId(l.id)} />}
      {editingLog && (
        <LogEditModal
          db={db} entry={editingLog} onClose={() => setEditLogId(null)}
          onSave={async e => { await act('saveLogEntry', { entry: e }); }}
          onDelete={async () => { await act('deleteLogEntry', { id: editingLog.id }); }}
        />
      )}
    </div>
  );
}