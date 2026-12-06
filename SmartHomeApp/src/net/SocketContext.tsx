import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { getJSON, KEYS, setJSON } from '@/lib/storage';
import { useServer } from './ServerContext';

type MessageHandler = (msg: any) => void;
type ConnectHandler = () => void;

export type ConnectionStatus = 'no-server' | 'connecting' | 'online' | 'offline';

type SocketContextType = {
  status: ConnectionStatus;
  /** When the phone was last connected to the dashboard (ms), or null if never. Kept across restarts. */
  lastSync: number | null;
  /** Handle one message `type` from the server. Returns an unsubscribe function. */
  subscribe: (type: string, handler: MessageHandler) => () => void;
  /** Runs on every (re)connect: "pull whatever I missed". Returns an unsubscribe function. */
  onConnect: (handler: ConnectHandler) => () => void;
  /** Drop the current socket and connect again now (e.g. pull-to-refresh). */
  reconnect: () => void;
};

const SocketContext = createContext<SocketContextType | null>(null);

// The dashboard's one app-wide WebSocket. Despite the path name it carries
// recipes, the shopping note and (soon) pets. Every feature subscribes here;
// none opens its own connection.
const WS_PATH = '/api/recipes/ws';
const RETRY_MIN_MS = 2000;
const RETRY_MAX_MS = 30000;

export function SocketProvider({ children }: { children: React.ReactNode }) {
  const { server } = useServer();
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [generation, setGeneration] = useState(0);
  const [lastSync, setLastSync] = useState<number | null>(null);
  useEffect(() => {
    getJSON<number | null>(KEYS.lastSync, null).then(t => setLastSync(prev => prev ?? t));
  }, []);
  const markSynced = useCallback(() => {
    const t = Date.now();
    setLastSync(t);
    setJSON(KEYS.lastSync, t);
  }, []);
  const handlers = useRef(new Map<string, Set<MessageHandler>>());
  const connectHandlers = useRef(new Set<ConnectHandler>());

  const subscribe = useCallback((type: string, handler: MessageHandler) => {
    if (!handlers.current.has(type)) handlers.current.set(type, new Set());
    handlers.current.get(type)!.add(handler);
    return () => {
      handlers.current.get(type)?.delete(handler);
    };
  }, []);

  const onConnect = useCallback((handler: ConnectHandler) => {
    connectHandlers.current.add(handler);
    return () => {
      connectHandlers.current.delete(handler);
    };
  }, []);

  const reconnect = useCallback(() => setGeneration(g => g + 1), []);

  useEffect(() => {
    if (!server) return;

    let cancelled = false;
    let ws: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let delay = RETRY_MIN_MS;
    let opened = false; // the current socket got through

    // Close a socket without letting its onclose schedule another retry.
    const drop = (sock: WebSocket | null) => {
      if (!sock) return;
      sock.onopen = sock.onmessage = sock.onerror = sock.onclose = null;
      sock.close();
    };

    const connect = () => {
      if (cancelled) return;
      setStatus(s => (s === 'online' ? s : 'connecting'));
      ws = new WebSocket(`${server.wsUrl}${WS_PATH}`);

      ws.onopen = () => {
        delay = RETRY_MIN_MS;
        setStatus('online');
        opened = true;
        markSynced();
        connectHandlers.current.forEach(h => {
          try {
            h();
          } catch (e) {
            console.warn('[ws] onConnect handler failed', e);
          }
        });
      };
      ws.onmessage = e => {
        let msg: any;
        try {
          msg = JSON.parse(String(e.data));
        } catch {
          return;
        }
        handlers.current.get(msg?.type)?.forEach(h => h(msg));
      };
      ws.onerror = () => ws?.close();
      ws.onclose = () => {
        if (cancelled) return;
        // Was live until now: that's the last moment the data was in sync.
        if (opened) markSynced();
        opened = false;
        setStatus('offline');
        timer = setTimeout(connect, delay);
        delay = Math.min(delay * 2, RETRY_MAX_MS);
      };
    };

    connect();

    // Phones suspend sockets in the background; on return, retry straight away
    // instead of waiting out the backoff.
    const sub = AppState.addEventListener('change', state => {
      // Leaving the app: the socket may die unnoticed while suspended, so the
      // last sure moment of sync is now.
      if (state !== 'active') {
        if (opened) markSynced();
        opened = false;
        return;
      }
      if (ws?.readyState === WebSocket.OPEN) opened = true;
      else {
        clearTimeout(timer);
        delay = RETRY_MIN_MS;
        drop(ws);
        opened = false; // it wasn't open, so it hasn't been live since the last mark
        connect();
      }
    });

    return () => {
      if (opened) markSynced();
      cancelled = true;
      clearTimeout(timer);
      sub.remove();
      drop(ws);
    };
  }, [server, generation, markSynced]);

  const effectiveStatus: ConnectionStatus = server ? status : 'no-server';
  const value = useMemo(
    () => ({ status: effectiveStatus, lastSync, subscribe, onConnect, reconnect }),
    [effectiveStatus, lastSync, subscribe, onConnect, reconnect],
  );
  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
}

export function useSocket() {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error('useSocket must be used inside SocketProvider');
  return ctx;
}
