// Edit one sticky note: title, text or checklist, colour. Saves as you type
// (shortly after you stop, and straight away when you leave) and shows on the
// kitchen screen's Notes tab.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { confirm } from '@/components/alert';
import { Button, Checkbox, Empty, Row, Segmented, T } from '@/components/ui';
import { useNotes } from '@/features/notes/NotesContext';
import { NOTE_COLORS, newId, type NoteColor } from '@/features/notes/types';
import { radius, space } from '@/theme/colors';

export default function NoteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { notes, update, commit, remove } = useNotes();
  const [newItem, setNewItem] = useState('');
  const note = notes.find(n => n.id === id);

  useEffect(() => () => commit(id), [commit, id]);

  if (!note) return <Empty>This note was deleted.</Empty>;
  const c = NOTE_COLORS[note.color] ?? NOTE_COLORS.yellow;
  const setItems = (items: typeof note.items) => update(note.id, { items });

  const addItem = () => {
    const text = newItem.trim();
    if (!text) return;
    setItems([...note.items, { id: newId(), text, checked: false }]);
    setNewItem('');
  };

  const del = async () => {
    if (!(await confirm('Delete note?', 'It goes from the kitchen screen too.', 'Delete', true))) return;
    remove(note.id);
    router.back();
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen
        options={{
          title: '',
          headerStyle: { backgroundColor: c.header },
          headerTintColor: c.text,
          headerRight: () => (
            <Pressable onPress={del} accessibilityRole="button" accessibilityLabel="Delete note" hitSlop={10}>
              <Ionicons name="trash-outline" size={20} color={c.text} />
            </Pressable>
          ),
        }}
      />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: insets.bottom + space.xl * 2 }} keyboardShouldPersistTaps="handled">
        <TextInput
          value={note.title}
          onChangeText={title => update(note.id, { title })}
          placeholder="Title"
          placeholderTextColor={`${c.text}88`}
          style={{ fontSize: 22, fontWeight: '600', color: c.text, paddingVertical: space.xs }}
          maxLength={120}
          accessibilityLabel="Note title"
        />
        <Row gap={space.sm}>
          {(Object.keys(NOTE_COLORS) as NoteColor[]).map(k => (
            <Pressable
              key={k}
              onPress={() => update(note.id, { color: k })}
              accessibilityRole="radio"
              accessibilityState={{ checked: note.color === k }}
              accessibilityLabel={k}
              hitSlop={6}
              style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: NOTE_COLORS[k].bg, borderWidth: note.color === k ? 2 : 1, borderColor: note.color === k ? c.text : `${c.text}33` }}
            />
          ))}
        </Row>
        <Segmented<'note' | 'checklist'>
          value={note.mode}
          onChange={mode => update(note.id, { mode })}
          options={[{ value: 'note', label: 'Text' }, { value: 'checklist', label: 'Checklist' }]}
        />

        {note.mode === 'note' ? (
          <TextInput
            value={note.text}
            onChangeText={text => update(note.id, { text })}
            placeholder="Type here…"
            placeholderTextColor={`${c.text}88`}
            multiline
            textAlignVertical="top"
            style={{ minHeight: 240, fontSize: 16, lineHeight: 22, color: c.text }}
            accessibilityLabel="Note text"
          />
        ) : (
          <View style={{ gap: space.xs }}>
            {note.items.map(item => (
              <Row key={item.id} gap={space.md} style={{ minHeight: 40 }}>
                <Pressable
                  onPress={() => setItems(note.items.map(i => (i.id === item.id ? { ...i, checked: !i.checked } : i)))}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: item.checked }}
                  accessibilityLabel={item.text}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, flex: 1 }}
                >
                  <Checkbox checked={item.checked} />
                  <T size={15} style={{ flex: 1, color: c.text, textDecorationLine: item.checked ? 'line-through' : 'none', opacity: item.checked ? 0.6 : 1 }}>{item.text}</T>
                </Pressable>
                <Pressable onPress={() => setItems(note.items.filter(i => i.id !== item.id))} accessibilityRole="button" accessibilityLabel={`Remove ${item.text}`} hitSlop={10}>
                  <Ionicons name="close" size={18} color={c.text} />
                </Pressable>
              </Row>
            ))}
            <Row gap={space.sm}>
              <TextInput
                value={newItem}
                onChangeText={setNewItem}
                onSubmitEditing={addItem}
                submitBehavior="submit"
                returnKeyType="done"
                placeholder="Add item…"
                placeholderTextColor={`${c.text}88`}
                style={{ flex: 1, fontSize: 15, color: c.text, borderBottomWidth: 1, borderBottomColor: `${c.text}33`, paddingVertical: space.sm }}
                accessibilityLabel="New checklist item"
              />
              <Button title="Add" onPress={addItem} disabled={!newItem.trim()} style={{ borderColor: `${c.text}55`, borderRadius: radius.control }} />
            </Row>
          </View>
        )}
        <T mono size={10} style={{ color: `${c.text}99` }}>Shows on the kitchen screen’s Notes tab · saves as you type</T>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
