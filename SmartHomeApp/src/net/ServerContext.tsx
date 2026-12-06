import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AsyncStorage, KEYS } from '@/lib/storage';
import { setBaseUrl } from './api';

// The dashboard's server.js always binds 0.0.0.0:3000.
export const DEFAULT_PORT = '3000';

export type ServerConfig = {
  host: string;
  port: string;
  baseUrl: string;
  wsUrl: string;
};

type ServerContextType = {
  /** null until storage has loaded, or when no server has been entered yet. */
  server: ServerConfig | null;
  loaded: boolean;
  setServer: (host: string, port: string) => Promise<void>;
};

const ServerContext = createContext<ServerContextType | null>(null);

export function buildServer(host: string, port: string): ServerConfig {
  const h = host.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const p = port.trim() || DEFAULT_PORT;
  return { host: h, port: p, baseUrl: `http://${h}:${p}`, wsUrl: `ws://${h}:${p}` };
}

/**
 * Point the API client at the saved server without React. The headless widget
 * task uses this (the provider isn't mounted there). Returns null if none saved.
 */
export async function loadSavedServer(): Promise<ServerConfig | null> {
  const [host, port] = await Promise.all([AsyncStorage.getItem(KEYS.serverHost), AsyncStorage.getItem(KEYS.serverPort)]);
  if (!host) return null;
  const s = buildServer(host, port ?? DEFAULT_PORT);
  setBaseUrl(s.baseUrl);
  return s;
}

export function ServerProvider({ children }: { children: React.ReactNode }) {
  const [server, setServerState] = useState<ServerConfig | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    (async () => {
      const [host, port] = await Promise.all([
        AsyncStorage.getItem(KEYS.serverHost),
        AsyncStorage.getItem(KEYS.serverPort),
      ]);
      if (host) {
        const next = buildServer(host, port ?? DEFAULT_PORT);
        setBaseUrl(next.baseUrl);
        setServerState(next);
      }
      setLoaded(true);
    })();
  }, []);

  const setServer = useCallback(async (host: string, port: string) => {
    const next = buildServer(host, port);
    await AsyncStorage.multiSet([
      [KEYS.serverHost, next.host],
      [KEYS.serverPort, next.port],
    ]);
    setBaseUrl(next.baseUrl);
    setServerState(next);
  }, []);

  const value = useMemo(() => ({ server, loaded, setServer }), [server, loaded, setServer]);
  return <ServerContext.Provider value={value}>{children}</ServerContext.Provider>;
}

export function useServer() {
  const ctx = useContext(ServerContext);
  if (!ctx) throw new Error('useServer must be used inside ServerProvider');
  return ctx;
}
