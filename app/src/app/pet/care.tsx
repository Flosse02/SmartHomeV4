import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { confirm } from '@/components/alert';
import { Button, Card, Chip, Input, Label, Row } from '@/components/ui';
import { CheckRow, FormScreen, useSubmit } from '@/features/pets/FormScreen';
import { DateField } from '@/features/pets/parts';
import { usePets } from '@/features/pets/PetsContext';

type Repeat = 'none' | '30' | '90' | '180' | '365' | 'custom';
const REPEATS: { value: Repeat; label: string }[] = [
  { value: 'none', label: 'Doesn’t repeat' }, { value: '30', label: 'Every 30 days' }, { value: '90', label: 'Every 3 months' },
  { value: '180', label: 'Every 6 months' }, { value: '365', label: 'Every year' }, { value: 'custom', label: 'Custom…' },
];
const PRESET_LABELS = ['Vaccination', 'Flea and tick', 'Worming', 'Vet check-up', 'Nail trim', 'Grooming'];

export default function CareItemForm() {
  const { petId, itemId } = useLocalSearchParams<{ petId: string; itemId?: string }>();
  const { db, act } = usePets();
  const item = itemId ? db.careItems.find(c => c.id === itemId) : undefined;
  const pet = db.pets.find(p => p.id === petId);
  const { busy, err, submit } = useSubmit();

  const initRepeat: Repeat = item?.intervalDays
    ? (['30', '90', '180', '365'].includes(String(item.intervalDays)) ? (String(item.intervalDays) as Repeat) : 'custom')
    : 'none';
  const [label, setLabel] = useState(item?.label ?? '');
  const [repeat, setRepeat] = useState<Repeat>(initRepeat);
  const [custom, setCustom] = useState(item?.intervalDays && initRepeat === 'custom' ? String(item.intervalDays) : '');
  const [lastDone, setLastDone] = useState(item?.lastDone ?? '');
  const [dueDate, setDueDate] = useState(item?.dueDate ?? '');
  const [atHome, setAtHome] = useState(item?.atHome ?? false);

  const every = repeat === 'none' ? undefined : repeat === 'custom' ? parseInt(custom, 10) || undefined : Number(repeat);
  const needsDue = !(every && lastDone);

  const save = () =>
    submit(async () => {
      await act('saveCareItem', { item: { id: item?.id, petId, label, intervalDays: every, lastDone: lastDone || undefined, dueDate: needsDue ? dueDate || undefined : undefined, atHome } });
      router.back();
    });

  const remove = async () => {
    if (!item || !(await confirm(`Delete “${item.label}”?`, undefined, 'Delete', true))) return;
    submit(async () => {
      await act('deleteCareItem', { id: item.id });
      router.back();
    });
  };

  return (
    <FormScreen
      title={item ? 'Edit care item' : `Care item${pet ? ` for ${pet.name}` : ''}`}
      saveLabel={item ? 'Save' : 'Add item'}
      canSave={!!label.trim()}
      busy={busy}
      err={err}
      onSave={save}
      danger={item ? <Button title="Delete item" variant="danger" onPress={remove} /> : undefined}
    >
      <Card>
        <Input label="What is it?" value={label} onChangeText={setLabel} autoFocus={!item} />
        <Row style={{ flexWrap: 'wrap' }}>
          {PRESET_LABELS.map(p => <Chip key={p} label={p} active={label === p} onPress={() => setLabel(p)} />)}
        </Row>
      </Card>
      <Card>
        <Label>Repeats</Label>
        <Row style={{ flexWrap: 'wrap' }}>
          {REPEATS.map(r => <Chip key={r.value} label={r.label} active={repeat === r.value} onPress={() => setRepeat(r.value)} />)}
        </Row>
        {repeat === 'custom' ? <Input label="Every how many days?" value={custom} onChangeText={v => setCustom(v.replace(/\D/g, ''))} keyboardType="number-pad" /> : null}
        <Row style={{ alignItems: 'flex-start' }}>
          {repeat !== 'none' ? <DateField label="Last done" value={lastDone} onChange={setLastDone} clearable placeholder="Not yet" /> : null}
          {needsDue ? <DateField label="Due date" value={dueDate} onChange={setDueDate} /> : <View style={{ flex: 1 }} />}
        </Row>
        <CheckRow label="Done at home (Done logs it in one tap)" checked={atHome} onChange={setAtHome} />
      </Card>
    </FormScreen>
  );
}
