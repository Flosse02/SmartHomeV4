import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Card, Chip, Empty, IconButton, Input, Label, Row, Segmented, T } from '@/components/ui';
import { AttachmentButtons, useLocalFiles } from '@/features/pets/AttachmentPicker';
import { CheckRow, FormScreen, useSubmit } from '@/features/pets/FormScreen';
import { AttachmentStrip, DateField, TimeField } from '@/features/pets/parts';
import { usePets } from '@/features/pets/PetsContext';
import {
  LOG_TYPES, STATUS_COLOR, addDays, daysUntil, dueDateOf, formatDate, relativeDays, statusOf, today,
  type Attachment, type LogType,
} from '@/features/pets/types';
import { space } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeContext';

type Every = 'none' | '30' | '90' | '180' | '365' | 'custom';
const EVERY_OPTS: { value: Every; label: string }[] = [
  { value: 'none', label: 'None' }, { value: '30', label: '30 d' }, { value: '90', label: '3 mo' }, { value: '180', label: '6 mo' },
  { value: '365', label: '1 yr' }, { value: 'custom', label: 'Custom' },
];
// Picking one names the treatment and sets its usual "due again" interval (same as the dashboard).
const TREATMENT_PRESETS: { label: string; every: Every }[] = [
  { label: 'Vaccination', every: '365' },
  { label: 'Flea and tick', every: '30' },
  { label: 'Worming', every: '90' },
  { label: 'Vet check-up', every: '365' },
];
type TreatmentDraft = { label: string; every: Every; custom: string };
const everyDays = (t: TreatmentDraft) => (t.every === 'none' ? null : t.every === 'custom' ? parseInt(t.custom, 10) || null : Number(t.every));

