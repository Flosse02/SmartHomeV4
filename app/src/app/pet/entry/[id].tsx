import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { confirm } from '@/components/alert';
import { Button, Card, Empty, Input, Label, Row, Segmented } from '@/components/ui';
import { AttachmentButtons, useLocalFiles } from '@/features/pets/AttachmentPicker';
import { FormScreen, useSubmit } from '@/features/pets/FormScreen';
import { AttachmentStrip, DateField } from '@/features/pets/parts';
import { usePets } from '@/features/pets/PetsContext';
import { LOG_TYPES, type Attachment, type LogEntry, type LogType } from '@/features/pets/types';
import { space } from '@/theme/colors';

export default function LogEntryEdit() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { db } = usePets();
  const entry = db.log.find(l => l.id === id);
  if (!entry) return <Empty>This entry isn’t here any more.</Empty>;
  return <EditForm entry={entry} />;
}

function EditForm({ entry }: { entry: LogEntry }) {
  const { db, act } = usePets();
  const pet = db.pets.find(p => p.id === entry.petId);
  const { busy, err, submit } = useSubmit();
  const picked = useLocalFiles();

  const [type, setType] = useState<LogType>(entry.type);
  const [date, setDate] = useState(entry.date);
  const [cost, setCost] = useState(entry.cost?.toString() ?? '');
  const [provider, setProvider] = useState(entry.provider ?? '');
  const [what, setWhat] = useState(entry.what.join(', '));
  const [notes, setNotes] = useState(entry.notes ?? '');
  const [files, setFiles] = useState<Attachment[]>(entry.attachments ?? []);

  const save = () =>
    submit(async () => {
      const parsedCost = parseFloat(cost.replace(',', '.'));
      const attachments = files; // new ones upload when the change is sent
      await act('saveLogEntry', {
        entry: {
          id: entry.id, type, date, provider, notes,
          cost: Number.isFinite(parsedCost) ? parsedCost : undefined,
          what: what.split(',').map(w => w.trim()).filter(Boolean),
          attachments,
        },
      });
      router.back();
    });

  const remove = async () => {
    const ok = await confirm('Delete this entry?', 'Care items it ticked off go back to their previous log date. Its photos and receipts are deleted too.', 'Delete for good', true);
    if (!ok) return;
    submit(async () => {
      await act('deleteLogEntry', { id: entry.id });
      router.back();
    });
  };

  return (
    <FormScreen
      title={`Log entry${pet ? ` · ${pet.name}` : ''}`}
      canSave={!!date}
      busy={busy}
      err={err}
      onSave={save}
      hint="Changing the date also moves the last done date of the care items this entry ticked off."
      danger={<Button title="Delete entry…" variant="danger" onPress={remove} />}
    >
      <Card>
        <Label>Photos and receipts</Label>
        <AttachmentStrip items={files} onRemove={fid => setFiles(fs => fs.filter(f => f.id !== fid))} />
        <AttachmentButtons picked={picked} onAdd={a => setFiles(fs => [...fs, ...a])} />
      </Card>
      <Card>
        <Label>Type</Label>
        <Segmented<LogType> value={type} onChange={setType} options={LOG_TYPES.map(t => ({ value: t.value, label: t.label.replace(' visit', '') }))} />
        <Row style={{ alignItems: 'flex-start' }}>
          <DateField label="Date" value={date} onChange={setDate} />
          <View style={{ flex: 1 }}>
            <Input label="Cost ($)" value={cost} onChangeText={v => setCost(v.replace(/[^\d.,]/g, ''))} keyboardType="decimal-pad" />
          </View>
        </Row>
        <Input label="Provider" value={provider} onChangeText={setProvider} />
        <Input label="What was done (comma separated)" value={what} onChangeText={setWhat} />
        <Input label="Notes" value={notes} onChangeText={setNotes} multiline style={{ minHeight: 80, textAlignVertical: 'top', paddingTop: space.sm }} />
      </Card>
    </FormScreen>
  );
}
