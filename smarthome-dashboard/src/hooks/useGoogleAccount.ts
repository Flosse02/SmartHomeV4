'use client';
// hooks/useGoogleAccount.ts — whether the server has a Google account for the
// calendar (lib/googleAccount.ts), live over the app socket (`google_updated`).
// Signing in has to happen at http://localhost on the Pi: Google won't redirect
// back to a LAN IP. `signIn()` opens that page in a popup.
import { useCallback, useEffect, useState } from 'react';
import { onOpen, subscribe } from '@/lib/appSocket';

export type GoogleAccount = { connected: boolean; email: string | null; name: string | null };

const SIGNIN_PORT = 3000; // server.js always listens on 3000

/** True when this browser has the dashboard open at localhost, i.e. it runs on the Pi. */
export const onLocalhost = () =>
  typeof window !== 'undefined' && ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);

export function useGoogleAccount() {
  const [account, setAccount] = useState<GoogleAccount | null>(null); // null while loading

  const load = useCallback(() =>
    fetch('/api/google', { cache: 'no-store' })
      .then(res => (res.ok ? res.json() : null))
      .then(a => { if (a) setAccount(a); })
      .catch(() => { /* server unreachable: keep what we had */ }), []);

  useEffect(() => {
    fetch('/api/google', { cache: 'no-store' })
      .then(res => (res.ok ? res.json() : null))
      .then(a => { if (a) setAccount(a); })
      .catch(() => { /* server unreachable: keep what we had */ });
    const offMsg = subscribe('google_updated', msg => { if (msg?.account) setAccount(msg.account); });
    const offOpen = onOpen(() => void load());
    return () => { offMsg(); offOpen(); };
  }, [load]);

  /** Open the sign-in page (at localhost) in a popup. Resolves when it closes. */
  const signIn = useCallback(() => new Promise<void>(resolve => {
    const w = 500, h = 600;
    const left = window.screen.width / 2 - w / 2;
    const top = window.screen.height / 2 - h / 2;
    const url = onLocalhost() ? '/signin' : `http://localhost:${SIGNIN_PORT}/signin`;
    const popup = window.open(url, 'Google Sign In', `width=${w},height=${h},left=${left},top=${top},toolbar=no,menubar=no`);
    const timer = setInterval(() => {
      if (!popup || popup.closed) { clearInterval(timer); void load(); resolve(); }
    }, 500);
  }), [load]);

  const signOut = useCallback(async () => {
    try {
      const res = await fetch('/api/google', { method: 'DELETE' });
      if (res.ok) setAccount(await res.json());
    } catch {
      /* ignore */
    }
  }, []);

  return { account, connected: !!account?.connected, signIn, signOut, reload: load };
}
