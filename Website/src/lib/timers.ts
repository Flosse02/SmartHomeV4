// lib/timers.ts — kitchen timers shared by the kiosk and the phone app.
// The server holds them (data/timers.json, /api/timers) so a timer started on one
// device counts down and rings on every device.
// The phone app mirrors these types (src/features/timers/types.ts); change both together.

export interface KitchenTimer {
  id: string;
  label: string;
  /** The length it was set to (ms), for the progress bar. */
  durationMs: number;
  /** Running: when it goes off (epoch ms, server clock). Paused: null. */
  endsAt: number | null;
  /** Paused: time left (ms). Running: null. */
  remainingMs: number | null;
  createdAt: number;
}

export interface TimersDb {
  timers: KitchenTimer[];
  /** Server clock when this was sent, so clients can correct for their own clock being off. */
  now: number;
}

export const MAX_TIMERS = 20;
export const MAX_DURATION_MS = 24 * 3600_000;

/** Time left right now (ms, never negative). */
export function timeLeft(t: KitchenTimer, now: number): number {
  if (t.endsAt == null) return Math.max(0, t.remainingMs ?? 0);
  return Math.max(0, t.endsAt - now);
}

export const isRinging = (t: KitchenTimer, now: number) => t.endsAt != null && t.endsAt <= now;

/** 1:05:09, 4:07, 0:09. */
export function formatLeft(ms: number): string {
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** "20 min", "1 h 30 min", "45 s": for buttons and default labels. */
export function formatDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
}

const UNIT_MS: Record<string, number> = { s: 1000, m: 60_000, h: 3600_000 };

/**
 * Durations mentioned in a recipe step, e.g. "Bake for 20–25 minutes" → 20 min
 * (the shorter end: check early rather than burn it). Up to three per step.
 */
export function durationsIn(text: string): { ms: number; text: string }[] {
  const re = /\b(\d+(?:[.,]\d+)?|half an?|an?|one)\s*(?:(?:-|–|—|to)\s*(\d+(?:[.,]\d+)?)\s*)?(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b/gi;
  const out: { ms: number; text: string }[] = [];
  for (const m of text.matchAll(re)) {
    const word = m[1].toLowerCase();
    const n = word.startsWith('half') ? 0.5 : /^(an?|one)$/.test(word) ? 1 : parseFloat(word.replace(',', '.'));
    const ms = n * UNIT_MS[m[3][0].toLowerCase()];
    if (!ms || ms > MAX_DURATION_MS || out.some(o => o.ms === ms)) continue;
    out.push({ ms, text: m[0].trim() });
    if (out.length === 3) break;
  }
  return out;
}