export default function LogEntryForm() {
  const params = useLocalSearchParams<{ petId: string; appointmentId?: string; itemIds?: string }>();
  const { colors } = useTheme();
  const { db, act } = usePets();
  const pet = db.pets.find(p => p.id === params.petId);
  const appt = params.appointmentId ? db.appointments.find(a => a.id === params.appointmentId) : undefined;
  const { busy, err, submit } = useSubmit();
  const picked = useLocalFiles();

  const [type, setType] = useState<LogType>(appt?.type ?? 'vet');
  const [date, setDate] = useState(today());
  const [cost, setCost] = useState('');
  const [provider, setProvider] = useState(appt?.provider ?? '');
  const [notes, setNotes] = useState('');
  const [checked, setChecked] = useState<string[]>(params.itemIds ? params.itemIds.split(',').filter(Boolean) : []);
  const [treatments, setTreatments] = useState<TreatmentDraft[]>([]);
  const [nextDate, setNextDate] = useState('');
  const [nextTime, setNextTime] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);

  if (!pet) return <Empty>This pet isn’t here any more.</Empty>;

  const items = db.careItems.filter(c => c.petId === pet.id);
  const toggle = (id: string) => setChecked(c => (c.includes(id) ? c.filter(x => x !== id) : [...c, id]));
  const patchT = (i: number, p: Partial<TreatmentDraft>) => setTreatments(ts => ts.map((t, j) => (j === i ? { ...t, ...p } : t)));

  const save = () =>
    submit(async () => {
      const parsedCost = parseFloat(cost.replace(',', '.'));
      const attachments = files; // new ones upload when the change is sent
      await act('logEntry', {
        entry: {
          petId: pet.id, date, type, provider, notes, appointmentId: appt?.id,
          cost: Number.isFinite(parsedCost) ? parsedCost : undefined,
          completeItemIds: checked,
          treatments: treatments.map(t => ({ label: t.label, everyDays: everyDays(t) })),
          nextAppointment: nextDate ? { date: nextDate, time: nextTime || undefined } : undefined,
          attachments,
        },
      });
      router.back();
    });

  return (
    <FormScreen
      title={`Log for ${pet.name}`}
      saveLabel="Save entry"
      canSave={!!date}
      busy={busy}
      err={err}
      onSave={save}
      hint="Saved to the care log. Ticked items reset to this date and their next due date moves forward."
    >
      <Card>
        <Label>Type</Label>
        <Segmented<LogType> value={type} onChange={setType} options={LOG_TYPES.map(t => ({ value: t.value, label: t.label.replace(' visit', '') }))} />
        <Row style={{ alignItems: 'flex-start' }}>
          <DateField label="Date" value={date} onChange={setDate} />
          <View style={{ flex: 1 }}>
            <Input label="Cost ($)" value={cost} onChangeText={v => setCost(v.replace(/[^\d.,]/g, ''))} keyboardType="decimal-pad" />
          </View>
        </Row>
        <Input label="Provider" placeholder="Vet name, or home" value={provider} onChangeText={setProvider} />
        <Input label="Notes" placeholder="Reason, advice, medication given" value={notes} onChangeText={setNotes} multiline style={{ minHeight: 80, textAlignVertical: 'top', paddingTop: space.sm }} />
      </Card>

      <Card>
        <Label>Photos and receipts</Label>
        <AttachmentStrip items={files} onRemove={id => setFiles(fs => fs.filter(f => f.id !== id))} />
        <AttachmentButtons picked={picked} onAdd={a => setFiles(fs => [...fs, ...a])} />
      </Card>

      {items.length ? (
        <Card style={{ gap: space.xs }}>
          <Label>Completes care items</Label>
          {items.map(i => {
            const due = dueDateOf(i);
            const days = due ? daysUntil(due) : null;
            return (
              <CheckRow
                key={i.id}
                label={i.label}
                checked={checked.includes(i.id)}
                onChange={() => toggle(i.id)}
                hint={days != null && days <= 14 ? <T mono size={11} tone={STATUS_COLOR[statusOf(days)]}>{relativeDays(days)}</T> : undefined}
              />
            );
          })}
        </Card>
      ) : null}

      <Card>
        <Label>Given at this visit</Label>
        {treatments.map((t, i) => {
          const n = everyDays(t);
          return (
            <View key={i} style={{ gap: space.sm, padding: space.md, borderRadius: 6, borderWidth: 1, borderColor: colors.borderSubtle }}>
              <Row>
                <View style={{ flex: 1 }}>
                  <Input placeholder="e.g. Annual injection" accessibilityLabel="Treatment" value={t.label} onChangeText={v => patchT(i, { label: v })} />
                </View>
                <IconButton label="Remove treatment" onPress={() => setTreatments(ts => ts.filter((_, j) => j !== i))} icon={<Ionicons name="close" size={18} color={colors.textTertiary} />} />
              </Row>
              <Label>Due again in</Label>
              <Segmented<Every> value={t.every} onChange={v => patchT(i, { every: v })} options={EVERY_OPTS} />
              {t.every === 'custom' ? <Input placeholder="Days" accessibilityLabel="Days until due again" value={t.custom} onChangeText={v => patchT(i, { custom: v.replace(/\D/g, '') })} keyboardType="number-pad" /> : null}
              {n && t.label ? <T mono size={11} tone="accent">Adds a to-do: {t.label}, due {formatDate(addDays(date, n), true)}</T> : null}
            </View>
          );
        })}
        <Row style={{ flexWrap: 'wrap' }}>
          {TREATMENT_PRESETS.filter(p => !treatments.some(t => t.label === p.label)).map(p => (
            <Chip key={p.label} label={`+ ${p.label}`} onPress={() => setTreatments(ts => [...ts, { label: p.label, every: p.every, custom: '' }])} />
          ))}
          <Chip label="+ Other" onPress={() => setTreatments(ts => [...ts, { label: '', every: '365', custom: '' }])} />
        </Row>
      </Card>

      <Card>
        <Label>Next appointment (optional)</Label>
        <Row style={{ alignItems: 'flex-start' }}>
          <DateField value={nextDate} onChange={setNextDate} min={today()} clearable placeholder="No date" />
          <TimeField value={nextTime} onChange={setNextTime} />
        </Row>
      </Card>
    </FormScreen>
  );
}
