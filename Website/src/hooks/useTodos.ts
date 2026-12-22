'use client';
// hooks/useTodos.ts — household to-dos and chores from /api/todos, live with the phone.
import { useCallback, useEffect, useState } from 'react';
import { onOpen, subscribe } from '@/lib/appSocket';
import { applyTodo, toISO, type TodoAction, type TodosDb } from '@/lib/todos';

const EMPTY: TodosDb = { todos: [], people: [] };

const fetchDb = (): Promise<TodosDb | null> =>
  fetch('/api/todos', { cache: 'no-store' }).then(r => r.json()).then(d => (d && Array.isArray(d.todos) ? d : null)).catch(() => null);

export function useTodos() {
  const [db, setDb] = useState<TodosDb>(EMPTY);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => fetchDb().then(next => { if (next) setDb(next); }), []);

  useEffect(() => {
    fetchDb().then(next => { if (next) setDb(next); });
    const offMsg = subscribe('todos_updated', (m: { db?: TodosDb }) => { if (m.db && Array.isArray(m.db.todos)) setDb(m.db); });
    const offOpen = onOpen(() => void load());
    return () => { offMsg(); offOpen(); };
  }, [load]);

  /** Show the change straight away, then send it; the reply (or broadcast) has the final say. */
  const run = useCallback(async (a: TodoAction) => {
    setDb(prev => {
      const copy: TodosDb = structuredClone(prev);
      try { applyTodo(copy, a, toISO(new Date()), new Date().toISOString()); } catch { return prev; }
      return copy;
    });
    try {
      const res = await fetch('/api/todos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(a) });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error ?? 'Failed');
      setDb(json);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed');
      void load();
    }
  }, [load]);

  return { ...db, error, run };
}
