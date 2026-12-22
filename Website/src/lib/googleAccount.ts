// lib/googleAccount.ts — the Google account the calendar uses, kept on the server.
//
// Google only accepts http://localhost (or an https domain) as a sign-in
// redirect, so the kiosk and other devices that open the dashboard by its LAN IP
// can't sign in themselves. Instead you sign in once at http://localhost:3000 on
// the Pi; NextAuth's jwt callback hands the tokens to saveGoogleAccount(), and
// every calendar request, from any address or device, uses getAccessToken().
// The refresh token never leaves the server (data/google-account.json, gitignored).
// Server-only.
import { env } from './env';
import { promises as fs } from 'fs';
import path from 'path';

const FILE = path.join(process.env.PETS_DATA_DIR ?? path.join(process.cwd(), 'data'), 'google-account.json');
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';

type Stored = {
  refreshToken: string;
  accessToken: string | null;
  accessTokenExpires: number; // ms since epoch
  email: string | null;
  name: string | null;
};

/** What browsers may see: never a token. */
export type GoogleAccountStatus = { connected: boolean; email: string | null; name: string | null };

let queue: Promise<unknown> = Promise.resolve();
function locked<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn);
  queue = run.catch(() => undefined);
  return run;
}

async function load(): Promise<Stored | null> {
  try {
    const raw = JSON.parse(await fs.readFile(FILE, 'utf8'));
    return typeof raw?.refreshToken === 'string' && raw.refreshToken ? raw : null;
  } catch {
    return null;
  }
}

async function save(s: Stored) {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(s, null, 2), { mode: 0o600 });
  await fs.rename(tmp, FILE);
}

function broadcast(status: GoogleAccountStatus) {
  const wss = (global as any).wss; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!wss) return;
  const msg = JSON.stringify({ type: 'google_updated', account: status });
  wss.clients.forEach((c: { readyState: number; send: (m: string) => void }) => { if (c.readyState === 1) c.send(msg); });
}

const toStatus = (s: Stored | null): GoogleAccountStatus =>
  s ? { connected: true, email: s.email, name: s.name } : { connected: false, email: null, name: null };

export async function getGoogleAccount(): Promise<GoogleAccountStatus> {
  return toStatus(await load());
}

/** Called from NextAuth's jwt callback right after a Google sign-in. */
export async function saveGoogleAccount(a: {
  refreshToken?: string | null;
  accessToken?: string | null;
  expiresAt?: number | null; // seconds since epoch, as NextAuth gives it
  email?: string | null;
  name?: string | null;
}) {
  const status = await locked(async () => {
    const old = await load();
    // Google only sends a refresh token with prompt=consent; keep the old one if it didn't.
    const refreshToken = a.refreshToken || old?.refreshToken;
    if (!refreshToken) return null;
    const next: Stored = {
      refreshToken,
      accessToken: a.accessToken ?? null,
      accessTokenExpires: a.expiresAt ? a.expiresAt * 1000 : 0,
      email: a.email ?? old?.email ?? null,
      name: a.name ?? old?.name ?? null,
    };
    await save(next);
    return toStatus(next);
  });
  if (status) broadcast(status);
}

let refreshing: Promise<string | null> | null = null;

/**
 * A valid access token, refreshed when it is about to expire. Null when no
 * account is connected, or when Google refused the refresh token (revoked or
 * expired), in which case the account is dropped so the screens ask to sign in again.
 */
export async function getAccessToken(forceRefresh = false): Promise<string | null> {
  const s = await load();
  if (!s) return null;
  if (!forceRefresh && s.accessToken && Date.now() < s.accessTokenExpires - 60_000) return s.accessToken;
  refreshing ??= refresh(s).finally(() => { refreshing = null; });
  return refreshing;
}

async function refresh(s: Stored): Promise<string | null> {
  let res: Response;
  try {
    res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: env('GOOGLE_CLIENT_ID'),
        client_secret: env('GOOGLE_CLIENT_SECRET'),
        grant_type: 'refresh_token',
        refresh_token: s.refreshToken,
      }),
    });
  } catch {
    return null; // offline: keep the account, try again next time
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (body?.error === 'invalid_grant') await disconnectGoogle(false);
    return null;
  }
  await locked(async () => {
    const cur = await load();
    if (!cur || cur.refreshToken !== s.refreshToken) return; // signed out or replaced meanwhile
    await save({
      ...cur,
      accessToken: body.access_token,
      accessTokenExpires: Date.now() + (Number(body.expires_in) || 3600) * 1000,
      refreshToken: body.refresh_token || cur.refreshToken,
    });
  });
  return body.access_token ?? null;
}

/** Forget the account (and by default tell Google to revoke its access). */
export async function disconnectGoogle(revoke = true) {
  const old = await locked(async () => {
    const s = await load();
    await fs.rm(FILE, { force: true });
    return s;
  });
  if (revoke && old) {
    await fetch(REVOKE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: old.refreshToken }),
    }).catch(() => undefined);
  }
  broadcast(toStatus(null));
}

/**
 * Call the Google Calendar API as the connected account. Retries once with a
 * fresh token if Google says the current one is no longer valid.
 */
export async function calendarFetch(pathAndQuery: string, init: RequestInit = {}): Promise<Response> {
  const url = `https://www.googleapis.com/calendar/v3/${pathAndQuery}`;
  const go = (token: string) =>
    fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` } });
  let token = await getAccessToken();
  if (!token) return Response.json({ error: 'Not authenticated' }, { status: 401 });
  let res = await go(token);
  if (res.status === 401) {
    token = await getAccessToken(true);
    if (!token) return Response.json({ error: 'Not authenticated' }, { status: 401 });
    res = await go(token);
  }
  return res;
}
