// Reminders as local notifications: scheduled on the phone from the bin schedule
// and pets data (plan.ts), so they fire with no connection and the dashboard
// doesn't change. The whole plan is rebuilt whenever prefs or data change, and
// each time the app opens, covering the next 30 days.
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { syncFireTask } from '@/features/fire/fireTask';
import { useBins } from '@/features/home/bins';
import { usePets } from '@/features/pets/PetsContext';
import { useTodos } from '@/features/todos/TodosContext';
import { getJSON, KEYS, setJSON } from '@/lib/storage';
import { cancelScheduled, CHANNELS, ensurePermission, isReminderId } from './notify';
import { DEFAULT_PREFS, planReminders, type ReminderPrefs } from './plan';

// Show reminders even while the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

type RemindersContextType = {
  prefs: ReminderPrefs;
  /** Change prefs. Turning something on asks for notification permission first; false if refused. */
  setPrefs: (patch: Partial<ReminderPrefs>) => Promise<boolean>;
  scheduled: number;
  permission: 'granted' | 'denied' | 'undetermined';
};

const RemindersContext = createContext<RemindersContextType | null>(null);

export function RemindersProvider({ children }: { children: React.ReactNode }) {
  const { db, day } = usePets();
  const bins = useBins();
  const { db: todos, me } = useTodos();
  const [prefs, setPrefsState] = useState<ReminderPrefs>(DEFAULT_PREFS);
  const [loaded, setLoaded] = useState(false);
  const [scheduled, setScheduled] = useState(0);
  const [permission, setPermission] = useState<RemindersContextType['permission']>('undetermined');
  const lastPlan = useRef('');

  useEffect(() => {
    (async () => {
      const saved = await getJSON<Partial<ReminderPrefs>>(KEYS.reminderPrefs, {});
      setPrefsState({ ...DEFAULT_PREFS, ...saved });
      const p = await Notifications.getPermissionsAsync();
      setPermission(p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied');
      setLoaded(true);
    })();
  }, []);

  const setPrefs = useCallback(async (patch: Partial<ReminderPrefs>) => {
    const turningOn = (['bins', 'pets', 'bookings', 'todos', 'timers', 'fire'] as const).some(k => patch[k] === true);
    if (turningOn) {
      const ok = await ensurePermission();
      setPermission(ok ? 'granted' : 'denied');
      if (!ok) return false;
    }
    setPrefsState(prev => {
      const next = { ...prev, ...patch };
      void setJSON(KEYS.reminderPrefs, next);
      return next;
    });
    return true;
  }, []);

  // Rebuild the schedule when anything it depends on changes (and at midnight, via `day`).
  useEffect(() => {
    if (!loaded) return;
    const plan = planReminders(prefs, bins, db, todos, me);
    const key = JSON.stringify(plan.map(r => [r.at.getTime(), r.title, r.body]));
    if (key === lastPlan.current) return;
    const t = setTimeout(async () => {
      lastPlan.current = key;
      try {
        await cancelScheduled(isReminderId); // timers and fire alerts keep theirs
        if (!plan.length) return setScheduled(0);
        if (!(await Notifications.getPermissionsAsync()).granted) return setScheduled(0);
        for (const r of plan) {
          await Notifications.scheduleNotificationAsync({
            content: { title: r.title, body: r.body, data: { url: r.url } },
            trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: CHANNELS.reminders },
          });
        }
        setScheduled(plan.length);
      } catch (e) {
        lastPlan.current = ''; // try again next change
        console.warn('[reminders] scheduling failed', e);
      }
    }, 1500); // let a burst of data updates settle first
    return () => clearTimeout(t);
  }, [loaded, prefs, bins, db, todos, me, day]);

  // Fire alerts also need checking while the app is closed: a background task does that.
  useEffect(() => {
    if (loaded) void syncFireTask(prefs.fire).catch(e => console.warn('[fire] background task', e));
  }, [loaded, prefs.fire]);

  // Tapping a reminder opens the screen it's about.
  useEffect(() => {
    const open = (r: Notifications.NotificationResponse | null) => {
      const url = r?.notification.request.content.data?.url;
      if (typeof url === 'string' && url.startsWith('/')) router.navigate(url as never);
    };
    // Opened from a reminder while the app was closed: wait for the navigator to mount.
    const cold = Notifications.getLastNotificationResponse();
    const t = cold ? setTimeout(() => open(cold), 600) : undefined;
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => {
      clearTimeout(t);
      sub.remove();
    };
  }, []);

  const value = useMemo(() => ({ prefs, setPrefs, scheduled, permission }), [prefs, setPrefs, scheduled, permission]);
  return <RemindersContext.Provider value={value}>{children}</RemindersContext.Provider>;
}

export function useReminders() {
  const ctx = useContext(RemindersContext);
  if (!ctx) throw new Error('useReminders must be used inside RemindersProvider');
  return ctx;
}
