import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { RemindersCard } from '@/features/reminders/RemindersCard';
import { ServicesCard, UpdatesCard } from '@/features/settings/SettingsCards';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform } from 'react-native';
import { TabHeader } from '@/components/TabHeader';
import { Button, Card, Divider, Input, Label, Row, Screen, Segmented, T } from '@/components/ui';
import { ApiError } from '@/net/api';
import { buildServer, DEFAULT_PORT, useServer } from '@/net/ServerContext';
import { useSocket } from '@/net/SocketContext';
import { ThemeMode, useTheme } from '@/theme/ThemeContext';
import { alert, confirm } from '@/components/alert';
import { useRecipes } from '@/features/recipes/RecipesContext';

function ago(t: number, now: number) {
  const m = Math.floor((now - t) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hr${h === 1 ? '' : 's'} ago`;
  const d = Math.floor(h / 24);
  return `${d} day${d === 1 ? '' : 's'} ago`;
}

/** "Synced just now" while connected (data is live), else how long since it last was. */
function useSyncLine(): string {
  const { server } = useServer();
  const { status, lastSync } = useSocket();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  if (!server) return 'No dashboard set';
  if (status === 'online') return 'Synced just now';
  return lastSync ? `Last synced ${ago(lastSync, now)}` : 'Not synced yet';
}

type TestState = { kind: 'idle' } | { kind: 'testing' } | { kind: 'ok' } | { kind: 'fail'; message: string };

export default function SettingsScreen() {
  const { server } = useServer();
  // Remount the form whenever the saved server changes, so its fields start
  // from the saved values without copying them across in an effect.
  return <SettingsForm key={server?.baseUrl ?? 'none'} />;
}

function SettingsForm() {
  const { server, setServer } = useServer();
  const { status, reconnect } = useSocket();
  const { mode, setMode, colors } = useTheme();
  const syncLine = useSyncLine();

  const [host, setHost] = useState(server?.host ?? '');
  const [port, setPort] = useState(server?.port ?? DEFAULT_PORT);
  const [test, setTest] = useState<TestState>({ kind: 'idle' });
  const { recipes, dedupe, resetLocal } = useRecipes();
  const [busy, setBusy] = useState<'dedupe' | 'reset' | null>(null);

  const runDedupe = async () => {
    setBusy('dedupe');
    try {
      const n = await dedupe();
      alert('Duplicates removed', n ? `Removed ${n} duplicate recipe${n === 1 ? '' : 's'}.` : 'No duplicates found.');
    } catch {
      alert('Could not reach the dashboard', 'Try again when the phone is on home Wi-Fi.');
    } finally {
      setBusy(null);
    }
  };

  const runReset = async () => {
    const ok = await confirm(
      'Re-download recipes?',
      'Clears recipes stored on this phone and downloads them again from the dashboard. Recipes not synced yet will be lost.',
      'Re-download',
      true,
    );
    if (!ok) return;
    setBusy('reset');
    try {
      await resetLocal();
    } finally {
      setBusy(null);
    }
  };


  const dirty = host.trim() !== (server?.host ?? '') || (port.trim() || DEFAULT_PORT) !== (server?.port ?? DEFAULT_PORT);

  // Probe the address being typed, not the saved one, so a typo is caught
  // before it's saved. Uses a direct fetch because req() targets the saved server.
  const runTest = async () => {
    if (!host.trim()) return;
    setTest({ kind: 'testing' });
    const target = buildServer(host, port);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(`${target.baseUrl}/api/settings`, { signal: controller.signal });
      if (!res.ok) throw new ApiError(`Server answered HTTP ${res.status}`);
      await res.json();
      setTest({ kind: 'ok' });
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : (e as Error)?.name === 'AbortError' ? 'No answer within 5 seconds' : 'Cannot reach that address';
      setTest({ kind: 'fail', message: `${msg}. Check the Pi's IP and that the phone is on home Wi-Fi.` });
    } finally {
      clearTimeout(timer);
    }
  };

  const save = async () => {
    await setServer(host, port);
    setTest({ kind: 'idle' });
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen>
        <TabHeader eyebrow="Settings" title="Settings" sub={syncLine} />
        <Card>
          <Label>Dashboard server</Label>
          <Button title="Scan QR code" variant={server ? 'outline' : 'primary'} icon={<Ionicons name="qr-code-outline" size={18} color={server ? colors.accent : '#fff'} />} onPress={() => router.push('/scan')} />
          <Input
            label="IP address"
            value={host}
            onChangeText={t => { setHost(t); setTest({ kind: 'idle' }); }}
            placeholder="192.168.1.100"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'url'}
          />
          <Input
            label="Port"
            value={port}
            onChangeText={t => { setPort(t.replace(/[^0-9]/g, '')); setTest({ kind: 'idle' }); }}
            placeholder={DEFAULT_PORT}
            keyboardType="number-pad"
          />
          {test.kind === 'ok' ? <T mono size={12} tone="success">Dashboard found.</T> : null}
          {test.kind === 'fail' ? <T mono size={12} tone="error">{test.message}</T> : null}
          <Row>
            <Button title="Test" onPress={runTest} loading={test.kind === 'testing'} disabled={!host.trim()} style={{ flex: 1 }} />
            <Button title="Save" variant="primary" onPress={save} disabled={!host.trim() || !dirty} style={{ flex: 1 }} />
          </Row>
          {server && !dirty && status !== 'online' ? (
            <Button title="Reconnect now" variant="ghost" onPress={reconnect} />
          ) : null}
        </Card>

        <Card>
          <Label>Recipes · {recipes.length} on this phone</Label>
          <Button title="Remove duplicate recipes" onPress={runDedupe} loading={busy === 'dedupe'} disabled={!server || !!busy || status !== 'online'} />
          <Button title="Re-download from dashboard" variant="danger" onPress={runReset} loading={busy === 'reset'} disabled={!server || !!busy || status !== 'online'} />
        </Card>

        <Card>
          <ServicesCard />
        </Card>

        <Card>
          <Label>Kitchen screen</Label>
          <T size={13} tone="secondary">Send photos to the dashboard’s slideshow.</T>
          <Button title="Slideshow photos" onPress={() => router.push('/slideshow')} disabled={!server} />
        </Card>

        <Card>
          <RemindersCard />
        </Card>

        <Card>
          <Label>Appearance</Label>
          <Segmented<ThemeMode>
            value={mode}
            onChange={setMode}
            options={[
              { value: 'system', label: 'System' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
          />
        </Card>

        <Card>
          <UpdatesCard />
        </Card>

        <Card>
          <Label>About</Label>
          <Row style={{ justifyContent: 'space-between' }}>
            <T mono size={12} tone="secondary">Version</T>
            <T mono size={12}>{Constants.expoConfig?.version ?? '—'}</T>
          </Row>
          <Divider />
          <Row style={{ justifyContent: 'space-between' }}>
            <T mono size={12} tone="secondary">Server</T>
            <T mono size={12}>{server?.baseUrl ?? 'Not set'}</T>
          </Row>
        </Card>
      </Screen>
    </KeyboardAvoidingView>
  );
}
