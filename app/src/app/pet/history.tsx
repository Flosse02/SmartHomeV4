import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Card, Chip, Divider, Empty, Row, Screen, T } from '@/components/ui';
import { logSub, logTitle } from '@/features/pets/derive';
import { ListRow } from '@/features/pets/parts';
import { usePets } from '@/features/pets/PetsContext';
import { logTypeLabel } from '@/features/pets/types';
import { space } from '@/theme/colors';

export default function CareLog() {
  const params = useLocalSearchParams<{ petId?: string }>();
  const { db } = usePets();
  const [petId, setPetId] = useState(params.petId ?? '');
  const year = String(new Date().getFullYear());
  const entries = db.log.filter(l => !petId || l.petId === petId).sort((a, b) => b.date.localeCompare(a.date));
  const spent = entries.filter(l => l.date.startsWith(year)).reduce((s, l) => s + (l.cost ?? 0), 0);
  const name = (id: string) => db.pets.find(p => p.id === id)?.name ?? 'Unknown';

  return (
    <Screen padTop={false}>
      <Stack.Screen options={{ title: 'Care log' }} />
      {db.pets.length > 1 ? (
        <Row style={{ flexWrap: 'wrap' }}>
          <Chip label="All pets" active={!petId} onPress={() => setPetId('')} />
          {db.pets.map(p => <Chip key={p.id} label={p.name} active={petId === p.id} onPress={() => setPetId(p.id)} />)}
        </Row>
      ) : null}
      <T mono size={11} tone="secondary">Spent in {year}: ${spent.toFixed(2)}</T>
      <Card style={{ gap: 0 }}>
        {entries.length === 0 ? <Empty>Nothing logged yet.</Empty> : null}
        {entries.map((l, i) => (
          <View key={l.id}>
            {i ? <Divider /> : null}
            <ListRow
              title={`${petId ? '' : `${name(l.petId)} · `}${logTitle(l)}`}
              sub={`${logSub(l)}${l.notes ? ` · ${l.notes}` : ''}`}
              onPress={() => router.push({ pathname: '/pet/entry/[id]', params: { id: l.id } })}
              right={<T mono size={10} tone="secondary" style={{ paddingLeft: space.xs }}>{logTypeLabel(l.type)}</T>}
            />
          </View>
        ))}
      </Card>
    </Screen>
  );
}
