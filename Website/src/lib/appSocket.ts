'use client';
// lib/appSocket.ts — one shared connection to this server's app socket (/api/recipes/ws)
// for kiosk hooks that want live messages. Connects on first subscribe, reconnects
// on drop, and tells `onOpen` listeners so they can catch up on what they missed.

type Handler = (msg: any) => void; // eslint-disable-line @typescript-eslint/no-explicit-any

const handlers = new Map<string, Set<Handler>>();
const openers = new Set<() => void>();
let ws: WebSocket | null = null;
let retry: ReturnType<typeof setTimeout> | null = null;

function connect() {
  if (ws || typeof window === 'undefined') return;
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
  const sock = new WebSocket(`${proto}://${window.location.host}/api/recipes/ws`);
  ws = sock;
  sock.onopen = () => openers.forEach(fn => fn());
  sock.onmessage = e => {
    let msg;
    try { msg = JSON.parse(e.data); } catch { return; }
    handlers.get(msg?.type)?.forEach(fn => fn(msg));
  };
  sock.onclose = () => {
    if (ws !== sock) return;
    ws = null;
    if (!retry) retry = setTimeout(() => { retry = null; connect(); }, 5000);
  };
  sock.onerror = () => sock.close();
}

/** Listen for one message type. Returns an unsubscribe function. */
export function subscribe(type: string, fn: Handler) {
  if (!handlers.has(type)) handlers.set(type, new Set());
  handlers.get(type)!.add(fn);
  connect();
  return () => { handlers.get(type)?.delete(fn); };
}

/** Run on every (re)connect. Returns an unsubscribe function. */
export function onOpen(fn: () => void) {
  openers.add(fn);
  connect();
  return () => { openers.delete(fn); };
}
