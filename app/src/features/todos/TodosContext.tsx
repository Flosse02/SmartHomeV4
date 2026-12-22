// Household to-dos and chores on the phone. The dashboard's /api/todos is the source of truth.
//
// Works away from home like Pets: every change goes into a saved outbox with an opId
// and is sent when the dashboard is reachable (the server skips an opId it has already
// applied, so resending is safe). What you see is the last server copy with the queued
// changes replayed on top by applyTodo, the same function the server runs.
//
// "Me" (which person this phone belongs to) stays on this phone: it picks the default
// filter, who gets credit for ticking a chore off, and which to-dos send reminders.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getJSON, KEYS, setJSON } from '@/lib/storage';
import { ApiError, req } from '@/net/api';
import { useSocket } from '@/net/SocketContext';
import { newId } from '@/features/notes/types';
import { applyTodo, toISO, type Todo, type TodoAction, type TodosDb } from './todos';

type Op = TodoAction & { opId: string };

type TodosContextType = {
  /** Server copy with queued changes applied. */
  db: TodosDb;
  loading: boolean;
  pending: number;
  /** Changes the dashboard refused (shown once, then cleared). */
  rejected: string | null;
  clearRejected: () => void;
  me: string;
  setMe: (name: string) => void;
  run: (a: TodoAction) => void;
  newTodo: (title: string, assignee?: string) => Todo;
  refresh: () => Promise<void>;
};

const TodosContext = createContext<TodosContextType | null>(null);
const EMPTY: TodosDb = { todos: [], people: [] };
const transient = (e: unknown) => e instanceof ApiError && (e.status === undefined || e.status >= 500);

function replay(base: TodosDb, ops: Op[]): TodosDb {
  const db: TodosDb = { todos: base.todos.map(t => ({ ...t })), people: [...base.people] };
  const now = new Date();
  for (const op of ops) {
    try {
      applyTodo(db, op, toISO(now), now.toISOString());
    } catch {
      // the server will say no to this one too
    }
  }
  return db;
}

export function TodosProvider({ children }: { children: React.ReactNode }) {
  const { subscribe, onConnect } = useSocket();
  const [base, setBase] = useState<TodosDb>(EMPTY);
  const [ops, setOps] = useState<Op[]>([]);
  const [loading, setLoading] = useState(true);
  const [rejected, setRejected] = useState<string | null>(null);
  const [me, setMeState] = useState('');
  const opsRef = useRef<Op[]>([]);
  const sending = useRef<Promise<void> | null>(null);

  const takeServer = useCallback((db: TodosDb | null | undefined) => {
    if (!db || !Array.isArray(db.todos)) return;
    setBase(db);
    void setJSON(KEYS.todos, db);
  }, []);
  const putOps = useCallback((next: Op[]) => {
    opsRef.current = next;
    setOps(next);
    void setJSON(KEYS.todosOutbox, next);
  }, []);

  const send = useCallback(() => {
    sending.current ??= (async () => {
      try {
        while (opsRef.current.length) {
          const op = opsRef.current[0];
          try {
            takeServer(await req<TodosDb>('/api/todos', { method: 'POST', json: op }));
          } catch (e) {
            if (transient(e)) return; // away from home: try again on reconnect
            setRejected(e instanceof Error ? e.message : 'A change was refused');
          }
          putOps(opsRef.current.filter(o => o.opId !== op.opId));
        }
      } finally {
        sending.current = null;
      }
    })();
    return sending.current;
  }, [takeServer, putOps]);

  const refresh = useCallback(async () => {
    await send();
    try {
      takeServer(await req<TodosDb>('/api/todos'));
    } catch {
      // keep the cache
    }
  }, [send, takeServer]);

  useEffect(() => {
    (async () => {
      const [cached, queued, savedMe] = await Promise.all([
        getJSON<TodosDb>(KEYS.todos, EMPTY),
        getJSON<Op[]>(KEYS.todosOutbox, []),
        getJSON<string>(KEYS.todoMe, ''),
      ]);
      setBase(prev => (prev === EMPTY && cached?.todos ? cached : prev));
      opsRef.current = Array.isArray(queued) ? queued : [];
      setOps(opsRef.current);
      setMeState(typeof savedMe === 'string' ? savedMe : '');
      setLoading(false);
      await refresh();
    })();
  }, [refresh]);
  useEffect(() => onConnect(() => void refresh()), [onConnect, refresh]);
  useEffect(() => subscribe('todos_updated', (m: { db?: TodosDb }) => takeServer(m.db)), [subscribe, takeServer]);

  const run = useCallback((a: TodoAction) => {
    putOps([...opsRef.current, { ...a, opId: newId() }]);
    void send();
  }, [putOps, send]);

  const setMe = useCallback((name: string) => {
    setMeState(name);
    void setJSON(KEYS.todoMe, name);
  }, []);

  const newTodo = useCallback((title: string, assignee = ''): Todo => ({
    id: newId(), title, assignee, due: null, repeat: 'none', done: false, doneAt: null, doneBy: '', createdAt: new Date().toISOString(),
  }), []);

  const db = useMemo(() => replay(base, ops), [base, ops]);
  // Someone removed from the household on another device: this phone is nobody now.
  const effectiveMe = db.people.includes(me) ? me : '';

  const value = useMemo(() => ({
    db, loading, pending: ops.length, rejected, clearRejected: () => setRejected(null), me: effectiveMe, setMe, run, newTodo, refresh,
  }), [db, loading, ops.length, rejected, effectiveMe, setMe, run, newTodo, refresh]);
  return <TodosContext.Provider value={value}>{children}</TodosContext.Provider>;
}

export function useTodos() {
  const ctx = useContext(TodosContext);
  if (!ctx) throw new Error('useTodos must be used inside TodosProvider');
  return ctx;
}
