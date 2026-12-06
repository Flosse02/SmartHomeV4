// lib/notes.ts — sticky notes shared by the kiosk's Notes tab and the phone app.
// The phone app mirrors these types (src/features/notes/types.ts); change both together.

export const NOTE_COLORS = ['yellow', 'teal', 'blue', 'pink', 'green', 'gray'] as const;
export type NoteColor = (typeof NOTE_COLORS)[number];

export interface NoteChecklistItem {
  id: string;
  text: string;
  checked: boolean;
}

export interface StickyNote {
  id: string;
  title: string;
  text: string;
  color: NoteColor;
  /** Position on the kiosk's board (px). The phone keeps them but doesn't use them. */
  x: number;
  y: number;
  mode: 'note' | 'checklist';
  items: NoteChecklistItem[];
  updatedAt: string; // ISO
}

/** GET /api/notes and every POST reply. `initialized`: the server has saved notes before. */
export interface NotesDb {
  notes: StickyNote[];
  initialized: boolean;
}
