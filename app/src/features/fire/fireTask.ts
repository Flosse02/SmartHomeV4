// Fire danger alerts on the phone: a notification when a Total Fire Ban is in force
// today or declared for tomorrow, or a day is rated Catastrophic; and severe Bureau of
// Meteorology warnings near home (checkWarningAlerts), under the same switch. Same rules as the
// kitchen screen's pop-up (Website/src/components/FireDanger.tsx `fireAlerts`): change both together.
//
// Each alert is sent once (ids remembered in KEYS.fireAlerted). Checked whenever the
// app reads the fire danger status (useFireDanger), and while the app is closed by a
// background task Android runs every half hour or so, when it can reach the dashboard
// (so at home, on the Wi-Fi). No server push needed.
import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { banLabel, localDate, onFireStatus, type FireDangerStatus } from '@/features/home/fireDanger';
import { onWarnings, type WeatherWarnings } from '@/features/home/weatherWarnings';
import { CHANNELS, hasPermission, PREFIX } from '@/features/reminders/notify';
import { DEFAULT_PREFS, type ReminderPrefs } from '@/features/reminders/plan';
import { getJSON, KEYS, setJSON } from '@/lib/storage';
import { req } from '@/net/api';
import { loadSavedServer } from '@/net/ServerContext';

export const FIRE_TASK = 'fire-danger-check';

export type FireAlert = { id: string; title: string; body: string };

export function fireAlerts(s: FireDangerStatus | null): FireAlert[] {
  if (!s?.configured) return [];
  const area = s.council || s.district;
  const out: FireAlert[] = [];
  for (const b of s.bans) {
    if (b.kind === 'catastrophic') continue; // covered by the rating alert below
    const when = b.detail && b.detail.toLowerCase() !== 'all day' ? ` (${b.detail})` : '';
    out.push({ id: `${b.kind}-${b.date}`, title: `${banLabel(b.kind)} today`, body: `${area}${when}. No fires in the open.` });
  }
  for (const b of s.upcomingBans) {
    out.push({ id: `${b.kind}-${b.date}`, title: `${banLabel(b.kind)} tomorrow`, body: `Declared for ${area}.` });
  }
  if (s.today.rating === 'Catastrophic') out.push({ id: `cat-${s.today.date}`, title: 'Catastrophic fire danger today', body: `${area}. Follow your bushfire plan.` });
  if (s.tomorrow.rating === 'Catastrophic') out.push({ id: `cat-${s.tomorrow.date}`, title: 'Catastrophic fire danger tomorrow', body: `${area}. Check your bushfire plan today.` });
  return out;
}

/** Send any alert in `status` not sent before, if fire alerts are on and allowed. */
export async function checkFireAlerts(status: FireDangerStatus | null) {
  const alerts = fireAlerts(status);
  if (!alerts.length) return;
  const prefs = { ...DEFAULT_PREFS, ...(await getJSON<Partial<ReminderPrefs>>(KEYS.reminderPrefs, {})) };
  if (!prefs.fire || !(await hasPermission())) return;
  const sent = await getJSON<string[]>(KEYS.fireAlerted, []);
  const fresh = alerts.filter(a => !sent.includes(a.id));
  if (!fresh.length) return;
  // Remember first, so two checks at once can't both send.
  const cutoff = localDate(new Date(Date.now() - 7 * 86_400_000));
  const keep = sent.filter(id => (id.match(/\d{4}-\d{2}-\d{2}$/)?.[0] ?? '') >= cutoff);
  await setJSON(KEYS.fireAlerted, [...keep, ...fresh.map(a => a.id)]);
  for (const a of fresh) {
    await Notifications.scheduleNotificationAsync({
      identifier: `${PREFIX.fire}${a.id}`,
      content: { title: a.title, body: a.body, data: { url: '/' } },
      trigger: { channelId: CHANNELS.fire },
    });
  }
}

/**
 * Severe Bureau of Meteorology warnings near home (`alert`, decided by the dashboard),
 * each sent once. Same switch as fire alerts.
 */
export async function checkWarningAlerts(w: WeatherWarnings | null) {
  const alerts = w?.configured ? w.warnings.filter(x => x.alert) : [];
  if (!alerts.length) return;
  const prefs = { ...DEFAULT_PREFS, ...(await getJSON<Partial<ReminderPrefs>>(KEYS.reminderPrefs, {})) };
  if (!prefs.fire || !(await hasPermission())) return;
  const sent = await getJSON<string[]>(KEYS.warningsAlerted, []);
  const fresh = alerts.filter(a => !sent.includes(a.id));
  if (!fresh.length) return;
  // Keep only ids still current plus the new ones, so the list can't grow forever.
  const current = new Set(w!.warnings.map(x => x.id));
  await setJSON(KEYS.warningsAlerted, [...sent.filter(id => current.has(id)), ...fresh.map(a => a.id)]);
  for (const a of fresh) {
    await Notifications.scheduleNotificationAsync({
      content: { title: 'Weather warning', body: a.title, data: { url: '/' } },
      trigger: { channelId: CHANNELS.fire },
    });
  }
}

// While the app is open: every status the Home card fetches.
onWarnings(w => void checkWarningAlerts(w).catch(e => console.warn('[warnings] alert failed', e)));
onFireStatus(s => void checkFireAlerts(s).catch(e => console.warn('[fire] alert failed', e)));

// Runs with the app closed (headless JS), so it can't use React state: read the saved
// server address, ask the dashboard, compare with what was already sent.
TaskManager.defineTask(FIRE_TASK, async () => {
  try {
    if (!(await loadSavedServer())) return BackgroundTask.BackgroundTaskResult.Success;
    const status = await req<FireDangerStatus>('/api/fire-danger', { timeoutMs: 15000 });
    await setJSON(KEYS.fireDanger, status);
    await checkFireAlerts(status);
    const warnings = await req<WeatherWarnings>('/api/weather-warnings', { timeoutMs: 15000 }).catch(() => null);
    if (warnings) {
      await setJSON(KEYS.weatherWarnings, warnings);
      await checkWarningAlerts(warnings);
    }
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed; // away from home, or the dashboard is off
  }
});

/** Register the background check while fire alerts are on; remove it when they're off. */
export async function syncFireTask(on: boolean) {
  const registered = await TaskManager.isTaskRegisteredAsync(FIRE_TASK);
  if (on && !registered) await BackgroundTask.registerTaskAsync(FIRE_TASK, { minimumInterval: 30 });
  else if (!on && registered) await BackgroundTask.unregisterTaskAsync(FIRE_TASK);
}
