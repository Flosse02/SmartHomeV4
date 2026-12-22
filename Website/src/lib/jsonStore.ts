// lib/jsonStore.ts — one JSON file in data/, with the same safety as pets.json/notes.json:
// changes go through an in-process queue (two near-simultaneous POSTs can't interleave)
// and are saved by writing a .tmp file and renaming it over the real one.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { promises as fs } from 'fs';
import path from 'path';

export const DATA_DIR = process.env.PETS_DATA_DIR ?? path.join(process.cwd(), 'data');

export function jsonStore<T>(file: string, empty: () => T) {
  const FILE = path.join(DATA_DIR, file);
  let queue: Promise<unknown> = Promise.resolve();

  async function load(): Promise<T> {
    try {
      return { ...empty(), ...JSON.parse(await fs.readFile(FILE, 'utf8')) };
    } catch {
      return empty();
    }
  }

  async function save(db: T) {
    await fs.mkdir(path.dirname(FILE), { recursive: true });
    const tmp = `${FILE}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(db, null, 2));
    await fs.rename(tmp, FILE);
  }

  /** Load, let `fn` change the db (return false for "nothing changed"), save. One at a time. */
  function update<R>(fn: (db: T) => R | Promise<R>): Promise<{ db: T; result: R }> {
    const run = queue.then(async () => {
      const db = await load();
      const result = await fn(db);
      if (result !== false) await save(db);
      return { db, result };
    });
    queue = run.catch(() => undefined);
    return run;
  }

  return { load, update };
}

/** Send one message to every client on the app socket (server.js puts it on global.wss). */
export function broadcast(msg: unknown) {
  const wss = (global as any).wss;
  if (!wss) return;
  const text = JSON.stringify(msg);
  wss.clients.forEach((c: any) => { if (c.readyState === 1) c.send(text); });
}
