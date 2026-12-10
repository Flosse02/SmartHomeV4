// Sticky notes on the phone. The dashboard's /api/notes is the source of truth.
//
// Each change replaces one whole note (or deletes it), so sending it twice is
// harmless. That keeps offline simple: unsent changes wait in an outbox keyed
// by note id (newest edit wins) and go out on reconnect. Edits are saved a
// moment after the last keystroke; while a note has an unsent edit, incoming
// updates leave our version of it alone.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getJSON, KEYS, setJSON } from '@/lib/storage';
import { ApiError, req } from '@/net/api';
import { useSocket } from '@/net/SocketContext';
import { newId, type NoteColor, type StickyNote } from './types';

type Pending = { kind: 'save'; note: StickyNote } | { kind: 'delete'; id: string };
type NotesDb = { notes: StickyNote[]; initialized: boolean };

type NotesContextType = {
  notes: StickyNote[];
  loading: boolean;
  /** Changes saved on this phone, not yet on the dashboard. */
  pending: number;
  create: (color?: NoteColor) => StickyNote;
  update: (id: string, patch: Partial<StickyNote>) => void;
  commit: (id: string) => void;
  remove: (id: string) => void;
  refresh: () => Promise<void>;
};

const NotesContext = createContext<NotesContextType | null>(null);
const SAVE_MS = 600;
const transient = (e: unknown) => e instanceof ApiError && (e.status === undefined || e.status >= 500);

export function NotesProvider({ children }: { children: React.ReactNode }) {
  const { subscribe, onConnect } = useSocket();
  const [notes, setNotes] = useState<StickyNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(0);
  const notesRef = useRef<StickyNote[]>([]);
  const outbox = useRef(new Map<string, Pending>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const sending = useRef<Promise<void> | null>(null);

  const put = useCallback((next: StickyNote[]) => {
    notesRef.current = next;
    setNotes(next);
    void setJSON(KEYS.notes, next);
  }, []);
  const saveOutbox = useCallback(() => {
    setPending(outbox.current.size);
    void setJSON(KEYS.notesOutbox, [...outbox.current.values()]);
  }, []);

  /** Server list, with our unsent edits on top. */
  const merge = useCallback((server: StickyNote[]) => {
    const local = new Map(notesRef.current.map(n => [n.id, n]));
    const ours = (id: string) => {
      if (timers.current.has(id)) return local.get(id); // being typed in
      const p = outbox.current.get(id);
      return p?.kind === 'save' ? p.note : undefined;
    };
    const next = server
      .filter(n => outbox.current.get(n.id)?.kind !== 'delete')
      .map(n => ours(n.id) ?? n);
    const onServer = new Set(server.map(n => n.id));
    for (const n of notesRef.current) if (!onServer.has(n.id) && ours(n.id)) next.push(ours(n.id)!); // made here, not sent yet
    put(next);
  }, [put]);

  const send = useCallback(() => {
    sending.current ??= (async () => {
      try {
        for (const [id, p] of [...outbox.current]) {
          try {
            const db = await req<NotesDb>('/api/notes', { method: 'POST', json: p.kind === 'save' ? { action: 'save', note: p.note } : { action: 'delete', id } });
            if (outbox.current.get(id) === p) outbox.current.delete(id); // a newer edit may have replaced it meanwhile
            saveOutbox();
            merge(db.notes);
          } catch (e) {
            if (transient(e)) return; // offline: try again on reconnect
            outbox.current.delete(id); // the dashboard said no; drop it
            saveOutbox();
          }
        }
      } finally {
        sending.current = null;
      }
    })();
    return sending.current;
  }, [merge, saveOutbox]);

  const refresh = useCallback(async () => {
    await send();
    try {
      merge((await req<NotesDb>('/api/notes')).notes);
    } catch {
      // keep the cache
    }
  }, [send, merge]);

  useEffect(() => {
    (async () => {
      const [cached, queued] = await Promise.all([getJSON<StickyNote[]>(KEYS.notes, []), getJSON<Pending[]>(KEYS.notesOutbox, [])]);
      for (const p of Array.isArray(queued) ? queued : []) outbox.current.set(p.kind === 'save' ? p.note.id : p.id, p);
      setPending(outbox.current.size);
      notesRef.current = Array.isArray(cached) ? cached : [];
      setNotes(notesRef.current);
      setLoading(false);
      await refresh();
    })();
  }, [refresh]);
  useEffect(() => onConnect(() => void refresh()), [onConnect, refresh]);
  useEffect(() => subscribe('notes_updated', (m: { notes?: StickyNote[] }) => Array.isArray(m.notes) && merge(m.notes)), [subscribe, merge]);
  useEffect(() => {
    const t = timers.current;
    return () => t.forEach(clearTimeout);
  }, []);

  const queue = useCallback((p: Pending) => {
    outbox.current.set(p.kind === 'save' ? p.note.id : p.id, p);
    saveOutbox();
    void send();
  }, [saveOutbox, send]);

  const create = useCallback((color: NoteColor = 'yellow') => {
    const note: StickyNote = {
      id: newId(), title: '', text: '', color, mode: 'note', items: [],
      x: 20 + Math.round(Math.random() * 200), y: 20 + Math.round(Math.random() * 150),
      updatedAt: new Date().toISOString(),
    };
    put([...notesRef.current, note]);
    queue({ kind: 'save', note });
    return note;
  }, [put, queue]);

  const update = useCallback((id: string, patch: Partial<StickyNote>) => {
    put(notesRef.current.map(n => (n.id === id ? { ...n, ...patch } : n)));
    clearTimeout(timers.current.get(id));
    timers.current.set(id, setTimeout(() => {
      timers.current.delete(id);
      const note = notesRef.current.find(n => n.id === id);
      if (note) queue({ kind: 'save', note });
    }, SAVE_MS));
  }, [put, queue]);

  /** Send a note's pending edit now (leaving its screen) instead of after the pause. */
  const commit = useCallback((id: string) => {
    if (!timers.current.has(id)) return;
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    const note = notesRef.current.find(n => n.id === id);
    if (note) queue({ kind: 'save', note });
  }, [queue]);

  const remove = useCallback((id: string) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    put(notesRef.current.filter(n => n.id !== id));
    queue({ kind: 'delete', id });
  }, [put, queue]);

  const value = useMemo(() => ({ notes, loading, pending, create, update, commit, remove, refresh }), [notes, loading, pending, create, update, commit, remove, refresh]);
  return <NotesContext.Provider value={value}>{children}</NotesContext.Provider>;
}

export function useNotes() {
  const ctx = useContext(NotesContext);
  if (!ctx) throw new Error('useNotes must be used inside NotesProvider');
  return ctx;
}
