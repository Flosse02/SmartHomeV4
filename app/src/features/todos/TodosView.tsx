// The To-dos part of the Lists tab: household to-dos and repeating chores, shared with
// the kitchen screen's Notes tab. Who's in the house is set up here too ("People").
import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { confirm } from '@/components/alert';
import { Sheet } from '@/components/Sheet';
import { Button, Checkbox, Chip, Divider, Empty, IconButton, Input, Label, Row, SearchBar, T } from '@/components/ui';
import { DateField } from '@/features/pets/parts';
import { useSocket } from '@/net/SocketContext';
import { space } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeContext';
import { useTodos } from './TodosContext';
import { addDays, dueLabel, repeatLabel, REPEATS, sortTodos, todoStatus, toISO, type Todo } from './todos';

const errorText = (msg: string) => {
  try {
    return JSON.parse(msg).error ?? msg;
  } catch {
    return msg;
  }
};

function TodoRow({ t, today, onEdit }: { t: Todo; today: string; onEdit: () => void }) {
  const { colors } = useTheme();
  const { run, me } = useTodos();
  const status = todoStatus(t, today);
  const metaColor = status === 'overdue' ? colors.error : status === 'today' ? colors.accent : colors.textSecondary;
  const meta = [
    t.done ? (t.doneBy ? `Done by ${t.doneBy}` : 'Done') : dueLabel(t, today),
    !t.done && t.assignee,
    t.repeat !== 'none' && repeatLabel(t.repeat),
  ].filter(Boolean).join(' · ');
  return (
    <Row gap={space.md} style={{ minHeight: 52 }}>
      <Pressable
        onPress={() => run(t.done ? { action: 'reopen', id: t.id } : { action: 'complete', id: t.id, by: me })}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: t.done }}
        accessibilityLabel={t.title}
        hitSlop={8}
        style={{ paddingVertical: space.sm }}
      >
        <Checkbox checked={t.done} />
      </Pressable>
      <Pressable onPress={onEdit} accessibilityRole="button" accessibilityHint="Edit" style={{ flex: 1, paddingVertical: space.sm, opacity: t.done ? 0.45 : 1 }}>
        <T size={15} style={{ textDecorationLine: t.done ? 'line-through' : 'none' }}>{t.title}</T>
        <T mono size={11} style={{ color: metaColor, marginTop: 2 }}>{meta}</T>
      </Pressable>
    </Row>
  );
}

function EditSheet({ todo, onClose }: { todo: Todo; onClose: () => void }) {
  const { db, run } = useTodos();
  const [t, setT] = useState(todo);
  const set = (patch: Partial<Todo>) => setT(prev => ({ ...prev, ...patch }));
  const today = toISO(new Date());
  const tomorrow = addDays(today, 1);
  const isNew = !db.todos.some(x => x.id === todo.id);
  return (
    <Sheet
      visible
      onClose={onClose}
      title={isNew ? 'New to-do' : 'Edit to-do'}
      footer={
        <Row gap={space.md}>
          {!isNew ? (
            <Button
              title="Delete"
              variant="danger"
              onPress={async () => {
                if (await confirm('Delete this to-do?', t.title, 'Delete', true)) {
                  run({ action: 'delete', id: t.id });
                  onClose();
                }
              }}
            />
          ) : null}
          <Button
            title="Save"
            variant="primary"
            style={{ flex: 1 }}
            disabled={!t.title.trim()}
            onPress={() => {
              run({ action: 'save', todo: { ...t, title: t.title.trim() } });
              onClose();
            }}
          />
        </Row>
      }
    >
      <Input label="To-do" value={t.title} onChangeText={title => set({ title })} autoFocus={isNew} />
      {db.people.length ? (
        <>
          <Label>Who</Label>
          <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
            <Chip label="Anyone" active={!t.assignee} onPress={() => set({ assignee: '' })} />
            {db.people.map(p => <Chip key={p} label={p} active={t.assignee === p} onPress={() => set({ assignee: p })} />)}
          </Row>
        </>
      ) : null}
      <Label>When</Label>
      <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
        <Chip label="Whenever" active={!t.due} onPress={() => set({ due: null })} />
        <Chip label="Today" active={t.due === today} onPress={() => set({ due: today })} />
        <Chip label="Tomorrow" active={t.due === tomorrow} onPress={() => set({ due: tomorrow })} />
      </Row>
      <DateField value={t.due ?? ''} onChange={v => set({ due: v || null })} clearable placeholder="Pick a date" />
      <Label>Repeat</Label>
      <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
        {REPEATS.map(r => (
          <Chip key={r.value} label={r.label} active={t.repeat === r.value} onPress={() => set({ repeat: r.value, due: r.value !== 'none' && !t.due ? today : t.due })} />
        ))}
      </Row>
      {t.repeat !== 'none' ? <T size={12} tone="secondary">Ticking it off moves it to the next {repeatLabel(t.repeat).toLowerCase()} date.</T> : null}
    </Sheet>
  );
}

