// Shared shell for the pet forms: header Save button, keyboard-safe scroll,
// inline error (the server's validation message), optional danger zone.
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Checkbox, T } from '@/components/ui';
import { space } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeContext';

/** Runs a save, keeps the error for display, stays on the screen on failure. */
export function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function submit(fn: () => Promise<void>) {
    setBusy(true);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr((e as Error)?.message ?? 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }
  return { busy, err, submit };
}

export function FormScreen({ title, saveLabel = 'Save', canSave = true, busy, err, onSave, children, danger, hint }: {
  title: string;
  saveLabel?: string;
  canSave?: boolean;
  busy: boolean;
  err: string | null;
  onSave: () => void;
  children: React.ReactNode;
  danger?: React.ReactNode;
  hint?: string;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bgBase }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen
        options={{
          title,
          headerRight: () => <Button title={saveLabel} variant="primary" onPress={onSave} loading={busy} disabled={!canSave || busy} style={{ minHeight: 36 }} />,
        }}
      />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: insets.bottom + space.xl * 2 }} keyboardShouldPersistTaps="handled">
        {children}
        {hint ? <T mono size={11} tone="secondary">{hint}</T> : null}
        {err ? <T size={13} tone="error" accessibilityRole="alert">{err}</T> : null}
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button title="Cancel" onPress={() => router.back()} style={{ flex: 1 }} />
          <Button title={saveLabel} variant="primary" onPress={onSave} loading={busy} disabled={!canSave || busy} style={{ flex: 1 }} />
        </View>
        {danger ? <View style={{ gap: space.sm, paddingTop: space.lg, borderTopWidth: 1, borderTopColor: colors.borderSubtle }}>{danger}</View> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function CheckRow({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: React.ReactNode }) {
  return (
    <Pressable
      onPress={() => onChange(!checked)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 40 }}
    >
      <Checkbox checked={checked} />
      <T size={14} style={{ flex: 1 }}>{label}</T>
      {hint}
    </Pressable>
  );
}
