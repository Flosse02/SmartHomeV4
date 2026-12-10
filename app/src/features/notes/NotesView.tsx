// The Notes half of the Lists tab: the kitchen screen's sticky notes as a grid
// of coloured cards. Tap one to edit it; + makes a new one.
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, useWindowDimensions, View } from 'react-native';
import { Empty, Row, SearchBar, T } from '@/components/ui';
import { useSocket } from '@/net/SocketContext';
import { radius, space } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeContext';
import { useNotes } from './NotesContext';
import { NOTE_COLORS, type StickyNote } from './types';

function preview(n: StickyNote) {
  if (n.mode === 'checklist') {
    const open = n.items.filter(i => !i.checked);
    return open.length ? open.slice(0, 4).map(i => `☐ ${i.text}`).join('\n') : n.items.length ? 'All done' : 'Empty list';
  }
  return n.text.trim() || 'Empty note';
}

export function NotesView({ header }: { header: React.ReactNode }) {
  const { colors } = useTheme();
  const { notes, pending, create, refresh } = useNotes();
  const { status } = useSocket();
  const { width } = useWindowDimensions();
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const q = query.trim().toLowerCase();
  const shown = q
    ? notes.filter(n => [n.title, n.text, ...n.items.map(i => i.text)].some(t => t.toLowerCase().includes(q)))
    : notes;
  const card = (width - space.lg * 2 - space.md) / 2;

  const add = () => {
    const note = create();
    router.push({ pathname: '/note/[id]', params: { id: note.id } });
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
      <SearchBar value={query} onChangeText={setQuery} placeholder="Search notes" accessibilityLabel="Search notes" addLabel="New note" onAdd={add} />
      {pending ? (
        <T mono size={11} tone="secondary">
          {pending} change{pending === 1 ? '' : 's'} saved on this phone{status === 'online' ? ', syncing…' : ', sync when the dashboard is reachable.'}
        </T>
      ) : null}
      {shown.length === 0 ? (
        <Empty>{q ? 'No notes match.' : 'No notes yet. They show on the kitchen screen’s Notes tab too.'}</Empty>
      ) : (
        <Row gap={space.md} style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
          {shown.map(n => {
            const c = NOTE_COLORS[n.color] ?? NOTE_COLORS.yellow;
            return (
              <Pressable
                key={n.id}
                onPress={() => router.push({ pathname: '/note/[id]', params: { id: n.id } })}
                accessibilityRole="button"
                accessibilityLabel={`Note ${n.title || 'untitled'}`}
                style={({ pressed }) => ({ width: card, minHeight: 110, borderRadius: radius.card, overflow: 'hidden', backgroundColor: c.bg, opacity: pressed ? 0.85 : 1 })}
              >
                <View style={{ backgroundColor: c.header, paddingHorizontal: space.md, paddingVertical: space.sm }}>
                  <T size={14} weight="semibold" numberOfLines={1} style={{ color: c.text }}>{n.title || 'Untitled'}</T>
                </View>
                <T size={13} numberOfLines={6} style={{ color: c.text, padding: space.md, paddingTop: space.sm }}>{preview(n)}</T>
              </Pressable>
            );
          })}
        </Row>
      )}
    </ScrollView>
  );
}
