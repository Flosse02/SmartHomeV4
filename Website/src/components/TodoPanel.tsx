'use client';
// The To-dos side of the Notes tab: household to-dos and repeating chores, shared with
// the phone's Lists tab (hooks/useTodos → /api/todos). The household (who chores can be
// given to) is set up right here, under "People".
import { useMemo, useState } from 'react';
import { useTodos } from '@/hooks/useTodos';
import { AddIcon, CloseIcon } from '@/lib/icons';
import { addDays, dueLabel, repeatLabel, REPEATS, sortTodos, todoStatus, toISO, type Repeat, type Todo } from '@/lib/todos';

const ANYONE = '';

function newTodo(title: string, assignee: string): Todo {
  return { id: crypto.randomUUID(), title, assignee, due: null, repeat: 'none', done: false, doneAt: null, doneBy: '', createdAt: new Date().toISOString() };
}

function Chip({ active, onClick, children }: { active?: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button className={`todo-chip ${active ? 'active' : ''}`} onClick={onClick}>{children}</button>;
}

function Editor({ todo, people, today, onSave, onDelete, onClose }: {
  todo: Todo; people: string[]; today: string;
  onSave: (t: Todo) => void; onDelete: () => void; onClose: () => void;
}) {
  const [t, setT] = useState(todo);
  const set = (patch: Partial<Todo>) => setT(prev => ({ ...prev, ...patch }));
  const tomorrow = addDays(today, 1);
  return (
    <div className="todo-editor">
      <input className="todo-editor-title" value={t.title} onChange={e => set({ title: e.target.value })} aria-label="To-do" />
      {people.length > 0 && (
        <div className="todo-editor-row">
          <span className="todo-editor-label">Who</span>
          <Chip active={!t.assignee} onClick={() => set({ assignee: ANYONE })}>Anyone</Chip>
          {people.map(p => <Chip key={p} active={t.assignee === p} onClick={() => set({ assignee: p })}>{p}</Chip>)}
        </div>
      )}
      <div className="todo-editor-row">
        <span className="todo-editor-label">When</span>
        <Chip active={!t.due} onClick={() => set({ due: null })}>Whenever</Chip>
        <Chip active={t.due === today} onClick={() => set({ due: today })}>Today</Chip>
        <Chip active={t.due === tomorrow} onClick={() => set({ due: tomorrow })}>Tomorrow</Chip>
        <input type="date" className="todo-date" value={t.due ?? ''} onChange={e => set({ due: e.target.value || null })} aria-label="Due date" />
      </div>
      <div className="todo-editor-row">
        <span className="todo-editor-label">Repeat</span>
        {REPEATS.map(r => (
          <Chip key={r.value} active={t.repeat === r.value} onClick={() => set({ repeat: r.value as Repeat, due: r.value !== 'none' && !t.due ? today : t.due })}>{r.label}</Chip>
        ))}
      </div>
      <div className="todo-editor-actions">
        <button className="edit-cancel" onClick={onDelete}>Delete</button>
        <div style={{ flex: 1 }} />
        <button className="edit-cancel" onClick={onClose}>Cancel</button>
        <button className="edit-save" disabled={!t.title.trim()} onClick={() => { onSave({ ...t, title: t.title.trim() }); onClose(); }}>Save</button>
      </div>
    </div>
  );
}

function PeopleEditor({ people, onChange, onClose }: { people: string[]; onChange: (p: string[]) => void; onClose: () => void }) {
  const [name, setName] = useState('');
  const add = () => {
    const n = name.trim();
    if (!n || people.some(p => p.toLowerCase() === n.toLowerCase())) return;
    onChange([...people, n]);
    setName('');
  };
  return (
    <div className="todo-editor">
      <div className="todo-editor-label">People in the house</div>
      <div className="todo-editor-row">
        {people.map(p => (
          <span key={p} className="todo-chip active">
            {p}
            <button className="todo-chip-x" aria-label={`Remove ${p}`} onClick={() => onChange(people.filter(x => x !== p))}><CloseIcon /></button>
          </span>
        ))}
        {!people.length && <span className="notes-shopping-empty">Nobody yet. Add names to give chores to people.</span>}
      </div>
      <div className="notes-shopping-add">
        <input value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} placeholder="Add a name..." />
        <button onClick={add} aria-label="Add person"><AddIcon /></button>
      </div>
      <div className="todo-editor-actions">
        <div style={{ flex: 1 }} />
        <button className="edit-save" onClick={onClose}>Done</button>
      </div>
    </div>
  );
}

