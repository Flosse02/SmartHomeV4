// Kitchen timers on the phone. The dashboard holds them (/api/timers), so one started
// here counts down on the kitchen screen too, and the other way round.
//
// Each running timer also gets a local notification at the moment it ends, so the
// phone buzzes even when the app is closed or off the Wi-Fi. Pausing, adding time or
// dismissing (from either device) moves or cancels it next time the phone hears.
// Starting a timer needs the dashboard; there's no offline queue (a timer that
// starts late is no use).
import * as Notifications from 'expo-notifications';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { cancelScheduled, CHANNELS, ensurePermission, hasPermission, PREFIX } from '@/features/reminders/notify';
import { useReminders } from '@/features/reminders/RemindersContext';
import { getJSON, KEYS, setJSON } from '@/lib/storage';
import { req } from '@/net/api';
import { useSocket } from '@/net/SocketContext';
import { newId } from '@/features/notes/types';
import type { KitchenTimer, TimersDb } from './types';

type TimersContextType = {
  timers: KitchenTimer[];
  /** Date.now() on the dashboard's clock. Ticks every 250 ms while a timer runs. */
  now: number;
  /** Each returns an error message, or null on success. */
  start: (durationMs: number, label?: string) => Promise<string | null>;
  pause: (id: string) => Promise<string | null>;
  resume: (id: string) => Promise<string | null>;
  add: (id: string, ms: number) => Promise<string | null>;
  cancel: (id: string) => Promise<string | null>;
};

const TimersContext = createContext<TimersContextType | null>(null);

export function TimersProvider({ children }: { children: React.ReactNode }) {
  const { subscribe, onConnect } = useSocket();
  const { prefs } = useReminders();
  const [timers, setTimers] = useState<KitchenTimer[]>([]);
  const offset = useRef(0); // dashboard clock minus ours
  const [now, setNow] = useState(() => Date.now());

  const take = useCallback((db: Partial<TimersDb> | null) => {
    if (!db || !Array.isArray(db.timers)) return;
    if (typeof db.now === 'number') offset.current = db.now - Date.now();
    setTimers(db.timers);
    void setJSON(KEYS.timers, { timers: db.timers, offset: offset.current });
  }, []);

  const load = useCallback(async () => {
    try {
      take(await req<TimersDb>('/api/timers'));
    } catch {
      // keep what we have
    }
  }, [take]);

  useEffect(() => {
    (async () => {
      const cached = await getJSON<{ timers: KitchenTimer[]; offset: number } | null>(KEYS.timers, null);
      if (cached?.timers) {
        offset.current = cached.offset ?? 0;
        setTimers(prev => (prev.length ? prev : cached.timers));
      }
      await load();
    })();
  }, [load]);
  useEffect(() => onConnect(() => void load()), [onConnect, load]);
  useEffect(() => subscribe('timers_updated', take), [subscribe, take]);

  const running = timers.some(t => t.endsAt != null);
  useEffect(() => {
    const tick = () => setNow(Date.now() + offset.current);
    const first = setTimeout(tick, 0);
    const t = running ? setInterval(tick, 250) : undefined;
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [running, timers]);

  // One notification per running timer, at its end time on the phone's own clock.
  const scheduledKey = useRef('');
  useEffect(() => {
    const plan = prefs.timers ? timers.filter(t => t.endsAt != null && t.endsAt - offset.current > Date.now() + 1000) : [];
    const key = JSON.stringify(plan.map(t => [t.id, t.endsAt, t.label]));
    if (key === scheduledKey.current) return;
    scheduledKey.current = key;
    (async () => {
      try {
        await cancelScheduled(id => id.startsWith(PREFIX.timer));
        if (!plan.length || !(await hasPermission())) return;
        for (const t of plan) {
          await Notifications.scheduleNotificationAsync({
            identifier: `${PREFIX.timer}${t.id}`,
            content: { title: `${t.label} is done`, body: 'Kitchen timer', data: { url: '/' }, sound: true },
            trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(t.endsAt! - offset.current), channelId: CHANNELS.timers },
          });
        }
      } catch (e) {
        scheduledKey.current = '';
        console.warn('[timers] scheduling failed', e);
      }
    })();
  }, [timers, prefs.timers]);

  const post = useCallback(async (body: object): Promise<string | null> => {
    try {
      take(await req<TimersDb>('/api/timers', { method: 'POST', json: body }));
      return null;
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed';
      try {
        return JSON.parse(msg).error ?? msg;
      } catch {
        return msg;
      }
    }
  }, [take]);

  const start = useCallback(async (durationMs: number, label = '') => {
    if (prefs.timers) void ensurePermission(); // first timer: ask, so it can buzz
    return post({ action: 'start', id: newId(), durationMs, label });
  }, [post, prefs.timers]);
  const pause = useCallback((id: string) => post({ action: 'pause', id }), [post]);
  const resume = useCallback((id: string) => post({ action: 'resume', id }), [post]);
  const add = useCallback((id: string, ms: number) => post({ action: 'add', id, ms }), [post]);
  const cancel = useCallback((id: string) => post({ action: 'cancel', id }), [post]);

  const value = useMemo(() => ({ timers, now, start, pause, resume, add, cancel }), [timers, now, start, pause, resume, add, cancel]);
  return <TimersContext.Provider value={value}>{children}</TimersContext.Provider>;
}

export function useTimers() {
  const ctx = useContext(TimersContext);
  if (!ctx) throw new Error('useTimers must be used inside TimersProvider');
  return ctx;
}
