import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { confirm } from '@/components/alert';
import { Button, Card, Chip, Input, Label, Row, Segmented, T } from '@/components/ui';
import { FormScreen, useSubmit } from '@/features/pets/FormScreen';
import { DateField, TimeField } from '@/features/pets/parts';
import { usePets } from '@/features/pets/PetsContext';
import { LOG_TYPES, STATUS_COLOR, daysUntil, dueDateOf, relativeDays, statusOf, today, type LogType } from '@/features/pets/types';

type Remind = '1' | '3' | '7';

export default function ScheduleForm() {
  const params = useLocalSearchParams<{ petId?: string; careItemId?: string; appointmentId?: string }>();
  const { db, act } = usePets();
  const appointment = params.appointmentId ? db.appointments.find(a => a.id === params.appointmentId) : undefined;
  const item = db.careItems.find(c => c.id === (params.careItemId ?? appointment?.careItemId));
  const { busy, err, submit } = useSubmit();

  const [petId, setPetId] = useState(appointment?.petId ?? params.petId ?? item?.petId ?? db.pets[0]?.id ?? '');
  const [type, setType] = useState<LogType>(appointment?.type ?? 'vet');
  const [date, setDate] = useState(appointment?.date ?? '');
  const [time, setTime] = useState(appointment?.time ?? '');
  const [provider, setProvider] = useState(appointment?.provider ?? db.pets.find(p => p.id === (params.petId ?? item?.petId))?.vet ?? '');
  const [remind, setRemind] = useState<Remind>(['1', '3', '7'].includes(String(appointment?.remindDays)) ? (String(appointment?.remindDays) as Remind) : '3');
  const due = item ? dueDateOf(item) : null;

  const save = () =>
    submit(async () => {
      await act('saveAppointment', { appointment: { id: appointment?.id, petId, type, date, time: time || undefined, provider, careItemId: item?.id, remindDays: Number(remind) } });
      router.back();
    });

  const remove = async () => {
    if (!appointment || !(await confirm('Remove booking?', undefined, 'Remove', true))) return;
    submit(async () => {
      await act('deleteAppointment', { id: appointment.id });
      router.back();
    });
  };

  return (
    <FormScreen
      title={appointment ? 'Edit booking' : 'Schedule'}
      saveLabel={appointment ? 'Save' : 'Save booking'}
      canSave={!!petId && !!date}
      busy={busy}
      err={err}
      onSave={save}
      hint="Shows under Booked. The to-do stays until you log the visit and tick it off."
      danger={appointment ? <Button title="Remove booking" variant="danger" onPress={remove} /> : undefined}
    >
      {item ? (
        <Card>
          <Label>Booking for</Label>
          <Row style={{ justifyContent: 'space-between' }}>
            <T size={15}>{item.label}</T>
            {due ? <T mono size={11} tone={STATUS_COLOR[statusOf(daysUntil(due))]}>{relativeDays(daysUntil(due))}</T> : null}
          </Row>
        </Card>
      ) : null}
      <Card>
        <Label>Pet</Label>
        <Row style={{ flexWrap: 'wrap' }}>
          {(item ? db.pets.filter(p => p.id === petId) : db.pets).map(p => <Chip key={p.id} label={p.name} active={petId === p.id} onPress={item ? undefined : () => setPetId(p.id)} />)}
        </Row>
        <Label>Type</Label>
        <Segmented<LogType> value={type} onChange={setType} options={LOG_TYPES.map(t => ({ value: t.value, label: t.label.replace(' visit', '') }))} />
        <Row style={{ alignItems: 'flex-start' }}>
          <DateField label="Date *" value={date} onChange={setDate} min={appointment ? undefined : today()} />
          <TimeField label="Time" value={time} onChange={setTime} />
        </Row>
        <Input label="Provider" value={provider} onChangeText={setProvider} />
        <Label>Remind me</Label>
        <Segmented<Remind> value={remind} onChange={setRemind} options={[{ value: '1', label: '1 day' }, { value: '3', label: '3 days' }, { value: '7', label: '1 week' }]} />
      </Card>
    </FormScreen>
  );
}