function PeopleSheet({ onClose }: { onClose: () => void }) {
  const { colors } = useTheme();
  const { db, run, me, setMe } = useTodos();
  const [name, setName] = useState('');
  const add = () => {
    const n = name.trim();
    if (!n || db.people.some(p => p.toLowerCase() === n.toLowerCase())) return;
    run({ action: 'setPeople', people: [...db.people, n] });
    setName('');
  };
  return (
    <Sheet visible onClose={onClose} title="People" footer={<Button title="Done" variant="primary" onPress={onClose} />}>
      <T size={13} tone="secondary">Who chores can be given to. Shared with the kitchen screen.</T>
      {db.people.map(p => (
        <Row key={p} gap={space.sm} style={{ justifyContent: 'space-between' }}>
          <T size={15} style={{ flex: 1 }}>{p}</T>
          <Chip label={me === p ? 'This is me' : 'Me?'} active={me === p} onPress={() => setMe(me === p ? '' : p)} />
          <IconButton
            label={`Remove ${p}`}
            onPress={async () => {
              if (await confirm(`Remove ${p}?`, 'Their chores become anyone’s.', 'Remove', true)) run({ action: 'setPeople', people: db.people.filter(x => x !== p) });
            }}
            icon={<Ionicons name="close" size={18} color={colors.textTertiary} />}
          />
        </Row>
      ))}
      <Row gap={space.sm}>
        <View style={{ flex: 1 }}>
          <Input value={name} onChangeText={setName} placeholder="Add a name" onSubmitEditing={add} returnKeyType="done" />
        </View>
        <Button title="Add" onPress={add} disabled={!name.trim()} />
      </Row>
      <T size={12} tone="secondary">“This is me” is just for this phone: it filters the list and picks which to-dos remind you.</T>
    </Sheet>
  );
}

export function TodosView({ header }: { header: React.ReactNode }) {
  const { colors } = useTheme();
  const { db, me, pending, rejected, clearRejected, run, newTodo, refresh } = useTodos();
  const { status } = useSocket();
  const [filter, setFilter] = useState<string | null | undefined>(undefined); // undefined = default (me, else everyone)
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<Todo | null>(null);
  const [people, setPeople] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const today = toISO(new Date());
  const who = filter === undefined ? (me || null) : filter;

  const shown = useMemo(() => {
    const q = text.trim().toLowerCase();
    return sortTodos(db.todos.filter(t => (who === null || !t.assignee || t.assignee === who) && (!q || t.title.toLowerCase().includes(q))));
  }, [db.todos, who, text]);
  const open = shown.filter(t => !t.done);
  const done = shown.filter(t => t.done);

  const quickAdd = () => {
    const title = text.trim();
    if (!title) return setEditing(newTodo('', who ?? ''));
    run({ action: 'save', todo: newTodo(title, who ?? '') });
    setText('');
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bgBase }}
      contentContainerStyle={{ padding: space.lg, paddingTop: space.md, paddingBottom: space.xl * 2, gap: space.md }}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => { setRefreshing(true); await refresh().finally(() => setRefreshing(false)); }}
          tintColor={colors.accent}
          colors={[colors.accent]}
        />
      }
    >
      {header}
      <SearchBar
        value={text}
        onChangeText={setText}
        onSubmitEditing={quickAdd}
        placeholder={who ? `Search or add for ${who}` : 'Search or add a to-do'}
        accessibilityLabel="Search the to-dos, or type a new one"
        returnKeyType="done"
        submitBehavior="submit"
        addLabel={text.trim() ? `Add ${text.trim()}` : 'New to-do'}
        onAdd={quickAdd}
      />
      <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
        <Chip label="Everyone" active={who === null} onPress={() => setFilter(null)} />
        {db.people.map(p => <Chip key={p} label={p === me ? `${p} (me)` : p} active={who === p} onPress={() => setFilter(p)} />)}
        <Chip label={db.people.length ? 'People…' : 'Add people…'} onPress={() => setPeople(true)} icon={<Ionicons name="people-outline" size={13} color={colors.textSecondary} />} />
      </Row>
      {pending ? (
        <T mono size={11} tone="secondary">
          {pending} change{pending === 1 ? '' : 's'} saved on this phone{status === 'online' ? ', syncing…' : ', sync when the dashboard is reachable.'}
        </T>
      ) : null}
      {rejected ? (
        <Pressable onPress={clearRejected}>
          <T size={12} style={{ color: colors.error }}>Not saved: {errorText(rejected)} (tap to hide)</T>
        </Pressable>
      ) : null}

      {open.length === 0 ? (
        <Empty>{text.trim() ? `Nothing matches. Tap + to add “${text.trim()}”.` : who ? `Nothing for ${who}.` : 'Nothing to do. Add chores here or on the kitchen screen’s Notes tab.'}</Empty>
      ) : (
        <View>
          {open.map((t, i) => (
            <View key={t.id}>
              {i ? <Divider /> : null}
              <TodoRow t={t} today={today} onEdit={() => setEditing(t)} />
            </View>
          ))}
        </View>
      )}

      {done.length ? (
        <View>
          <Row style={{ justifyContent: 'space-between', paddingTop: space.md }}>
            <Label>Done</Label>
            <Button title="Clear done" variant="ghost" onPress={() => run({ action: 'clearDone' })} style={{ paddingHorizontal: 0 }} />
          </Row>
          {done.map((t, i) => (
            <View key={t.id}>
              {i ? <Divider /> : null}
              <TodoRow t={t} today={today} onEdit={() => setEditing(t)} />
            </View>
          ))}
        </View>
      ) : null}

      {editing ? <EditSheet key={editing.id} todo={editing} onClose={() => setEditing(null)} /> : null}
      {people ? <PeopleSheet onClose={() => setPeople(false)} /> : null}
    </ScrollView>
  );
}
