// Settings tab: "Open" buttons for the services the dashboard is connected to, and
// "Check for updates" (this app, from the GitHub releases; the dashboard, from GitHub too).
// Both ask the dashboard (/api/config, /api/update), which knows the addresses and the repo.
import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import { useCallback, useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { alert, confirm } from '@/components/alert';
import { Button, Divider, Label, Row, T } from '@/components/ui';
import { req } from '@/net/api';
import { useServer } from '@/net/ServerContext';
import { useSocket } from '@/net/SocketContext';
import { space } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeContext';

type Links = { homeAssistant: string | null; jellyfin: string | null; radarr: string | null; sonarr: string | null };
type Update = {
  git: boolean;
  current: { version: string } | null;
  behind: number;
  changes: { sha: string; message: string }[];
  localChanges: number;
  app: { version: string; url: string; page: string } | null;
  job: { running: boolean; restarting: boolean; error: string | null } | null;
  error?: string;
};

const open = (url: string, name: string) =>
  Linking.openURL(url).catch(() => alert(`Couldn’t open ${name}`, url));

/** 1.10.0 > 1.9.2. Non-numbers count as 0. */
export function newer(a: string, b: string): boolean {
  const pa = a.split('.').map(n => parseInt(n, 10) || 0);
  const pb = b.split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  }
  return false;
}

export function ServicesCard() {
  const { colors } = useTheme();
  const { server } = useServer();
  const { status, onConnect } = useSocket();
  const [links, setLinks] = useState<Links | null>(null);

  const load = useCallback(() => {
    req<{ links: Links }>('/api/config').then(c => setLinks(c.links)).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load, server]);
  useEffect(() => onConnect(load), [onConnect, load]);

  const rows: { name: string; url: string | null | undefined; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [
    { name: 'Dashboard', url: server?.baseUrl, icon: 'tv-outline' },
    { name: 'Home Assistant', url: links?.homeAssistant, icon: 'home-outline' },
    { name: 'Jellyfin', url: links?.jellyfin, icon: 'film-outline' },
    { name: 'Radarr', url: links?.radarr, icon: 'videocam-outline' },
    { name: 'Sonarr', url: links?.sonarr, icon: 'tv-outline' },
  ];
  const shown = rows.filter(r => r.url);
  return (
    <>
      <Label>Open</Label>
      {shown.length ? (
        <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
          {shown.map(r => (
            <Button key={r.name} title={r.name} icon={<Ionicons name={r.icon} size={16} color={colors.accent} />} onPress={() => open(r.url!, r.name)} />
          ))}
        </Row>
      ) : null}
      <T size={12} tone="secondary">
        {status !== 'online' && !links
          ? 'Connect to the dashboard to see its services.'
          : shown.length <= 1
            ? 'Set up Home Assistant, Jellyfin and the rest on the kitchen screen: Settings → Connections.'
            : 'Opens in the browser. Add or change these on the kitchen screen: Settings → Connections.'}
      </T>
    </>
  );
}

export function UpdatesCard() {
  const { colors } = useTheme();
  const { status } = useSocket();
  const [u, setU] = useState<Update | null>(null);
  const [busy, setBusy] = useState(false);
  const mine = Constants.expoConfig?.version ?? '0';

  const check = async () => {
    setBusy(true);
    try {
      setU(await req<Update>('/api/update', { method: 'POST', json: { action: 'check' }, timeoutMs: 20000 }));
    } catch {
      alert('Couldn’t check', 'The check goes through the dashboard, so the phone needs to be on the home Wi-Fi.');
    } finally {
      setBusy(false);
    }
  };

  const updateDashboard = async () => {
    if (!u || !(await confirm(`Update the dashboard?`, `${u.behind} change${u.behind === 1 ? '' : 's'} from GitHub. The kitchen screen restarts when it’s done (a few minutes).`, 'Update'))) return;
    try {
      setU(await req<Update>('/api/update', { method: 'POST', json: { action: 'install' }, timeoutMs: 20000 }));
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      alert('Not updated', (() => { try { return JSON.parse(msg).error; } catch { return msg; } })());
    }
  };

  const appNew = u?.app && newer(u.app.version, mine);
  return (
    <>
      <Label>Updates</Label>
      <Row style={{ justifyContent: 'space-between' }}>
        <T mono size={12} tone="secondary">This app</T>
        <T mono size={12} style={{ color: appNew ? colors.accent : colors.textPrimary }}>
          {mine}{u?.app ? (appNew ? ` → ${u.app.version} available` : ' · latest') : ''}
        </T>
      </Row>
      {appNew ? (
        <Button
          title={`Download SmartHome ${u!.app!.version}`}
          variant="primary"
          icon={<Ionicons name="download-outline" size={16} color="#fff" />}
          onPress={() => open(u!.app!.url, 'the download')}
        />
      ) : null}
      {u ? (
        <>
          <Divider />
          <Row style={{ justifyContent: 'space-between' }}>
            <T mono size={12} tone="secondary">Dashboard</T>
            <T mono size={12} style={{ color: u.behind ? colors.accent : colors.textPrimary }}>
              {u.job?.running ? 'Updating…' : u.job?.restarting ? 'Restarting…' : u.error ? 'Can’t tell' : u.behind ? `${u.behind} update${u.behind === 1 ? '' : 's'} available` : `${u.current?.version ?? ''} · latest`}
            </T>
          </Row>
          {u.error ? <T size={12} tone="secondary">{u.error}</T> : null}
          {u.behind ? u.changes.slice(0, 5).map(c => <T key={c.sha} size={12} tone="secondary">• {c.message}</T>) : null}
          {u.behind && !u.job?.running && !u.job?.restarting ? (
            u.localChanges
              ? <T size={12} tone="secondary">The dashboard has edited files, so it won’t update itself.</T>
              : <Button title="Update dashboard" onPress={updateDashboard} />
          ) : null}
        </>
      ) : null}
      <Button title="Check for updates" onPress={check} loading={busy} disabled={status !== 'online'} />
      {appNew ? <T size={12} tone="secondary">After downloading, open the file and allow installs from your browser if Android asks.</T> : null}
    </>
  );
}
