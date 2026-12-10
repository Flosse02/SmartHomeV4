import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { TabHeader } from '@/components/TabHeader';
import { Button, Card, Divider, Empty, IconButton, Label, Row, Screen, SearchBar, Segmented, T } from '@/components/ui';
import { derive, logSub, logTitle } from '@/features/pets/derive';
import { Avatar, Dot, ListRow, RowButton } from '@/features/pets/parts';
import { usePets } from '@/features/pets/PetsContext';
import {
  STATUS_COLOR, daysUntil, formatDate, formatTime, logTypeLabel, parseISO, petAge, petStatus, relativeDays, statusOf,
  type Appointment, type CareItem, type Pet,
} from '@/features/pets/types';
import { useCareActions } from '@/features/pets/useCareActions';
import { radius, space } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeContext';

type View3 = 'pets' | 'todo' | 'log';

/** One line in the To do timeline: a booking, a care item that's due, or a birthday. */
type Agenda =
  | { kind: 'booking'; key: string; days: number; sort: string; pet: Pet; a: Appointment }
  | { kind: 'care'; key: string; days: number; sort: string; pet: Pet; item: CareItem; due: string }
  | { kind: 'birthday'; key: string; days: number; sort: string; pet: Pet; turns: number; date: string };

const GROUPS: { label: string; test: (days: number) => boolean }[] = [
  { label: 'Overdue', test: d => d < 0 },
  { label: 'Next 7 days', test: d => d >= 0 && d <= 7 },
  { label: 'Later', test: d => d > 7 },
];

