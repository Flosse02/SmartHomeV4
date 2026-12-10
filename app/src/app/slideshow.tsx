// Kitchen screen slideshow: send photos from the phone, see what's showing, and
// remove ones sent from a phone. The dashboard keeps the files in its photo
// folder and tells every screen when the list changes (`photos_updated`).
// Photos already in the folder on the Pi can't be removed from here.
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { alert, confirm } from '@/components/alert';
import { Button, Card, Empty, Row, Screen, T } from '@/components/ui';
import { deleteLocal, pickPhotos, readForUpload } from '@/lib/photos';
import { absoluteUrl, req } from '@/net/api';
import { useSocket } from '@/net/SocketContext';
import { radius, space } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeContext';

type Photo = { src: string; name: string; fromPhone?: boolean };

/** The server's error text is JSON ({ error }); show just the message. */
function readable(e: unknown) {
  const m = (e as Error)?.message ?? 'Something went wrong';
  try {
    return JSON.parse(m)?.error ?? m;
  } catch {
    return m;
  }
}

export default function SlideshowScreen() {
  const { colors } = useTheme();
  const { status, subscribe, onConnect } = useSocket();
  const { width } = useWindowDimensions();
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [sending, setSending] = useState<{ done: number; total: number } | null>(null);
  const online = status === 'online';

  const load = useCallback(async () => {
    try {
      setPhotos(await req<Photo[]>('/api/photos'));
    } catch {
      // keep what we have; the offline note explains
    }
  }, []);

  useEffect(() => {
    (async () => load())();
  }, [load]);
  useEffect(() => onConnect(() => void load()), [onConnect, load]);
  useEffect(() => subscribe('photos_updated', (m: { photos?: Photo[] }) => Array.isArray(m.photos) && setPhotos(m.photos)), [subscribe]);

  const send = async (source: 'camera' | 'library') => {
    // A kitchen screen is bigger than a phone: keep more pixels than the pet photos do.
    const uris = await pickPhotos(source, { multiple: true, maxEdge: 2048 });
    if (!uris.length) return;
    setSending({ done: 0, total: uris.length });
    let failed = 0;
    let lastError = '';
    for (const [i, uri] of uris.entries()) {
      try {
        const { data } = await readForUpload(uri);
        setPhotos(await req<Photo[]>('/api/photos', { method: 'POST', json: { data }, timeoutMs: 60000 }));
      } catch (e) {
        failed++;
        lastError = readable(e);
      } finally {
        deleteLocal(uri);
        setSending({ done: i + 1, total: uris.length });
      }
    }
    setSending(null);
    if (failed) alert(failed === uris.length ? 'Couldn’t send' : `${failed} of ${uris.length} didn’t send`, lastError);
  };

  const add = () =>
    alert('Add to slideshow', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Library', onPress: () => void send('library') },
      { text: 'Camera', onPress: () => void send('camera') },
    ]);

  const remove = async (p: Photo) => {
    if (!(await confirm('Remove photo?', 'It comes off the kitchen screen slideshow and is deleted from the dashboard.', 'Remove', true))) return;
    try {
      setPhotos(await req<Photo[]>(`/api/photos/${encodeURIComponent(p.name)}`, { method: 'DELETE' }));
    } catch (e) {
      alert('Couldn’t remove', readable(e));
    }
  };

  const cols = 3;
  const size = (width - space.lg * 2 - space.sm * (cols - 1)) / cols;
  const mine = photos?.filter(p => p.fromPhone).length ?? 0;

  return (
    <Screen padTop={false}>
      <Stack.Screen options={{ title: 'Slideshow' }} />
      <Card>
        <T size={14} tone="secondary">
          Photos you send here show on the kitchen screen’s Pictures tab. You can remove the ones sent from a phone; the rest live in the photo folder on the Pi.
        </T>
        <Button
          title={sending ? `Sending ${sending.done + 1 > sending.total ? sending.total : sending.done + 1} of ${sending.total}…` : 'Add photos'}
          variant="primary"
          icon={<Ionicons name="images-outline" size={16} color="#fff" />}
          onPress={add}
          loading={!!sending}
          disabled={!online || !!sending}
        />
        {!online ? <T mono size={11} tone="warning">The dashboard isn’t reachable. Sending needs home Wi-Fi.</T> : null}
      </Card>

      {photos === null ? null : photos.length === 0 ? (
        <Empty>No photos in the slideshow yet.</Empty>
      ) : (
        <>
          <T mono size={11} tone="secondary">
            {photos.length} photo{photos.length === 1 ? '' : 's'} · {mine} from phones
          </T>
          <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
            {photos.map(p => (
              <View key={p.name} style={{ width: size, height: size, borderRadius: radius.control, overflow: 'hidden', backgroundColor: colors.borderSubtle }}>
                <Image source={{ uri: absoluteUrl(p.src) }} style={{ width: '100%', height: '100%' }} contentFit="cover" recyclingKey={p.name} />
                {p.fromPhone ? (
                  <Pressable
                    onPress={() => remove(p)}
                    accessibilityRole="button"
                    accessibilityLabel="Remove photo"
                    hitSlop={8}
                    style={{ position: 'absolute', top: 4, right: 4, width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.55)' }}
                  >
                    <Ionicons name="close" size={16} color="#fff" />
                  </Pressable>
                ) : null}
              </View>
            ))}
          </Row>
        </>
      )}
    </Screen>
  );
}
