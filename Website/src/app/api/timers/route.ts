// app/api/timers/route.ts — kitchen timers shared by the kiosk and the phone.
// GET → TimersDb. POST { action, … } applies one change, saves, broadcasts
// `timers_updated` ({ type, timers, now }) and returns the new TimersDb:
//   start  { id?, label?, durationMs }  — new running timer (id: client-chosen, so a resend is harmless)
//   pause  { id }   resume { id }
//   add    { id, ms }                    — add time (e.g. +1 min while it rings)
//   cancel { id }                        — stop and remove (also "dismiss" once it has rung)
// Times are the server's clock; every reply carries `now` so clients can allow for their own.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { broadcast, jsonStore } from '@/lib/jsonStore';
import { sameOriginJson } from '@/lib/sameOrigin';
import { formatDuration, MAX_DURATION_MS, MAX_TIMERS, timeLeft, type KitchenTimer } from '@/lib/timers';

export const dynamic = 'force-dynamic';

const store = jsonStore<{ timers: KitchenTimer[] }>('timers.json', () => ({ timers: [] }));
/** Rung timers nobody dismissed are dropped after this long. */
const STALE_MS = 6 * 3600_000;

const id = (v: unknown) => (typeof v === 'string' && /^[\w-]{1,64}$/.test(v) ? v : '');

function apply(timers: KitchenTimer[], body: any, now: number): boolean {
  const find = () => {
    const t = timers.find(x => x.id === id(body?.id));
    if (!t) throw new Error('No such timer');
    return t;
  };
  switch (body?.action) {
    case 'start': {
      const durationMs = Math.round(Number(body.durationMs));
      if (!Number.isFinite(durationMs) || durationMs < 1000 || durationMs > MAX_DURATION_MS) throw new Error('Pick a time between 1 second and 24 hours');
      const tid = id(body.id) || randomUUID();
      if (timers.some(t => t.id === tid)) return false; // a resend
      if (timers.length >= MAX_TIMERS) throw new Error('Too many timers');
      const label = typeof body.label === 'string' ? body.label.trim().slice(0, 60) : '';
      timers.push({ id: tid, label: label || formatDuration(durationMs), durationMs, endsAt: now + durationMs, remainingMs: null, createdAt: now });
      return true;
    }
    case 'pause': {
      const t = find();
      if (t.endsAt == null) return false;
      t.remainingMs = timeLeft(t, now);
      t.endsAt = null;
      return true;
    }
    case 'resume': {
      const t = find();
      if (t.endsAt != null) return false;
      t.endsAt = now + (t.remainingMs ?? 0);
      t.remainingMs = null;
      return true;
    }
    case 'add': {
      const t = find();
      const ms = Math.round(Number(body.ms));
      if (!Number.isFinite(ms) || ms <= 0 || ms > MAX_DURATION_MS) throw new Error('Bad amount');
      if (t.endsAt != null) t.endsAt = Math.max(t.endsAt, now) + ms; // ringing: count again from now
      else t.remainingMs = (t.remainingMs ?? 0) + ms;
      t.durationMs = Math.max(t.durationMs, timeLeft(t, now));
      return true;
    }
    case 'cancel': {
      const before = timers.length;
      const keep = timers.filter(t => t.id !== id(body.id));
      timers.splice(0, timers.length, ...keep);
      return keep.length !== before;
    }
    default:
      throw new Error('Unknown action');
  }
}

function prune(timers: KitchenTimer[], now: number) {
  return timers.filter(t => t.endsAt == null || t.endsAt > now - STALE_MS);
}

export async function GET() {
  const now = Date.now();
  const { timers } = await store.load();
  return NextResponse.json({ timers: prune(timers, now), now });
}

export async function POST(req: Request) {
  const denied = sameOriginJson(req);
  if (denied) return NextResponse.json({ error: denied }, { status: 403 });
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  try {
    const { db, result: changed } = await store.update(db => {
      const now = Date.now();
      const before = db.timers.length;
      db.timers = prune(db.timers, now);
      return apply(db.timers, body, now) || db.timers.length !== before;
    });
    const reply = { timers: db.timers, now: Date.now() };
    if (changed) broadcast({ type: 'timers_updated', ...reply });
    return NextResponse.json(reply);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Failed' }, { status: 400 });
  }
}