export default function TodoPanel() {
  const { todos, people, error, run } = useTodos();
  const [filter, setFilter] = useState<string | null>(null); // null = everyone
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const today = toISO(new Date());

  const shown = useMemo(() => sortTodos(todos.filter(t => filter === null || t.assignee === filter || !t.assignee)), [todos, filter]);
  const open = shown.filter(t => !t.done);
  const done = shown.filter(t => t.done);

  const add = () => {
    const title = text.trim();
    if (!title) return;
    void run({ action: 'save', todo: newTodo(title, filter ?? ANYONE) });
    setText('');
  };

  const row = (t: Todo) => {
    const status = todoStatus(t, today);
    if (editing === t.id) {
      return (
        <Editor key={t.id} todo={t} people={people} today={today}
          onSave={todo => run({ action: 'save', todo })}
          onDelete={() => { void run({ action: 'delete', id: t.id }); setEditing(null); }}
          onClose={() => setEditing(null)} />
      );
    }
    const meta = [
      t.done ? (t.doneBy ? `Done by ${t.doneBy}` : 'Done') : dueLabel(t, today),
      !t.done && t.assignee,
      t.repeat !== 'none' && repeatLabel(t.repeat),
    ].filter(Boolean).join(' · ');
    return (
      <div key={t.id} className={`notes-shopping-item todo-item todo-item--${status} ${t.done ? 'checked' : ''}`}>
        <button
          className="todo-check"
          onClick={() => run(t.done ? { action: 'reopen', id: t.id } : { action: 'complete', id: t.id, by: filter ?? '' })}
          aria-label={t.done ? `Reopen ${t.title}` : `Tick off ${t.title}`}
        >
          <input type="checkbox" checked={t.done} readOnly tabIndex={-1} />
        </button>
        <button className="notes-shopping-item-text todo-item-body" onClick={() => setEditing(t.id)}>
          <span>{t.title}</span>
          <span className="notes-shopping-item-source todo-item-meta">{meta}</span>
        </button>
      </div>
    );
  };

  return (
    <>
      <div className="todo-filter">
        <Chip active={filter === null} onClick={() => setFilter(null)}>Everyone</Chip>
        {people.map(p => <Chip key={p} active={filter === p} onClick={() => setFilter(p)}>{p}</Chip>)}
        <Chip active={peopleOpen} onClick={() => setPeopleOpen(o => !o)}>{people.length ? 'People…' : 'Add people…'}</Chip>
      </div>
      {peopleOpen && <PeopleEditor people={people} onChange={p => run({ action: 'setPeople', people: p })} onClose={() => setPeopleOpen(false)} />}

      <div className="notes-shopping-list">
        {open.map(row)}
        {open.length === 0 && <div className="notes-shopping-empty">{filter ? `Nothing for ${filter}.` : 'Nothing to do.'}</div>}
        {done.length > 0 && (
          <div className="todo-done-head">
            <span className="notes-shopping-title">Done</span>
            <button className="todo-clear" onClick={() => run({ action: 'clearDone' })}>Clear</button>
          </div>
        )}
        {done.map(row)}
      </div>
      {error && <div className="timer-error">{error}</div>}
      <div className="notes-shopping-add">
        <input value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} placeholder={filter ? `Add for ${filter}...` : 'Add a to-do...'} />
        <button onClick={add} aria-label="Add to-do"><AddIcon /></button>
      </div>
    </>
  );
}
