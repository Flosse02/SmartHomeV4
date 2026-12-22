// Kitchen timers on the phone: the Home card (running timers + "New timer"), the
// new-timer sheet, and cooking mode's "Start 20 min timer" buttons.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { alert } from '@/components/alert';
import { Sheet } from '@/components/Sheet';
import { Button, Card, Chip, IconButton, Input, Label, Row, T } from '@/components/ui';
import { useSocket } from '@/net/SocketContext';
import { space } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeContext';
import { useTimers } from './TimersContext';
import { durationsIn, formatDuration, formatLeft, isRinging, timeLeft, type KitchenTimer } from './types';

const QUICK_MINUTES = [1, 3, 5, 10, 15, 20, 30, 45, 60];

async function report(p: Promise<string | null>) {
  const err = await p;
  if (err) alert('Timer not changed', err === 'Cannot reach server' || err === 'Server did not respond' ? 'Timers live on the kitchen screen, so they need the home Wi-Fi.' : err);
}

function TimerRow({ t, now }: { t: KitchenTimer; now: number }) {
  const { colors } = useTheme();
  const { pause, resume, add, cancel } = useTimers();
  const ringing = isRinging(t, now);
  const paused = t.endsAt == null;
  const pct = t.durationMs ? timeLeft(t, now) / t.durationMs : 0;
  return (
    <View style={{ gap: space.xs }}>
      <Row gap={space.sm}>
        <View style={{ flex: 1 }}>
          <T size={12} tone="secondary" numberOfLines={1}>{t.label}{paused ? ' · paused' : ''}</T>
          <T mono size={28} weight="semibold" style={{ color: ringing ? colors.accent : colors.textPrimary }}>
            {ringing ? 'Done!' : formatLeft(timeLeft(t, now))}
          </T>
        </View>
        {ringing ? (
          <>
            <Button title="+1 min" onPress={() => report(add(t.id, 60_000))} />
            <Button title="Dismiss" variant="primary" onPress={() => report(cancel(t.id))} />
          </>
        ) : (
          <>
            <IconButton
              label={paused ? `Resume ${t.label}` : `Pause ${t.label}`}
              onPress={() => report(paused ? resume(t.id) : pause(t.id))}
              icon={<Ionicons name={paused ? 'play' : 'pause'} size={22} color={colors.accent} />}
            />
            <IconButton label={`Cancel ${t.label}`} onPress={() => report(cancel(t.id))} icon={<Ionicons name="close" size={22} color={colors.textTertiary} />} />
          </>
        )}
      </Row>
      <View style={{ height: 3, backgroundColor: colors.borderSubtle, borderRadius: 2 }}>
        <View style={{ height: 3, width: `${Math.min(1, pct) * 100}%`, backgroundColor: colors.accent, borderRadius: 2 }} />
      </View>
    </View>
  );
}

export function NewTimerSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { start } = useTimers();
  const [minutes, setMinutes] = useState('');
  const [label, setLabel] = useState('');
  const go = async (ms: number) => {
    const err = await start(ms, label);
    if (err) return report(Promise.resolve(err));
    setMinutes('');
    setLabel('');
    onClose();
  };
  const custom = Number(minutes.replace(',', '.'));
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="New timer"
      footer={<Button title={custom > 0 ? `Start ${formatDuration(custom * 60_000)}` : 'Start'} variant="primary" disabled={!(custom > 0)} onPress={() => go(custom * 60_000)} />}
    >
      <Input label="Label (optional)" value={label} onChangeText={setLabel} placeholder="e.g. Pasta" />
      <Label>Quick start</Label>
      <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
        {QUICK_MINUTES.map(m => <Chip key={m} label={formatDuration(m * 60_000)} onPress={() => go(m * 60_000)} />)}
      </Row>
      <Input label="Or minutes" value={minutes} onChangeText={setMinutes} keyboardType="decimal-pad" placeholder="e.g. 12" />
      <T size={12} tone="secondary">Shows and rings on the kitchen screen too.</T>
    </Sheet>
  );
}

/** Home card: hidden when nothing's running and the dashboard is out of reach. */
export function TimersCard() {
  const { colors } = useTheme();
  const { timers, now } = useTimers();
  const { status } = useSocket();
  const [adding, setAdding] = useState(false);
  if (!timers.length && status !== 'online') return null;
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <Label>Kitchen timers</Label>
        <IconButton label="New timer" onPress={() => setAdding(true)} icon={<Ionicons name="add" size={22} color={colors.accent} />} />
      </Row>
      {timers.length ? timers.map(t => <TimerRow key={t.id} t={t} now={now} />) : <T size={13} tone="secondary">None running. Tap + to start one.</T>}
      <NewTimerSheet visible={adding} onClose={() => setAdding(false)} />
    </Card>
  );
}

/** Cooking mode: a button per duration in the step, plus the timers already running. */
export function StepTimers({ text, recipe }: { text: string; recipe: string }) {
  const { colors } = useTheme();
  const { timers, now, start } = useTimers();
  const found = useMemo(() => durationsIn(text), [text]);
  if (!found.length && !timers.length) return null;
  return (
    <View style={{ gap: space.md }}>
      {found.length ? (
        <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
          {found.map(d => (
            <Button
              key={d.ms}
              title={`Start ${formatDuration(d.ms)} timer`}
              icon={<Ionicons name="alarm-outline" size={16} color={colors.accent} />}
              onPress={() => report(start(d.ms, `${recipe} · ${formatDuration(d.ms)}`))}
            />
          ))}
        </Row>
      ) : null}
      {timers.length ? <Card>{timers.map(t => <TimerRow key={t.id} t={t} now={now} />)}</Card> : null}
    </View>
  );
}
