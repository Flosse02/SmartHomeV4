// app/api/setup/route.ts — Settings → Connections: set up Home Assistant, Jellyfin, Radarr,
// Sonarr and Google Calendar from the dashboard instead of editing .env.local.
// GET  → SetupStatus (addresses and "key saved" flags; never a key).
// POST { action: 'save', service, url?, key? } — key omitted/'' keeps the saved one unless clear: true.
// POST { action: 'test', service, url?, key? } — tries the connection (the saved key if none given).
// LAN-only like every other route (CLAUDE.md "Network scope"): anyone on the home Wi-Fi is trusted.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from 'next/server';
import { networkInterfaces } from 'os';
import { env, envSource } from '@/lib/env';
import { SERVICES, type ServiceDef, type SetupStatus, type TestResult } from '@/lib/connections';
import { writeConfig } from '@/lib/serverConfig';
import { restartHaBridge } from '@/lib/haBridge';
import { sameOriginJson } from '@/lib/sameOrigin';

export const dynamic = 'force-dynamic';

const find = (id: unknown) => SERVICES.find(s => s.id === id);
const addrKey = (s: ServiceDef) => (s.urlKey ?? s.idKey)!;

function lanAddresses(): string[] {
  // Skip Docker/VM bridges: the phone can't reach those.
  return Object.entries(networkInterfaces())
    .filter(([name]) => !/^(docker|br-|veth|virbr|vmnet|tun|tap|lo)/.test(name))
    .flatMap(([, list]) => list ?? [])
    .filter(i => i.family === 'IPv4' && !i.internal)
    .map(i => i.address);
}

function cleanUrl(v: unknown): string {
  const s = typeof v === 'string' ? v.trim().replace(/\/+$/, '') : '';
  if (!s) return '';
  const withScheme = /^https?:\/\//i.test(s) ? s : `http://${s}`;
  const u = new URL(withScheme); // throws on nonsense
  if (!/^https?:$/.test(u.protocol)) throw new Error('Use an http:// or https:// address');
  return withScheme;
}

export async function GET() {
  const services = {} as SetupStatus['services'];
  for (const s of SERVICES) {
    const a = addrKey(s);
    services[s.id] = { url: env(a), hasKey: !!env(s.keyKey), source: envSource(s.keyKey) ?? envSource(a) };
  }
  return NextResponse.json({ services, lan: { addresses: lanAddresses(), port: 3000 } } satisfies SetupStatus);
}

async function timed(url: string, init: RequestInit = {}) {
  // No following redirects: the key header must only ever go to the address typed in.
  return fetch(url, { ...init, cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(8000) });
}

async function test(s: ServiceDef, url: string, key: string): Promise<TestResult> {
  if (s.id === 'google') {
    if (!/\.apps\.googleusercontent\.com$/.test(url)) return { ok: false, message: 'A client id ends in .apps.googleusercontent.com' };
    if (!key) return { ok: false, message: 'Add the client secret too' };
    return { ok: true, message: 'Looks right. Save, then sign in on the kiosk (Settings → Connected Accounts).' };
  }
  if (!url) return { ok: false, message: 'Add the address first' };
  if (!key) return { ok: false, message: `Add the ${s.keyLabel.toLowerCase()} too` };
  try {
    let res: Response;
    if (s.id === 'ha') res = await timed(`${url}/api/`, { headers: { Authorization: `Bearer ${key}` } });
    else if (s.id === 'jellyfin') res = await timed(`${url}/System/Info`, { headers: { 'X-Emby-Token': key } });
    else res = await timed(`${url}/api/v3/system/status`, { headers: { 'X-Api-Key': key } });
    if (res.status === 401 || res.status === 403) return { ok: false, message: `Reached ${s.name}, but it refused the ${s.keyLabel.toLowerCase()}` };
    if (res.status >= 300 && res.status < 400) return { ok: false, message: `${s.name} redirected elsewhere. Use the address it ends up at (check http vs https).` };
    if (!res.ok) return { ok: false, message: `${s.name} answered ${res.status}. Is the address right?` };
    const body: any = await res.json().catch(() => ({}));
    const version = body.version ?? body.Version;
    const name = body.ServerName ? ` "${body.ServerName}"` : '';
    return { ok: true, message: `Connected to ${s.name}${name}${version ? ` ${version}` : ''}` };
  } catch (e: any) {
    const code = e?.cause?.code ?? e?.cause?.errors?.[0]?.code;
    const why = e?.name === 'TimeoutError' ? 'no answer after 8 seconds'
      : code === 'ECONNREFUSED' ? 'nothing is listening on that port'
      : code === 'ENOTFOUND' || code === 'EAI_AGAIN' ? 'that name wasn’t found on the network'
      : code === 'EHOSTUNREACH' || code === 'ENETUNREACH' ? 'that machine isn’t reachable'
      : code ?? e?.message ?? 'unreachable';
    return { ok: false, message: `Can't reach ${url} (${why})` };
  }
}

const origin = (u: string) => { try { return new URL(u).origin; } catch { return ''; } };

export async function POST(req: Request) {
  const denied = sameOriginJson(req);
  if (denied) return NextResponse.json({ error: denied }, { status: 403 });
  const body = await req.json().catch(() => null);
  const s = find(body?.service);
  if (!s) return NextResponse.json({ error: 'Unknown service' }, { status: 400 });
  let url: string;
  try {
    url = s.id === 'google' ? String(body.url ?? '').trim() : cleanUrl(body.url ?? env(addrKey(s)));
  } catch {
    return NextResponse.json({ error: 'That address doesn’t look right' }, { status: 400 });
  }
  const typedKey = typeof body.key === 'string' ? body.key.trim() : '';
  // A saved key only ever goes to the address it was saved for: pointing a service
  // somewhere new means typing the key again, so it can't be sent off to another machine.
  const savedUrl = env(addrKey(s));
  const sameTarget = s.id === 'google' ? url === savedUrl : !!url && !!savedUrl && origin(url) === origin(savedUrl);

  if (body.action === 'test') {
    if (!typedKey && env(s.keyKey) && !sameTarget) return NextResponse.json({ ok: false, message: `Type the ${s.keyLabel.toLowerCase()} again to try a new address` } satisfies TestResult);
    return NextResponse.json(await test(s, url, typedKey || (sameTarget ? env(s.keyKey) : '')));
  }
  if (body.action === 'save') {
    // "Remove" clears the address and the key together; it can't be used to keep an
    // address while dropping the saved key (the .env.local key would then go there).
    if (body.clear && url) return NextResponse.json({ error: 'Remove clears the address and key together' }, { status: 400 });
    if (url && !typedKey && env(s.keyKey) && !sameTarget) {
      return NextResponse.json({ error: `The address changed: type the ${s.keyLabel.toLowerCase()} again` }, { status: 400 });
    }
    const patch: Record<string, string> = { [addrKey(s)]: url };
    if (typedKey || body.clear) patch[s.keyKey] = typedKey;
    writeConfig(patch);
    if (s.id === 'ha') restartHaBridge();
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}
