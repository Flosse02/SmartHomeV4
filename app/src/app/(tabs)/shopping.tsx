import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, TextInput, View } from 'react-native';
import { confirm } from '@/components/alert';
import { Sheet } from '@/components/Sheet';
import { TabHeader } from '@/components/TabHeader';
import { Button, Checkbox, Divider, Empty, IconButton, Input, Label, Row, SearchBar, Segmented, T } from '@/components/ui';
import { useNotes } from '@/features/notes/NotesContext';
import { NotesView } from '@/features/notes/NotesView';
import { useTodos } from '@/features/todos/TodosContext';
import { TodosView } from '@/features/todos/TodosView';
import { todoStatus, toISO } from '@/features/todos/todos';
import { formatAmount, formatFraction, parseAmountInput } from '@/features/recipes/ingredients';
import { parseIngredient } from '@/features/recipes/importer';
import { useShopping } from '@/features/shopping/ShoppingContext';
import { MANUAL_SOURCE, ShoppingItem } from '@/features/shopping/shoppingList';
import { space } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeContext';

type ListView = 'shopping' | 'todos' | 'notes';

/** The Lists tab: the shopping list, household to-dos, and the kitchen screen's sticky notes. */
export default function ListsScreen() {
  const { add, view: viewParam } = useLocalSearchParams<{ add?: string; view?: string }>();
  const [view, setView] = useState<ListView>(viewParam === 'todos' ? 'todos' : 'shopping');
  // The widget's links (smarthome://shopping[?add=…]) always mean the shopping list;
  // a to-do reminder opens /shopping?view=todos.
  const [seen, setSeen] = useState(`${add}|${viewParam}`);
  if (`${add}|${viewParam}` !== seen) {
    setSeen(`${add}|${viewParam}`);
    if (add) setView('shopping');
    else if (viewParam === 'todos') setView('todos');
  }
  const switcher = (
    <Segmented<ListView>
      value={view}
      onChange={setView}
      options={[{ value: 'shopping', label: 'Shopping' }, { value: 'todos', label: 'To-dos' }, { value: 'notes', label: 'Notes' }]}
    />
  );
  if (view === 'notes') return <NotesTab switcher={switcher} />;
  if (view === 'todos') return <TodosTab switcher={switcher} />;
  return <ShoppingScreen switcher={switcher} add={add} />;
}

function TodosTab({ switcher }: { switcher: React.ReactNode }) {
  const { db, me } = useTodos();
  const today = toISO(new Date());
  const mine = db.todos.filter(t => !t.done && (!me || !t.assignee || t.assignee === me));
  const late = mine.filter(t => todoStatus(t, today) === 'overdue').length;
  const now = mine.filter(t => todoStatus(t, today) === 'today').length;
  const sub = !mine.length ? 'Nothing to do' : [now && `${now} today`, late && `${late} overdue`].filter(Boolean).join(' · ') || `${mine.length} to do`;
  return (
    <TodosView
      header={
        <View style={{ gap: space.md }}>
          <TabHeader eyebrow="Lists" title="To-dos" sub={sub} />
          {switcher}
        </View>
      }
    />
  );
}

function NotesTab({ switcher }: { switcher: React.ReactNode }) {
  const { notes } = useNotes();
  return (
    <NotesView
      header={
        <View style={{ gap: space.md }}>
          <TabHeader eyebrow="Lists" title="Notes" sub={notes.length ? `${notes.length} note${notes.length === 1 ? '' : 's'}` : 'No notes yet'} />
          {switcher}
        </View>
      }
    />
  );
}

