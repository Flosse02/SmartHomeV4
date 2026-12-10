import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { confirm } from '@/components/alert';
import { Button, Card, Chip, Input, Label, Row, Segmented } from '@/components/ui';
import { pickPhoto } from '@/lib/photos';
import { CheckRow, FormScreen, useSubmit } from '@/features/pets/FormScreen';
import { Avatar, DateField } from '@/features/pets/parts';
import { usePets } from '@/features/pets/PetsContext';
import { discardLocal } from '@/features/pets/petsStore';
import { space } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeContext';

const SPECIES = ['Dog', 'Cat', 'Rabbit', 'Bird', 'Fish', 'Reptile'];
type Sex = '' | 'Male' | 'Female';

export default function PetForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { colors } = useTheme();
  const { db, act } = usePets();
  const pet = id ? db.pets.find(p => p.id === id) : undefined;
  const { busy, err, submit } = useSubmit();

  const [f, setF] = useState({
    name: pet?.name ?? '', species: pet?.species ?? 'Dog', breed: pet?.breed ?? '',
    sex: (pet?.sex === 'Male' || pet?.sex === 'Female' ? pet.sex : '') as Sex,
    birthday: pet?.birthday ?? '', approxAge: pet?.approxAge ?? false, adoptedOn: pet?.adoptedOn ?? '',
    weightKg: pet?.weightKg?.toString() ?? '', food: pet?.food ?? '', vet: pet?.vet ?? '',
    microchip: pet?.microchip ?? '', insurance: pet?.insurance ?? '', notes: pet?.notes ?? '', photo: pet?.photo ?? '',
  });
  const [adopted, setAdopted] = useState(!!pet?.adoptedOn);
  const [insured, setInsured] = useState(!!pet?.insured || !!pet?.insurance);
  const [desexed, setDesexed] = useState(!!pet?.desexed);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF(s => ({ ...s, [k]: v }));
  const otherSpecies = !SPECIES.includes(f.species);

  // Every photo picked here, so the local copies go once we're done (saved or not).
  const picked = useRef<string[]>([]);
  useEffect(() => () => discardLocal(picked.current), []);

  const choosePhoto = async (source: 'camera' | 'library') => {
    const uri = await pickPhoto(source, { square: true, maxEdge: 512 });
    if (!uri) return;
    picked.current.push(uri);
    set('photo', uri);
  };

  const save = () =>
    submit(async () => {
      const weight = parseFloat(f.weightKg.replace(',', '.'));
      const photo = f.photo || undefined; // a new photo uploads when the change is sent
      await act('savePet', {
        pet: {
          id: pet?.id, name: f.name, species: f.species || 'Other', breed: f.breed, sex: f.sex,
          birthday: f.birthday || undefined, approxAge: f.approxAge, adoptedOn: adopted ? f.adoptedOn || undefined : undefined,
          weightKg: Number.isFinite(weight) ? weight : undefined,
          food: f.food, vet: f.vet, microchip: f.microchip, insured, insurance: insured ? f.insurance : '', desexed, notes: f.notes,
          photo,
        },
      });
      router.back();
    });

  const remove = async () => {
    if (!pet) return;
    const ok = await confirm(`Delete ${pet.name}?`, 'All their care items, bookings and log entries go too, here and on the dashboard. This can’t be undone.', 'Delete for good', true);
    if (!ok) return;
    submit(async () => {
      await act('deletePet', { id: pet.id });
      router.dismissTo('/pets');
    });
  };

  return (
    <FormScreen
      title={pet ? `Edit ${pet.name}` : 'Add pet'}
      saveLabel={pet ? 'Save' : 'Add pet'}
      canSave={!!f.name.trim()}
      busy={busy}
      err={err}
      onSave={save}
      danger={pet ? <Button title={`Delete ${pet.name}…`} variant="danger" onPress={remove} /> : undefined}
    >
      <Card>
        <Row gap={space.lg}>
          <Avatar pet={{ name: f.name || '?', photo: f.photo }} size={80} />
          <View style={{ flex: 1, gap: space.sm }}>
            <Row>
              <Button title="Camera" icon={<Ionicons name="camera-outline" size={16} color={colors.accent} />} onPress={() => choosePhoto('camera')} style={{ flex: 1, paddingHorizontal: space.sm }} />
              <Button title="Choose" icon={<Ionicons name="images-outline" size={16} color={colors.accent} />} onPress={() => choosePhoto('library')} style={{ flex: 1, paddingHorizontal: space.sm }} />
            </Row>
            {f.photo ? <Button title="Remove photo" variant="ghost" onPress={() => set('photo', '')} style={{ minHeight: 32 }} /> : null}
          </View>
        </Row>
        <Input label="Name *" value={f.name} onChangeText={v => set('name', v)} autoFocus={!pet} />
      </Card>

      <Card>
        <Label>Species</Label>
        <Row style={{ flexWrap: 'wrap' }}>
          {SPECIES.map(s => <Chip key={s} label={s} active={f.species === s} onPress={() => set('species', s)} />)}
          <Chip label="Other…" active={otherSpecies} onPress={() => set('species', otherSpecies ? f.species : '')} />
        </Row>
        {otherSpecies ? <Input placeholder="Which species?" value={f.species} onChangeText={v => set('species', v)} /> : null}
        <Input label="Breed" value={f.breed} onChangeText={v => set('breed', v)} />
        <Label>Sex</Label>
        <Segmented<Sex> value={f.sex} onChange={v => set('sex', v)} options={[{ value: '', label: 'Unknown' }, { value: 'Male', label: 'Male' }, { value: 'Female', label: 'Female' }]} />
        <Row style={{ alignItems: 'flex-start' }}>
          <DateField label="Birthday" value={f.birthday} onChange={v => set('birthday', v)} clearable placeholder="Not set" />
          <View style={{ flex: 1 }}>
            <Input label="Weight (kg)" value={f.weightKg} onChangeText={v => set('weightKg', v.replace(/[^\d.,]/g, ''))} keyboardType="decimal-pad" />
          </View>
        </Row>
        <CheckRow label="Birthday is approximate (no birthday reminders)" checked={f.approxAge} onChange={v => set('approxAge', v)} />
      </Card>

      <Card>
        <Input label="Food" placeholder="Brand and amount per day" value={f.food} onChangeText={v => set('food', v)} />
        <Input label="Vet" value={f.vet} onChangeText={v => set('vet', v)} />
        <Input label="Microchip" value={f.microchip} onChangeText={v => set('microchip', v)} autoCapitalize="characters" />
        <CheckRow label="Desexed" checked={desexed} onChange={setDesexed} />
        <CheckRow label="Insured" checked={insured} onChange={setInsured} />
        {insured ? <Input label="Insurance provider" placeholder="Provider, policy number" value={f.insurance} onChangeText={v => set('insurance', v)} /> : null}
        <CheckRow label="Adopted" checked={adopted} onChange={setAdopted} />
        {adopted ? <DateField label="Adopted on" value={f.adoptedOn || ''} onChange={v => set('adoptedOn', v)} /> : null}
        <Input label="Notes" value={f.notes} onChangeText={v => set('notes', v)} multiline style={{ minHeight: 80, textAlignVertical: 'top', paddingTop: space.sm }} />
      </Card>
    </FormScreen>
  );
}
