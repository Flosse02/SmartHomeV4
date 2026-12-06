// Sticky notes, shared with the kitchen screen's Notes tab. Mirrors SmartHomeV4's
// smarthome-dashboard/src/lib/notes.ts; change both together. Colours match the
// dashboard's sticky notes (src/pages/Notes.tsx COLORS).

export const NOTE_COLORS = {
  yellow: { bg: '#FAC775', header: '#EF9F27', text: '#412402' },
  teal: { bg: '#9FE1CB', header: '#5DCAA5', text: '#04342C' },
  blue: { bg: '#B5D4F4', header: '#85B7EB', text: '#042C53' },
  pink: { bg: '#F4C0D1', header: '#ED93B1', text: '#4B1528' },
  green: { bg: '#C0DD97', header: '#97C459', text: '#173404' },
  gray: { bg: '#D3D1C7', header: '#B4B2A9', text: '#2C2C2A' },
} as const;
export type NoteColor = keyof typeof NOTE_COLORS;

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
  x: number; // position on the kitchen screen's board; kept, not used here
  y: number;
  mode: 'note' | 'checklist';
  items: NoteChecklistItem[];
  updatedAt: string;
}

export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