function ShoppingScreen({ switcher, add }: { switcher: React.ReactNode; add?: string }) {
  const { colors } = useTheme();
  const { items, remaining, loading, addItem, toggleChecked, removeItem, updateItem, clearChecked, clearAll, refresh } = useShopping();
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<ShoppingItem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  // The widget's + opens smarthome://shopping?add=<time>: put the cursor in the box.
  useEffect(() => {
    if (!add) return;
    const t = setTimeout(() => inputRef.current?.focus(), 350); // after the tab transition
    return () => clearTimeout(t);
  }, [add]);

  // Unticked first, ticked at the bottom; otherwise keep list order.
  // The box doubles as search: whatever's typed filters the list.
  const sorted = useMemo(() => {
    const q = text.trim().toLowerCase();
    const list = q ? items.filter(i => i.name.toLowerCase().includes(q) || q.includes(i.name.toLowerCase())) : items;
    return [...list].sort((a, b) => Number(a.checked) - Number(b.checked));
  }, [items, text]);
  const tickedCount = items.length - remaining;

  // "2 tins tomatoes" → amount 2, unit tin, name tomatoes. Same parser as the importer.
  const quickAdd = async () => {
    const t = text.trim();
    if (!t) {
      inputRef.current?.focus(); // + with nothing typed: start typing
      return;
    }
    const parsed = parseIngredient(t);
    await addItem({ name: parsed.name || t, amount: parsed.amount, unit: parsed.unit });
    setText('');
    inputRef.current?.focus();
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await refresh().finally(() => setRefreshing(false));
  };

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      <TabHeader eyebrow="Lists" title="Shopping" sub={items.length ? `${remaining} to get${tickedCount ? ` · ${tickedCount} in the basket` : ''}` : 'List is empty'} />
      {switcher}
      <SearchBar
        ref={inputRef}
        value={text}
        onChangeText={setText}
        onSubmitEditing={quickAdd}
        placeholder="Search or add, e.g. 2 tins tomatoes"
        accessibilityLabel="Search the list, or type a new item"
        returnKeyType="done"
        submitBehavior="submit"
        addLabel={text.trim() ? `Add ${text.trim()}` : 'Add item'}
        onAdd={quickAdd}
      />
      {items.length ? (
        <Row style={{ justifyContent: 'space-between' }}>
          <Button title={`Clear ticked${tickedCount ? ` (${tickedCount})` : ''}`} variant="ghost" disabled={!tickedCount} onPress={clearChecked} style={{ paddingHorizontal: 0 }} />
          <Button
            title="Clear all"
            variant="ghost"
            onPress={async () => {
              if (await confirm('Clear shopping list?', 'Everything will be removed, here and on the dashboard.', 'Clear all', true)) clearAll();
            }}
            style={{ paddingHorizontal: 0 }}
          />
        </Row>
      ) : null}
    </View>
  );

  return (
    <>
      <FlatList
        style={{ flex: 1, backgroundColor: colors.bgBase }}
        contentContainerStyle={{ padding: space.lg, paddingTop: space.md, paddingBottom: space.xl * 2 }}
        data={sorted}
        keyExtractor={i => i.id}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        ItemSeparatorComponent={Divider}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} colors={[colors.accent]} />}
        ListEmptyComponent={loading ? undefined : <Empty>{text.trim() ? `“${text.trim()}” isn’t on the list. Tap + to add it.` : 'The list is empty. Type above, or add ingredients from a recipe.'}</Empty>}
        renderItem={({ item, index }) => {
          const firstTicked = item.checked && (index === 0 || !sorted[index - 1].checked);
          return (
            <View>
              {firstTicked ? <Label style={{ paddingTop: space.lg, paddingBottom: space.sm }}>In the basket</Label> : null}
              <Row gap={space.md} style={{ minHeight: 52 }}>
                <Pressable
                  onPress={() => toggleChecked(item.id)}
                  onLongPress={() => setEditing(item)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: item.checked }}
                  accessibilityHint="Long press to edit"
                  style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm }}
                >
                  <Checkbox checked={item.checked} />
                  <View style={{ flex: 1, opacity: item.checked ? 0.45 : 1 }}>
                    <T size={15} style={{ textDecorationLine: item.checked ? 'line-through' : 'none' }}>
                      {formatAmount(item.amount, item.unit) ? (
                        <T mono size={14} tone="accent">{formatAmount(item.amount, item.unit)} </T>
                      ) : null}
                      {item.name}
                    </T>
                    {item.recipeTitles.length && !(item.recipeTitles.length === 1 && item.recipeTitles[0] === MANUAL_SOURCE) ? (
                      <T mono size={10} tone="secondary" numberOfLines={1} style={{ marginTop: 2 }}>
                        {item.recipeTitles.join(' · ')}
                      </T>
                    ) : null}
                  </View>
                </Pressable>
                <IconButton label={`Remove ${item.name}`} onPress={() => removeItem(item.id)} icon={<Ionicons name="close" size={18} color={colors.textTertiary} />} />
              </Row>
            </View>
          );
        }}
      />
      {editing ? (
        <EditItemSheet
          key={editing.id}
          item={editing}
          onClose={() => setEditing(null)}
          onSave={patch => updateItem(editing.id, patch)}
        />
      ) : null}
    </>
  );
}

function EditItemSheet({ item, onClose, onSave }: {
  item: ShoppingItem;
  onClose: () => void;
  onSave: (patch: Partial<Pick<ShoppingItem, 'name' | 'amount' | 'unit'>>) => void;
}) {
  const [name, setName] = useState(item.name);
  const [amount, setAmount] = useState(item.amount != null ? formatFraction(item.amount) : '');
  const [unit, setUnit] = useState(item.unit ?? '');
  return (
    <Sheet
      visible
      onClose={onClose}
      title="Edit item"
      footer={
        <Button
          title="Save"
          variant="primary"
          disabled={!name.trim()}
          onPress={() => {
            onSave({ name: name.trim(), amount: parseAmountInput(amount), unit: unit.trim() || null });
            onClose();
          }}
        />
      }
    >
      <Input label="Item" value={name} onChangeText={setName} autoFocus />
      <Row>
        <View style={{ flex: 1 }}><Input label="Amount" value={amount} onChangeText={setAmount} keyboardType="numbers-and-punctuation" /></View>
        <View style={{ flex: 1 }}><Input label="Unit" value={unit} onChangeText={setUnit} autoCapitalize="none" /></View>
      </Row>
      {item.recipeTitles.length ? <T mono size={11} tone="secondary">From: {item.recipeTitles.join(', ')}</T> : null}
    </Sheet>
  );
}
