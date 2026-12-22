// Settings → Reminders: what to be reminded about and when.
import { Linking, Switch, View } from 'react-native';
import { alert } from '@/components/alert';
import { Button, Chip, Divider, Label, Row, T } from '@/components/ui';
import { space } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeContext';
import { useReminders } from './RemindersContext';
import type { ReminderPrefs } from './plan';

const BIN_TIMES = ['17:00', '18:00', '19:00', '20:00', '21:00'];
const PET_TIMES = ['07:00', '08:00', '09:00', '12:00', '18:00'];
const TODO_TIMES = ['07:00', '08:00', '09:00', '17:00', '18:00'];
const label = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: m ? '2-digit' : undefined });
};

function ToggleRow({ title, hint, value, onChange }: { title: string; hint: string; value: boolean; onChange: (v: boolean) => void }) {
  const { colors } = useTheme();
  return (
    <Row style={{ justifyContent: 'space-between' }} gap={space.md}>
      <View style={{ flex: 1, gap: 2 }}>
        <T size={15}>{title}</T>
        <T size={12} tone="secondary">{hint}</T>
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={title} trackColor={{ true: colors.accent, false: colors.borderDefault }} thumbColor="#fff" />
    </Row>
  );
}

function Times({ value, options, onChange }: { value: string; options: string[]; onChange: (t: string) => void; label: string }) {
  return (
    <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
      {options.map(t => <Chip key={t} label={label(t)} active={value === t} onPress={() => onChange(t)} />)}
    </Row>
  );
}

export function RemindersCard() {
  const { prefs, setPrefs, scheduled, permission } = useReminders();

  const toggle = async (patch: Partial<ReminderPrefs>) => {
    if (!(await setPrefs(patch))) {
      alert('Notifications are off', 'Allow notifications for SmartHome in your phone settings to get reminders.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Open settings', onPress: () => void Linking.openSettings() },
      ]);
    }
  };
  const anyOn = prefs.bins || prefs.pets || prefs.bookings || prefs.todos;

  return (
    <>
      <Label>Reminders</Label>
      <ToggleRow title="Bin night" hint="The evening before collection, with which bins go out" value={prefs.bins} onChange={v => toggle({ bins: v })} />
      {prefs.bins ? <Times label="Bin reminder time" value={prefs.binsTime} options={BIN_TIMES} onChange={t => setPrefs({ binsTime: t })} /> : null}
      <Divider />
      <ToggleRow title="Pet care due" hint="On the day worming, flea treatment and the like fall due" value={prefs.pets} onChange={v => toggle({ pets: v })} />
      <ToggleRow title="Pet bookings" hint="Before vet and grooming visits (uses each booking’s “remind me” days, else the day before)" value={prefs.bookings} onChange={v => toggle({ bookings: v })} />
      {prefs.pets || prefs.bookings ? <Times label="Pet reminder time" value={prefs.petsTime} options={PET_TIMES} onChange={t => setPrefs({ petsTime: t })} /> : null}
      <Divider />
      <ToggleRow title="To-dos and chores" hint="On the day yours (or anyone’s) fall due. Set who you are under Lists → To-dos → People" value={prefs.todos} onChange={v => toggle({ todos: v })} />
      {prefs.todos ? <Times label="To-do reminder time" value={prefs.todosTime} options={TODO_TIMES} onChange={t => setPrefs({ todosTime: t })} /> : null}
      <Divider />
      <ToggleRow title="Kitchen timers" hint="Buzz when a timer ends, including ones started on the kitchen screen" value={prefs.timers} onChange={v => toggle({ timers: v })} />
      <ToggleRow title="Fire and weather alerts" hint="Total Fire Bans today or declared for tomorrow, Catastrophic days, and severe weather warnings near home. Checked in the background when the phone can reach the dashboard" value={prefs.fire} onChange={v => toggle({ fire: v })} />
      {anyOn ? (
        <T mono size={11} tone="secondary">
          {permission === 'denied' ? 'Notifications are blocked in phone settings.' : `${scheduled} reminder${scheduled === 1 ? '' : 's'} set for the next 30 days.`}
        </T>
      ) : null}
      {permission === 'denied' && anyOn ? <Button title="Open phone settings" onPress={() => void Linking.openSettings()} /> : null}
    </>
  );
}
