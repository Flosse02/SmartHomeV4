// Notification plumbing shared by reminders, kitchen timers and fire alerts.
// Each kind owns the scheduled notifications whose identifier starts with its prefix,
// so rebuilding one kind's schedule never cancels another's.
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

export const CHANNELS = {
  reminders: 'reminders',
  timers: 'timers',
  fire: 'fire',
} as const;

export const PREFIX = {
  timer: 'timer-',
  fire: 'fire-',
} as const;

/** Reminders predate the prefixes, so theirs is "anything that isn't a timer or fire alert". */
export const isReminderId = (id: string) => !id.startsWith(PREFIX.timer) && !id.startsWith(PREFIX.fire);

let channelsMade = false;
async function makeChannels() {
  if (Platform.OS !== 'android' || channelsMade) return;
  // eslint-disable-next-line import/namespace -- exported via `export *`, which the lint plugin can't follow
  const HIGH = Notifications.AndroidImportance.HIGH;
  // eslint-disable-next-line import/namespace
  const MAX = Notifications.AndroidImportance.MAX;
  await Notifications.setNotificationChannelAsync(CHANNELS.reminders, { name: 'Reminders', description: 'Bin nights, pet care, bookings and to-dos', importance: HIGH });
  await Notifications.setNotificationChannelAsync(CHANNELS.timers, { name: 'Kitchen timers', description: 'When a kitchen timer goes off', importance: MAX, vibrationPattern: [0, 500, 300, 500, 300, 500] });
  await Notifications.setNotificationChannelAsync(CHANNELS.fire, { name: 'Fire danger', description: 'Total fire bans and Catastrophic fire danger days', importance: MAX });
  channelsMade = true;
}

/** Notification permission (asks if it still can). Also makes sure the Android channels exist. */
export async function ensurePermission(): Promise<boolean> {
  await makeChannels();
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

/** Already allowed? Never asks (for background work and kiosk-started timers). */
export async function hasPermission(): Promise<boolean> {
  await makeChannels();
  return (await Notifications.getPermissionsAsync()).granted;
}

/** Cancel this app's scheduled notifications whose identifier passes `match`. */
export async function cancelScheduled(match: (id: string) => boolean) {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(all.filter(n => match(n.identifier)).map(n => Notifications.cancelScheduledNotificationAsync(n.identifier)));
}
