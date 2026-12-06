import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useState } from 'react';
import { useSocket } from '@/net/SocketContext';
import * as store from './petsStore';
import { today, type PetsDb } from './types';

type PetsContextType = {
  /** Dashboard state with this phone's unsent changes on top. */
  db: PetsDb;
  loading: boolean;
  /** Last load failed and we're showing the cache (or nothing). */
  stale: boolean;
  /** Today's date (YYYY-MM-DD); changes at midnight so relative dates re-render. */
  day: string;
  /** Changes saved on this phone, not yet on the dashboard. */
  pending: number;
  /** Queued changes the dashboard turned down. */
  failures: store.Failure[];
  dismissFailures: () => void;
  /** Make one change. Shows at once, syncs now or when back online; throws (readable) if it can't be made. */
  act: (action: string, payload?: Record<string, unknown>) => Promise<void>;
  refresh: () => Promise<void>;
};

const PetsContext = createContext<PetsContextType | null>(null);
const RETRY_MS = 30_000;

export function PetsProvider({ children }: { children: React.ReactNode }) {
  const { status, subscribe, onConnect } = useSocket();
  const [version, bump] = useReducer((n: number) => n + 1, 0);
  const [loading, setLoading] = useState(true);
  const [stale, setStale] = useState(false);
  const [day, setDay] = useState(today());

  useEffect(() => store.subscribe(bump), []);

  const refresh = useCallback(async () => {
    try {
      await store.flush(); // send our changes first, so the fresh state includes them
      await store.fetchDb();
      setStale(false);
    } catch {
      setStale(true);
    }
  }, []);

  useEffect(() => {
    (async () => {
      await store.init();
      setLoading(false);
      await refresh();
    })();
  }, [refresh]);

  useEffect(() => onConnect(() => void refresh()), [onConnect, refresh]);

  useEffect(
    () =>
      subscribe('pets_updated', (msg: { db: PetsDb }) => {
        setStale(false);
        void store.setBase(msg.db);
      }),
    [subscribe],
  );

  // Changes waiting: keep trying while connected, in case the socket stays up but a send failed.
  const pending = store.pendingCount();
  useEffect(() => {
    if (!pending || status !== 'online') return;
    const t = setInterval(() => void store.flush(), RETRY_MS);
    return () => clearInterval(t);
  }, [pending, status]);

  // "in 3 days" / overdue are relative to today: check each minute so they roll over at midnight.
  useEffect(() => {
    const t = setInterval(() => setDay(today()), 60_000);
    return () => clearInterval(t);
  }, []);

  const act = useCallback(
    (action: string, payload: Record<string, unknown> = {}) => store.act(action, payload, status === 'online'),
    [status],
  );
  const dismissFailures = useCallback(() => void store.dismissFailures(), []);

  const db = store.view();
  const failures = store.failures();
  const value = useMemo(
    () => ({ db, loading, stale, day, pending, failures, dismissFailures, act, refresh }),
    // version: the store changed (db/pending/failures are read from it above)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [version, db, loading, stale, day, pending, failures, dismissFailures, act, refresh],
  );
  return <PetsContext.Provider value={value}>{children}</PetsContext.Provider>;
}

export function usePets() {
  const ctx = useContext(PetsContext);
  if (!ctx) throw new Error('usePets must be used inside PetsProvider');
  return ctx;
}
