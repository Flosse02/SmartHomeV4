'use client';

import { useRef, useState, type ReactNode } from 'react';
import { CloseIcon } from '@/lib/icons';
import {
  LOG_TYPES,
  STATUS_COLOR,
  addDays,
  daysUntil,
  dueDateOf,
  formatDate,
  formatTime,
  logTypeLabel,
  petAge,
  petStatus,
  relativeDays,
  statusOf,
  today,
  type Appointment,
  type Attachment,
  type CareItem,
  type LogEntry,
  type LogType,
  type Pet,
  type PetsDb,
  type Status,
} from '@/lib/pets';

// ── Small shared pieces ─────────────────────────────────────────────────────

export function Avatar({ pet, size = 56, status }: { pet: Pet; size?: number; status?: Status }) {
  return (
    <div
      className="pets-avatar"
      style={{ width: size, height: size, fontSize: size * 0.4, borderColor: status ? STATUS_COLOR[status] : undefined }}
    >
      {pet.photo ? <img src={pet.photo} alt="" /> : pet.name.charAt(0).toUpperCase()}
    </div>
  );
}

export function Modal({
  title, onClose, children, actions, wide = false, top = false,
}: {
  title: string; onClose: () => void; children: ReactNode; actions?: ReactNode; wide?: boolean; top?: boolean;
}) {
  return (
    <div
      className={`pets-backdrop${top ? ' pets-backdrop--top' : ''}`}
      onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className={`pets-modal${wide ? ' pets-modal--wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="pets-modal-head">
          <h2>{title}</h2>
          <div className="pets-modal-head-actions">
            {actions}
            <button className="pets-icon-btn" aria-label="Close" onClick={onClose}><CloseIcon /></button>
          </div>
        </div>
        <div className="pets-modal-body">{children}</div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="pets-field"><span>{label}</span>{children}</label>;
}
function Group({ label, children }: { label: string; children: ReactNode }) {
  return <div className="pets-field"><span>{label}</span>{children}</div>;
}

function Segmented<T extends string>({
  value, options, onChange,
}: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="pets-seg" role="group">
      {options.map(o => (
        <button
          type="button" key={o.value} aria-pressed={o.value === value}
          className={`pets-seg-btn${o.value === value ? ' pets-seg-btn--on' : ''}`}
          onClick={() => onChange(o.value)}
        >{o.label}</button>
      ))}
    </div>
  );
}

/** Runs a save, shows the server's error inline, and keeps the modal open on failure. */
function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function submit(fn: () => Promise<void>) {
    setBusy(true);
    setErr(null);
    try { await fn(); } catch (e) {
      setErr(e instanceof Error ? e.message : 'Something went wrong');
      setBusy(false);
    }
  }
  return { busy, err, submit };
}

function Footer({ busy, err, onClose, saveLabel }: { busy: boolean; err: string | null; onClose: () => void; saveLabel: string }) {
  return (
    <>
      {err && <div className="pets-error" role="alert">{err}</div>}
      <div className="pets-actions">
        <button type="button" className="styled-button pets-btn" onClick={onClose}>Cancel</button>
        <button type="submit" className="styled-button styled-button--primary pets-btn" disabled={busy}>{saveLabel}</button>
      </div>
    </>
  );
}

// ── Pet detail ──────────────────────────────────────────────────────────────

export function PetDetail({
  pet, db, onClose, onEdit, onLog, onSchedule, onAddItem, onEditItem, onDoneItem, onBookItem, onEditLog, onEditBooking,
}: {
  pet: Pet; db: PetsDb; onClose: () => void; onEdit: () => void; onLog: () => void; onSchedule: () => void;
  onAddItem: () => void; onEditItem: (i: CareItem) => void; onDoneItem: (i: CareItem) => void; onBookItem: (i: CareItem) => void;
  onEditLog: (l: LogEntry) => void; onEditBooking: (a: Appointment) => void;
}) {
  const items = db.careItems
    .filter(c => c.petId === pet.id)
    .map(item => { const due = dueDateOf(item); return { item, due, days: due ? daysUntil(due) : null }; })
    .sort((a, b) => (a.days ?? 1e9) - (b.days ?? 1e9));
  const booked = db.appointments.filter(a => a.petId === pet.id).sort((a, b) => a.date.localeCompare(b.date));
  const log = db.log.filter(l => l.petId === pet.id).sort((a, b) => b.date.localeCompare(a.date));
  const age = petAge(pet);

  const rows: [string, string | undefined][] = [
    ['Weight', pet.weightKg ? `${pet.weightKg} kg` : undefined],
    ['Food', pet.food],
    ['Vet', pet.vet],
    ['Microchip', pet.microchip],
    ['Desexed', pet.desexed ? 'Yes' : undefined],
    ['Insured', pet.insured || pet.insurance ? pet.insurance || 'Yes' : undefined],
    ['Born', pet.birthday ? `${formatDate(pet.birthday, true)}${pet.approxAge ? ' (approx.)' : ''}` : undefined],
    ['Adopted', pet.adoptedOn ? formatDate(pet.adoptedOn, true) : undefined],
  ];

  return (
    <Modal
      title={pet.name} onClose={onClose} wide
      actions={<button className="styled-button pets-btn" onClick={onEdit}>Edit</button>}
    >
      <div className="pets-detail-head">
        <Avatar pet={pet} size={72} status={petStatus(pet.id, db.careItems)} />
        <div className="pets-sub">
          {[pet.species, pet.breed, pet.sex].filter(Boolean).join(' · ')}{age ? ` · ${age}` : ''}
        </div>
      </div>

      <div className="pets-detail-cols">
        <div className="pets-detail-col">
          <div className="pets-label">Overview</div>
          {rows.filter(r => r[1]).map(([k, v]) => (
            <div className="pets-kv" key={k}><span>{k}</span><span>{v}</span></div>
          ))}
          {pet.notes && (<><div className="pets-label" style={{ marginTop: 8 }}>Notes</div><p className="pets-notes">{pet.notes}</p></>)}
        </div>

        <div className="pets-detail-col">
          <div className="pets-section-head">
            <div className="pets-label">Care</div>
            <button className="styled-button pets-btn" onClick={onAddItem}>+ Add item</button>
          </div>
          {items.length === 0 && <div className="pets-empty">No care items yet.</div>}
          {items.map(({ item, due, days }) => {
            const status = days == null ? 'ok' : statusOf(days);
            const hasBooking = booked.some(b => b.careItemId === item.id);
            return (
              <div className="pets-row" key={item.id}>
                <span className="pets-dot" style={{ background: STATUS_COLOR[status] }} />
                <div className="pets-row-text">
                  <button className="pets-linklike" onClick={() => onEditItem(item)}>{item.label}</button>
                  <span>
                    {item.intervalDays ? `Every ${item.intervalDays} days` : 'One-off'}
                    {item.lastDone ? ` · last done ${formatDate(item.lastDone)}` : ''}
                    {due ? ` · due ${formatDate(due)}` : ''}
                  </span>
                </div>
                {days != null && <span className="pets-when" style={{ color: STATUS_COLOR[status] }}>{relativeDays(days)}</span>}
                <div className="pets-row-actions">
                  {!item.atHome && !hasBooking && <button className="styled-button pets-btn" onClick={() => onBookItem(item)}>Book</button>}
                  <button className="styled-button pets-btn" onClick={() => onDoneItem(item)}>Done</button>
                </div>
              </div>
            );
          })}

          {booked.length > 0 && (<>
            <div className="pets-label" style={{ marginTop: 12 }}>Booked</div>
            {booked.map(a => (
              <div className="pets-row" key={a.id}>
                <div className="pets-row-text">
                  <button className="pets-linklike" onClick={() => onEditBooking(a)}>{logTypeLabel(a.type)}</button>
                  <span>{formatDate(a.date, true)}{a.time ? ` · ${formatTime(a.time)}` : ''}{a.provider ? ` · ${a.provider}` : ''}</span>
                </div>
              </div>
            ))}
          </>)}

          <div className="pets-section-head" style={{ marginTop: 12 }}>
            <div className="pets-label">Care log</div>
            <div className="pets-row-actions">
              <button className="styled-button pets-btn" onClick={onSchedule}>+ Schedule</button>
              <button className="styled-button pets-btn" onClick={onLog}>+ Log entry</button>
            </div>
          </div>
          {log.length === 0 && <div className="pets-empty">Nothing logged yet.</div>}
          {log.slice(0, 6).map(l => (
            <div className="pets-row" key={l.id}>
              <div className="pets-row-text">
                <button className="pets-linklike" onClick={() => onEditLog(l)}>{l.what.length ? l.what.join(', ') : logTypeLabel(l.type)}</button>
                <span>
                  {formatDate(l.date, true)}{l.provider ? ` · ${l.provider}` : ''}{l.cost != null ? ` · $${l.cost.toFixed(2)}` : ''}{attachmentNote(l)}
                </span>
              </div>
              <span className="pets-when">{logTypeLabel(l.type)}</span>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}

// ── Add / edit pet (Delete lives here, behind a confirm) ────────────────────

const SPECIES = ['Dog', 'Cat', 'Rabbit', 'Bird', 'Fish', 'Reptile'];

export function PetForm({
  pet, onClose, onSave, onDelete,
}: {
  pet?: Pet; onClose: () => void; onSave: (p: Record<string, unknown>) => Promise<void>; onDelete?: () => Promise<void>;
}) {
  const [f, setF] = useState({
    name: pet?.name ?? '', species: pet?.species ?? 'Dog', breed: pet?.breed ?? '', sex: pet?.sex ?? '',
    birthday: pet?.birthday ?? '', approxAge: pet?.approxAge ?? false, adoptedOn: pet?.adoptedOn ?? '',
    weightKg: pet?.weightKg?.toString() ?? '', food: pet?.food ?? '', vet: pet?.vet ?? '',
    microchip: pet?.microchip ?? '', insurance: pet?.insurance ?? '', notes: pet?.notes ?? '', photo: pet?.photo ?? '',
  });
  const [adopted, setAdopted] = useState(!!pet?.adoptedOn);
  const [insured, setInsured] = useState(!!pet?.insured || !!pet?.insurance);
  const [desexed, setDesexed] = useState(!!pet?.desexed);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const { busy, err, submit } = useSubmit();
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF(s => ({ ...s, [k]: v }));

  async function pickPhoto(file: File) {
    const bmp = await createImageBitmap(file);
    const size = 256;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const s = Math.min(bmp.width, bmp.height);
    c.getContext('2d')?.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, size, size);
    set('photo', c.toDataURL('image/jpeg', 0.8));
  }

  const weight = parseFloat(f.weightKg);
  return (
    <Modal title={pet ? `Edit ${pet.name}` : 'Add pet'} onClose={onClose} top={!!pet}>
      <form className="pets-form" onSubmit={e => {
        e.preventDefault();
        submit(async () => {
          await onSave({
            id: pet?.id, name: f.name, species: f.species, breed: f.breed, sex: f.sex,
            birthday: f.birthday || undefined, approxAge: f.approxAge, adoptedOn: adopted ? f.adoptedOn || undefined : undefined,
            weightKg: Number.isFinite(weight) ? weight : undefined,
            food: f.food, vet: f.vet, microchip: f.microchip, insured, insurance: insured ? f.insurance : '', desexed, notes: f.notes,
            photo: f.photo || undefined,
          });
          onClose();
        });
      }}>
        <div className="pets-photo-row">
          <Avatar pet={{ id: '', name: f.name || '?', species: f.species, photo: f.photo }} size={72} />
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={e => { const file = e.target.files?.[0]; if (file) pickPhoto(file); e.target.value = ''; }} />
          <button type="button" className="styled-button pets-btn" onClick={() => fileRef.current?.click()}>{f.photo ? 'Change photo' : 'Choose photo'}</button>
          {f.photo && <button type="button" className="styled-button pets-btn" onClick={() => set('photo', '')}>Remove photo</button>}
        </div>
        <div className="pets-cols">
          <Field label="Name"><input className="pets-input" required value={f.name} onChange={e => set('name', e.target.value)} /></Field>
          <Group label="Species">
            <select
              className="pets-input" aria-label="Species"
              value={SPECIES.includes(f.species) ? f.species : 'Other'}
              onChange={e => set('species', e.target.value === 'Other' ? '' : e.target.value)}
            >
              {SPECIES.map(s => <option key={s} value={s}>{s}</option>)}
              <option value="Other">Other…</option>
            </select>
            {!SPECIES.includes(f.species) && (
              <input className="pets-input" aria-label="Other species" placeholder="Which species?" value={f.species} onChange={e => set('species', e.target.value)} />
            )}
          </Group>
          <Field label="Breed"><input className="pets-input" value={f.breed} onChange={e => set('breed', e.target.value)} /></Field>
          <Field label="Sex">
            <select className="pets-input" value={f.sex} onChange={e => set('sex', e.target.value)}>
              <option value="">Unknown</option><option>Male</option><option>Female</option>
            </select>
          </Field>
          <Field label="Birthday"><input className="pets-input" type="date" value={f.birthday} onChange={e => set('birthday', e.target.value)} /></Field>
          <Field label="Weight (kg)"><input className="pets-input" type="number" step="0.1" min="0" value={f.weightKg} onChange={e => set('weightKg', e.target.value)} /></Field>
          <Field label="Food"><input className="pets-input" placeholder="Brand and amount per day" value={f.food} onChange={e => set('food', e.target.value)} /></Field>
          <Field label="Vet"><input className="pets-input" value={f.vet} onChange={e => set('vet', e.target.value)} /></Field>
          <Field label="Microchip"><input className="pets-input" value={f.microchip} onChange={e => set('microchip', e.target.value)} /></Field>
        </div>
        <label className="pets-check">
          <input type="checkbox" checked={desexed} onChange={e => setDesexed(e.target.checked)} />
          Desexed
        </label>
        <label className="pets-check">
          <input type="checkbox" checked={insured} onChange={e => setInsured(e.target.checked)} />
          Insured
        </label>
        {insured && (
          <Field label="Insurance provider"><input className="pets-input" placeholder="Provider, policy number" value={f.insurance} onChange={e => set('insurance', e.target.value)} /></Field>
        )}
        <label className="pets-check">
          <input type="checkbox" checked={adopted} onChange={e => setAdopted(e.target.checked)} />
          Adopted
        </label>
        {adopted && (
          <Field label="Adopted on"><input className="pets-input" type="date" value={f.adoptedOn} onChange={e => set('adoptedOn', e.target.value)} /></Field>
        )}
        <label className="pets-check">
          <input type="checkbox" checked={f.approxAge} onChange={e => set('approxAge', e.target.checked)} />
          Birthday is approximate (no birthday reminders)
        </label>
        <Field label="Notes"><textarea className="pets-input" rows={3} value={f.notes} onChange={e => set('notes', e.target.value)} /></Field>
        <Footer busy={busy} err={err} onClose={onClose} saveLabel={pet ? 'Save changes' : 'Add pet'} />

        {pet && onDelete && (
          <div className="pets-danger">
            {!confirmDelete ? (
              <button type="button" className="settings-button-delete" onClick={() => setConfirmDelete(true)}>Delete {pet.name}…</button>
            ) : (
              <>
                <span>Delete {pet.name} and all their care items, bookings and log entries? This can’t be undone.</span>
                <div className="pets-row-actions">
                  <button type="button" className="styled-button pets-btn" onClick={() => setConfirmDelete(false)}>Keep</button>
                  <button type="button" className="settings-button-delete" disabled={busy}
                    onClick={() => submit(async () => { await onDelete(); onClose(); })}>Delete for good</button>
                </div>
              </>
            )}
          </div>
        )}
      </form>
    </Modal>
  );
}

// ── Add / edit a care item ──────────────────────────────────────────────────

type Repeat = 'none' | '30' | '90' | '180' | '365' | 'custom';
const REPEATS: { value: Repeat; label: string }[] = [
  { value: 'none', label: 'Doesn’t repeat' }, { value: '30', label: 'Every 30 days' }, { value: '90', label: 'Every 3 months' },
  { value: '180', label: 'Every 6 months' }, { value: '365', label: 'Every year' }, { value: 'custom', label: 'Custom…' },
];
const PRESET_LABELS = ['Vaccination', 'Flea and tick', 'Worming', 'Vet check-up', 'Nail trim', 'Grooming'];

export function CareItemForm({
  petId, item, onClose, onSave, onDelete,
}: {
  petId: string; item?: CareItem; onClose: () => void;
  onSave: (i: Record<string, unknown>) => Promise<void>; onDelete?: () => Promise<void>;
}) {
  const initRepeat: Repeat = item?.intervalDays
    ? (['30', '90', '180', '365'].includes(String(item.intervalDays)) ? (String(item.intervalDays) as Repeat) : 'custom')
    : 'none';
  const [label, setLabel] = useState(item?.label ?? '');
  const [repeat, setRepeat] = useState<Repeat>(initRepeat);
  const [custom, setCustom] = useState(item?.intervalDays && initRepeat === 'custom' ? String(item.intervalDays) : '');
  const [lastDone, setLastDone] = useState(item?.lastDone ?? '');
  const [dueDate, setDueDate] = useState(item?.dueDate ?? '');
  const [atHome, setAtHome] = useState(item?.atHome ?? false);
  const { busy, err, submit } = useSubmit();

  const every = repeat === 'none' ? undefined : repeat === 'custom' ? parseInt(custom, 10) || undefined : Number(repeat);
  const needsDue = !(every && lastDone);

  return (
    <Modal title={item ? 'Edit care item' : 'Add care item'} onClose={onClose} top>
      <form className="pets-form" onSubmit={e => {
        e.preventDefault();
        submit(async () => {
          await onSave({ id: item?.id, petId, label, intervalDays: every, lastDone: lastDone || undefined, dueDate: needsDue ? dueDate || undefined : undefined, atHome });
          onClose();
        });
      }}>
        <Field label="What is it?"><input className="pets-input" required value={label} onChange={e => setLabel(e.target.value)} /></Field>
        <div className="pets-chips">
          {PRESET_LABELS.map(p => <button type="button" key={p} className="pets-seg-btn" onClick={() => setLabel(p)}>{p}</button>)}
        </div>
        <Field label="Repeats">
          <select className="pets-input" value={repeat} onChange={e => setRepeat(e.target.value as Repeat)}>
            {REPEATS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </Field>
        {repeat === 'custom' && <Field label="Every how many days?"><input className="pets-input" type="number" min="1" value={custom} onChange={e => setCustom(e.target.value)} /></Field>}
        {repeat !== 'none' && <Field label="Last done"><input className="pets-input" type="date" value={lastDone} onChange={e => setLastDone(e.target.value)} /></Field>}
        {needsDue && <Field label="Due date"><input className="pets-input" type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} /></Field>}
        <label className="pets-check">
          <input type="checkbox" checked={atHome} onChange={e => setAtHome(e.target.checked)} />
          Done at home (Done logs it in one tap)
        </label>
        <Footer busy={busy} err={err} onClose={onClose} saveLabel={item ? 'Save changes' : 'Add item'} />
        {item && onDelete && (
          <div className="pets-danger">
            <button type="button" className="settings-button-delete" disabled={busy}
              onClick={() => { if (window.confirm(`Delete “${item.label}”?`)) submit(async () => { await onDelete(); onClose(); }); }}>
              Delete item
            </button>
          </div>
        )}
      </form>
    </Modal>
  );
}

// ── Log entry (opened by Done, + Log entry) ─────────────────────────────────

type Every = 'none' | '30' | '90' | '180' | '365' | 'custom';
const EVERY_OPTS: { value: Every; label: string }[] = [
  { value: 'none', label: 'None' }, { value: '30', label: '30 days' }, { value: '90', label: '3 mo' }, { value: '180', label: '6 mo' },
  { value: '365', label: '1 year' }, { value: 'custom', label: 'Custom' },
];
// Picking one names the treatment and sets its usual "due again" interval.
const TREATMENT_PRESETS: { label: string; every: Every }[] = [
  { label: 'Vaccination', every: '365' },
  { label: 'Flea and tick', every: '30' },
  { label: 'Worming', every: '90' },
  { label: 'Vet check-up', every: '365' },
];
interface TreatmentDraft { label: string; every: Every; custom: string }
const everyDays = (t: TreatmentDraft) =>
  t.every === 'none' ? null : t.every === 'custom' ? parseInt(t.custom, 10) || null : Number(t.every);

export function LogEntryModal({
  db, petId, appointmentId, itemIds = [], onClose, onSave,
}: {
  db: PetsDb; petId: string; appointmentId?: string; itemIds?: string[]; onClose: () => void;
  onSave: (entry: Record<string, unknown>) => Promise<void>;
}) {
  const pet = db.pets.find(p => p.id === petId);
  const appt = db.appointments.find(a => a.id === appointmentId);
  const [type, setType] = useState<LogType>(appt?.type ?? 'vet');
  const [date, setDate] = useState(today());
  const [cost, setCost] = useState('');
  const [provider, setProvider] = useState(appt?.provider ?? '');
  const [notes, setNotes] = useState('');
  const [checked, setChecked] = useState<string[]>(itemIds);
  const [treatments, setTreatments] = useState<TreatmentDraft[]>([]);
  const [nextDate, setNextDate] = useState('');
  const [nextTime, setNextTime] = useState('');
  const { busy, err, submit } = useSubmit();
  if (!pet) return null;

  const items = db.careItems.filter(c => c.petId === petId);
  const toggle = (id: string) => setChecked(c => (c.includes(id) ? c.filter(x => x !== id) : [...c, id]));
  const patchT = (i: number, p: Partial<TreatmentDraft>) => setTreatments(ts => ts.map((t, j) => (j === i ? { ...t, ...p } : t)));
  const parsedCost = parseFloat(cost);

  return (
    <Modal title={`Log entry for ${pet.name}`} onClose={onClose} wide top>
      <form className="pets-form" onSubmit={e => {
        e.preventDefault();
        submit(async () => {
          await onSave({
            petId, date, type, provider, notes, appointmentId,
            cost: Number.isFinite(parsedCost) ? parsedCost : undefined,
            completeItemIds: checked,
            treatments: treatments.map(t => ({ label: t.label, everyDays: everyDays(t) })),
            nextAppointment: nextDate ? { date: nextDate, time: nextTime || undefined } : undefined,
          });
          onClose();
        });
      }}>
        <div className="pets-cols pets-cols--top">
          <div className="pets-col">
            <Group label="Type"><Segmented value={type} options={LOG_TYPES} onChange={setType} /></Group>
            <div className="pets-cols">
              <Field label="Date"><input className="pets-input" type="date" required value={date} onChange={e => setDate(e.target.value)} /></Field>
              <Field label="Cost"><input className="pets-input" type="number" step="0.01" min="0" value={cost} onChange={e => setCost(e.target.value)} /></Field>
            </div>
            <Field label="Provider"><input className="pets-input" placeholder="Vet name, or home" value={provider} onChange={e => setProvider(e.target.value)} /></Field>
            <Field label="Notes"><textarea className="pets-input" rows={4} placeholder="Reason, advice, medication given" value={notes} onChange={e => setNotes(e.target.value)} /></Field>
          </div>

          <div className="pets-col">
            {items.length > 0 && (
              <Group label="Completes care items">
                {items.map(i => {
                  const due = dueDateOf(i);
                  const days = due ? daysUntil(due) : null;
                  return (
                    <label className="pets-check" key={i.id}>
                      <input type="checkbox" checked={checked.includes(i.id)} onChange={() => toggle(i.id)} />
                      {i.label}
                      {days != null && days <= 14 && <span className="pets-hint" style={{ color: STATUS_COLOR[statusOf(days)] }}>{relativeDays(days)}</span>}
                    </label>
                  );
                })}
              </Group>
            )}

            <Group label="Given at this visit">
              {treatments.map((t, i) => {
                const n = everyDays(t);
                return (
                  <div className="pets-box" key={i}>
                    <div className="pets-section-head">
                      <input className="pets-input" placeholder="e.g. Annual injection" aria-label="Treatment" value={t.label} onChange={e => patchT(i, { label: e.target.value })} />
                      <button type="button" className="pets-icon-btn" aria-label="Remove treatment" onClick={() => setTreatments(ts => ts.filter((_, j) => j !== i))}><CloseIcon /></button>
                    </div>
                    <span className="pets-hint">Due again in</span>
                    <Segmented value={t.every} options={EVERY_OPTS} onChange={v => patchT(i, { every: v })} />
                    {t.every === 'custom' && <input className="pets-input" type="number" min="1" placeholder="Days" aria-label="Days until due again" value={t.custom} onChange={e => patchT(i, { custom: e.target.value })} />}
                    {n && t.label && <span className="pets-hint" style={{ color: 'var(--accent)' }}>Adds a to-do: {t.label}, due {formatDate(addDays(date, n), true)}</span>}
                  </div>
                );
              })}
              <div className="pets-chips">
                {TREATMENT_PRESETS.map(p => (
                  <button type="button" key={p.label} className="pets-seg-btn"
                    disabled={treatments.some(t => t.label === p.label)}
                    onClick={() => setTreatments(ts => [...ts, { label: p.label, every: p.every, custom: '' }])}>+ {p.label}</button>
                ))}
                <button type="button" className="pets-seg-btn" onClick={() => setTreatments(ts => [...ts, { label: '', every: '365', custom: '' }])}>+ Other</button>
              </div>
            </Group>

            <Group label="Next appointment (optional)">
              <div className="pets-cols">
                <input className="pets-input" type="date" aria-label="Next appointment date" value={nextDate} onChange={e => setNextDate(e.target.value)} />
                <input className="pets-input" type="time" aria-label="Next appointment time" value={nextTime} onChange={e => setNextTime(e.target.value)} />
              </div>
            </Group>
          </div>
        </div>
        <span className="pets-hint">Saved to the care log. Ticked items reset to this date and their next due date moves forward.</span>
        <Footer busy={busy} err={err} onClose={onClose} saveLabel="Save entry" />
      </form>
    </Modal>
  );
}

// ── Schedule / Book ─────────────────────────────────────────────────────────

export function ScheduleModal({
  db, petId, careItemId, appointment, onClose, onSave,
}: {
  db: PetsDb; petId?: string; careItemId?: string; appointment?: Appointment; onClose: () => void; onSave: (a: Record<string, unknown>) => Promise<void>;
}) {
  const item = db.careItems.find(c => c.id === (careItemId ?? appointment?.careItemId));
  const [pet, setPet] = useState(appointment?.petId ?? petId ?? item?.petId ?? db.pets[0]?.id ?? '');
  const [type, setType] = useState<LogType>(appointment?.type ?? 'vet');
  const [date, setDate] = useState(appointment?.date ?? '');
  const [time, setTime] = useState(appointment?.time ?? '');
  const [provider, setProvider] = useState(appointment?.provider ?? db.pets.find(p => p.id === (petId ?? item?.petId))?.vet ?? '');
  const [remind, setRemind] = useState<'1' | '3' | '7'>(['1', '3', '7'].includes(String(appointment?.remindDays)) ? (String(appointment?.remindDays) as '1' | '3' | '7') : '3');
  const { busy, err, submit } = useSubmit();
  const due = item ? dueDateOf(item) : null;

  return (
    <Modal title={appointment ? 'Edit booking' : 'Schedule'} onClose={onClose} top>
      <form className="pets-form" onSubmit={e => {
        e.preventDefault();
        submit(async () => {
          await onSave({ id: appointment?.id, petId: pet, type, date, time: time || undefined, provider, careItemId: item?.id, remindDays: Number(remind) });
          onClose();
        });
      }}>
        {item && (
          <Group label="Booking for">
            <div className="pets-box pets-box--row">
              <span>{item.label}</span>
              {due && <span className="pets-hint" style={{ color: STATUS_COLOR[statusOf(daysUntil(due))] }}>{relativeDays(daysUntil(due))}</span>}
            </div>
          </Group>
        )}
        <Field label="Pet">
          <select className="pets-input" value={pet} onChange={e => setPet(e.target.value)} disabled={!!item}>
            {db.pets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Field>
        <Group label="Type"><Segmented value={type} options={LOG_TYPES} onChange={setType} /></Group>
        <div className="pets-cols">
          <Field label="Date"><input className="pets-input" type="date" required min={appointment ? undefined : today()} value={date} onChange={e => setDate(e.target.value)} /></Field>
          <Field label="Time"><input className="pets-input" type="time" value={time} onChange={e => setTime(e.target.value)} /></Field>
        </div>
        <Field label="Provider"><input className="pets-input" value={provider} onChange={e => setProvider(e.target.value)} /></Field>
        <Group label="Remind me">
          <Segmented value={remind} options={[{ value: '1', label: '1 day' }, { value: '3', label: '3 days' }, { value: '7', label: '1 week' }]} onChange={setRemind} />
        </Group>
        <span className="pets-hint">Shows under Booked. The to-do stays until you log the visit and tick it off.</span>
        <Footer busy={busy} err={err} onClose={onClose} saveLabel={appointment ? 'Save changes' : 'Save booking'} />
      </form>
    </Modal>
  );
}

// ── Photos and receipts on a log entry (uploaded from the phone app) ───────

export const attachmentNote = (l: LogEntry) => {
  const n = l.attachments?.length ?? 0;
  return n ? ` · ${n} file${n === 1 ? '' : 's'}` : '';
};

function Attachments({ items, onRemove }: { items: Attachment[]; onRemove?: (id: string) => void }) {
  const [open, setOpen] = useState<Attachment | null>(null);
  return (
    <>
      <div className="pets-files">
        {items.map(a => (
          <div className="pets-file" key={a.id}>
            <button type="button" className="pets-file-thumb" onClick={() => setOpen(a)} aria-label={`Open ${a.kind}`}>
              <img src={a.url} alt="" />
            </button>
            <span className="pets-hint">{a.kind === 'receipt' ? 'Receipt' : 'Photo'}</span>
            {onRemove && (
              <button type="button" className="pets-icon-btn pets-file-remove" aria-label={`Remove ${a.kind}`} onClick={() => onRemove(a.id)}>
                <CloseIcon />
              </button>
            )}
          </div>
        ))}
      </div>
      {open && (
        <div className="pets-backdrop pets-backdrop--top pets-viewer" onMouseDown={() => setOpen(null)}>
          <img src={open.url} alt={open.kind === 'receipt' ? 'Receipt' : 'Photo'} />
        </div>
      )}
    </>
  );
}

// ── Edit / delete a log entry ───────────────────────────────────────────────

export function LogEditModal({
  db, entry, onClose, onSave, onDelete,
}: {
  db: PetsDb; entry: LogEntry; onClose: () => void;
  onSave: (e: Record<string, unknown>) => Promise<void>; onDelete: () => Promise<void>;
}) {
  const pet = db.pets.find(p => p.id === entry.petId);
  const [type, setType] = useState<LogType>(entry.type);
  const [date, setDate] = useState(entry.date);
  const [cost, setCost] = useState(entry.cost?.toString() ?? '');
  const [provider, setProvider] = useState(entry.provider ?? '');
  const [what, setWhat] = useState(entry.what.join(', '));
  const [notes, setNotes] = useState(entry.notes ?? '');
  const [files, setFiles] = useState<Attachment[]>(entry.attachments ?? []);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { busy, err, submit } = useSubmit();
  const parsedCost = parseFloat(cost);

  return (
    <Modal title={`Edit log entry${pet ? ` for ${pet.name}` : ''}`} onClose={onClose} top>
      <form className="pets-form" onSubmit={e => {
        e.preventDefault();
        submit(async () => {
          await onSave({
            id: entry.id, type, date, provider, notes,
            cost: Number.isFinite(parsedCost) ? parsedCost : undefined,
            what: what.split(',').map(w => w.trim()).filter(Boolean),
            attachments: files,
          });
          onClose();
        });
      }}>
        <Group label="Type"><Segmented value={type} options={LOG_TYPES} onChange={setType} /></Group>
        <div className="pets-cols">
          <Field label="Date"><input className="pets-input" type="date" required value={date} onChange={e => setDate(e.target.value)} /></Field>
          <Field label="Cost"><input className="pets-input" type="number" step="0.01" min="0" value={cost} onChange={e => setCost(e.target.value)} /></Field>
        </div>
        <Field label="Provider"><input className="pets-input" value={provider} onChange={e => setProvider(e.target.value)} /></Field>
        <Field label="What was done (comma separated)"><input className="pets-input" value={what} onChange={e => setWhat(e.target.value)} /></Field>
        <Field label="Notes"><textarea className="pets-input" rows={3} value={notes} onChange={e => setNotes(e.target.value)} /></Field>
        {files.length > 0 && (
          <Group label="Photos and receipts">
            <Attachments items={files} onRemove={id => setFiles(fs => fs.filter(f => f.id !== id))} />
          </Group>
        )}
        <span className="pets-hint">Changing the date also moves the last done date of the care items this entry ticked off.</span>
        <Footer busy={busy} err={err} onClose={onClose} saveLabel="Save changes" />
        <div className="pets-danger">
          {!confirmDelete ? (
            <button type="button" className="settings-button-delete" onClick={() => setConfirmDelete(true)}>Delete entry…</button>
          ) : (
            <>
              <span>Delete this entry? Care items it ticked off go back to their previous log date.</span>
              <div className="pets-row-actions">
                <button type="button" className="styled-button pets-btn" onClick={() => setConfirmDelete(false)}>Keep</button>
                <button type="button" className="settings-button-delete" disabled={busy}
                  onClick={() => submit(async () => { await onDelete(); onClose(); })}>Delete for good</button>
              </div>
            </>
          )}
        </div>
      </form>
    </Modal>
  );
}

// ── Full care log ───────────────────────────────────────────────────────────

export function CareLogModal({ db, onClose, onEdit }: { db: PetsDb; onClose: () => void; onEdit: (l: LogEntry) => void }) {
  const [petId, setPetId] = useState('');
  const year = String(new Date().getFullYear());
  const entries = db.log.filter(l => !petId || l.petId === petId).sort((a, b) => b.date.localeCompare(a.date));
  const spent = entries.filter(l => l.date.startsWith(year)).reduce((s, l) => s + (l.cost ?? 0), 0);
  const name = (id: string) => db.pets.find(p => p.id === id)?.name ?? 'Unknown';

  return (
    <Modal title="Care log" onClose={onClose} wide>
      <div className="pets-section-head">
        <select className="pets-input" style={{ maxWidth: 220 }} aria-label="Filter by pet" value={petId} onChange={e => setPetId(e.target.value)}>
          <option value="">All pets</option>
          {db.pets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <span className="pets-hint">Spent in {year}: ${spent.toFixed(2)}</span>
      </div>
      {entries.length === 0 && <div className="pets-empty">Nothing logged yet.</div>}
      {entries.map(l => (
        <div className="pets-row" key={l.id}>
          <div className="pets-row-text">
            <button className="pets-linklike" onClick={() => onEdit(l)}>{name(l.petId)} · {l.what.length ? l.what.join(', ') : logTypeLabel(l.type)}</button>
            <span>{formatDate(l.date, true)}{l.provider ? ` · ${l.provider}` : ''}{l.cost != null ? ` · $${l.cost.toFixed(2)}` : ''}{attachmentNote(l)}{l.notes ? ` · ${l.notes}` : ''}</span>
          </div>
          <span className="pets-when">{logTypeLabel(l.type)}</span>
        </div>
      ))}
    </Modal>
  );
}