import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { Button, Card, Divider, Empty, Label, Row, Screen, T } from '@/components/ui';
import { logSub, logTitle } from '@/features/pets/derive';
import { Avatar, Dot, KV, ListRow, RowButton } from '@/features/pets/parts';
import { usePets } from '@/features/pets/PetsContext';
import {
  STATUS_COLOR, daysUntil, dueDateOf, formatDate, formatTime, logTypeLabel, petAge, petStatus, relativeDays, statusOf,
} from '@/features/pets/types';
import { useCareActions } from '@/features/pets/useCareActions';
import { space } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeContext';

const LOG_PREVIEW = 8;

export default function PetDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const { db } = usePets();
  const { doneItem, bookItem } = useCareActions();
  const pet = db.pets.find(p => p.id === id);

  if (!pet) {
    return (
      <Screen padTop={false}>
        <Stack.Screen options={{ title: '' }} />
        <Empty>This pet isn’t here any more.</Empty>
      </Screen>
    );
  }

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
  const filled = rows.filter((r): r is [string, string] => !!r[1]);
  const small = { minHeight: 34, paddingHorizontal: space.md };

  return (
    <Screen padTop={false}>
      <Stack.Screen
        options={{
          title: pet.name,
          headerRight: () => <Button title="Edit" onPress={() => router.push({ pathname: '/pet/edit', params: { id: pet.id } })} style={{ minHeight: 36 }} />,
        }}
      />

      <Row gap={space.lg}>
        <Avatar pet={pet} size={80} status={petStatus(pet.id, db.careItems)} />
        <View style={{ flex: 1, gap: 4 }}>
          <T size={22} weight="semibold">{pet.name}</T>
          <T mono size={12} tone="secondary">{[pet.species, pet.breed, pet.sex, age].filter(Boolean).join(' · ')}</T>
        </View>
      </Row>

      <Row>
        <Button title="Log entry" variant="primary" icon={<Ionicons name="add" size={16} color="#fff" />} onPress={() => router.push({ pathname: '/pet/log', params: { petId: pet.id } })} style={{ flex: 1 }} />
        <Button title="Schedule" icon={<Ionicons name="calendar-outline" size={16} color={colors.accent} />} onPress={() => router.push({ pathname: '/pet/schedule', params: { petId: pet.id } })} style={{ flex: 1 }} />
      </Row>

      {filled.length || pet.notes ? (
        <Card>
          <Label>Overview</Label>
          {filled.length ? <View style={{ gap: 8 }}>{filled.map(([k, v]) => <KV key={k} k={k} v={v} />)}</View> : null}
          {pet.notes ? (
            <View style={{ gap: 4 }}>
              <Label>Notes</Label>
              <T size={14} tone="secondary">{pet.notes}</T>
            </View>
          ) : null}
        </Card>
      ) : null}

      <Card style={{ gap: 0 }}>
        <Row style={{ justifyContent: 'space-between', paddingBottom: space.sm }}>
          <Label>Care</Label>
          <Button title="+ Add item" onPress={() => router.push({ pathname: '/pet/care', params: { petId: pet.id } })} style={small} />
        </Row>
        {items.length === 0 ? <Empty>No care items yet.</Empty> : null}
        {items.map(({ item, due, days }, i) => {
          const status = days == null ? 'ok' : statusOf(days);
          const hasBooking = booked.some(b => b.careItemId === item.id);
          return (
            <View key={item.id}>
              {i ? <Divider /> : null}
              <ListRow
                left={<Dot color={colors[STATUS_COLOR[status]]} />}
                title={item.label}
                sub={
                  <>
                    {days != null ? <T mono size={11} tone={STATUS_COLOR[status]}>{relativeDays(days)} · </T> : null}
                    {item.intervalDays ? `every ${item.intervalDays} days` : 'one-off'}
                    {item.lastDone ? ` · last ${formatDate(item.lastDone)}` : ''}
                    {due ? ` · due ${formatDate(due)}` : ''}
                    {hasBooking ? ' · booked' : ''}
                  </>
                }
                onPress={() => router.push({ pathname: '/pet/care', params: { petId: pet.id, itemId: item.id } })}
                right={
                  <Row gap={space.xs}>
                    {!item.atHome && !hasBooking ? <RowButton title="Book" onPress={() => bookItem(item)} /> : null}
                    <RowButton title="Done" onPress={() => doneItem(item)} />
                  </Row>
                }
              />
            </View>
          );
        })}
      </Card>

      {booked.length ? (
        <Card style={{ gap: 0 }}>
          <Label style={{ paddingBottom: space.sm }}>Booked</Label>
          {booked.map((a, i) => (
            <View key={a.id}>
              {i ? <Divider /> : null}
              <ListRow
                title={logTypeLabel(a.type)}
                sub={[formatDate(a.date, true), a.time && formatTime(a.time), a.provider].filter(Boolean).join(' · ')}
                onPress={() => router.push({ pathname: '/pet/schedule', params: { appointmentId: a.id } })}
                right={<Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />}
              />
            </View>
          ))}
        </Card>
      ) : null}

      <Card style={{ gap: 0 }}>
        <Label style={{ paddingBottom: space.sm }}>Care log</Label>
        {log.length === 0 ? <Empty>Nothing logged yet.</Empty> : null}
        {log.slice(0, LOG_PREVIEW).map((l, i) => (
          <View key={l.id}>
            {i ? <Divider /> : null}
            <ListRow
              title={logTitle(l)}
              sub={logSub(l)}
              onPress={() => router.push({ pathname: '/pet/entry/[id]', params: { id: l.id } })}
              right={<T mono size={10} tone="secondary">{logTypeLabel(l.type)}</T>}
            />
          </View>
        ))}
        {log.length > LOG_PREVIEW ? (
          <Button title={`All ${log.length} entries`} variant="ghost" onPress={() => router.push({ pathname: '/pet/history', params: { petId: pet.id } })} style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} />
        ) : null}
      </Card>
    </Screen>
  );
}
