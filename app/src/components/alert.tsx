// Themed replacement for React Native's Alert.alert (same idea as SmartPan's
// alertStore + AlertHost). `alert()` is a plain function so non-component code
// (sync queues, api helpers) can call it; <AlertHost /> is mounted once at the root.
import { useEffect, useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { radius, space } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeContext';
import { Button, T } from './ui';

export type AlertButton = { text: string; onPress?: () => void; style?: 'default' | 'cancel' | 'destructive' };
type AlertRequest = { title: string; message?: string; buttons: AlertButton[] };

let listener: ((r: AlertRequest) => void) | null = null;

export function alert(title: string, message?: string, buttons?: AlertButton[]) {
  const request = { title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }] };
  if (!listener) {
    console.warn('alert() before AlertHost mounted:', title, message);
    return;
  }
  listener(request);
}

/** Promise-returning yes/no confirm. Resolves true only if the confirm button is pressed. */
export function confirm(title: string, message?: string, confirmText = 'OK', destructive = false): Promise<boolean> {
  return new Promise(resolve => {
    alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: confirmText, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ]);
  });
}

export function AlertHost() {
  const { colors } = useTheme();
  const [queue, setQueue] = useState<AlertRequest[]>([]);
  const current = queue[0];

  useEffect(() => {
    listener = r => setQueue(q => [...q, r]);
    return () => {
      listener = null;
    };
  }, []);

  const close = (b?: AlertButton) => {
    setQueue(q => q.slice(1));
    b?.onPress?.();
  };

  const cancel = current?.buttons.find(b => b.style === 'cancel');

  return (
    <Modal visible={!!current} transparent animationType="fade" onRequestClose={() => close(cancel)}>
      <Pressable
        onPress={() => close(cancel)}
        style={{ flex: 1, backgroundColor: colors.bgOverlay, justifyContent: 'center', padding: space.xl }}
      >
        {current ? (
          <Pressable
            onPress={() => {}}
            style={{
              backgroundColor: colors.bgSurface,
              borderColor: colors.borderDefault,
              borderWidth: 1,
              borderRadius: radius.card,
              padding: space.xl,
              gap: space.md,
            }}
          >
            <T size={17} weight="semibold">{current.title}</T>
            {current.message ? <T size={14} tone="secondary">{current.message}</T> : null}
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm, marginTop: space.sm }}>
              {current.buttons.map((b, i) => (
                <Button
                  key={i}
                  title={b.text}
                  variant={b.style === 'destructive' ? 'danger' : b.style === 'cancel' ? 'ghost' : 'primary'}
                  onPress={() => close(b)}
                />
              ))}
            </View>
          </Pressable>
        ) : null}
      </Pressable>
    </Modal>
  );
}