export default function PetsScreen() {
  const { colors } = useTheme();
  const { db, loading, stale, pending, failures, dismissFailures, refresh } = usePets();
  const { doneItem, bookItem, doneAppt, removeAppt } = useCareActions();
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const d = derive(db);

  const onRefresh = async () => {
    setRefreshing(true);
    await refresh().finally(() => setRefreshing(false));
  };

  // Search: a pet matches on name/species/breed; a row also matches on its own text,
  // so "worming" finds that to-do whichever pet it's for.
  const q = query.trim().toLowerCase();
  const hit = (t?: string) => !q || (!!t && t.toLowerCase().includes(q));
  const petHit = (p?: Pet) => !!p && (hit(p.name) || hit(p.species) || hit(p.breed));

  // ── To do: bookings + due care + birthdays, one timeline ──
  const bookedItemIds = new Set(db.appointments.map(a => a.careItemId).filter(Boolean));
  const agenda: Agenda[] = [
    ...d.booked.map(({ a, pet }): Agenda => ({ kind: 'booking', key: `b${a.id}`, days: daysUntil(a.date), sort: `${a.date} ${a.time ?? ''}`, pet, a })),
    // A care item that's already booked is covered by its booking row.
    ...d.todos.filter(t => !bookedItemIds.has(t.item.id)).map(({ item, pet, due, days }): Agenda => ({ kind: 'care', key: `c${item.id}`, days, sort: due, pet, item, due })),
    ...d.birthdays.map(({ pet, date, turns, days }): Agenda => ({ kind: 'birthday', key: `y${pet.id}`, days, sort: date, pet, turns, date })),
  ]
    .filter(x =>
      petHit(x.pet) ||
      (x.kind === 'booking' && (hit(logTypeLabel(x.a.type)) || hit(x.a.provider))) ||
      (x.kind === 'care' && hit(x.item.label)))
    .sort((x, y) => x.days - y.days || x.sort.localeCompare(y.sort));
  const overdue = agenda.filter(x => x.days < 0 && x.kind !== 'birthday').length;
  const soon = agenda.filter(x => x.days >= 0 && x.days <= 7 && x.kind !== 'birthday').length;

  const pets = db.pets.filter(p => petHit(p) || db.careItems.some(c => c.petId === p.id && hit(c.label)));
  const log = d.logSorted.filter(l => petHit(d.petById.get(l.petId)) || hit(logTitle(l)) || hit(l.provider) || hit(l.notes));

  // Open on To do when something needs doing, otherwise on the pets.
  const [view, setView] = useState<View3>(() => (overdue ? 'todo' : 'pets'));

  const todoLabel = overdue ? `To do · ${overdue}!` : soon ? `To do · ${soon}` : 'To do';
  const allOverdue = d.dueItems.filter(t => t.days < 0).length;

  return (
    <Screen refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} colors={[colors.accent]} />}>
      <TabHeader
        eyebrow="Animals"
        title="Pets"
        sub={db.pets.length ? `${db.pets.length} pet${db.pets.length === 1 ? '' : 's'}${allOverdue ? ` · ${allOverdue} overdue` : ''}` : 'No pets yet'}
      />
      <SearchBar
        value={query}
        onChangeText={setQuery}
        placeholder="Search pets, care or visits"
        accessibilityLabel="Search pets"
        addLabel="Add pet"
        onAdd={() => router.push('/pet/edit')}
      />
      {stale && db.pets.length ? <T mono size={11} tone="warning">Showing saved data, the dashboard isn’t reachable.</T> : null}
      {pending ? (
        <T mono size={11} tone="secondary">
          {pending} change{pending === 1 ? '' : 's'} saved on this phone, sync{pending === 1 ? 's' : ''} when the dashboard is reachable.
        </T>
      ) : null}
      {failures.length ? (
        <Card style={{ borderColor: colors.error }}>
          <T size={14} weight="medium">Couldn’t sync {failures.length === 1 ? 'a change' : `${failures.length} changes`}</T>
          {failures.map(f => (
            <T key={f.opId} size={13} tone="secondary">{f.label}: {f.error}</T>
          ))}
          <Button title="OK" onPress={dismissFailures} />
        </Card>
      ) : null}

      {!loading && db.pets.length === 0 ? (
        <Card>
          <T size={15} weight="medium">No pets yet</T>
          <T size={13} tone="secondary">{stale ? 'Can’t reach the dashboard, so any pets saved there aren’t shown yet. Pull down to retry.' : 'Add your first pet to track care, bookings and vet visits.'}</T>
          <Button title="Add pet" variant="primary" onPress={() => router.push('/pet/edit')} />
        </Card>
      ) : (
        <Segmented<View3>
          value={view}
          onChange={setView}
          options={[
            { value: 'pets', label: 'Pets' },
            { value: 'todo', label: todoLabel },
            { value: 'log', label: 'Log' },
          ]}
        />
      )}

      {/* ── Pets ── */}
      {view === 'pets' && db.pets.length ? (
        pets.length ? (
          pets.map(pet => {
            const next = d.nextLine(pet);
            const tone = next.status ? STATUS_COLOR[next.status] : next.tone ?? 'primary';
            return (
              <Card key={pet.id} onPress={() => router.push({ pathname: '/pet/[id]', params: { id: pet.id } })} style={{ paddingVertical: space.md }}>
                <Row gap={space.md}>
                  <Avatar pet={pet} size={48} status={petStatus(pet.id, db.careItems)} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <T size={16} weight="semibold" numberOfLines={1}>{pet.name}</T>
                    <T mono size={11} tone="secondary" numberOfLines={1}>{[pet.species, pet.breed, petAge(pet)].filter(Boolean).join(' · ')}</T>
                    <T mono size={11} tone={tone} numberOfLines={1}>{next.text}</T>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
                </Row>
              </Card>
            );
          })
        ) : <Empty>No pets match “{query.trim()}”.</Empty>
      ) : null}

      {/* ── To do ── */}
      {view === 'todo' && db.pets.length ? (
        <>
          {agenda.length === 0 ? <Empty>{q ? `Nothing to do matches “${query.trim()}”.` : 'Nothing booked or due. All caught up.'}</Empty> : null}
          {GROUPS.map(g => {
            const rows = agenda.filter(x => g.test(x.days));
            if (!rows.length) return null;
            return (
              <Card key={g.label} style={{ gap: 0 }}>
                <Label tone={g.label === 'Overdue' ? 'error' : 'secondary'} style={{ paddingBottom: space.xs }}>{g.label}</Label>
                {rows.map((x, i) => (
                  <View key={x.key}>
                    {i ? <Divider /> : null}
                    <AgendaRow x={x} onDoneAppt={doneAppt} onRemoveAppt={removeAppt} onDoneItem={doneItem} onBookItem={bookItem} />
                  </View>
                ))}
              </Card>
            );
          })}
          <Button
            title="Schedule a visit"
            icon={<Ionicons name="calendar-outline" size={16} color={colors.accent} />}
            onPress={() => router.push('/pet/schedule')}
          />
        </>
      ) : null}

      {/* ── Log ── */}
      {view === 'log' && db.pets.length ? (
        log.length ? (
          <Card style={{ gap: 0 }}>
            {log.slice(0, 50).map((l, i) => (
              <View key={l.id}>
                {i ? <Divider /> : null}
                <ListRow
                  title={`${d.petById.get(l.petId)?.name ?? 'Unknown'} · ${logTitle(l)}`}
                  sub={logSub(l)}
                  onPress={() => router.push({ pathname: '/pet/entry/[id]', params: { id: l.id } })}
                  right={<T mono size={10} tone="secondary">{logTypeLabel(l.type)}</T>}
                />
              </View>
            ))}
            {log.length > 50 ? (
              <Button title={`All ${log.length} entries`} variant="ghost" onPress={() => router.push('/pet/history')} style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} />
            ) : null}
          </Card>
        ) : <Empty>{q ? `No visits match “${query.trim()}”.` : 'Nothing logged yet. Use “Done” on a to-do, or + Log on a pet’s page.'}</Empty>
      ) : null}
    </Screen>
  );
}

