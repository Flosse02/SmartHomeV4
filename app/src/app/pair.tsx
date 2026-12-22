// smarthome://pair?host=…&port=… — opened from the dashboard's /pair page (the QR code in
// the dashboard's Settings → Phone app). Checks the address answers, then asks before
// saving it as this phone's dashboard server, so a stray link can't silently repoint it.
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Screen, T } from '@/components/ui';
import { buildServer, DEFAULT_PORT, useServer } from '@/net/ServerContext';
import { space } from '@/theme/colors';

type Check = { kind: 'checking' } | { kind: 'ok' } | { kind: 'fail'; message: string };

// Plain host names and IPv4/IPv6 addresses only; nothing that could carry a path or scheme.
const validHost = (h: string) => /^[a-z0-9.-]{1,253}$/i.test(h) || /^[0-9a-f:]{2,39}$/i.test(h);
const validPort = (p: string) => /^\d{1,5}$/.test(p) && +p > 0 && +p < 65536;

export default function PairScreen() {
  const params = useLocalSearchParams<{ host?: string; port?: string }>();
  const host = String(params.host ?? '').trim();
  const port = String(params.port ?? DEFAULT_PORT).trim() || DEFAULT_PORT;
  const ok = validHost(host) && validPort(port);
  const { server, setServer } = useServer();
  const target = ok ? buildServer(host, port) : null;
  const same = !!server && !!target && server.baseUrl === target.baseUrl;
  const [check, setCheck] = useState<Check>({ kind: 'checking' });

  useEffect(() => {
    if (!target) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    fetch(`${target.baseUrl}/api/settings`, { signal: controller.signal })
      .then(r => { if (!r.ok) throw new Error(`The dashboard answered HTTP ${r.status}`); return r.json(); })
      .then(() => setCheck({ kind: 'ok' }))
      .catch((e: Error) => setCheck({ kind: 'fail', message: e.name === 'AbortError' ? 'No answer within 6 seconds' : e.message || 'Cannot reach that address' }))
      .finally(() => clearTimeout(timer));
    return () => { clearTimeout(timer); controller.abort(); };
  }, [target?.baseUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  const connect = async () => {
    await setServer(host, port);
    // Lets an open QR code on the kiosk close itself; nothing depends on it.
    fetch(`${buildServer(host, port).baseUrl}/api/pair`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {});
    router.replace('/');
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Connect' }} />
      <Card>
        {!target ? (
          <T tone="secondary">That link doesn’t contain a dashboard address. Scan the QR code in the dashboard’s Settings → Phone app again.</T>
        ) : (
          <View style={{ gap: space.md }}>
            <T size={16} weight="semibold">Connect this phone to the dashboard?</T>
            <T mono size={20}>{target.host}:{target.port}</T>
            {server && !same ? <T tone="secondary">This replaces {server.host}:{server.port}.</T> : null}
            {same ? <T tone="secondary">This phone already uses this dashboard.</T> : null}
            {check.kind === 'checking' ? <T tone="secondary">Checking it answers…</T> : null}
            {check.kind === 'ok' ? <T tone="secondary">The dashboard answered.</T> : null}
            {check.kind === 'fail' ? <T tone="error">{check.message}. Is the phone on the home Wi-Fi?</T> : null}
            <Button title={same ? 'Done' : 'Connect'} variant="primary" onPress={connect} disabled={check.kind === 'checking' && !same} />
            {check.kind === 'fail' && !same ? <Button title="Connect anyway" onPress={connect} /> : null}
            <Button title="Cancel" variant="ghost" onPress={() => router.replace('/')} />
          </View>
        )}
      </Card>
    </Screen>
  );
}
