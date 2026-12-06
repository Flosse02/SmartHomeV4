'use client';
// hooks/useNotes.ts — sticky notes from /api/notes, shared live with the phone.
//
// Edits show at once and are saved per note a moment after the last keystroke
// or drag (SAVE_MS). While a note has an unsaved edit, incoming updates leave
// that note alone, so the echo of your own typing never jumps the cursor back.
// First run after the update: notes this browser kept in localStorage are
// imported to the server once (the server ignores the import if it already has notes).
import { useCallback, useEffect, useRef, useState } from 'react';
import { onOpen, subscribe } from '@/lib/appSocket';
import type { NotesDb, StickyNote } from '@/lib/notes';

const SAVE_MS = 400;
const OLD_KEY = 'sticky-notes';

async function post(body: unknown): Promise<NotesDb | null> {
  try {
    const res = await fetch('/api/notes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

export function useNotes() {
  const [notes, setNotes] = useState<StickyNote[]>([]);
  const notesRef = useRef<StickyNote[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const put = useCallback((next: StickyNote[]) => { notesRef.current = next; setNotes(next); }, []);

  /** Take the server's list, but keep our own version of notes with unsaved edits. */
  const merge = useCallback((server: StickyNote[]) => {
    const mine = new Map(notesRef.current.filter(n => timers.current.has(n.id)).map(n => [n.id, n]));
    const merged = server.map(n => mine.get(n.id) ?? n);
    for (const [id, n] of mine) if (!server.some(s => s.id === id)) merged.push(n); // created here, not saved yet
    put(merged);
  }, [put]);

  const load = useCallback(async () => {
    const db: NotesDb | null = await fetch('/api/notes').then(r => r.json()).catch(() => null);
    if (!db) return;
    if (!db.initialized) {
      const old = localStorage.getItem(OLD_KEY);
      if (old) {
        const parsed = (() => { try { return JSON.parse(old); } catch { return []; } })();
        const imported = await post({ action: 'import', notes: Array.isArray(parsed) ? parsed : [] });
        if (imported) {
          localStorage.setItem(`${OLD_KEY}-imported`, old); // backup, never read again
          localStorage.removeItem(OLD_KEY);
          merge(imported.notes);
          return;
        }
      }
    }
    merge(db.notes);
  }, [merge]);

  useEffect(() => {
    void load();
    const offMsg = subscribe('notes_updated', (m: { notes?: StickyNote[] }) => { if (Array.isArray(m.notes)) merge(m.notes); });
    const offOpen = onOpen(() => void load());
    const pending = timers.current;
    return () => { offMsg(); offOpen(); pending.forEach(clearTimeout); };
  }, [load, merge]);

  const flush = useCallback((id: string) => {
    timers.current.delete(id);
    const note = notesRef.current.find(n => n.id === id);
    if (note) void post({ action: 'save', note });
  }, []);

  const update = useCallback((id: string, patch: Partial<StickyNote>) => {
    put(notesRef.current.map(n => (n.id === id ? { ...n, ...patch } : n)));
    clearTimeout(timers.current.get(id));
    timers.current.set(id, setTimeout(() => flush(id), SAVE_MS));
  }, [put, flush]);

  const add = useCallback((note: Omit<StickyNote, 'id' | 'updatedAt'>) => {
    const full: StickyNote = { ...note, id: crypto.randomUUID(), updatedAt: new Date().toISOString() };
    put([...notesRef.current, full]);
    void post({ action: 'save', note: full });
  }, [put]);

  const remove = useCallback((id: string) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    put(notesRef.current.filter(n => n.id !== id));
    void post({ action: 'delete', id });
  }, [put]);

  return { notes, update, add, remove };
}