function AgendaRow({ x, onDoneAppt, onRemoveAppt, onDoneItem, onBookItem }: {
  x: Agenda;
  onDoneAppt: (a: Appointment) => void;
  onRemoveAppt: (a: Appointment, pet: Pet) => void;
  onDoneItem: (i: CareItem) => void;
  onBookItem: (i: CareItem) => void;
}) {
  const { colors } = useTheme();

  if (x.kind === 'booking') {
    const { a, pet } = x;
    const date = parseISO(a.date);
    return (
      <ListRow
        left={
          <View style={[styles.datebox, { borderColor: x.days < 0 ? colors.error : colors.borderDefault }]}>
            <T mono size={9} tone="secondary">{date.toLocaleDateString(undefined, { weekday: 'short' })}</T>
            <T mono size={15} weight="medium">{date.getDate()}</T>
            <T mono size={9} tone="secondary">{date.toLocaleDateString(undefined, { month: 'short' })}</T>
          </View>
        }
        title={`${pet.name} · ${logTypeLabel(a.type)}`}
        sub={
          <>
            <T mono size={11} tone={x.days < 0 ? 'error' : 'accent'}>{x.days < 0 ? 'not logged yet' : `booked, ${relativeDays(x.days)}`}</T>
            {[a.time && formatTime(a.time), a.provider].filter(Boolean).map(s => ` · ${s}`).join('')}
          </>
        }
        onPress={() => router.push({ pathname: '/pet/schedule', params: { appointmentId: a.id } })}
        right={
          <Row gap={0}>
            <RowButton title="Done" onPress={() => onDoneAppt(a)} />
            <IconButton label={`Remove booking for ${pet.name}`} onPress={() => onRemoveAppt(a, pet)} icon={<Ionicons name="close" size={18} color={colors.textTertiary} />} />
          </Row>
        }
      />
    );
  }

  if (x.kind === 'care') {
    const { item, pet, due } = x;
    const status = statusOf(x.days);
    return (
      <ListRow
        left={<View style={styles.dotbox}><Dot color={colors[STATUS_COLOR[status]]} /></View>}
        title={`${pet.name} · ${item.label}`}
        sub={
          <>
            <T mono size={11} tone={STATUS_COLOR[status]}>{relativeDays(x.days)}</T>
            {` · due ${formatDate(due)}`}
          </>
        }
        onPress={() => router.push({ pathname: '/pet/care', params: { petId: pet.id, itemId: item.id } })}
        right={
          <Row gap={space.xs}>
            {!item.atHome ? <RowButton title="Book" onPress={() => onBookItem(item)} /> : null}
            <RowButton title="Done" onPress={() => onDoneItem(item)} />
          </Row>
        }
      />
    );
  }

  return (
    <ListRow
      left={<View style={styles.dotbox}><Ionicons name="gift-outline" size={16} color={colors.accent} /></View>}
      title={`${x.pet.name} turns ${x.turns}`}
      sub={<T mono size={11} tone="accent">{`birthday, ${relativeDays(x.days)} · ${formatDate(x.date)}`}</T>}
      onPress={() => router.push({ pathname: '/pet/[id]', params: { id: x.pet.id } })}
    />
  );
}

const styles = StyleSheet.create({
  datebox: { width: 46, paddingVertical: 4, borderWidth: 1, borderRadius: radius.control, alignItems: 'center' },
  // Same width as the date box so every row's text starts in the same place.
  dotbox: { width: 46, alignItems: 'center' },
});
