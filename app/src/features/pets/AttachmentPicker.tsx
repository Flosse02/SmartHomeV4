// "Add photo" / "Add receipt" for log entries. Picked files stay local
// (pending-uploads); the pets store uploads them when it sends the change.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef } from 'react';
import { alert } from '@/components/alert';
import { Button, Row } from '@/components/ui';
import { pickPhotos } from '@/lib/photos';
import { useTheme } from '@/theme/ThemeContext';
import { discardLocal, newId } from './petsStore';
import type { Attachment, AttachmentKind } from './types';

/** Tracks every local file picked on this screen and deletes them when it closes. */
export function useLocalFiles() {
  const picked = useRef<string[]>([]);
  useEffect(() => () => discardLocal(picked.current), []);
  return picked;
}

export function AttachmentButtons({ onAdd, picked }: { onAdd: (a: Attachment[]) => void; picked: React.RefObject<string[]> }) {
  const { colors } = useTheme();

  const add = (kind: AttachmentKind) =>
    alert(kind === 'receipt' ? 'Add receipt' : 'Add photo', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Library', onPress: () => void pick(kind, 'library') },
      { text: 'Camera', onPress: () => void pick(kind, 'camera') },
    ]);

  const pick = async (kind: AttachmentKind, source: 'camera' | 'library') => {
    // Receipts need to stay readable: allow a bigger image than visit photos.
    const uris = await pickPhotos(source, { multiple: true, maxEdge: kind === 'receipt' ? 2200 : 1600 });
    if (!uris.length) return;
    picked.current.push(...uris);
    onAdd(uris.map(url => ({ id: newId(), url, kind })));
  };

  return (
    <Row>
      <Button title="Add photo" icon={<Ionicons name="image-outline" size={16} color={colors.accent} />} onPress={() => add('photo')} style={{ flex: 1 }} />
      <Button title="Add receipt" icon={<Ionicons name="receipt-outline" size={16} color={colors.accent} />} onPress={() => add('receipt')} style={{ flex: 1 }} />
    </Row>
  );
}
