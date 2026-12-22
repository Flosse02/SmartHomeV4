// app/api/todos/route.ts — household to-dos and chores (lib/todos.ts), shared by the kiosk's
// Notes tab and the phone's Lists tab.
// GET → TodosDb. POST { action, opId?, … } (see TodoAction) applies one change, saves,
// broadcasts `todos_updated` ({ type, db }) and returns the new TodosDb.
// The phone queues actions while away from home and sends each with an `opId`; one the
// server has already applied is skipped, so a resend can't tick a chore off twice.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from 'next/server';
import { broadcast, jsonStore } from '@/lib/jsonStore';
import { sameOriginJson } from '@/lib/sameOrigin';
import { applyTodo, MAX_PEOPLE, REPEATS, tidyDone, toISO, type Todo, type TodoAction, type TodosDb } from '@/lib/todos';

export const dynamic = 'force-dynamic';

type Stored = TodosDb & { appliedOps: string[] };
const store = jsonStore<Stored>('todos.json', () => ({ todos: [], people: [], appliedOps: [] }));
const MAX_OPS = 300;

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const id = (v: unknown) => (typeof v === 'string' && /^[\w-]{1,64}$/.test(v) ? v : '');
const date = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const iso = (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);

function cleanTodo(t: any, people: string[]): Todo {
  const tid = id(t?.id);
  if (!tid) throw new Error('To-do needs an id');
  const title = str(t.title, 200);
  if (!title) throw new Error('To-do needs a title');
  const repeat = REPEATS.some(r => r.value === t.repeat) ? t.repeat : 'none';
  const assignee = str(t.assignee, 40);
  const done = repeat === 'none' && !!t.done;
  return {
    id: tid,
    title,
    assignee: people.includes(assignee) ? assignee : '',
    due: date(t.due),
    repeat,
    done,
    doneAt: iso(t.doneAt),
    doneBy: str(t.doneBy, 40),
    createdAt: iso(t.createdAt) ?? new Date().toISOString(),
  };
}

function cleanAction(body: any, db: Stored): TodoAction {
  switch (body?.action) {
    case 'save': return { action: 'save', todo: cleanTodo(body.todo, db.people) };
    case 'delete':
    case 'reopen': return { action: body.action, id: id(body.id) };
    case 'complete': return { action: 'complete', id: id(body.id), by: str(body.by, 40) };
    case 'clearDone': return { action: 'clearDone' };
    case 'setPeople': {
      const seen = new Set<string>();
      const people = (Array.isArray(body.people) ? body.people : [])
        .map((p: unknown) => str(p, 40))
        .filter((p: string) => p && !seen.has(p.toLowerCase()) && seen.add(p.toLowerCase()))
        .slice(0, MAX_PEOPLE);
      return { action: 'setPeople', people };
    }
    default: throw new Error('Unknown action');
  }
}

const visible = (db: Stored): TodosDb => ({ todos: db.todos, people: db.people });

export async function GET() {
  return NextResponse.json(visible(await store.load()));
}

export async function POST(req: Request) {
  const denied = sameOriginJson(req);
  if (denied) return NextResponse.json({ error: denied }, { status: 403 });
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  try {
    const { db, result: changed } = await store.update(db => {
      const opId = id(body.opId);
      if (opId && db.appliedOps.includes(opId)) return false;
      const now = new Date();
      const today = toISO(now);
      const changed = applyTodo(db, cleanAction(body, db), today, now.toISOString());
      const tidied = tidyDone(db, today);
      if (opId) db.appliedOps = [...db.appliedOps, opId].slice(-MAX_OPS);
      return changed || tidied || !!opId;
    });
    if (changed) broadcast({ type: 'todos_updated', db: visible(db) });
    return NextResponse.json(visible(db));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Failed' }, { status: 400 });
  }
}
